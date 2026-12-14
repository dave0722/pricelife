/**
 * Higher or Lower 1v1 against a LOCAL Postgres only (David, Nov 21 2026 4:16 PM: "Don't leave fake matches on the live
 * server"). Two real browser contexts play each other; every Showdown RPC the app sends to Supabase is answered by the
 * same SQL functions running in a local database (all repo migrations applied, incl. *_showdown_higher_lower.sql).
 * Realtime is blocked, so the app runs on its polling fallback. Nothing reaches the live project.
 *
 * Setup: a local Postgres 17 with the migrations applied, reachable as PGHOST/PGPORT/PGDATABASE (defaults: /tmp/pgl,
 * 55432, sd). Run: npx playwright test showdown-hol-local --project=phone-390 --workers=1
 * Skipped automatically when that database isn't there.
 */
import { test, expect, Page, Browser, BrowserContext } from '@playwright/test';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { tid, click, trackErrors } from './helpers';

const PG = { host: process.env.PGHOST || '/tmp/pgl', port: process.env.PGPORT || '55432', db: process.env.PGDATABASE || 'sd' };
function psql(sql: string): { out?: string; err?: string } {
  try { return { out: execFileSync('psql', ['-h', PG.host, '-p', PG.port, '-U', 'postgres', '-d', PG.db, '-v', 'ON_ERROR_STOP=1', '-Atqc', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() }; }
  catch (e: any) { return { err: String(e.stderr || e.message) }; }
}
const haveDb = () => psql("select count(*) from pg_proc where proname = 'showdown_hol_answer'").out === '1';
const lit = (v: unknown) => v == null ? 'null' : `'${String(typeof v === 'object' ? JSON.stringify(v) : v).replace(/'/g, "''")}'`;
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, GET, OPTIONS', 'content-type': 'application/json' };

async function localBackend(c: BrowserContext) {
  await c.routeWebSocket(/supabase\.co/, (ws) => { ws.close(); }); // no Realtime: polling fallback
  await c.route(/supabase\.co\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const m = req.url().match(/\/rest\/v1\/rpc\/(showdown_[a-z_]+)/);
    if (!m) return route.fulfill({ status: 404, headers: CORS, body: '{"message":"not_local"}' }); // nothing else leaves the box either
    const args = req.postDataJSON() || {};
    const call = `select to_json(public.${m[1]}(${Object.entries(args).map(([k, v]) => `${k} := ${lit(v)}`).join(', ')}))::text`;
    const r = psql(call);
    if (r.err) { const msg = (r.err.match(/ERROR:\s+([a-z_]+)/) || [])[1] || 'server'; return route.fulfill({ status: 400, headers: CORS, body: JSON.stringify({ message: msg }) }); }
    return route.fulfill({ status: 200, headers: CORS, body: r.out || 'null' });
  });
}

const OUT = path.join(__dirname, '../../screenshots/higher-lower');
const PHONE = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', isMobile: true, hasTouch: true };
async function ctx(browser: Browser, w: number, h: number, base: string) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: base, ...PHONE });
  await c.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  await localBackend(c);
  return c;
}
async function onboardHere(page: Page, name: string, char: string) {
  await page.evaluate(([id, nick]) => {
    const w = window as any;
    if (typeof w.__pricelifeOnboard !== 'function') throw new Error('no __pricelifeOnboard');
    w.__pricelifeOnboard(id, nick);
  }, [char, name] as const);
  await expect(tid(page, 'screen-map')).toBeVisible();
}
const shot = (p: Page, n: string) => p.screenshot({ path: path.join(OUT, n + '.png') });

/** Answer while arrows are live: right = follow the real chain (the TEST reads prices from the local DB). */
async function answerOne(page: Page, chain: number[], n: number, right: boolean) {
  const up = tid(page, 'hol-up');
  await expect(up).toHaveAttribute('aria-disabled', /false|^$/, { timeout: 8000 }).catch(() => {});
  await expect.poll(async () => (await up.getAttribute('aria-disabled')) !== 'true' && (await tid(page, 'sd-hol-mystery-price').innerText().catch(() => '')).includes('?'), { timeout: 10_000 }).toBe(true);
  const higher = chain[n + 1] > chain[n];
  await tid(page, higher === right ? 'hol-up' : 'hol-down').click();
  await expect(tid(page, right ? 'hol-verdict-right' : 'hol-verdict-wrong')).toBeVisible({ timeout: 5000 });
}

test('Higher or Lower 1v1, two real players, local backend: pick mode -> invite -> play until out -> result', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  test.skip(!haveDb(), 'local Showdown database not available');
  test.setTimeout(300_000);
  fs.mkdirSync(OUT, { recursive: true });
  const base = info.project.use.baseURL!;
  const hc = await ctx(browser, 390, 844, base), gc = await ctx(browser, 360, 740, base);
  const host = await hc.newPage(), guest = await gc.newPage();
  const hErr = trackErrors(host), gErr = trackErrors(guest);

  await host.goto('/');
  await click(host, 'btn-play');
  await onboardHere(host, 'Dave', 'char1');
  await click(host, 'nav-showdown');
  await expect(tid(host, 'screen-showdown')).toBeVisible();
  await click(host, 'sd-mode-hol');
  await expect(tid(host, 'sd-mode-desc')).toContainText('Higher or Lower');
  await host.waitForTimeout(500);
  await shot(host, '1v1-01-hub-mode-picker');
  await click(host, 'sd-create');
  await expect(tid(host, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  await expect(tid(host, 'sd-lobby-mode')).toBeVisible();
  const code = (await tid(host, 'sd-code').getAttribute('aria-label'))!;
  const matchId = psql(`select id from showdown.matches where code = '${code}'`).out!;
  expect(psql(`select mode from showdown.matches where id = '${matchId}'`).out).toBe('hol');
  await shot(host, '1v1-02-lobby-host');

  await guest.goto(`/?vs=${code}`);
  await onboardHere(guest, 'Sam', 'char5');
  await expect(tid(guest, 'screen-sd-invite')).toBeVisible({ timeout: 20_000 });
  await expect(tid(guest, 'sd-invite-desc')).toContainText('Higher or Lower');
  await guest.waitForTimeout(400);
  await shot(guest, '1v1-03-invite-guest');
  await click(guest, 'sd-accept');
  await expect(tid(guest, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  await expect(tid(host, 'sd-seat-opp')).toContainText('Sam', { timeout: 15_000 });
  await click(host, 'sd-ready');
  await click(guest, 'sd-ready');
  await expect(tid(guest, 'sd-countdown')).toBeVisible({ timeout: 15_000 });
  await shot(guest, '1v1-04-countdown');

  // the same chain for both; the test knows the prices from the local DB, the app does not
  const chain = psql(`select string_agg(i.price::text, ',' order by r.idx) from showdown.hol_rounds r join showdown.items i on i.id = r.item_id where r.match_id = '${matchId}'`).out!.split(',').map(Number);
  expect(chain.length).toBeGreaterThan(20);
  for (let i = 0; i + 1 < 20; i++) { const q = Math.max(chain[i], chain[i + 1]) / Math.min(chain[i], chain[i + 1]); expect(q).toBeGreaterThanOrEqual(1.3); }

  await expect(tid(host, 'sd-hol-known')).toBeVisible({ timeout: 15_000 });
  await expect(tid(guest, 'sd-hol-known')).toBeVisible({ timeout: 15_000 });
  expect(await tid(host, 'sd-hol-known-name').innerText()).toBe(await tid(guest, 'sd-hol-known-name').innerText());
  await host.waitForTimeout(600);
  await shot(host, '1v1-05-play-question-host');
  // guest fits 360x740 without scrolling
  const fit = await guest.evaluate(() => ({ sh: document.scrollingElement!.scrollHeight, ih: innerHeight }));
  expect(fit.sh).toBeLessThanOrEqual(fit.ih + 1);

  // both play at the same time (10 s per guess since Nov 21 8:19 PM: an idle player would time out)
  // host: right, right, wrong, right, wrong, wrong -> out with 3; guest: 5 right, then 3 wrong -> 5, wins
  const hostPlan = [true, true, false, true, false, false];
  const hostRun = (async () => {
    let n = 0;
    for (const r of hostPlan) {
      await answerOne(host, chain, n, r);
      if (n === 0) { await host.waitForTimeout(250); await shot(host, '1v1-06-reveal-right-host'); }
      if (n === 2) { await host.waitForTimeout(150); await shot(host, '1v1-07-reveal-wrong-host'); await expect(host.locator('[data-testid="sd-me-lives-on"]')).toHaveCount(2, { timeout: 4000 }); }
      n++;
    }
    await expect(tid(host, 'sd-hol-out')).toBeVisible({ timeout: 8000 });
    await expect(tid(host, 'sd-hol-out-score')).toHaveText('3 right');
    await shot(host, '1v1-08-out-waiting-host');
  })();
  const guestRun = (async () => {
    let g = 0;
    for (const r of [true, true, true, true, true, false, false, false]) { await answerOne(guest, chain, g, r); g++; }
  })();
  await Promise.all([hostRun, guestRun]);
  await expect(tid(host, 'screen-sd-result')).toBeVisible({ timeout: 20_000 });
  await expect(tid(guest, 'screen-sd-result')).toBeVisible({ timeout: 20_000 });
  await expect(tid(guest, 'sd-outcome')).toHaveText(/win/i);
  await expect(tid(host, 'sd-outcome')).toHaveText(/lose|lost/i);
  await expect(tid(host, 'sd-stat-score')).toContainText('3');
  await expect(tid(host, 'sd-stat-score')).toContainText('5');
  // HOL 1v1 pays now (Nov 21 10:37 PM): the server's count of my right answers x 15 x 0.5 at the tier rate
  await expect(tid(host, 'sd-fortune-added')).toHaveText(/^\+\$[\d.,]+[KMBT]? added to your wealth/);
  await expect(tid(guest, 'sd-fortune-added')).toHaveText(/^\+\$[\d.,]+[KMBT]? added to your wealth/);
  await expect(tid(host, 'sd-stat-lives')).toHaveCount(0); // David, 5:19 PM: no "lives lost" at the end
  await expect(tid(guest, 'sd-stat-lives')).toHaveCount(0);
  await host.waitForTimeout(900); await guest.waitForTimeout(900);
  await shot(host, '1v1-09-result-host');
  await shot(guest, '1v1-10-result-guest');
  const row = psql(`select status || ':' || result from showdown.matches where id = '${matchId}'`).out;
  expect(row).toBe('done:guest');
  const ans = psql(`select count(*) from showdown.match_answers where match_id = '${matchId}'`).out;
  expect(Number(ans)).toBe(hostPlan.length + 8);
  expect([...hErr, ...gErr].filter((e) => !/Failed to load resource|404|not_local|WebSocket/i.test(e))).toEqual([]);
  await hc.close(); await gc.close();
  // local scratch DB: remove this test's match and players
  psql(`delete from showdown.matches where id = '${matchId}'`);
});

// 10 s per guess (David, Nov 21 2026 8:19 PM: "On high or low you lose a life if you dont answer in time"): the server
// applies the timeout itself; the app shows the countdown, then TIME'S UP and one life fewer.
test('Higher or Lower 1v1, local backend: no answer in 10 s = a lost life (server-enforced)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  test.skip(!haveDb(), 'local Showdown database not available');
  test.setTimeout(180_000);
  const FIX = path.join(__dirname, '../../screenshots/fixes-1121');
  fs.mkdirSync(FIX, { recursive: true });
  const base = info.project.use.baseURL!;
  const hc = await ctx(browser, 390, 844, base), gc = await ctx(browser, 390, 844, base);
  const host = await hc.newPage(), guest = await gc.newPage();
  await host.goto('/'); await click(host, 'btn-play'); await onboardHere(host, 'Dave', 'char1');
  await click(host, 'nav-showdown'); await click(host, 'sd-mode-hol'); await click(host, 'sd-create');
  await expect(tid(host, 'screen-sd-lobby')).toBeVisible({ timeout: 20_000 });
  const code = (await tid(host, 'sd-code').getAttribute('aria-label'))!;
  const matchId = psql(`select id from showdown.matches where code = '${code}'`).out!;
  await guest.goto(`/?vs=${code}`); await onboardHere(guest, 'Sam', 'char5');
  await click(guest, 'sd-accept');
  await expect(tid(host, 'sd-seat-opp')).toContainText('Sam', { timeout: 15_000 });
  await click(host, 'sd-ready'); await click(guest, 'sd-ready');
  await expect(tid(host, 'sd-hol-known')).toBeVisible({ timeout: 20_000 });
  await expect(tid(host, 'sd-hol-timer')).toBeVisible();
  // the countdown runs on the server's deadline; last 3 s turn red and pulse
  await expect.poll(async () => Number(await tid(host, 'timer-secs').innerText()), { timeout: 12_000, intervals: [100] }).toBeLessThanOrEqual(3);
  await expect(tid(host, 'sd-hol-timer')).toHaveAttribute('data-warn', '1');
  await host.waitForTimeout(200);
  await host.screenshot({ path: path.join(FIX, 'timer-1v1-hol-3s.png') });
  // nobody answers: after 10 s (+ the server's 1.5 s grace) the guess is a timeout and costs a life
  await expect(tid(host, 'hol-vs-text')).toHaveText("TIME'S UP!", { timeout: 8000 });
  await host.waitForTimeout(500);
  await host.screenshot({ path: path.join(FIX, 'timer-1v1-hol-timesup.png') });
  await expect(host.locator('[data-testid="sd-me-lives-on"]')).toHaveCount(2, { timeout: 6000 });
  expect(Number(psql(`select count(*) from showdown.match_answers where match_id = '${matchId}' and choice = 2`).out)).toBeGreaterThanOrEqual(1);
  await hc.close(); await gc.close();
  psql(`delete from showdown.matches where id = '${matchId}'`);
});
