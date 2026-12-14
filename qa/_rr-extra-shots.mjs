import { chromium } from 'playwright';
// heli among drones at varied heights + mid ride-switch frames (412x915)
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/flight/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2500);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
// mid ride-switch: foot -> car, frames every ~120 ms of real time while the camera eases and the car pops in
await ev(() => window.__rrRunner().qa.setRide('sports')); const t0 = Date.now(); const sw = [];
for (let i = 0; i < 14; i++) { await p.screenshot({ path: DIR + 'switch-' + String(i).padStart(2, '0') + '.png' }); sw.push(Date.now() - t0); }
await p.waitForTimeout(3000);
await ev(() => window.__rrRunner().qa.setRide('heli')); await p.waitForTimeout(5000);
const out = await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; S.invuln = 1e9; S.airTX = S.x = 0; S.airTY = S.yA = 11;
  const cells = [[-1, 0], [0, 1], [1, 3], [-1, 4], [1, 0], [0, 3], [-1, 2]]; const k = [-3, 4, 11, 18, 25]; cells.forEach(([l, a], i) => S.qaSpawn('obstacle', { ahead: S.v * (0.42 + i * 0.05), lane: l, ob: 'air', band: a - 2 }));
  S.items.filter((l) => l.alive && l.ob === 'air').forEach((l, i) => { l.y = k[cells[i][1]]; l.h0 = l.y - 1.2; l.h1 = l.y + 0.85; l.obj.position.y = l.y; });
  for (let i = 0; i < 6; i++) S.qa.step(1, 1 / 30); return S.items.filter((l) => l.alive && l.ob === 'air').map((l) => [l.lane, +l.y.toFixed(0), +(l.d - S.D).toFixed(0)]); });
await p.waitForTimeout(700); await p.screenshot({ path: DIR + 'heli-drones-varied-heights.png' });
console.log(JSON.stringify({ sw, drones: out })); await b.close();
