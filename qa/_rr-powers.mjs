import { chromium } from 'playwright'; import fs from 'fs';
// stage 8: 3D power-up models, HUD countdowns + notice, coin formations
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/s8/'; fs.mkdirSync(DIR, { recursive: true });
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(5000);
const clear = () => ev(() => { const S = window.__rrRunner(); S.invuln = 1e9; S.R.nextQAt = 1e9; S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
await clear(); await p.waitForTimeout(300);
await ev(() => { const S = window.__rrRunner(); S.lane = 1; ['magnet', 'shield', 'mult', 'speed', 'second'].forEach((pw, i) => S.qaSpawn('power', { ahead: 11 + i * 5, lane: [-1, 0, -1, 0, -1][i], power: pw })); });
await p.waitForTimeout(250); await p.screenshot({ path: DIR + 'powers-foot.png' });
await ev(() => { const S = window.__rrRunner(); S.lane = 0; }); await p.waitForTimeout(1200); await ev(() => { window.__rrRunner().lane = -1; }); await p.waitForTimeout(2600); await p.screenshot({ path: DIR + 'hud-countdowns.png' });
const hud = await ev(() => Object.keys(window.__rrRunner().R.powers));
await clear(); await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.R.powers = {}; S.nextCoin = S.D; }); await p.waitForTimeout(5600); await p.screenshot({ path: DIR + 'coins-formation-a.png' }); await p.waitForTimeout(3000); await p.screenshot({ path: DIR + 'coins-formation-b.png' });
for (const [m, list] of [['sports', ['grip', 'magnet', 'shield']], ['heli', ['stab', 'mult', 'shield']]]) { await ev((m) => window.__rrRunner().qa.setRide(m), m); await p.waitForTimeout(5500); await clear(); await ev(() => { window.__rrRunner().rideLeft = 1e9; });
  await ev((list) => { const S = window.__rrRunner(); S.lane = 1; list.forEach((pw, i) => S.qaSpawn('power', { ahead: (S.ride === 'heli' ? 30 : 22) + i * 9, lane: i % 2 ? 0 : -1, power: pw, band: 0 })); }, list); await p.waitForTimeout(250); await p.screenshot({ path: DIR + 'powers-' + m + '.png' }); }
console.log(JSON.stringify({ hud, errs }));
await b.close();
