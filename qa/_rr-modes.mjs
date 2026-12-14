import { chromium } from 'playwright'; import fs from 'fs';
// stage 4: the three movement / obstacle systems in real time (natural spawns on), one shot per mode + a close shot of each obstacle type
const DIR = process.env.DIR || '/workspace/rr-runner/shots/s4/'; fs.mkdirSync(DIR, { recursive: true }); const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(6000);
const out = {};
for (const [m, obs] of [['walk', ['jump', 'slide', 'block']], ['sports', ['car', 'block']], ['heli', ['air', 'air', 'air']]]) {
  if (m !== 'walk') { await ev((m) => window.__rrRunner().qa.setRide(m), m); await p.waitForTimeout(5000); }
  await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.rideLeft = S.ride === 'walk' ? 0 : 1e9; S.R.nextQAt = 1e9; });
  await p.waitForTimeout(7000); await p.screenshot({ path: DIR + 'mode-' + m + '.png' });
  out[m] = await ev(() => { const S = window.__rrRunner(); const ob = S.items.filter((l) => l.alive && l.kind === 'obstacle'); return { v: +S.v.toFixed(1), obs: ob.map((l) => l.ob + '@' + Math.round(l.d - S.D) + 'm/L' + l.lane + (S.ride === 'heli' ? '/b' + l.band : '')) }; });
  await ev(([obs]) => { const S = window.__rrRunner(); S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.nextOb = 1e12; obs.forEach((o, i) => S.qaSpawn('obstacle', { ahead: 22 + i * 9, lane: obs.length === 3 && obs[0] === 'air' ? i - 1 : (i % 3) - 1 === 0 && obs.length > 1 ? 1 : (i % 3) - 1, ob: o, band: 0 })); }, [obs]);
  await p.waitForTimeout(400); await p.screenshot({ path: DIR + 'obstacles-' + m + '.png' });
  await ev(() => { const S = window.__rrRunner(); S.nextOb = S.D + 20; });
}
console.log(JSON.stringify(out), 'errors', errs.length, errs.slice(0, 3));
await b.close();
