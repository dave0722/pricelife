"""Find long frames (rAF gaps > 32 ms) on CrRendererMain in a Chromium trace and list the work inside each gap."""
import json, sys, collections
ev = json.load(open(sys.argv[1] if len(sys.argv) > 1 else 'qa/results/trace-road.json'))
ev = ev['traceEvents'] if isinstance(ev, dict) else ev
names = {(e['pid'], e['tid']): e['args'].get('name') for e in ev if e.get('name') == 'thread_name'}
pid, tid = [k for k, v in names.items() if v == 'CrRendererMain'][-1]
X = sorted([e for e in ev if e.get('ph') == 'X' and e.get('tid') == tid and e.get('pid') == pid], key=lambda e: e['ts'])
t0 = X[0]['ts']
raf = [e for e in X if e['name'] == 'FireAnimationFrame']
for a, b in zip(raf, raf[1:]):
    gap = (b['ts'] - a['ts']) / 1000
    if gap <= 32: continue
    inside = [e for e in X if a['ts'] <= e['ts'] < b['ts'] and e.get('dur', 0) > 2000]
    # keep only outermost events
    top = []; end = 0
    for e in inside:
        if e['ts'] >= end: top.append(e); end = e['ts'] + e['dur']
    desc = []
    for e in top:
        d = e.get('args', {}).get('data', {}) or {}
        lbl = e['name']
        if e['name'] == 'FunctionCall': lbl += f"({d.get('functionName') or '?'}:{d.get('lineNumber')})"
        if e['name'] == 'EventDispatch': lbl += f"({d.get('type')})"
        if e['name'] == 'TimerFire': lbl += f"({d.get('timerId')})"
        # biggest child kinds
        kids = collections.Counter()
        for c in X:
            if e['ts'] <= c['ts'] < e['ts'] + e['dur'] and c is not e and c['name'] in ('Layout', 'UpdateLayoutTree', 'Paint', 'PrePaint', 'MinorGC', 'MajorGC', 'Decode Image', 'v8.compile', 'EvaluateScript', 'ParseHTML', 'Layerize', 'HitTest', 'v8.compileModule'):
                kids[c['name']] += c['dur'] / 1000
        desc.append(f"{lbl} {e['dur']/1000:.0f}ms" + (' [' + ', '.join(f'{k} {v:.0f}' for k, v in kids.most_common(4)) + ']' if kids else ''))
    print(f"@{(a['ts']-t0)/1e6:6.2f}s gap {gap:5.1f}ms :: " + ' | '.join(desc))
