// Guest (no profile) Higher or Lower game over at 360x740: MAKE PROFILE above Challenge a friend and HOME, all on screen.
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8151'; const OUT = process.env.OUT || '/workspace/share-shots'; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch();
const save = JSON.stringify({ version: 2, createdAt: Date.now() - 86400000, profile: { characterId: 'char1', nickname: '', onboarded: true }, fortune: 2000, highestTierSeen: 1, rideFloor: 0, rideRev: 3, tierRev: 2, settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true } });
for (const [w, h] of [[360, 740], [360, 640]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, save);
  const p = await ctx.newPage();
  await p.goto(`${BASE}/`); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(300); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="nav-minigames"]', { timeout: 60000 }); await p.click('[data-testid="nav-minigames"]');
  await p.click('[data-testid="nav-hol"]'); await p.waitForSelector('[data-testid="hol-up"]', { timeout: 30000 }); await sleep(500);
  let n = 0; while (!(await p.$('[data-testid="hol-over"]')) && n < 60) { const bt = await p.$('[data-testid="hol-up"]:not([aria-disabled="true"])'); if (bt) { await bt.click().catch(() => {}); n++; await sleep(1600); } else await sleep(300); }
  await p.waitForSelector('[data-testid="hol-share"]', { timeout: 20000 }); await sleep(1200);
  const r = await p.evaluate(() => Object.fromEntries(['btn-save-score', 'hol-share', 'hol-home'].map((id) => { const e = document.querySelector(`[data-testid="${id}"]`); if (!e) return [id, null]; const b = e.getBoundingClientRect(); return [id, { top: Math.round(b.top), bottom: Math.round(b.bottom), text: e.textContent.trim() }]; })));
  const ok = r['btn-save-score'] && r['hol-share'] && r['hol-home'] && r['btn-save-score'].bottom <= r['hol-share'].top && r['hol-share'].bottom <= r['hol-home'].top && r['hol-home'].bottom <= h;
  console.log(w, h, ok ? 'OK' : 'BAD', JSON.stringify(r));
  if (h === 740) await p.screenshot({ path: `${OUT}/guest-gameover-360.png` });
  await ctx.close();
}
await b.close();
