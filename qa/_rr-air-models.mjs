import { chromium } from 'playwright';
const DIR = '/workspace/rr-runner/shots/flight/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); }); await p.waitForTimeout(7000);
const shots = [['tower+drones', async () => { await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.invuln = 1e9; S.rideLeft = 1e9; S.airTX = S.x = 0; S.airTY = S.yA = 11; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } });
  S.qa.spawnAir('tower', S.v * 0.62); [[-1, 4, 0.5], [0, 18, 0.58], [1, 11, 0.66], [-1, 25, 0.74], [1, -3, 0.82]].forEach(([l, y, t]) => { S.qaSpawn('obstacle', { ahead: S.v * t, lane: l, ob: 'air', band: 0 }); const L = S.items[S.items.length - 1]; L.y = y; L.h0 = y - 1.2; L.h1 = y + 0.85; L.obj.position.y = y; }); S.qa.step(1, 1 / 60); }); }],
  ['power-lines', async () => { await ev(() => { const S = window.__rrRunner(); S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.airTX = S.x = 0; S.airTY = S.yA = 8; S.qa.spawnAir('lines', S.v * 0.55); S.qa.step(1, 1 / 60); }); }]];
const model = await ev(() => 0);
for (const [n, f] of shots) { await f(); await p.waitForTimeout(900); await p.screenshot({ path: DIR + 'air-models-' + n + '.png' }); }
console.log('ok'); await b.close();
