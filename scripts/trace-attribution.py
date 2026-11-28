"""Classify every long frame (rAF gap > 32 ms) in a Chromium trace as main-thread work (app code / style / layout / GC)
or as a stall outside the renderer main thread (GPU process swap / compositor; main thread idle)."""
import json, sys
ev = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'qa/results/trace-road.json'))
ev = ev['traceEvents'] if isinstance(ev, dict) else ev
names = {(e['pid'], e['tid']): e['args'].get('name') for e in ev if e.get('name') == 'thread_name'}
pid, tid = [k for k, v in names.items() if v == 'CrRendererMain'][-1]
M = sorted([e for e in ev if e.get('ph') == 'X' and e.get('tid') == tid and e.get('pid') == pid], key=lambda e: e['ts'])
raf = [e for e in M if e['name'] == 'FireAnimationFrame']
out = {'long_frames': 0, 'main_thread_bound': 0, 'main_idle_gpu_or_compositor': 0, 'frames': []}
for a, b in zip(raf, raf[1:]):
    gap = (b['ts'] - a['ts']) / 1000
    if gap <= 32: continue
    top = []; end = 0
    for e in M:
        if a['ts'] + a.get('dur', 0) <= e['ts'] < b['ts'] and e['ts'] >= end and e.get('dur', 0) > 0:
            top.append(e); end = e['ts'] + e['dur']
    busy = sum(e['dur'] for e in top) / 1000 + a.get('dur', 0) / 1000
    kind = 'main' if busy > 16.7 else 'gpu'
    out['long_frames'] += 1; out['main_thread_bound' if kind == 'main' else 'main_idle_gpu_or_compositor'] += 1
    out['frames'].append({'gap_ms': round(gap, 1), 'main_busy_ms': round(busy, 1), 'kind': kind})
print(json.dumps({k: v for k, v in out.items() if k != 'frames'}))
json.dump(out, open('qa/results/perf-road-attribution.json', 'w'), indent=1)
