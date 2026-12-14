import { chromium } from 'playwright';
const K = +(process.env.K || 5); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/s9lanes/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((k) => { window.__runLog = []; window.K = k; }, K);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const shot = (n) => p.screenshot({ path: DIR + 'after-' + n + '.png' });
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; });
// run the fixed clock until cond (page-side), max seconds
const run = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); const n = Math.round(secs / dt); for (let i = 0; i < n; i++) S.qa.step(1, dt); return { D: S.D - S.D0, hits: S.R.hits, y: S.y, lives: S.R.lives }; }, [secs, dt]);
const until = (gap, dt, kinds = ['obstacle', 'qmark', 'ride']) => ev(([gap, dt, kinds]) => { const S = window.__rrRunner(); for (let i = 0; i < 2000; i++) { const L = S.items.find((l) => l.alive && kinds.includes(l.kind)); if (!L || L.d - S.D <= gap) return L ? +(L.d - S.D).toFixed(2) : null; S.qa.step(1, dt); } return 'timeout'; }, [gap, dt, kinds]);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.R.lives = 3; });
const out = {};
for (const ride of ['walk', 'sports', 'heli']) {
  if (ride !== 'walk') { await ev((r) => window.__rrRunner().qa.setRide(r), ride); await p.waitForTimeout(3000); await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; }); }
  for (const L of ['min', 0, 'max']) {
    await ev(([L]) => { const S = window.__rrRunner(); const q = S.qa.lanes(); const l = L === 'min' ? -q.half : L === 'max' ? q.half : 0; S.lane = l; S.x = l * q.w; S.invuln = 99; S.items.forEach((it) => { if (it.alive && it.kind !== 'coin') { it.alive = false; it.obj.parent?.remove(it.obj); } });
      const air = S.ride === 'heli'; for (let k = -q.half; k <= q.half; k++) { S.qaSpawn('coin', { ahead: S.v * 1.2, lane: k, band: 0 }); } S.qaSpawn('obstacle', { ahead: S.v * 1.6, lane: -q.half, ob: air ? 'air' : 'block', band: 0 }); S.qaSpawn('obstacle', { ahead: S.v * 1.6, lane: q.half, ob: air ? 'air' : 'block', band: 0 }); }, [L]);
    await run(1.2, 1 / 30); await ev(() => window.__rrRunner().qa.manual(false)); await p.waitForTimeout(150); await ev(() => window.__rrRunner().qa.manual(true)); await p.waitForTimeout(900);
    await p.screenshot({ path: DIR + ride + '-lane-' + L + '.png' }); }
}
console.log(JSON.stringify(out)); await b.close();
