import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; });
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(5000);
const out = await ev(() => { const S = window.__rrRunner(); const res = [];
  for (const dt of [1/30, 1/10]) for (let trial = 0; trial < 6; trial++) {
    // vary the state the car starts in: lane offset, ride time left (expiry mid-case), grip
    S.R.lives = 3; S.R.state = 'run'; S.invuln = 0; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } });
    if (S.ride !== 'sports') S.qa.setRide('sports'); S.rideLeft = trial % 4 === 3 ? 1.2 : 1e9; S.lane = trial % 3 - 1; S.x = S.lane * 2.8; S.R.powers = trial % 4 === 2 ? { grip: 99 } : {};
    for (let i = 0; i < Math.round(0.6 / dt); i++) S.qa.step(1, dt);
    S.lane = 0; for (let i = 0; i < Math.round(0.3 / dt); i++) S.qa.step(1, dt);
    const h0 = S.R.hits, ride0 = S.ride, x0 = S.x; S.hitLog = []; S.qaSpawn('obstacle', { kind: 'obstacle', ob: 'block', ahead: 30, lane: 0 });
    let g = null; for (let i = 0; i < 2000; i++) { const L = S.items.find((l) => l.alive && l.kind === 'obstacle'); if (!L || L.d - S.D <= 9) { g = L ? L.d - S.D : null; break; } S.qa.step(1, dt); }
    S.input.laneTo(1); const log = [];
    for (let i = 0; i < Math.round(2 / dt); i++) { S.qa.step(1, dt); const L = S.items.find((l) => l.kind === 'obstacle' && l.d - S.D < 4 && l.d - S.D > -3); if (L && i % 2 === 0) log.push([+(L.d - S.D).toFixed(1), +S.x.toFixed(2), S.ride]); }
    res.push({ dt: +dt.toFixed(3), trial, ride0, x0: +x0.toFixed(2), g: g == null ? null : +g.toFixed(2), hit: S.R.hits > h0, rideEnd: S.ride, obs: S.items.filter((l) => l.kind === 'obstacle').map((l) => [l.lane, +l.x.toFixed(2), l.alive, +(l.d - S.D).toFixed(1)]), lives: S.R.lives, hitLog: S.hitLog, log: S.R.hits > h0 ? log : undefined });
  } return res; });
for (const r of out) console.log(JSON.stringify(r)); await b.close();