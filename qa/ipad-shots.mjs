// iPad / phone layout stills (E2E build, offline: every non-127.0.0.1 request aborted, SW blocked, nothing touches live Supabase).
//   VP=820x1180 SCREENS=home,round,ladder,... BASE=http://127.0.0.1:8099 OUT=/workspace/rr-work/ipad node qa/ipad-shots.mjs
import { chromium } from 'playwright';
import fs from 'node:fs';
const OUT = process.env.OUT || '/workspace/rr-work/ipad'; const BASE = process.env.BASE || 'http://127.0.0.1:8099'; const TAG = process.env.TAG || '';
const [W, H] = (process.env.VP || '820x1180').split('x').map(Number);
const SCREENS = (process.env.SCREENS || 'home,round,ladder').split(',');
fs.mkdirSync(OUT, { recursive: true });
const START = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = Date.UTC(+START.slice(0, 4), +START.slice(5, 7) - 1, +START.slice(8, 10), 17);
const save = { version: 2, createdAt: T0 - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune: 900000, highestTierSeen: 4, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true },
  road: { cash: 12000, garage: { moped: { engine: 3 } }, runs: 4, bestKm: 2, rarity: {}, ride: 'moped', lastRide: 'moped', maxRide: 'moped' } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: W < 500 ? 2 : 1, serviceWorkers: 'block', hasTouch: true });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([js, now]) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); sessionStorage.setItem('seeded', '1'); } }, [JSON.stringify(save), T0]);
if (process.env.PUSH) await ctx.addInitScript((m) => localStorage.setItem('pricelife.e2e.pushShot', m), process.env.PUSH);
const p = await ctx.newPage();
p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const shot = async (n) => { await sleep(700); await p.screenshot({ path: `${OUT}/${n}${TAG}-${W}x${H}.png`, timeout: 120000 }); console.log('shot', n); };
const overflow = async (label) => console.log('overflow', label, JSON.stringify(await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight }))));
await p.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(900);
if (SCREENS.includes('title')) await shot('00-title');
if (SCREENS.includes('push')) { await shot('11-push-' + process.env.PUSH); await ctx.close(); await b.close(); process.exit(0); }
await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="map-footer"], [data-testid="btn-road"]', { timeout: 60000 }); await sleep(900);
if (process.env.FS) console.log('FS', JSON.stringify(await p.evaluate(() => [...document.querySelectorAll('div')].filter((d) => d.textContent === 'ROAD TO RICHES' && d.children.length === 0).map((d) => { const c = getComputedStyle(d); return [c.fontSize, c.fontFamily, c.letterSpacing]; }))));
if (SCREENS.includes('home')) { await shot('01-home'); await overflow('home'); }
const step = async (id) => { const l = p.locator(`[data-testid="${id}"]`).first(); await l.click({ force: true, timeout: 5000 }); };
if (SCREENS.includes('tabs')) {
  for (const [id, n] of [['nav-leaderboard', '08-leaderboard'], ['nav-challenges', '09-challenges'], ['nav-settings', '10-settings']]) { await step(id); await sleep(1200); await shot(n); await overflow(n); }
  await step('nav-home'); await sleep(600);
}
if (SCREENS.includes('minigames-only')) { await step('nav-minigames'); await sleep(900); await shot('07-minigames'); await overflow('minigames'); }
if (SCREENS.includes('ladder')) {
  await step('nav-minigames'); await sleep(800); if (SCREENS.includes('minigames')) await shot('07-minigames'); await step('btn-ladder'); await p.waitForSelector('[data-testid="screen-ladder"]');
  await p.waitForFunction(() => typeof globalThis.__pricelifeLadder === 'function'); await sleep(500);
  if (SCREENS.includes('ladder-play')) await shot('04-ladder-play');
  const drag = async (from, to) => { const a = await p.locator(`[data-testid="${from}"]`).first().boundingBox(); const t = await p.locator(`[data-testid="${to}"]`).first().boundingBox(); const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = t.x + t.width / 2, by = t.y + t.height * 0.75; await p.mouse.move(ax, ay); await p.mouse.down(); for (let k = 1; k <= 10; k++) { await p.mouse.move(ax + (bx - ax) * k / 10, ay + (by - ay) * k / 10); await sleep(16); } await p.mouse.up(); await sleep(150); };
  const s0 = await p.evaluate(() => globalThis.__pricelifeLadder()); const A = s0.ids;
  for (let i = 0; i < 6; i++) { const s = await p.evaluate(() => globalThis.__pricelifeLadder()); if (s.slots[i] === A[i]) continue; await drag(s.tray.includes(A[i]) ? `ladder-tray-${A[i]}` : `ladder-on-${s.slots.indexOf(A[i])}`, `ladder-step-${i}`); }
  await sleep(300); if (SCREENS.includes('ladder-play')) await shot('05-ladder-placed');
  await step('ladder-submit');
  await p.waitForSelector('[data-testid="screen-summary"]', { timeout: 40000 }); await sleep(2500);
  await shot('03-ladder-result'); await overflow('ladder-result');
  await step('btn-summary-continue'); await sleep(900);
}
if (SCREENS.includes('round')) {
  await p.waitForSelector('[data-testid="btn-road"]', { timeout: 30000 }); await step('btn-road');
  await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 120000 }); await sleep(800);
  await sleep(Number(process.env.WAIT||0)); if (SCREENS.includes('garage')) await shot('06-road-menu');
  if (SCREENS.includes('garage')) { await step('road-btn-garage'); await sleep(1200); await shot('06b-garage'); await step('garage-back'); await sleep(600); }
  await step('road-play'); await p.waitForSelector('[data-testid="road-submit"]', { timeout: 120000 }); await sleep(1500);
  await shot('02-round'); await overflow('round');
}
await ctx.close(); await b.close(); console.log('wrote', OUT);
