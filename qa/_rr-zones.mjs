import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/polish/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
const run = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); for (let i = 0; i < Math.round(secs / dt); i++) S.qa.step(1, dt); }, [secs, dt]);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextRide = 1e12; S.R.nextQAt = 1e9; S.invuln = 1e9; });
// car lane-change diagnostic
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(5000); await run(1, 1 / 30);
const diag = await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = 1e12; S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; S.R.powers = {}; S.lane = 0; for (let i = 0; i < 30; i++) S.qa.step(1, 1 / 30);
  const h0 = S.R.hits; S.hitLog = []; S.qaSpawn('obstacle', { ob: 'block', ahead: 30, lane: 0 }); const log = [];
  for (let i = 0; i < 200; i++) { const L = S.items.find((l) => l.alive && l.kind === 'obstacle'); const g = L ? L.d - S.D : null; if (g != null && g < 8.7 && S.lane === 0) S.input.laneTo(1); S.qa.step(1, 1 / 30); if (i % 3 === 0 && g != null && g < 10) log.push([+g.toFixed(2), +S.x.toFixed(2)]); if (!L) break; }
  return { hit: S.R.hits > h0, hitLog: S.hitLog, log: log.slice(0, 14), v: S.v }; });
console.log(JSON.stringify(diag));
await ev(() => window.__rrRunner().qa.setRide('walk')); await p.waitForTimeout(4000);
await ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.R.lives = 3; S.R.state = 'run'; S.nextOb = S.D + 40; S.nextCoin = S.D + 20; S.nextPow = S.D + 60; });
const zs = []; for (let z = 0; z < 10; z++) { await ev((z) => { const S = window.__rrRunner(); S.R.active = z * 120 + 5; /* t1098u: districts by active play time */ }, z); await run(2.5, 1 / 30); await p.waitForTimeout(3000); zs.push(await ev(() => window.__rrRunner().zone)); await p.screenshot({ path: DIR + 'after-zone-' + String(z).padStart(2, '0') + '.png' }); }
console.log(JSON.stringify(zs)); await b.close();