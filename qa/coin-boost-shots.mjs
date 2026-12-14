// Coin-boost / garage / idle QA shots at a 412x915 phone. Needs a preview+e2e build served on BASE (127.0.0.1 only: every other request is aborted, so nothing reaches Supabase).
// Run: EXPO_PUBLIC_E2E=1 EXPO_PUBLIC_PREVIEW=1 npx expo export -p web --output-dir dist-e2e; node qa/serve.mjs dist-e2e 8143 &; MODE=idle RIDE=heli node qa/coin-boost-shots.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8143';
const OUT = process.env.OUT || '/workspace/coin-boost-shots';
const MODE = process.env.MODE || 'idle'; // idle | garage | drive
const RIDES = (process.env.RIDE || 'heli').split(',');
const F = {"walk":1500,"kick":2000,"skate":5000,"longboard":50000,"bike":600000,"roadbike":2000000,"moped":5000000,"sportbike":15000000,"suv":40000000,"muscle":100000000,"egt":300000000,"sports":1000000000,"limo":2500000000,"gwagon":7500000000,"heli":20000000000,"propplane":50000000000,"fighter":150000000000,"jet":400000000000,"spaceplane":1000000000000,"rocket":3000000000000};
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of RIDES) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'QA', onboarded: true }, fortune: F[ride] || 1500, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } };
  const ctx = await b.newContext({ viewport: { width: 412, height: Number(process.env.H || 915) }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(`${BASE}/${process.env.QS || ''}`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(2500);
  if (MODE === 'idle') await p.screenshot({ path: `${OUT}/idle-${ride}.png`, timeout: 240000 });
  if (MODE === 'resume') { await p.click('[data-testid="road-play"]'); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 60000 }); await p.evaluate(() => { window.__roadDebug?.setPhase?.('menu'); window.__roadDebug?.setPaused?.(null); }); await sleep(3500); await p.screenshot({ path: `${OUT}/resume-${ride}.png`, timeout: 240000 }); }
  if (MODE === 'garage') { await p.click('[data-testid="road-btn-garage"]'); await sleep(3500); await p.screenshot({ path: `${OUT}/garage-${ride}.png`, timeout: 240000 }); }
  console.log(ride, MODE, 'ok');
  await ctx.close();
}
await b.close();
