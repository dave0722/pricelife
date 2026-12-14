import { chromium } from 'playwright';
const K = +(process.env.K || 5); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/flight/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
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
const run = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); const n = Math.round(secs / dt); for (let i = 0; i < n; i++) { try { S.qa.step(1, dt); } catch (e) { throw new Error('STEP ' + String(e.stack).slice(0, 700)); } } return { D: S.D - S.D0, hits: S.R.hits, y: S.y, lives: S.R.lives }; }, [secs, dt]);
const until = (gap, dt, kinds = ['obstacle', 'qmark', 'ride']) => ev(([gap, dt, kinds]) => { const S = window.__rrRunner(); for (let i = 0; i < 2000; i++) { const L = S.items.find((l) => l.alive && kinds.includes(l.kind)); if (!L || L.d - S.D <= gap) return L ? +(L.d - S.D).toFixed(2) : null; S.qa.step(1, dt); } return 'timeout'; }, [gap, dt, kinds]);

await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); }); await p.waitForTimeout(3500);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.invuln = 999; });
const out = {};
for (const kind of ['boom', 'deck', 'lines', 'tower', 'gate']) {
  out[kind] = await ev((k) => { const S = window.__rrRunner(); S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); return S.qa.spawnAir(k, S.v * 0.55).parts; }, kind);
  await run(0.4, 1 / 30); await ev(() => window.__rrRunner().qa.manual(false)); await p.waitForTimeout(200); await ev(() => window.__rrRunner().qa.manual(true)); await p.waitForTimeout(900);
  await p.screenshot({ path: DIR + 'air-' + kind + '.png' }); }
console.log(JSON.stringify(out)); await b.close();
