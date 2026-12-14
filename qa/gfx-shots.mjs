// Local stills of the upgraded Road to Riches scene (dist-e2e, every non-127.0.0.1 request aborted, SW blocked).
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/rr-work/gfx/shots'; const BASE = process.env.BASE || 'http://127.0.0.1:8097';
fs.mkdirSync(OUT, { recursive: true });
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: +(process.env.FORTUNE || 900000), highestTierSeen: 4, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true },
  road: { cash: 12000, garage: { [process.env.RIDE || 'moped']: { engine: 3 } }, runs: 4, bestKm: 2, rarity: {}, ride: process.env.RIDE || 'moped', lastRide: process.env.RIDE || 'moped', maxRide: process.env.RIDE || 'moped' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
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
await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 120000 }); console.log('probe', await p.evaluate(() => [typeof window.__roadDebug.scene(), typeof window.__roadDebug, Object.keys(globalThis).filter((k) => k.startsWith('__road')).join(',')]));
await sleep(800);
await p.click('[data-testid="road-play"]');
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 });
let STEER_V = 0;
const step = async (n) => { for (let i = 0; i < n; i++) { await p.evaluate((sv) => { const s = window.__roadDebug.scene(); s.setView('chase'); s.setSpeed(18); s.setSteer(sv); globalThis.__roadSteps = 1; }, STEER_V); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 30000 }); } };
await p.evaluate(async (zone) => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 20; const s = window.__roadDebug.scene(); if (zone) await s.setZone(zone, true); s.setView('chase'); s.setSpeed(18); s.startCoinPhase({ spacing: 7, value: 1, speedMps: 18 }); }, process.env.ZONE || '');
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
await step(+process.env.STEPS || 24); console.log('cp0', JSON.stringify(await p.evaluate(() => window.__roadDebug.scene().coinPhase())));
STEER_V = process.env.STEER != null ? +process.env.STEER : -0.7; await step(+process.env.STEER_STEPS || 6);
if (process.env.COLLECT) { let got = 0; for (let i = 0; i < 70 && !got; i++) { await step(1); const cp = await p.evaluate(() => window.__roadDebug.scene().coinPhase()); got = cp.collected; if (i % 5 === 0) console.log('cp', JSON.stringify(cp)); } console.log('collected after stepping', got); await step(3); await p.screenshot({ path: `${OUT}/03-collect.png`, timeout: 240000 }); }
console.log('coins', JSON.stringify(await p.evaluate(() => window.__roadDebug.scene().coinPhase())), 'stats', JSON.stringify(await p.evaluate(() => window.__roadStats())));
await p.screenshot({ path: `${OUT}/01-coins.png`, timeout: 240000 });
await p.evaluate(() => { window.__roadDebug.scene().setFxQuality(1); window.__roadDebug.scene().setBoost(1); window.__roadDebug.scene().setRush(2.5); }); await step(10);
await p.screenshot({ path: `${OUT}/02-boost.png`, timeout: 240000 });
await ctx.close(); await b.close(); console.log('wrote', OUT);
