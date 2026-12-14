// Road to Riches per-ride frame-time audit (perfmon.ts via ?perf=1 on a preview+e2e build, 127.0.0.1 only; Supabase aborted).
// For each ride: switch to it (switch hitch window), start a synthetic coin drive at the ride's real drive speed with
// fast side-to-side steering, then record DUR ms. Prints one JSON line per ride. Headless = SwiftShader software GL:
// compare runs relatively (sim ms, allocations, programs, long frames), not absolute fps.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8151';
const TIER = process.env.TIER || 'low';
const DUR = Number(process.env.DUR || 4000);
const RIDES = (process.env.RIDES || 'walk,kick,skate,longboard,bike,roadbike,moped,sportbike,suv,muscle,egt,sports,limo,gwagon,heli,propplane,fighter,jet,spaceplane,rocket').split(',');
const W = Number(process.env.VW || 412), H = Number(process.env.VH || 915), DSF = Number(process.env.DSF || 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DSF, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${RIDES[0]}&perf=1&roadtier=${TIER}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
await p.waitForFunction(() => window.__roadPerf && window.__roadDebug?.scene?.(), null, { timeout: 60000 });
await p.evaluate(() => window.__roadDebug.setPhase('menu')); await sleep(1500);
// NORENDER=1: draw calls become no-ops so the CPU side (sim, IK, world streaming, GC, React) is measured at the real
// frame rate instead of SwiftShader's ~1 fps; GPU load is reported separately as triangles / draw calls per ride
if (process.env.NORENDER === '1') await p.evaluate(() => { const R = window.__roadPerf.renderer; R.render = function () {}; });
await p.evaluate(() => { window.__longTasks = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__longTasks.push(Math.round(e.duration)); }).observe({ type: 'longtask', buffered: false }); } catch {} });
const out = [];
for (const r of RIDES) {
  const sw = await p.evaluate(async (r) => {
    const D = window.__roadDebug, s = D.scene(), P = window.__roadPerf; P.reset(); const p0 = P.info().programs; const t0 = performance.now();
    await s.setVehicle(r, {}); const ms = performance.now() - t0; return { loadMs: Math.round(ms), p0 };
  }, r);
  await sleep(1200);
  const swS = await p.evaluate(() => ({ s: window.__roadPerf.summary(), info: window.__roadPerf.info(), model: window.__roadPerf.model() }));
  await p.evaluate((r) => {
    const D = window.__roadDebug, s = D.scene(), n = D.rideNums(r);
    s.setView('chase'); s.setPower(0); s.setSpeedNow(n.drive); s.setRush(n.rush);
    s.startCoinPhase({ spacing: n.spacing, value: 1, speedMps: n.approach, onCollect() {}, onEnd() {} });
    clearInterval(window.__perfSteer); const t0 = performance.now(); window.__perfSteer = setInterval(() => s.setSteer(Math.sin((performance.now() - t0) / 1000 * 4.2)), 50);
  }, r);
  await sleep(600); await p.evaluate(() => { window.__roadPerf.reset(); window.__longTasks = []; }); await sleep(DUR);
  const res = await p.evaluate(() => ({ s: window.__roadPerf.summary(), longs: window.__roadPerf.longFrames().slice(0, 6), info: window.__roadPerf.info(), coins: window.__roadDebug.coins(), lt: window.__longTasks.slice() }));
  await p.evaluate(() => { clearInterval(window.__perfSteer); window.__roadDebug.scene().stopCoinPhase(); window.__roadDebug.scene().setSpeedNow(0); });
  const f = (x) => +(+x).toFixed(1);
  const row = { ride: r, switch: { loadMs: sw.loadMs, newPrograms: swS.info.programs - sw.p0, maxMs: f(swS.s.max) }, model: swS.model,
    drive: { frames: res.s.frames, p50: f(res.s.p50), p95: f(res.s.p95), p99: f(res.s.p99), max: f(res.s.max), long50: res.s.long50, simAvg: +res.s.simAvg.toFixed(2), simP99: f(res.s.simP99), renAvg: f(res.s.renAvg), allocKB: +res.s.allocKBPerFrame.toFixed(1), gcs: res.s.gcs, progMid: res.s.programsMidDrive, calls: res.info.calls, tris: res.info.tris, geos: res.info.geometries, texs: res.info.textures, programs: res.info.programs, collected: res.coins?.collected, longTasks: res.lt.length, longTaskMax: Math.max(0, ...res.lt) },
    longs: res.longs };
  out.push(row); console.log(JSON.stringify(row));
}
await b.close();
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(out, null, 1));
