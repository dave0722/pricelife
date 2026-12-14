// Aircraft altitude steadiness at drive speed: the ride's height (m) sampled every frame for SECS, climb input 0 (cruise),
// steer 0, on a neon-city zone (gantries every 150 m) and an open zone. NORENDER-style: draw calls are no-ops.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8151', RIDES = (process.env.RIDES || 'heli').split(','), SECS = Number(process.env.SECS || 8);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${RIDES[0]}&perf=1&roadtier=low`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
await p.waitForFunction(() => window.__roadPerf && window.__roadDebug?.scene?.(), null, { timeout: 60000 });
await p.evaluate(() => { window.__roadDebug.setPhase('menu'); const R = window.__roadPerf.renderer; R.render = function () {}; });
await sleep(1200);
for (const r of RIDES) for (const zone of (process.env.ZONES || 'road-city,coast').split(',')) for (const mul of (process.env.MULS || '1,1.5').split(',').map(Number)) {
  const res = await p.evaluate(async ({ r, zone, mul, SECS }) => {
    const D = window.__roadDebug, s = D.scene(); await s.setVehicle(r, {}); await s.setZone(zone, true);
    const n = D.rideNums(r); s.setView('chase'); s.setPower(0); s.setSpeedNow(n.drive * mul); s.setRush(n.rush); s.setSteer(0); s.setClimb(0);
    s.startCoinPhase({ spacing: n.spacing, value: 1, speedMps: n.approach, onCollect() {}, onEnd() {} });
    await new Promise((k) => setTimeout(k, 2500)); // settle
    const ys = [], ag = []; const t0 = performance.now();
    await new Promise((k) => { const f = () => { const st = s.stats(); ys.push(st.alt); const a = s.agl(); if (a != null) ag.push(a); if (performance.now() - t0 < SECS * 1000) requestAnimationFrame(f); else k(); }; requestAnimationFrame(f); });
    const cs = (D.coins()?.coins || []); const cy = cs.map((c) => c[2]).filter((y) => y != null); let pairMin = 99; for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (Math.abs(cs[i][0] - cs[j][0]) < 0.5) pairMin = Math.min(pairMin, Math.hypot(cs[i][1] - cs[j][1], (cs[i][2] ?? 0) - (cs[j][2] ?? 0))); const coinInfo = { coinY: [...new Set(cy.map((y) => +y.toFixed(1)))], rideY: D.coins()?.rideY, pairMin: +pairMin.toFixed(2), n: cs.length };
    s.stopCoinPhase(); s.setSpeedNow(0);
    const m = ys.reduce((a, b) => a + b, 0) / ys.length, sd = Math.sqrt(ys.reduce((a, b) => a + (b - m) ** 2, 0) / ys.length);
    return { n: ys.length, mean: +m.toFixed(2), sd: +sd.toFixed(3), p2p: +(Math.max(...ys) - Math.min(...ys)).toFixed(2), aglMean: ag.length ? +(ag.reduce((a, b) => a + b, 0) / ag.length).toFixed(2) : null, dimH: +s.stats().dim.h.toFixed(2), ...coinInfo };
  }, { r, zone, mul, SECS });
  console.log(JSON.stringify({ ride: r, zone, speed: mul === 1 ? 'drive' : 'drive x1.5', ...res }));
}
await b.close();
