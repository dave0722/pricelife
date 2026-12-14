import { chromium } from 'playwright';
import { mkdirSync } from 'fs';
// t1094u: ride pickup -> ride and ride -> foot blends as 412x915 frame sequences on the fixed clock (1/20 s per frame)
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/ride-blend/'; mkdirSync(DIR, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(4000);
const calm = () => ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const st = () => ev(() => { const S = window.__rrRunner(); return { ride: S.ride, v: +S.v.toFixed(1), y: +(S.ride === 'heli' ? S.yA : S.y).toFixed(2), x: +S.x.toFixed(2), inv: +S.invuln.toFixed(2), hits: S.R.hits }; });
const seq = async (name, n, before) => { const tr = []; for (let i = 0; i < n; i++) { await ev(() => window.__rrRunner().qa.step(1, 1 / 20)); if (i % 2 === 0) { await p.screenshot({ path: DIR + name + '-' + String(i).padStart(2, '0') + '.png' }); } tr.push(await st()); } return tr; };
const out = {};
// foot -> car via a real ride pickup in the runner's lane
await calm(); await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.qaSpawn('ride', { ahead: S.v * 0.6, lane: S.lane, ride: 'sports' }); });
for (let i = 0; i < 40 && (await st()).ride !== 'sports'; i++) await ev(() => window.__rrRunner().qa.step(1, 1 / 20));
await p.waitForTimeout(2500); /* the ride model's async load + shader warm-up happen before the swap starts */ out.carIn = await seq('foot-to-car', 30);
await ev(() => { const S = window.__rrRunner(); S.rideLeft = 0.04; }); await ev(() => window.__rrRunner().qa.step(1, 1 / 20)); await p.waitForTimeout(2500); out.carOut = await seq('car-to-foot', 30);
// foot -> heli (take-off) and heli -> foot (landing + touchdown)
await calm(); await ev(() => { const S = window.__rrRunner(); S.qaSpawn('ride', { ahead: S.v * 0.6, lane: S.lane, ride: 'heli' }); });
for (let i = 0; i < 40 && (await st()).ride !== 'heli'; i++) await ev(() => window.__rrRunner().qa.step(1, 1 / 20));
await p.waitForTimeout(2500); out.heliIn = await seq('foot-to-heli', 36);
await calm(); await ev(() => { const S = window.__rrRunner(); S.rideLeft = 0.04; }); out.heliLand = await seq('heli-landing', 26); await p.waitForTimeout(2500); out.heliOut = await seq('heli-to-foot', 30);
const pick = (t) => t.filter((_, i) => i % 6 === 0).map((s) => [s.ride, s.v, s.y, s.inv]);
console.log(JSON.stringify({ carIn: pick(out.carIn), carOut: pick(out.carOut), heliIn: pick(out.heliIn), heliLand: pick(out.heliLand), heliOut: pick(out.heliOut), hits: out.heliOut.at(-1).hits, errs }));
await b.close();
