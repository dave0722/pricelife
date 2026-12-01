/**
 * Road to Riches frame-time monitor (dev / QA only). Enabled with ?perf=1 on a preview build, or by the e2e harness
 * (globalThis.__roadQA). Normal players never construct it: no HUD, no ring buffers, no cost.
 *
 * Per frame: the real interval between granted frames (el), the CPU work split (sim = everything before the draw,
 * render = the draw calls incl. post), the shader program count (a jump mid-drive = a compile hitch), the JS heap
 * (positive deltas ~ allocation rate; a drop = a GC), and renderer.info (draw calls, triangles, geometries, textures).
 */
import type * as THREE from 'three';

const N = 2400; // ~40 s at 60 fps
export interface PerfCtx { ride: () => string; phase: () => string; tier: () => string; dpr: () => number;
  /** dev HUD extras (3D upgrade): drawn meshes + instances, an estimate of texture memory (MB) and the scene's load time (ms) */
  objects?: () => number; texMB?: () => number; loadMs?: () => number | null }
export function createPerfMon(renderer: THREE.WebGLRenderer, ctx: PerfCtx, opts: { hud: boolean }) {
  const el = new Float32Array(N), sim = new Float32Array(N), ren = new Float32Array(N), heap = new Float64Array(N), prog = new Uint16Array(N);
  let i = 0, n = 0, lastHeap = 0, allocAcc = 0, gcCount = 0, progMid = 0, lastProg = -1, frames = 0;
  const longs: any[] = [];
  const mem = (performance as any).memory;
  let hud: HTMLDivElement | null = null, hudT = 0, extraT = 0, extra = '';
  if (opts.hud && typeof document !== 'undefined') {
    hud = document.createElement('div');
    hud.setAttribute('data-testid', 'road-perf-hud');
    Object.assign(hud.style, { position: 'fixed', left: '4px', top: '4px', zIndex: '99999', pointerEvents: 'none', font: '10px/1.25 monospace', color: '#9f9', background: 'rgba(0,0,0,0.62)', padding: '4px 6px', whiteSpace: 'pre', borderRadius: '4px' });
    document.body.appendChild(hud);
  }
  const pct = (a: Float32Array, cnt: number, p: number) => { if (!cnt) return 0; const s = Array.from(a.subarray(0, cnt)).sort((x, y) => x - y); return s[Math.min(cnt - 1, Math.floor(p * (cnt - 1)))]; };
  function record(now: number, elMs: number, simMs: number, renMs: number) {
    const info = renderer.info; const p = info.programs?.length ?? 0;
    el[i] = elMs; sim[i] = simMs; ren[i] = renMs; prog[i] = p;
    const h = mem ? mem.usedJSHeapSize : 0; heap[i] = h;
    if (lastHeap) { const d = h - lastHeap; if (d > 0) allocAcc += d; else if (d < -256 * 1024) gcCount++; }
    lastHeap = h;
    if (lastProg >= 0 && p > lastProg && ctx.phase() === 'drive') progMid += p - lastProg;
    const newProg = lastProg >= 0 ? p - lastProg : 0; lastProg = p;
    if (elMs > 50 && longs.length < 200) longs.push({ t: Math.round(now), el: +elMs.toFixed(1), sim: +simMs.toFixed(1), render: +renMs.toFixed(1), newPrograms: newProg, ride: ctx.ride(), phase: ctx.phase(), calls: info.render.calls });
    i = (i + 1) % N; n = Math.min(N, n + 1); frames++;
    if (hud && now - extraT > 1000) { extraT = now; const lm = ctx.loadMs?.(); extra = `\nobjects ${ctx.objects?.() ?? 'n/a'}  texmem ~${ctx.texMB ? ctx.texMB().toFixed(0) + ' MB' : 'n/a'}\nload ${lm == null ? '...' : (lm / 1000).toFixed(2) + ' s'}`; }
    if (hud && now - hudT > 250) { hudT = now; const s = summary(true);
      hud.textContent = `${ctx.ride()} ${ctx.phase()} ${ctx.tier()} dpr ${ctx.dpr().toFixed(2)}\nfps ${s.fps.toFixed(0)}  avg ${s.avgFps.toFixed(0)}\nframe ${elMs.toFixed(1)} ms  p95 ${s.p95.toFixed(1)}  p99 ${s.p99.toFixed(1)}\nsim/physics ${s.simAvg.toFixed(2)}  render ${s.renAvg.toFixed(2)} ms\ncalls ${info.render.calls}  tris ${(info.render.triangles / 1000).toFixed(0)}k\ngeo ${info.memory.geometries}  tex ${info.memory.textures}  prog ${p}\nheap ${mem ? (h / 1048576).toFixed(1) + ' MB' : 'n/a'}  long>50 ${longs.length}${extra}`; }
  }
  function ordered(a: Float32Array) { return n < N ? a.subarray(0, n) : a; }
  function summary(recent = false) {
    const cnt = recent ? Math.min(n, 120) : n; const take = (a: Float32Array) => { if (!recent || n < 120) return ordered(a).slice(0, cnt) as Float32Array; const o = new Float32Array(120); for (let k = 0; k < 120; k++) o[k] = a[(i - 120 + k + N) % N]; return o; };
    const E = take(el), S = take(sim), R = take(ren); let sumE = 0, sumS = 0, sumR = 0; for (let k = 0; k < cnt; k++) { sumE += E[k]; sumS += S[k]; sumR += R[k]; }
    const last = el[(i - 1 + N) % N] || 16.7;
    return { frames: cnt, fps: 1000 / Math.max(1, last), avgFps: cnt ? (1000 * cnt) / Math.max(1, sumE) : 0, p50: pct(E, cnt, 0.5), p95: pct(E, cnt, 0.95), p99: pct(E, cnt, 0.99), max: pct(E, cnt, 1),
      simAvg: cnt ? sumS / cnt : 0, simP99: pct(S, cnt, 0.99), renAvg: cnt ? sumR / cnt : 0, renP99: pct(R, cnt, 0.99), long50: longs.length, long33: Array.from(E.subarray(0, cnt)).filter((x) => x > 34).length,
      allocKBPerFrame: frames ? allocAcc / 1024 / frames : 0, gcs: gcCount, programsMidDrive: progMid, programs: lastProg };
  }
  return {
    record,
    summary: () => summary(false),
    longFrames: () => longs.slice(),
    reset() { i = 0; n = 0; allocAcc = 0; gcCount = 0; progMid = 0; frames = 0; longs.length = 0; lastHeap = 0; },
    dispose() { hud?.remove(); hud = null; },
  };
}
export type PerfMon = ReturnType<typeof createPerfMon>;

/** per-model stats (triangles, meshes, unique materials / textures, skinned meshes, bones, shadow casters, nodes) */
export function modelStats(root: THREE.Object3D) {
  let tris = 0, meshes = 0, skinned = 0, bones = 0, casters = 0, nodes = 0, sprites = 0, transparent = 0; const mats = new Set<any>(), texs = new Set<any>(), geos = new Set<any>();
  root.traverse((o: any) => {
    nodes++; if (o.isBone) bones++; if (o.isSprite) { sprites++; return; }
    if (!o.isMesh) return; meshes++; if (o.isSkinnedMesh) skinned++; if (o.castShadow) casters++;
    const g = o.geometry; geos.add(g); const c = g.index ? g.index.count : g.attributes.position?.count ?? 0; tris += (c / 3) * (o.isInstancedMesh ? o.count : 1);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (!m) continue; mats.add(m); if (m.transparent) transparent++; for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'bumpMap', 'alphaMap']) if (m[k]) texs.add(m[k]); }
  });
  return { tris: Math.round(tris), meshes, materials: mats.size, textures: texs.size, geometries: geos.size, skinned, bones, casters, nodes, sprites, transparent };
}
