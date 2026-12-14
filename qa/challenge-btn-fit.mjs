// "Challenge a friend" button must sit on one line, no mid-word break, in every locale at 360 and 390 px.
// Plays Higher or Lower to game over per locale/width (127.0.0.1 only) and measures the label. Shot: btn-fit-<loc>-<w>.png (en/de only).
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8151'; const OUT = process.env.OUT || '/workspace/share-shots'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch();
const save = JSON.stringify({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'QA', onboarded: true }, fortune: 40000000, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: 'suv', lastRide: 'suv', maxRide: 'suv' } });
for (const loc of ['en-US', 'es-ES', 'pt-BR', 'fr-FR', 'de-DE', 'hi-IN']) for (const w of [360, 390]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 800 }, locale: loc, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, save);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(300); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="nav-minigames"]', { timeout: 60000 }); await p.click('[data-testid="nav-minigames"]');
  await p.click('[data-testid="nav-hol"]'); await p.waitForSelector('[data-testid="hol-up"]', { timeout: 30000 }); await sleep(500);
  let n = 0; while (!(await p.$('[data-testid="hol-over"]')) && n < 60) { const bt = await p.$('[data-testid="hol-up"]:not([aria-disabled="true"])'); if (bt) { await bt.click().catch(() => {}); n++; await sleep(1600); } else await sleep(300); }
  await p.waitForSelector('[data-testid="hol-share"]', { timeout: 20000 }); await sleep(800);
  const m = await p.evaluate(() => { const btn = document.querySelector('[data-testid="hol-share"]'); const r = btn.getBoundingClientRect(); const texts = [...btn.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && d.textContent.trim()); const t = texts[texts.length - 1];
    const home = document.querySelector('[data-testid="hol-home"], [data-testid="btn-home"]'); const hr = home?.getBoundingClientRect();
    return { label: t?.textContent, fs: t && getComputedStyle(t).fontSize, lh: t && parseFloat(getComputedStyle(t).lineHeight), th: t?.getBoundingClientRect().height, clipped: t ? t.scrollWidth > t.clientWidth + 1 : null, btnW: Math.round(r.width), homeBelow: hr ? hr.top >= r.bottom - 1 : null }; });
  const ok = m.label && !m.clipped && m.th < 2 * parseFloat(m.fs) * 1.1;
  console.log(loc, w, ok ? 'OK ' : 'BAD', JSON.stringify(m));
  if (w === 360 && (loc === 'en-US' || loc === 'de-DE')) await (await p.$('[data-testid="hol-share"]')).evaluate((e) => e.scrollIntoView({ block: 'center' })).then(() => p.screenshot({ path: `${OUT}/btn-fit-${loc}-${w}.png` }));
  await ctx.close();
}
await b.close();
