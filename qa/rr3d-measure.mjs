// RR 3D upgrade: per-frame GPU workload (draw calls + triangles summed over every render call in a frame, incl. post
// passes) during a synthetic drive, per tier and ride, on SwiftShader (127.0.0.1 only; all other requests aborted, so
// no live Supabase). NORENDER=1 also measures the CPU frame (sim + scene update) at the real frame rate.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8371';
const TIERS = (process.env.TIERS || 'low,medium,high').split(',');
const RIDES = (process.env.RIDES || 'suv,skate,heli,jet').split(',');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const rows = [];
for (const tier of TIERS) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: Number(process.env.DSF || 2.625), serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.goto(`${BASE}/?ride=${RIDES[0]}&perf=1&roadtier=${tier}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
  await p.waitForFunction(() => window.__roadPerf && window.__roadDebug?.scene?.(), null, { timeout: 60000 });
  await p.evaluate(() => window.__roadDebug.setPhase('menu')); await sleep(1500);
  // three's info accumulates over a frame's render calls (several passes): a drop in the call count = a new frame
  await p.evaluate(() => { const R = window.__roadPerf.renderer; const orig = R.render.bind(R); const A = window.__acc = { calls: 0, tris: 0, n: 0, lc: 0, lt: 0 };
    R.render = function (s, c) { orig(s, c); const k = R.info.render.calls; if (k < A.lc) { A.calls += A.lc; A.tris += A.lt; A.n++; } A.lc = k; A.lt = R.info.render.triangles; }; });
  for (const ride of RIDES) {
    await p.evaluate(async (r) => { await window.__roadDebug.scene().setVehicle(r, {}); }, ride); await sleep(1500);
    await p.evaluate((r) => { const D = window.__roadDebug, s = D.scene(), n = D.rideNums(r);
      s.setView('chase'); s.setPower(0); s.setSpeedNow(n.drive); s.setRush(n.rush);
      s.startCoinPhase({ spacing: n.spacing, value: 1, speedMps: n.approach, onCollect() {}, onEnd() {} });
      clearInterval(window.__st); const t0 = performance.now(); window.__st = setInterval(() => s.setSteer(Math.sin((performance.now() - t0) / 1000 * 4.2)), 50); }, ride);
    await sleep(3000);
    await p.evaluate(() => { window.__roadPerf.reset(); window.__acc.calls = 0; window.__acc.tris = 0; window.__acc.n = 0; });
    await sleep(Number(process.env.DUR || 6000));
    const r = await p.evaluate(() => { const s = window.__roadPerf.summary(); return { frames: s.frames, calls: window.__acc.calls, tris: window.__acc.tris, n: window.__acc.n, simAvg: s.simAvg, renAvg: s.renAvg, p50: s.p50, info: window.__roadPerf.info?.(), dpr: window.__roadDebug.scene().stats?.().dpr }; });
    await p.evaluate(() => { clearInterval(window.__st); const s = window.__roadDebug.scene(); s.stopCoinPhase(); s.setSpeedNow(0); });
    const f = Math.max(1, r.n);
    const row = { tier, ride, frames: r.frames, callsPerFrame: Math.round(r.calls / f), trisPerFrameK: Math.round(r.tris / f / 1000), simAvgMs: +r.simAvg.toFixed(2), renderCpuMs: +r.renAvg.toFixed(1), dpr: r.dpr, geos: r.info?.geometries, texs: r.info?.textures, programs: r.info?.programs };
    rows.push(row); console.log(JSON.stringify(row));
  }
  if (errs.length) console.log('ERRORS', tier, JSON.stringify(errs.slice(0, 5)));
  await ctx.close();
}
await b.close();
if (process.env.OUT) (await import('node:fs')).writeFileSync(process.env.OUT, JSON.stringify(rows, null, 1));
