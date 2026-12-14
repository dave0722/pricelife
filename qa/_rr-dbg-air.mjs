import { chromium } from 'playwright';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); }); await p.waitForTimeout(5000);
console.log(JSON.stringify(await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; for (let i = 0; i < 60; i++) S.qa.step(1, 1 / 30);
  S.airTX = S.airTY = S.yA = S.x = 0; S.invuln = 0; S.R.powers = {}; const h0 = S.R.hits; S.qaSpawn('obstacle', { ahead: 300, lane: 0, ob: 'air', band: 0 }); const L = S.items[S.items.length - 1]; const info = { Ly: L.y, h0: L.h0, h1: L.h1, Lx: L.x, hw: L.hw, ob: L.ob };
  const tr = []; for (let i = 0; i < 60; i++) { S.qa.step(1, 1 / 30); if (i % 6 === 0) tr.push([+(L.d - S.D).toFixed(1), +S.x.toFixed(2), +S.yA.toFixed(2), L.alive, +S.invuln.toFixed(2)]); }
  return { info, hits: S.R.hits - h0, tr, v: S.v, inv: S.invuln, state: S.R.state }; })));
await b.close();
