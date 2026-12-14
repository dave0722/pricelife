import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE', m.text().slice(0, 200)); });
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(6000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; S.invuln = 0; });
const st = () => ev(() => { const S = window.__rrRunner(); return { D: +(S.D - S.D0).toFixed(1), fr: S.frames.length, v: +S.v.toFixed(2), lives: S.R.lives, hits: S.R.hits, st: S.R.state, ride: S.ride, view: S.qa.probe()?.view }; });
for (let k = 0; k < 4; k++) {
  await ev(() => { const S = window.__rrRunner(); S.R.lives = 3; S.invuln = 0; S.lane = 0; S.qaSpawn('obstacle', { ahead: 40, lane: 0, ob: 'car' }); });
  for (let j = 0; j < 6; j++) { await ev(() => window.__rrRunner().qa.step(10, 0.1)); console.log(k, j, JSON.stringify(await st())); }
}
await b.close();
