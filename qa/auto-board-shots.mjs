// Mocked-only screenshots: every non-127.0.0.1 request is answered by the mock or aborted. Nothing reaches live Supabase.
import { chromium } from 'playwright';
const OUT = '/workspace/rr-work/auto-board';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
const ME = 'Player482913';
const rows = { today: [['TEST Kay', 31500, 'char2'], [ME, 7560, 'char1', true], ['Player109401', 2520, 'char3']],
  week: [['TEST Kay', 88200, 'char2'], ['Player405201', 36000, 'char1'], [ME, 7560, 'char1', true], ['Player109401', 6300, 'char3']] };
const board = (period) => { const src = rows[period] || rows.week; const top = src.map(([name, v, c, me], i) => ({ rank: i + 1, name, tag: null, character: c, outfit: 0, value: v, wealth: v, tier: 0, me: !!me }));
  const m = top.find((r) => r.me); return { period, day: '2026-11-26', week: '2026-11-23', count: top.length, top, me: { value: m.value, rank: m.rank, wealth: 7560, listed: true }, profile: { nickname: null, tag: null, character: 'char1', outfit: 0, hidden: false, use_profile: true, name_status: 'ok' } }; };
const b = await chromium.launch();
const save = { version: 2, createdAt: Date.now() - 3600000, profile: { characterId: 'char1', nickname: '', onboarded: true }, fortune: 7560, highestTierSeen: 0, rideFloor: 0, rideRev: 3, tierRev: 2,
  settings: { sound: false, haptics: false, reducedMotion: true, quality: 'auto', theme: 'neon', pushPrompted: true } };
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', serviceWorkers: 'block' });
await ctx.route('**/*', async (r) => {
  const u = r.request().url();
  if (/supabase\.co\/rest\/v1\/rpc\//.test(u)) {
    if (r.request().method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS });
    const fn = (u.match(/rpc\/([a-z_]+)/) || [])[1]; const body = r.request().postDataJSON() || {};
    console.log('RPC', fn); const ok = (d) => r.fulfill({ status: 200, headers: CORS, body: JSON.stringify(d) });
    if (fn === 'lb_wealth_board') return ok(board(body.p_period));
    if (fn === 'lb_wealth' || fn === 'lb_wealth_seed') return ok({ wealth: 7560, seeded: true, today: 7560, week: 7560, all: 7560, day: '2026-11-26' });
    if (fn === 'lb_whoami') return ok({ registered: true, profile: board('today').profile, wealth: 7560 });
    if (fn === 'lb_board') return ok({ period: body.p_period, day: '2026-11-26', week: '2026-11-23', server_now: new Date().toISOString(), count: 0, top: [], me: null, profile: null });
    return ok({});
  }
  if (/^http:\/\/127\.0\.0\.1/.test(u)) return r.continue();
  console.log('ABORT', u.slice(0,100)); return r.abort();
});
await ctx.addInitScript((js) => { if (!sessionStorage.getItem('seeded')) { localStorage.clear(); localStorage.setItem('pricelife.save.v1', js); localStorage.setItem('pricelife.lb.net', '1'); localStorage.setItem('pricelife.lb.namePrompt.until', String(Date.now() + 864e5)); localStorage.setItem('pricelife.e2e.nowMs', String(Date.UTC(2026, 10, 26, 8, 15))); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(save));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8131/');
await p.waitForSelector('[data-testid="btn-play"]', { timeout: 60000 }); await p.click('[data-testid="btn-play"]');
await p.waitForSelector('[data-testid="screen-map"]', { timeout: 60000 });
await p.click('[data-testid="nav-leaderboard"]'); await p.waitForSelector('[data-testid="screen-leaderboard"]');
const banner = () => p.evaluate(() => { if (document.getElementById('tb')) return; const d = document.createElement('div'); d.id = 'tb'; d.textContent = 'TEST DATA (mocked, not live players)'; Object.assign(d.style, { position: 'fixed', bottom: '90px', left: '0', right: '0', textAlign: 'center', background: '#ff2d55', color: '#fff', font: 'bold 14px sans-serif', padding: '6px', zIndex: 99999 }); document.body.appendChild(d); });
for (const t of ['today', 'week']) {
  await p.click(`[data-testid="tab-${t}"]`); await p.waitForTimeout(1500); await banner();
  await p.screenshot({ path: `${OUT}/0${t === 'today' ? 1 : 2}-${t}-placeholder-player-MOCK.png` });
}
console.log('ok'); await b.close();
