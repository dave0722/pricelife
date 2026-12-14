import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(8000);
const clear = () => ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.invuln = 1e9; S.rideLeft = S.ride === 'walk' ? 0 : 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const modes = (process.env.MODES || 'walk,sports,heli').split(',');
for (const m of modes) {
  if (m !== 'walk') { await ev((m) => window.__rrRunner().qa.setRide(m), m); await p.waitForTimeout(6000); }
  await clear();
  for (const lane of [-1, 0, 1]) { await ev((lane) => { window.__rrRunner().lane = lane; }, lane); await p.waitForTimeout(3500); await clear();
    const pr = await ev(() => { const S = window.__rrRunner(); return { x: +S.x.toFixed(2), lane: S.lane, ...S.qa.probe() }; });
    console.log(m, lane, JSON.stringify(pr)); await p.screenshot({ path: DIR + 'after-lane-' + m + '-' + (lane < 0 ? 'L' : lane > 0 ? 'R' : 'C') + '.png' }); }
}
await b.close();