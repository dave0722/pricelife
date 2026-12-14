// One frame per streamed zone (and the cost of switching to it) for the current ride. dist-e2e, non-127.0.0.1 aborted, SW blocked.
// RIDE=sports|heli|rocket ... OUT=dir  -> OUT/<ride>-<zone>.png + OUT/<ride>.json (switch ms, step ms, hitch frames)
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/rr-work/gfx/zones'; const BASE = process.env.BASE || 'http://127.0.0.1:8157';
const IDLE = process.env.IDLE === '1'; const VIEW = IDLE ? (process.env.VIEW || 'menu') : 'chase'; const TAG = IDLE ? 'idle-' : '';
const RIDE = process.env.RIDE || 'sports'; const SPEED = +(process.env.SPEED || 49.6); const STEPS = +(process.env.STEPS || 14);
const ZONES = (process.env.ZONES || 'backroads,road-town,suburbs,coast,uptown,road-city,checkpoint,mansion-menu,island,riches').split(',');
fs.mkdirSync(OUT, { recursive: true });
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: +(process.env.FORTUNE || 50000000), highestTierSeen: 4, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true },
  road: { cash: 12000, garage: { [RIDE]: { engine: 0 } }, runs: 4, bestKm: 2, rarity: {}, ride: RIDE, lastRide: RIDE, maxRide: RIDE } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('PAGEERR', e.message));
p.on('console', (m) => { if (m.type() === 'error' || /shader|webgl/i.test(m.text())) console.log('CON', m.text().slice(0, 500)); });
await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(400);
await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"], [data-testid="btn-road"]', { timeout: 60000 }); await sleep(600);
await p.click('[data-testid="btn-road"]');
await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 120000 }); await sleep(800);
await p.click('[data-testid="road-play"]');
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 });
await p.evaluate(async ({ sp, VIEW }) => { globalThis.__roadHold = true; globalThis.__roadSteps = 0; globalThis.__roadStepDt = 1 / 20; const s = window.__roadDebug.scene(); s.setView(VIEW); s.setSpeed(sp); }, { sp: SPEED, VIEW });
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
const step = async (n) => { for (let i = 0; i < n; i++) { await p.evaluate(({ sp, VIEW }) => { const s = window.__roadDebug.scene(); s.setView(VIEW); s.setSpeed(sp); globalThis.__roadSteps = 1; }, { sp: SPEED, VIEW }); await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 60000 }); } };
await step(3);
const rep = {};
for (const z of ZONES) {
  // the real (non-instant) switch: dip, swap, staged chunk lay-out, fade back. Reports the setZone cost and the worst single frame during it.
  const sw = await p.evaluate(async (zone) => { const s = window.__roadDebug.scene(); const t0 = performance.now(); await s.setZone(zone, false); const t1 = performance.now(); let mx = 0; for (let i = 0; i < 26; i++) { const a = performance.now(); s.step(1, 1 / 20); mx = Math.max(mx, performance.now() - a); } return { setZoneMs: +(t1 - t0).toFixed(1), worstFrameMs: +mx.toFixed(1) }; }, z).catch((e) => ({ err: String(e).slice(0, 80) }));
  if (!IDLE) await p.evaluate((sp) => { const s = window.__roadDebug.scene(); s.setSpeed(sp); s.startCoinPhase({ spacing: 21.3, value: 1, speedMps: sp }); }, SPEED);
  const ms = []; for (let i = 0; i < STEPS; i++) { const t0 = Date.now(); await step(1); ms.push(Date.now() - t0); }
  await p.screenshot({ path: `${OUT}/${TAG}${RIDE}-${z}.png`, timeout: 240000 });
  rep[z] = { ...sw, stepMsMax: Math.max(...ms), stepMsMed: ms.slice().sort((a, c) => a - c)[ms.length >> 1] };
  console.log(z, JSON.stringify(rep[z]));
}
fs.writeFileSync(`${OUT}/${TAG}${RIDE}.json`, JSON.stringify(rep, null, 1));
await ctx.close(); await b.close(); console.log('wrote', OUT);
