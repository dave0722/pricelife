// "LEAVE THE RUN?" dialog at 412x915 in every language (preview+e2e build on BASE; 127.0.0.1 only). Shots: leave-<lang>.png (full for en, dialog crop for the rest).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8143'; const OUT = process.env.OUT || '/workspace/coin-boost-shots'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const [lang, locale] of [['en', 'en-US'], ['es', 'es-ES'], ['pt', 'pt-BR'], ['fr', 'fr-FR'], ['de', 'de-DE'], ['hi', 'hi-IN']]) {
  const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'QA', onboarded: true }, fortune: 40000000, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
    settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: 'suv', lastRide: 'suv', maxRide: 'suv' } };
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, serviceWorkers: 'block', locale });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(`${BASE}/`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(1500);
  await p.click('[data-testid="road-play"]'); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 60000 });
  await p.evaluate(() => window.__roadDebug.setPaused('confirm')); await p.waitForSelector('[data-testid="road-exit-yes"]'); await sleep(600);
  await p.screenshot({ path: `${OUT}/leave-${lang}.png`, timeout: 240000, ...(lang === 'en' ? {} : { clip: { x: 0, y: 330, width: 412, height: 300 } }) });
  const bb = await p.locator('[data-testid="road-exit-yes"]').boundingBox(); const tb = await p.locator('[data-testid="road-exit-yes"] >> text=/./').first().boundingBox().catch(() => null);
  console.log(lang, 'button', JSON.stringify(bb), 'text', JSON.stringify(tb));
  await ctx.close();
}
await b.close();
