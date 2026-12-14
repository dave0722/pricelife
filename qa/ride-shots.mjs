// Local stills / frames of a Road to Riches drive along the path (dist-e2e, every non-127.0.0.1 request aborted, SW blocked).
// MODE=shots: 06-turn.png (mid-turn) + 07-crest.png (just before a hill crest). MODE=gif: FRAMES frames into OUT/frames.
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/rr-work/gfx/shots'; const BASE = process.env.BASE || 'http://127.0.0.1:8157';
const RIDE = process.env.RIDE || 'sports'; const GIF = process.env.MODE === 'gif';
fs.mkdirSync(OUT, { recursive: true });
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: +(process.env.FORTUNE || 50000000), highestTierSeen: 4, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true },
  road: { cash: 12000, garage: { [RIDE]: { engine: 0 } }, runs: 4, bestKm: 2, rarity: {}, ride: RIDE, lastRide: RIDE, maxRide: RIDE } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: GIF ? 1 : 2, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('PAGEERR', e.message));
p.on('console', (m) => { if (m.type() === 'error' || /shader|webgl/i.test(m.text())) console.log('CON', m.text().slice(0, 800)); });
await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400);
await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"], [data-testid="btn-road"]', { timeout: 60000 }); await sleep(600);
await p.click('[data-testid="btn-road"]');
await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 120000 }); await sleep(800);
await p.click('[data-testid="road-play"]');
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 });
const SPEED = +(process.env.SPEED || 49.6); const DT = GIF ? 0.1 : 1 / 20;
const step = async (n) => { for (let i = 0; i < n; i++) { await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); globalThis.__roadSteps = 1; }, SPEED); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 30000 }); } };
await p.evaluate(async ({ sp, dt }) => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = dt; const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(sp); }, { sp: SPEED, dt: DT });
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
await step(4); // let the path key / L settle at this ride
// find a mid-turn spot and a spot just before a hill crest on this ride's path
const pts = await p.evaluate(() => { const s = window.__roadDebug.scene(); let turn = { u: 0, v: 0 }, crest = null; const L = s.pathAt(0).L;
  for (let u = 0.5; u < 6; u += 0.01) { const a = s.pathAt(u); if (Math.abs(a.turn) > Math.abs(turn.v)) turn = { u, v: a.turn }; const n = s.pathAt(u + 0.01); if (!crest && a.grade > 0 && n.grade <= 0 && u > 1) crest = u; }
  return { turn, crest, L }; });
console.log('path', JSON.stringify(pts));
const coinsAt = async (u) => { await p.evaluate(({ u, sp }) => { const s = window.__roadDebug.scene(); s.setPathU(u); s.startCoinPhase({ spacing: 21.3, value: 1, speedMps: sp }); }, { u, sp: SPEED }); };
if (!GIF) {
  // enter the turn ~1.2 s early so the camera has settled into it, then shoot mid-turn
  await coinsAt(pts.turn.u - (SPEED * 1.2) / pts.L); await step(24);
  console.log('cp', JSON.stringify(await p.evaluate(() => window.__roadDebug.scene().coinPhase())));
  await p.screenshot({ path: `${OUT}/06-turn.png`, timeout: 240000 });
  await coinsAt(pts.crest - (SPEED * 1.45) / pts.L); await step(24);
  console.log('cp', JSON.stringify(await p.evaluate(() => window.__roadDebug.scene().coinPhase())));
  await p.screenshot({ path: `${OUT}/07-crest.png`, timeout: 240000 });
} else {
  const FR = +(process.env.FRAMES || 80); fs.mkdirSync(`${OUT}/frames`, { recursive: true });
  await coinsAt(Math.min(pts.turn.u, pts.crest ?? 9) - 0.45); await step(2);
  for (let i = 0; i < FR; i++) { await step(1); await p.screenshot({ path: `${OUT}/frames/f${String(i).padStart(3, '0')}.png`, timeout: 120000 }); }
  console.log('cp', JSON.stringify(await p.evaluate(() => window.__roadDebug.scene().coinPhase())));
}
await ctx.close(); await b.close(); console.log('wrote', OUT);
