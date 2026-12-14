// Board stance check (David, Nov 25 10:33 PM): soles flush on the deck, both feet inside the deck. Close-ups front / side /
// three-quarter in the garage, plus the numeric sole check (scene.soleCheck) in the garage and while riding.
// Run: npm run build:e2e, serve dist-e2e on :8097, then node qa/board-shots.mjs. Every non-127.0.0.1 request is aborted.
import { chromium } from 'playwright';
const OUT = process.env.OUT || '/workspace/rr-work/app11';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
for (const [ride, f] of (process.env.J || 'skate:20000,longboard:60000').split(',').map((x) => x.split(':'))) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: Number(f), highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 600 }, deviceScaleFactor: 1.5, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto('http://127.0.0.1:8097/'); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(800);
  await p.click('[data-testid="road-btn-garage"]'); await sleep(2500);
  // riding: the back foot lifts to push, so only sinking / overhang count there
  const check = async (tag) => { const s = await p.evaluate(() => window.__roadSoles?.()); console.log(ride, tag, JSON.stringify(s));
    for (const x of s ?? []) if ((tag === 'riding' ? x.gap < -0.02 : Math.abs(x.gap) > 0.02) || x.out > 0.015) bad++; return s; };
  await check('garage');
  // garage: board yaw -0.35, rider -1.12; views: front = rider chest-on (+1.12), side = deck nose-on / rider profile (+0.35), 3/4 (+0.6)
  const ui = await p.addStyleTag({ content: 'body * { visibility: hidden !important; } canvas { visibility: visible !important; }' });
  for (const [name, yaw, cam] of [['front', 1.12, [0, 0.9, 3.4, 0.3]], ['side', 0.35, [0, 0.9, 3.4, 0.3]], ['34', 0.6, [0.6, 1.3, 3.2, 0.3]]]) {
    await p.evaluate(([y, c]) => { globalThis.__roadYaw = y; globalThis.__roadCam = c; }, [yaw, cam]); await sleep(1800);
    await p.screenshot({ path: `${OUT}/${ride}-feet-${name}.png`, timeout: 240000 });
  }
  await ui.evaluate((n) => n.remove()); await p.evaluate(() => { delete globalThis.__roadYaw; delete globalThis.__roadCam; });
  await p.click('[data-testid="garage-back"], [data-testid="garage-ride-this"]'); await sleep(800);
  await p.click('[data-testid="road-play"]'); await sleep(2500); await check('riding');
  await ctx.close();
}
console.log('SOLE ISSUES', bad);
await b.close();
