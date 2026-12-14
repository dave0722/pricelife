// Garage preview shots (David 9:41 PM): the ride on show, character + ride hovering, facing the viewer.
// Run: npm run build:e2e, serve dist-e2e on :8097 (qa/serve.mjs), then node qa/garage-shots.mjs. Non-127.0.0.1 requests are aborted.
import { chromium } from 'playwright';
const OUT = process.env.OUT || '/workspace/rr-work/app10';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const RIDES = (process.env.J || 'walk:1500,longboard:60000,suv:70000000,heli:30000000000').split(',').map((x) => x.split(':'));
for (const [ride, f] of RIDES) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: Number(f), highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(process.env.BASE || 'http://127.0.0.1:8097/'); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(1000);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(1500);
  await p.click('[data-testid="road-btn-garage"]'); await sleep(Number(process.env.WAIT || 3500));
  const n = RIDES.findIndex((x) => x[0] === ride);
  for (const k of (process.env.FRAMES || 'a').split('')) { await p.screenshot({ path: process.env.NAME ? `${OUT}/${process.env.NAME}` : `${OUT}/g${n}-${ride}${k === 'a' ? '' : '-' + k}.png`, timeout: 240000 }); await sleep(700); }
  console.log(ride, JSON.stringify(await p.evaluate(() => window.__roadRig?.limbs)));
  await ctx.close();
}
await b.close();
