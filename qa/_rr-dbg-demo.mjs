import { chromium } from 'playwright';
// debug demo points 8 / 9 / 10b on the fixed clock (dt 0.1), no screenshots
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); }); await p.waitForTimeout(5000);
const o = {};
o.coin = await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; S.invuln = 0; S.airTX = S.x = 0; S.airTY = S.yA = 4;
  const c0 = S.R.coinValue, k0 = S.R.coins; S.qaSpawn('coin', { ahead: S.v * 2.4, lane: 1, band: 2 }); const L = S.items[S.items.length - 1]; const info = { x: L.x, y: L.y, h0: L.h0, h1: L.h1, hw: L.hw, d: +(L.d - S.D).toFixed(0) };
  S.input.airAim(L.x, L.y); const tr = []; for (let i = 0; i < 40; i++) { S.qa.step(1, 0.1); if (i % 4 === 0) tr.push([+(L.d - S.D).toFixed(0), +S.x.toFixed(1), +S.yA.toFixed(1), L.alive, L.pop > 0]); }
  return { info, tr, dv: S.R.coinValue - c0, dc: (S.R.coins ?? 0) - (k0 ?? 0), keys: Object.keys(S.R).filter((k) => /coin/i.test(k)) }; });
o.q = await ev(() => { const S = window.__rrRunner(); S.invuln = 0; const l0 = S.R.lives, h0 = S.R.hits; S.qaSpawn('qmark', { ahead: S.v * 2.4, lane: -1, band: 0 }); const L = S.items[S.items.length - 1]; const info = { x: L.x, y: L.y, h0: L.h0, h1: L.h1, d: +(L.d - S.D).toFixed(0) }; S.input.airAim(L.x, L.y);
  const tr = []; for (let i = 0; i < 40; i++) { S.qa.step(1, 0.1); tr.push([i, +(L.d - S.D).toFixed(0), L.alive, !!S.pending, S.R.state, S.R.lives]); if (S.R.state === 'question') break; } return { info, tr: tr.slice(-6), lives: [l0, S.R.lives], hits: S.R.hits - h0, log: (S.hitLog || []).slice(-2) }; });
await p.waitForTimeout(1500); o.qOpen = await has('[data-testid="rr-run-question"]');
console.log(JSON.stringify(o)); await b.close();
