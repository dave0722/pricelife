// Run: npm run build:e2e, serve dist-e2e on :8097 (qa/serve.mjs), then FAST=1 node qa/road-layout.mjs
// Local screenshots of the E2E build (dist-e2e on :8097). Every non-127.0.0.1 request is aborted (Supabase blocked).
import { chromium } from 'playwright';
const OUT = process.env.OUT || '/workspace/rr-work/app11';
const BASE = process.env.BASE || 'http://127.0.0.1:8097/';
const only = process.argv[2] || 'all';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = (fortune, extra = {}) => ({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: 'David', onboarded: true }, fortune, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2, settings: { sound: false, haptics: false, reducedMotion: false, quality: 'auto', theme: 'neon', pushPrompted: true }, ...extra });
async function ctxFor(s, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: Number(process.env.VW || 390), height: Number(process.env.VH || 844) }, deviceScaleFactor: Number(process.env.DSF || 2), serviceWorkers: 'block', ...opts });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(s));
  return ctx;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(ctx) {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  p.on('console', (m) => ['error'].includes(m.type()) && !/Failed to load resource|ERR_FAILED/.test(m.text()) && console.log('CONSOLE', m.text().slice(0, 200)));
  await p.goto(BASE); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(500); await p.click('[data-testid="btn-play"]');
  await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 });
  await sleep(1200); return p;
}
async function toRoad(p) {
  await p.click('[data-testid="btn-road"]');
  await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 });
  await sleep(2500);
}
async function shot(p, name) { // phase timers hold while the slow software-GL screenshot runs (e2e-only hook)
  await p.evaluate(() => { globalThis.__roadHold = true; });
  try { await p.screenshot({ path: `${OUT}/${name}.png`, timeout: 240000 }); } finally { await p.evaluate(() => { globalThis.__roadHold = false; }).catch(() => {}); }
}
async function answer(p, factor) {
  await p.waitForFunction(() => window.__roadDebug?.phase === 'question' && window.__roadDebug.price, null, { timeout: 30000 });
  const price = await p.evaluate(() => window.__roadDebug.price);
  const v = String(Math.max(1, Math.round(price * factor)));
  if (process.env.FAST) await p.evaluate((x) => window.__roadDebug.setTyped(x), v); else for (const ch of v) await p.click(`[data-testid="road-key-${ch}"]`);
  return v;
}
const ZONES = [[1_500, 'backroads-onfoot'], [20_000, 'town-skate'], [800_000, 'suburbs-bike'], [8_500_000, 'coast-moped'], [60_000_000, 'uptown-suv'], [400_000_000, 'downtown-egt'], [3_000_000_000, 'blvd-limo'], [25_000_000_000, 'mansions-heli'], [200_000_000_000, 'island-fighter'], [1_500_000_000_000, 'riches-spaceplane']];
const LONG = ['v3-case-of-bottled-water', 'v3-jar-of-peanut-butter', 'v3-toilet-paper-12-pack', 'v3-prescription-glasses', 'v3-flagship-smartphone', 'v3-external-hard-drive', 'v3-electric-toothbrush', 'v3-graphing-calculator', 'v3-bluetooth-speaker', 'v3-queen-sheet-set', 'v3-wireless-earbuds'].filter((x) => x !== 'v3-graphing-calculator');
const seeded = (f, extra = {}) => save(f, { practice: { date: null, runs: 0, bag: LONG, bagRev: 'v3-198', lux: ['v3-cartier-love-bracelet', 'v3-manhattan-apartment'], luxRev: 'v3-22' }, ...extra });
async function submitAndReveal(p) { await p.click('[data-testid="road-submit"]'); await p.waitForFunction(() => window.__roadDebug?.phase === 'reveal', null, { timeout: 40000 }); await sleep(900); }
async function nextQ(p) { await p.click('[data-testid="road-drive"]'); await p.waitForFunction(() => ['question', 'summary', 'checkpoint'].includes(window.__roadDebug?.phase), null, { timeout: 20000 }); if (await p.evaluate(() => window.__roadDebug.phase === 'checkpoint')) { await sleep(800); await p.click('[data-testid="road-keep-driving"]'); } }





// Layout check (David 8:58 PM item 7): every visible text on the Price Ride screens fits its box and overlaps no other text,
// at 360 / 390 / 430 px widths. Reports overlaps (area > 6 px^2), clipped / truncated text and text off the screen edge.
const roadSave = () => ({ cash: 0, garage: { walk: { turbo: 2, time: 1 } }, runs: 1, bestKm: 0, rarity: {} });
const check = (p, tag, root) => p.evaluate(([tag, root]) => {
  const out = []; const R0 = root ? document.querySelector(root) : document; const els = [...R0.querySelectorAll('div, span')].filter((e) => {
    const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) return false;
    const st = getComputedStyle(e); if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity === 0) return false;
    let a = e; while (a) { if (+getComputedStyle(a).opacity === 0) return false; a = a.parentElement; }
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; });
  // the part of each text actually visible: clipped by overflow-hidden ancestors (price reels) and by the opaque Home header
  const vis = (e) => { let r = e.getBoundingClientRect(); let L = r.left, T = r.top, Rr = r.right, B = r.bottom; let a = e.parentElement;
    while (a) { const st = getComputedStyle(a); if (st.overflow !== 'visible' || st.overflowY !== 'visible') { const q = a.getBoundingClientRect(); L = Math.max(L, q.left); T = Math.max(T, q.top); Rr = Math.min(Rr, q.right); B = Math.min(B, q.bottom); } a = a.parentElement; }
    const hd = document.querySelector('[data-testid="map-header"]'); const map = document.querySelector('[data-testid="map-neon"]');
    if (hd && map && map.contains(e)) { const hb = [...hd.querySelectorAll('div')].reduce((m, d) => Math.max(m, d.getBoundingClientRect().bottom), 0); T = Math.max(T, Math.min(hb, innerHeight)); }
    return { left: L, top: T, right: Rr, bottom: B, width: Rr - L, height: B - T }; };
  const R = els.map((e) => ({ e, r: vis(e), t: e.textContent.trim().slice(0, 30) })).filter((x) => x.r.width > 1 && x.r.height > 1);
  for (const a of R) {
    if (a.e.scrollWidth > a.e.clientWidth + 2 && getComputedStyle(a.e).overflow !== 'visible') out.push(`CLIPPED "${a.t}" ${a.e.scrollWidth}>${a.e.clientWidth}`);
    if (a.r.left < -1 || a.r.right > innerWidth + 1) out.push(`OFFSCREEN "${a.t}" ${Math.round(a.r.left)}..${Math.round(a.r.right)}`);
  }
  for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 0 && h > 0 && w * h > 6) out.push(`OVERLAP "${a.t}" x "${b.t}" ${Math.round(w)}x${Math.round(h)}`); }
  return out.map((s) => `${tag}: ${s}`);
}, [tag, root]);
let bad = 0;
for (const VW of (process.env.WIDTHS || '360,390,430').split(',').map(Number)) {
  const ctx = await b.newContext({ viewport: { width: VW, height: 800 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(seeded(20_000, { road: roadSave() })));
  const p = await open(ctx);
  const shot2 = async (n) => { if (VW === 390 || process.env.ALLSHOTS) { const held = await p.evaluate(() => globalThis.__roadHold); await p.evaluate(() => { globalThis.__roadHold = true; }); await p.screenshot({ path: `${OUT}/${n}-${VW}.png`, timeout: 240000 }); if (!held) await p.evaluate(() => { globalThis.__roadHold = false; }); } };
  const report = async (tag, root) => { const r = await check(p, `${VW} ${tag}`, root); bad += r.length; r.forEach((x) => console.log(x)); };
  await report('home'); await shot2('L0-home');
  // the Games screen: no Price Ride button, the ladder in the top slot (David 10:38 PM)
  await p.click('[data-testid="nav-minigames"]'); await p.waitForSelector('[data-testid="screen-minigames"]', { timeout: 20000 }); await sleep(900);
  await report('minigames'); await shot2('L0b-minigames'); if (await p.$('[data-testid="nav-priceride"]')) { console.log(`${VW} minigames: Price Ride button still there`); bad++; }
  await p.click('[data-testid="minigames-back"]'); await p.waitForSelector('[data-testid="btn-road"]', { timeout: 20000 }); await sleep(600);
  // the destinations list from the Home tile and from the next-stop bar (David 11:05 PM); only the sheet is checked while open
  await p.click('[data-testid="road-tile-next"]'); await p.waitForSelector('[data-testid="dest-sheet"]', { timeout: 10000 }); await sleep(600);
  await report('destinations-home', '[data-testid="dest-sheet"]'); await shot2('L0c-destinations-home'); await p.click('[data-testid="dest-close"]'); await sleep(500);
  if (await p.$('[data-testid="screen-road"]')) { console.log(`${VW} tile line opened the game`); bad++; }
  await toRoad(p); await report('menu'); await shot2('L1-menu');
  await p.click('[data-testid="road-progress"]'); await p.waitForSelector('[data-testid="dest-sheet"]', { timeout: 10000 }); await sleep(600);
  await report('destinations', '[data-testid="dest-sheet"]'); await shot2('L1c-destinations'); await p.click('[data-testid="dest-close"]'); await sleep(500);
  // the list grows out of the NEXT STOP card (David 11:47 PM)
  await p.click('[data-testid="road-goal-btn"]'); await p.waitForSelector('[data-testid="dest-sheet"]', { timeout: 10000 }); await sleep(700);
  await report('destinations-popover-menu', '[data-testid="dest-sheet"]'); await shot2('destinations-popover-menu'); await p.click('[data-testid="dest-close"]'); await sleep(500);
  if (process.env.QUICK) { // ... and out of the next-stop bar during a run (the run holds while it is open)
    await p.click('[data-testid="road-play"]'); await p.evaluate(() => { globalThis.__roadHold = true; }); await p.waitForSelector('[data-testid="road-progress"]', { timeout: 10000 }); await sleep(500);
    await p.click('[data-testid="road-progress"]'); await p.waitForSelector('[data-testid="dest-sheet"]', { timeout: 10000 }); await sleep(700);
    await report('destinations-popover-run', '[data-testid="dest-sheet"]'); await shot2('destinations-popover-run'); await p.click('[data-testid="dest-backdrop"]', { position: { x: 20, y: 780 } }); await sleep(500);
    if (await p.$('[data-testid="dest-sheet"]')) { console.log(`${VW} tap outside did not close`); bad++; }
    await ctx.close(); continue; } // QUICK=1: Home, Games, menu, garage and the destinations sheets only
  await p.click('[data-testid="road-btn-garage"]'); await sleep(1500); await report('garage'); await shot2('L1b-garage');
  await p.click('[data-testid="garage-back"], [data-testid="garage-ride-this"]'); await sleep(800);
  await p.click('[data-testid="road-play"]'); await sleep(1500); await report('drive'); await shot2('L2-drive');
  await answer(p, 3.0); await report('question'); await shot2('L3-question');
  await submitAndReveal(p); await sleep(2500); await report('reveal'); await shot2('L4-reveal-miss');
  await p.click('[data-testid="road-drive"]'); await sleep(900); await report('reward-miss'); await shot2('L5-result-miss');
  await p.waitForFunction(() => window.__roadDebug?.phase === 'question', null, { timeout: 30000 }).catch(() => {});
  await answer(p, 1.0); await submitAndReveal(p); await sleep(2500); await report('reveal-hit'); await shot2('L6-reveal-hit');
  await p.click('[data-testid="road-drive"]'); await sleep(1200); await report('reward-hit'); await shot2('L7-result-hit');
  await ctx.close();
}
console.log('LAYOUT ISSUES', bad);
await b.close();
