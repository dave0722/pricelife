// long run: drive then walk, sample stats + longtasks. usage: node _freeze986.mjs <base> <tag> [minutes]
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE, TAG, MIN] = process.argv; const O = `/workspace/world-proof/v4/freeze/`; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', (e.stack || e.message).slice(0, 300))); const S = (f, a) => p.evaluate(f, a);
await p.addInitScript(() => { window.__long = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); } catch (e) {} 
  window.__rafGaps = []; let last = performance.now(); const tick = (t) => { const d = t - last; last = t; if (d > 400) window.__rafGaps.push([Math.round(t), Math.round(d)]); requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY');
await S(() => window.__worldScene.setQuality('low'));
const out = []; const T = (Number(MIN) || 3) * 60000; const t0 = Date.now(); let phase = 'drive';
await p.keyboard.down('KeyW');
while (Date.now() - t0 < T) { await sleep(6000);
  if (phase === 'drive' && Date.now() - t0 > T / 2) { await p.keyboard.up('KeyW'); await S(() => window.__worldScene.exitVehicle()); await sleep(5000); await p.keyboard.down('KeyW'); phase = 'walk'; }
  if (Math.random() < 0.3) { await p.keyboard.down('KeyA'); await sleep(800); await p.keyboard.up('KeyA'); }
  const r = await S(() => { const s = window.__worldScene; const st = s.stats(); return { pose: s.pose(), fps: Math.round(st.fps * 10) / 10, avg: Math.round(st.frameMsAvg), p95: Math.round(st.p95), calls: st.calls, tris: st.tris, long: window.__long.slice(-3), longN: window.__long.length, gaps: window.__rafGaps.slice(-3), fs: window.__failsafe ?? null, fit: window.__driverFit ? window.__driverFit.iter : null, mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : null }; });
  out.push({ t: Math.round((Date.now() - t0) / 1000), phase, ...r }); L(JSON.stringify({ t: out[out.length - 1].t, phase, x: Math.round(r.pose.x), z: Math.round(r.pose.z), fps: r.fps, avg: r.avg, p95: r.p95, calls: r.calls, longN: r.longN, gaps: r.gaps, fs: r.fs, mem: r.mem })); }
fs.writeFileSync(O + TAG + '.json', JSON.stringify(out)); await b.close(); L('DONE');
