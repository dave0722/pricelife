// Share card + Higher or Lower friend challenge, end to end on a local preview build (127.0.0.1 only; every other
// request is aborted, so nothing reaches the live backend). Player A plays a real run and taps "Challenge a friend"
// (headless Chromium has no share sheet -> link copied + card downloaded); player B opens that link, plays the same
// chain, and lands on the head-to-head. Shots: card-hol.png, challenge.png, h2h.png, card-h2h.png.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8151'; const OUT = process.env.OUT || '/workspace/share-shots'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch();
const save = (nick) => JSON.stringify({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: nick, onboarded: true }, fortune: 40000000, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride: 'suv', lastRide: 'suv', maxRide: 'suv' } });
async function player(nick) {
  const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, save(nick));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  return { ctx, p };
}
async function playHol(p, cut = 5000) { // real taps, alternating guesses, until the 3 lives are gone
  let n = 0;
  while (!(await p.$('[data-testid="hol-over"], [data-testid="hol-h2h"]')) && n < 80) {
    // a plain human rule of thumb: the known item looks pricey -> guess lower, cheap -> guess higher
    const known = (await p.textContent('[data-testid="hol-known"]').catch(() => '')) || '';
    const m = known.replace(/,/g, '').match(/\$([\d.]+)\s*([KMB])?/); const v = m ? Number(m[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2]] || 1) : 0;
    const btn = await p.$(`[data-testid="${v > cut ? 'hol-down' : 'hol-up'}"]:not([aria-disabled="true"])`);
    if (btn) { await btn.click().catch(() => {}); n++; if (process.env.DBG) console.log('click', cut, v, known.slice(0, 60)); await sleep(1700); } else await sleep(300);
  }
  await sleep(1200);
}
// A
const A = await player('QA');
await A.p.goto(`${BASE}/`); await A.p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(400); await A.p.click('[data-testid="btn-play"]');
await A.p.waitForSelector('[data-testid="nav-minigames"]', { timeout: 60000 }); await A.p.click('[data-testid="nav-minigames"]');
await A.p.click('[data-testid="nav-hol"]'); await A.p.waitForSelector('[data-testid="hol-up"]', { timeout: 30000 }); await sleep(600);
await playHol(A.p);
const scoreA = await A.p.textContent('[data-testid="hol-final-score"]');
const [dl] = await Promise.all([A.p.waitForEvent('download', { timeout: 15000 }), A.p.click('[data-testid="hol-share"]')]);
await dl.saveAs(`${OUT}/card-hol.png`);
const text = await A.p.evaluate(() => navigator.clipboard.readText());
const link = (text.match(/https?:\/\/\S+/) || [])[0];
console.log('A score', scoreA, '\nshare text:', JSON.stringify(text), '\nlink:', link);
// B opens the link (same path + query on the local server)
const B = await player('Friend');
const u = new URL(link); await B.p.goto(`${BASE}${u.pathname}${u.search}`);
await B.p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); console.log('B lands on Title first:', !!(await B.p.$('[data-testid="btn-play"]')));
await sleep(400); await B.p.click('[data-testid="btn-play"]');
await B.p.waitForSelector('[data-testid="btn-accept-challenge"]', { timeout: 30000 }); await sleep(900);
await B.p.screenshot({ path: `${OUT}/challenge.png` });
await B.p.click('[data-testid="btn-accept-challenge"]'); await B.p.waitForSelector('[data-testid="hol-up"]', { timeout: 30000 }); await sleep(600);
console.log('to beat:', await B.p.textContent('[data-testid="hol-to-beat"]').catch(() => null));
await playHol(B.p, -1); // B: always lower
await B.p.waitForSelector('[data-testid="hol-h2h"]', { timeout: 20000 }); await sleep(900);
await B.p.screenshot({ path: `${OUT}/h2h.png` });
console.log('B h2h:', await B.p.textContent('[data-testid="hol-h2h-outcome"]'), await B.p.textContent('[data-testid="hol-h2h-me"]'), 'vs', await B.p.textContent('[data-testid="hol-h2h-them"]'));
const [dl2] = await Promise.all([B.p.waitForEvent('download', { timeout: 15000 }), B.p.click('[data-testid="hol-h2h-challenge-back"]')]);
await dl2.saveAs(`${OUT}/card-h2h.png`);
console.log('B challenge-back text:', JSON.stringify(await B.p.evaluate(() => navigator.clipboard.readText())));
await b.close();
