// i18n screenshots + layout check (AYE-64). E2E build on :8097; every non-127.0.0.1 request is aborted except the
// leaderboard RPCs, which are answered by a local mock (nothing reaches live Supabase). Language comes from the browser
// locale (navigator.languages), the same path real players take.  LANGS=es,hi,pt,en node qa/i18n-shots.mjs
import { chromium } from 'playwright';
const OUT = process.env.OUT || '/workspace/rr-work/i18n/shots';
const BASE = process.env.BASE || 'http://127.0.0.1:8097/';
const LOCALE = { es: 'es-MX', hi: 'hi-IN', pt: 'pt-BR', fr: 'fr-FR', de: 'de-DE', en: 'en-IN' };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const tap = (p, id) => p.evaluate((id) => { const e = document.querySelector(`[data-testid="${id}"]`); if (!e) throw new Error('no ' + id); e.click(); }, id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
const board = (period) => { const top = [['TEST Kay', 31500, 'char2'], ['Player405201', 9000, 'char3'], ['Player482913', 7560, 'char1', true]].map(([name, v, c, me], i) => ({ rank: i + 1, name, tag: null, character: c, outfit: 0, value: v, wealth: v, tier: 0, me: !!me }));
  return { period, day: '2026-11-26', week: '2026-11-23', count: 3, top, me: { value: 7560, rank: 3, wealth: 7560, listed: true }, profile: { nickname: null, tag: null, character: 'char1', outfit: 0, hidden: false, use_profile: true, name_status: 'ok' } }; };
const save = { version: 2, createdAt: Date.now() - 86400000 * 3, profile: { characterId: 'char1', nickname: '', onboarded: true }, fortune: 20000, highestTierSeen: 9, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true }, road: { cash: 0, garage: {}, runs: 1, bestKm: 0, rarity: {} } };
const check = (p, tag, root) => p.evaluate(([tag, root]) => {
  const out = []; const R0 = root ? document.querySelector(root) : document; if (!R0) return [];
  const els = [...R0.querySelectorAll('div, span')].filter((e) => { const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()); if (!own) return false;
    let a = e; while (a) { const st = getComputedStyle(a); if (st.visibility === 'hidden' || st.display === 'none' || +st.opacity === 0) return false; a = a.parentElement; }
    const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight; });
  for (const e of els) { const t = e.textContent.trim().slice(0, 40); const r = e.getBoundingClientRect(); const st = getComputedStyle(e);
    if (e.scrollWidth > e.clientWidth + 2 && st.overflow !== 'visible' && st.textOverflow !== 'ellipsis' && st.webkitLineClamp === 'none') out.push(`CLIPPED "${t}" ${e.scrollWidth}>${e.clientWidth}`);
    if (st.textOverflow === 'ellipsis' && e.scrollWidth > e.clientWidth + 2) out.push(`ELLIPSIS "${t}"`);
    if (r.left < -1 || r.right > innerWidth + 1) out.push(`OFFSCREEN "${t}" ${Math.round(r.left)}..${Math.round(r.right)}`); }
  return out.map((s) => `${tag}: ${s}`);
}, [tag, root]);
// Devanagari check: the first Hindi text node uses the Noto fallback (document.fonts has it loaded)
const deva = (p) => p.evaluate(async () => { await document.fonts.ready; const loaded = [...document.fonts].filter((f) => /Noto|Inter|Montserrat/.test(f.family) && f.unicodeRange && /U\+900/i.test(f.unicodeRange)).map((f) => `${f.family}:${f.weight}:${f.status}`);
  const txt = [...document.querySelectorAll('div,span')].map((e) => e.textContent).find((t) => /[\u0900-\u097F]/.test(t || '')); return { loaded, sample: (txt || '').slice(0, 40), lang: document.documentElement.lang }; });
let bad = 0; const issues = [];
for (const L of (process.env.LANGS || 'es,hi,pt,en').split(',')) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block', locale: LOCALE[L] });
  await ctx.route('**/*', async (r) => { const u = r.request().url();
    if (/supabase\.co\/rest\/v1\/rpc\//.test(u)) { if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
      const fn = (u.match(/rpc\/([a-z_]+)/) || [])[1]; const body = r.request().postDataJSON() || {}; const ok = (d) => r.fulfill({ status: 200, headers: CORS, body: JSON.stringify(d) });
      if (fn === 'lb_wealth_board') return ok(board(body.p_period)); if (fn === 'lb_whoami') return ok({ registered: true, profile: board('today').profile, wealth: 7560 });
      if (fn === 'lb_wealth' || fn === 'lb_wealth_seed') return ok({ wealth: 7560, seeded: true, today: 7560, week: 7560, all: 7560, day: '2026-11-26' }); return ok({}); }
    if (/^http:\/\/127\.0\.0\.1/.test(u)) return r.continue(); return r.abort(); });
  await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); localStorage.setItem('pricelife.lb.net', '1'); localStorage.setItem('pricelife.lb.namePrompt.until', String(Date.now() + 864e5)); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log(L, 'PAGEERR', e.message));
  const shot = async (n) => { await p.evaluate(() => { globalThis.__roadHold = true; }); await p.screenshot({ path: `${OUT}/${L}-${n}.png`, timeout: 240000 }); await p.evaluate(() => { globalThis.__roadHold = false; }); };
  const rep = async (tag, root) => { const r = await check(p, `${L} ${tag}`, root); bad += r.length; issues.push(...r); r.forEach((x) => console.log(x)); };
  await p.goto(BASE); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(1500);
  await rep('title');
  await p.click('[data-testid="btn-play"]'); await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(1800);
  await rep('home'); if ((process.env.SHOT || 'hi').split(',').includes(L)) await shot('1-home');
  if (process.env.HOME_ONLY) { console.log(L, 'html lang', await p.evaluate(() => document.documentElement.lang)); await ctx.close(); continue; } if (L === 'hi') console.log('hi DEVANAGARI', JSON.stringify(await deva(p)));
  await p.click('[data-testid="btn-road"]'); await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 5, null, { timeout: 120000 }); await sleep(2000);
  await rep('ride-menu'); await shot('2-ride-menu');
  await p.click('[data-testid="road-play"]');
  for (let i = 0; i < 12; i++) {
    await p.waitForFunction(() => ['question', 'summary'].includes(window.__roadDebug?.phase) && (window.__roadDebug.phase === 'summary' || window.__roadDebug.price), null, { timeout: 40000 });
    if (await p.evaluate(() => window.__roadDebug.phase === 'summary')) break;
    const price = await p.evaluate(() => window.__roadDebug.price); const v = String(Math.max(1, Math.round(price * 4)));
    await p.evaluate((x) => window.__roadDebug.setTyped(x), v); await sleep(i === 0 ? 900 : 200);
    if (i === 0) { await rep('question'); await shot('3-ride-question'); }
    if (await p.evaluate(() => window.__roadDebug.phase === 'question')) await tap(p, 'road-submit').catch(() => {}); await p.waitForFunction(() => ['reveal', 'summary'].includes(window.__roadDebug?.phase), null, { timeout: 40000 }); if (await p.evaluate(() => window.__roadDebug.phase === 'summary')) break; await sleep(i === 0 ? 2500 : 600);
    if (i === 0) { await rep('reveal'); await shot('4-ride-reveal'); }
    await tap(p, 'road-drive'); await p.waitForFunction(() => ['question', 'summary', 'checkpoint'].includes(window.__roadDebug?.phase), null, { timeout: 20000 });
    if (await p.evaluate(() => window.__roadDebug.phase === 'checkpoint')) { await sleep(800); await tap(p, 'road-keep-driving'); }
  }
  await p.waitForFunction(() => window.__roadDebug?.phase === 'summary', null, { timeout: 40000 }); await sleep(2500);
  await rep('results'); await shot('5-results');
  if (await p.$('[data-testid="btn-save-score"]')) { await p.click('[data-testid="btn-save-score"]'); await sleep(1500); await rep('save-prompt'); await shot('6-save-prompt'); } else { console.log(L, 'NO SAVE BUTTON'); }
  await p.goto(BASE); await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await sleep(600); await p.click('[data-testid="btn-play"]'); await p.waitForSelector('[data-testid="map-footer"]', { timeout: 60000 }); await sleep(800);
  await p.click('[data-testid="nav-leaderboard"]'); await p.waitForSelector('[data-testid="screen-leaderboard"]', { timeout: 30000 }); await sleep(2500);
  await rep('leaderboard'); await shot('7-leaderboard');
  if (await p.$('[data-testid="nav-settings"]')) { await p.click('[data-testid="nav-settings"]'); } else { await p.click('[data-testid="nav-profile"], [data-testid="btn-menu"]').catch(() => {}); }
  await sleep(1500); const lp = await p.$('[data-testid="lang-auto"]'); if (lp) { await lp.scrollIntoViewIfNeeded(); await sleep(500); await rep('settings'); await shot('8-settings-language'); } else console.log(L, 'no language picker reached');
  await ctx.close();
}
console.log('LAYOUT ISSUES', bad); await b.close();
