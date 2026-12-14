// Road to Riches friend challenge on a local preview build (127.0.0.1 only; all other requests aborted).
// A (SUV) plays a real run and taps "Challenge a friend" (no share sheet headless -> link copied + card downloaded).
// B (low-tier walker) and C (high-tier jet) open the SAME link: both must get the same items, the same coin layout per
// drive, the lent SUV, and a skill score. Shots: road-challenge.png, card-road.png, road-h2h.png.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8151'; const OUT = process.env.OUT || '/workspace/share-shots'; fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const save = (nick, fortune, ride) => JSON.stringify({ version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: nick, onboarded: true }, fortune, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'low', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride } });
async function player(nick, fortune, ride) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); sessionStorage.setItem('seeded', '1'); } }, save(nick, fortune, ride));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log(nick, 'PAGEERR', e.message.slice(0, 200)));
  return { ctx, p };
}
// skill differs per player: k = where in the hint range they guess (0.5 = middle); steer = which lane they hold
async function playRoad(p, nick, k, steer) {
  const T0 = Date.now(); let q = 0, lastSubmit = 0;
  while (Date.now() - T0 < 600000) {
    const ids = await p.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((e) => e.dataset.testid));
    if (ids.includes('road-share') || ids.includes('road-h2h')) break;
    if (process.env.MAXQ && q >= Number(process.env.MAXQ) && ids.includes('road-submit')) return p.evaluate(() => (window.__roadLayouts || []).map((x) => ({ q: x.q, item: x.item, boost: x.boost, layout: x.layout, passed: x.passed, got: x.got, ride: x.ride })));
    if (ids.includes('road-submit') && Date.now() - lastSubmit > 3000) {
      const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || '';
      const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
      const guess = nums.length >= 2 ? Math.round(nums[0] + (nums[1] - nums[0]) * k) : (nums[0] || 100);
      for (const ch of String(Math.max(1, guess))) await p.click(`[data-testid="road-key-${ch}"]`, { force: true, timeout: 3000 }).catch(() => {});
      await p.click('[data-testid="road-submit"]', { force: true, timeout: 3000 }).catch(() => {}); lastSubmit = Date.now(); q++;
      console.log(' ', nick, 'Q', q, 'guess', guess, Math.round((Date.now() - T0) / 1000) + 's');
    } else if (ids.includes('road-drive')) {
      await p.click('[data-testid="road-drive"]', { force: true, timeout: 3000 }).catch(() => {});
      if (process.env.SHOT_DRIVE && q === 1) { await sleep(2500); await p.screenshot({ path: process.env.SHOT_DRIVE }); }
      const key = steer < 0 ? 'ArrowLeft' : 'ArrowRight'; await p.keyboard.down(key); await sleep(900); await p.keyboard.up(key);
    } else for (const id of ['road-next-btn', 'road-keep-driving', 'road-next']) if (ids.includes(id)) { await p.click(`[data-testid="${id}"]`, { force: true, timeout: 3000 }).catch(() => {}); break; }
    if (process.env.DBG && (Date.now() - T0) % 15000 < 800) console.log('   ids', ids.filter((x) => /^road-(?!key)/.test(x)).join(','), JSON.stringify(await p.evaluate(() => { const c = window.__roadDebug?.coins?.(); const L = window.__roadLayouts || []; return { n: L.length, last: L[L.length - 1] && { q: L[L.length - 1].q, passed: L[L.length - 1].passed } }; })));
    await sleep(700);
  }
  await sleep(1500);
  return p.evaluate(() => (window.__roadLayouts || []).map((x) => ({ q: x.q, item: x.item, boost: x.boost, layout: x.layout, passed: x.passed, got: x.got, ride: x.ride })));
}
let layA = [], link = process.env.LINK;
if (!link) {
const A = await player('Dana', 40000000, 'suv');
await A.p.goto(`${BASE}/`); await A.p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(400); await A.p.click('[data-testid="btn-play"]');
await A.p.waitForSelector('[data-testid="btn-road"]', { timeout: 60000 }); await sleep(600); await A.p.click('[data-testid="btn-road"]');
await A.p.waitForSelector('[data-testid="road-play"]', { timeout: 120000 }); await sleep(1500); await A.p.click('[data-testid="road-play"]');
layA = await playRoad(A.p, 'A', 0.5, -1);
const scoreA = await A.p.textContent('[data-testid="road-challenge-score"]').catch(() => null);
const [dl] = await Promise.all([A.p.waitForEvent('download', { timeout: 20000 }), A.p.click('[data-testid="road-share"]')]);
await dl.saveAs(`${OUT}/card-road.png`);
const text = await A.p.evaluate(() => navigator.clipboard.readText()); link = (text.match(/https?:\/\/\S+/) || [])[0];
fs.writeFileSync(`${OUT}/../share-qa-A.json`, JSON.stringify({ lay: layA, link })); console.log('A', scoreA, '\nshare text:', JSON.stringify(text), '\nlink:', link);
await A.ctx.close();
if (process.env.ONLY_A) { await b.close(); process.exit(0); }
}
const u = new URL(link); const res = {};
for (const [nick, fortune, ride, k, steer] of [['Walker', 1500, 'walk', 0.3, 1], ['Jet', 20000000000000, 'jet', 0.75, -1]].filter((x) => !process.env.WHO || x[0] === process.env.WHO)) {
  const P = await player(nick, fortune, ride);
  await P.p.goto(`${BASE}${u.pathname}${u.search}`); await P.p.waitForSelector('[data-testid="btn-play"]', { timeout: 120000 }); await sleep(400); await P.p.click('[data-testid="btn-play"]');
  await P.p.waitForSelector('[data-testid="btn-accept-challenge"]', { timeout: 30000 }); await sleep(900);
  if (nick === 'Walker') await P.p.screenshot({ path: `${OUT}/road-challenge.png` });
  await P.p.click('[data-testid="btn-accept-challenge"]');
  await P.p.waitForSelector('[data-testid="road-submit"]', { timeout: 180000 }); const ridepill = null;
  const lay = await playRoad(P.p, nick, k, steer);
  if (process.env.MAXQ) { res[nick] = { lay }; console.log(nick, JSON.stringify(lay.map((x) => [x.q, x.item, x.ride, x.passed, x.got, x.boost]))); await P.ctx.close(); continue; }
  await P.p.waitForSelector('[data-testid="road-h2h"]', { timeout: 30000 }); await sleep(900);
  if (nick === 'Walker') await P.p.screenshot({ path: `${OUT}/road-h2h.png` });
  const h2h = (await P.p.textContent('[data-testid="road-h2h"]').catch(() => '')).slice(0, 200);
  const fort = await P.p.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')).fortune);
  res[nick] = { lay, h2h, ridepill, fort };
  console.log(nick, 'ride pill', ridepill, '\n  h2h:', h2h, '\n  fortune after', fort, 'start', fortune);
  await P.ctx.close();
}
fs.writeFileSync(`${OUT}/../share-qa-${process.env.WHO || 'all'}.json`, JSON.stringify(res));
if (process.env.WHO) { await b.close(); process.exit(0); }
const sig = (l) => JSON.stringify(l.map((x) => [x.item, x.boost, x.layout]));
console.log('A vs Walker same road:', sig(layA) === sig(res.Walker.lay) || 'prefix', 'Walker vs Jet same road:', sig(res.Walker.lay) === sig(res.Jet.lay));
console.log('drives A/W/J', layA.length, res.Walker.lay.length, res.Jet.lay.length);
const n = Math.min(res.Walker.lay.length, res.Jet.lay.length); for (let i = 0; i < n; i++) if (sig([res.Walker.lay[i]]) !== sig([res.Jet.lay[i]])) console.log('diff at', i, sig([res.Walker.lay[i]]), sig([res.Jet.lay[i]]));
console.log('W layouts', sig(res.Walker.lay).slice(0, 300));
await b.close();
