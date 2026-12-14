import { chromium } from 'playwright';
// t1088u: 3-lane portrait shots (412x915) on foot and in the car with natural (denser) spawning, plus a row census
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/lanes3/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2500);
const census = (secs) => ev((secs) => { const S = window.__rrRunner(); S.qa.manual(true); S.R.nextQAt = 1e9; S.invuln = 1e9; S.nextRide = 1e12; S.rideLeft = Math.min(S.rideLeft, 30); const rows = new Map(); for (let i = 0; i < secs * 30; i++) { S.qa.step(1, 1 / 30); S.invuln = 1e9; S.R.lives = 3; for (const L of S.items) if (L.alive && L.kind === 'obstacle') { const k = Math.round(L.d); if (!rows.has(k)) rows.set(k, { d: L.d, lanes: new Set(), ob: L.ob, v: S.v }); rows.get(k).lanes.add(L.lane); } } S.invuln = 0;
  const rs = [...rows.values()].sort((a, b) => a.d - b.d); const gaps = rs.slice(1).map((r, i) => (r.d - rs[i].d) / r.v); const blk = rs.filter((r) => r.ob === 'block' || r.ob === 'car'); return { lanes: S.qa.lanes(), rows: rs.length, two: blk.filter((r) => r.lanes.size === 2).length, one: blk.filter((r) => r.lanes.size === 1).length, full: blk.filter((r) => r.lanes.size >= 3).length, medGapS: +gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]?.toFixed(2), minGapS: +Math.min(...gaps).toFixed(2), v: +S.v.toFixed(1) }; }, secs);
const nearRow = (m) => ev((m) => { const S = window.__rrRunner(); S.qa.manual(true); S.invuln = 1e9; for (let i = 0; i < 4000; i++) { const L = S.items.filter((l) => l.alive && l.kind === 'obstacle' && l.d - S.D > m * 0.6).sort((a, b) => a.d - b.d)[0]; if (L && L.d - S.D < m) break; S.qa.step(1, 1 / 60); S.R.lives = 3; } S.invuln = 0; S.qa.step(1, 1 / 60); }, m);
const out = {};
out.foot = await census(60); await nearRow(45); await p.waitForTimeout(800); await p.screenshot({ path: DIR + 'foot-412x915.png' });
await ev(() => { const S = window.__rrRunner(); S.qa.setRide('sports'); }); await p.waitForTimeout(5000);
out.car = await census(40); await ev(() => { const S = window.__rrRunner(); S.qa.manual(false); if (S.ride !== 'sports') S.qa.setRide('sports'); }); await p.waitForTimeout(4500); await ev(() => { const S = window.__rrRunner(); S.rideLeft = 25; S.nextRide = 1e12; }); await nearRow(120); await p.waitForTimeout(800); await p.screenshot({ path: DIR + 'car-412x915.png' });
console.log(JSON.stringify(out)); await b.close();
