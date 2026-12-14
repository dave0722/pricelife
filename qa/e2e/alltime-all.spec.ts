/**
 * All Time wealth board lists every non-hidden player (including $0 and unnamed Player######
 * labels) and the add-a-name prompt. Mocked API only — blocks Supabase and the service worker.
 */
import { test, expect, Page } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';
import { open, tid, click, onboard, NY_NOON } from './helpers';

const OUT = path.join(__dirname, '../../screenshots/alltime-all');
fs.mkdirSync(OUT, { recursive: true });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };

const PLAYERS: { name: string; wealth: number; character: string }[] = [
  { name: 'Dave', wealth: 21473, character: 'char1' },
  { name: 'Player405201', wealth: 4052, character: 'char1' },
  { name: 'Player323301', wealth: 3233, character: 'char1' },
  { name: 'Amanda', wealth: 1575, character: 'char2' },
  { name: 'Kay', wealth: 1330, character: 'char2' },
  { name: 'Player109401', wealth: 1094, character: 'char1' },
  { name: 'LYNN', wealth: 821, character: 'char5' },
  { name: 'Player235774', wealth: 736, character: 'char1' },
  { name: 'Player353964', wealth: 365, character: 'char1' },
  { name: 'Player148001', wealth: 148, character: 'char1' },
  { name: 'Player081001', wealth: 81, character: 'char1' },
  { name: 'Player014001', wealth: 14, character: 'char1' },
  { name: 'Player476300', wealth: 0, character: 'char1' },
  { name: 'El Wumbo', wealth: 0, character: 'char1' },
  { name: 'Player140587', wealth: 0, character: 'char3' },
  { name: 'Player500279', wealth: 0, character: 'char1' },
  { name: 'Player143252', wealth: 0, character: 'char1' },
  { name: 'MrPiacente', wealth: 0, character: 'char1' },
];

function board(period: string, meName: string | null, profile: any) {
  const top = PLAYERS.map((p, i) => ({
    rank: i + 1, name: p.name, tag: null, character: p.character, outfit: 0,
    value: p.wealth, wealth: p.wealth, tier: p.wealth >= 5000 ? 1 : 0, me: meName === p.name,
  }));
  if (meName && !PLAYERS.some((p) => p.name === meName)) {
    top.push({ rank: top.length + 1, name: meName, tag: null, character: 'char2', outfit: 0, value: 0, wealth: 0, tier: 0, me: true });
  }
  const mine = top.find((r) => r.me);
  return {
    period, day: '2026-11-23', week: '2026-11-23', count: top.length, top,
    me: mine ? { value: mine.wealth, rank: mine.rank, wealth: mine.wealth, listed: true } : null,
    profile,
  };
}

async function blockLive(page: Page) {
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.addInitScript(() => {
    const sw = (navigator as any).serviceWorker;
    if (!sw) return;
    sw.getRegistrations?.().then((rs: any[]) => rs.forEach((r) => r.unregister()));
  });
}

async function mockApi(page: Page, profile: any, meName: string | null) {
  await page.route(/supabase\.co\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = (req.url().match(/rpc\/([a-z_]+)/) || [])[1] || '';
    const body = req.postDataJSON() || {};
    const ok = (d: unknown) => route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(d) });
    if (fn === 'lb_check_name') return ok({ available: true, reason: null, name: body.p_name });
    if (fn === 'lb_claim_name' || fn === 'lb_profile') {
      return ok({ nickname: body.p_name, tag: null, character: body.p_character, outfit: body.p_outfit ?? 0, hidden: false, use_profile: true, name_status: 'ok', suggestion: null });
    }
    if (fn === 'lb_whoami') return ok(profile ? { registered: true, profile, wealth: 0 } : { registered: false });
    if (fn === 'lb_wealth_board') return ok(board(body.p_period, meName, profile));
    if (fn === 'lb_board') {
      return ok({ period: body.p_period, day: '2026-11-23', week: '2026-11-23', server_now: new Date().toISOString(), count: 0, top: [], me: null, profile });
    }
    if (fn === 'lb_wealth' || fn === 'lb_wealth_seed') return ok({ wealth: 0, seeded: true, today: 0, week: 0, all: 0, day: '2026-11-23' });
    if (fn === 'lb_percentile') return ok({ pct: null, reason: 'no_score', players: null });
    return ok({});
  });
}

test('390x844: All Time lists every player including $0 and the add-name prompt (mocked, no live calls)', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');

  // --- All Time board (real name, so the prompt stays closed) ---
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL ?? baseURL, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await blockLive(page);
  const kay = { nickname: 'Kay', tag: null, character: 'char2', outfit: 0, hidden: false, use_profile: true, name_status: 'ok', suggestion: null };
  await mockApi(page, kay, 'Kay');
  await open(page, { now: NY_NOON(2026, 11, 23), fresh: true });
  await page.evaluate(() => localStorage.setItem('pricelife.lb.net', '1'));
  await onboard(page, 'Kay', 'char2');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'screen-leaderboard')).toBeVisible();
  await expect(tid(page, 'tab-all')).toBeVisible();
  await click(page, 'tab-all');
  await expect(tid(page, 'leaderboard-list')).toBeVisible();
  await expect(page.getByText('Dave').first()).toBeVisible();
  await expect(tid(page, 'lb-name-prompt')).toHaveCount(0);
  await expect(tid(page, 'screen-leaderboard')).toContainText('18 players');
  await expect(page.getByText('Dave').first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '01-all-time-all-players.png') });
  await page.getByText('El Wumbo').first().scrollIntoViewIfNeeded();
  await expect(page.getByText('$0').first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '01b-all-time-zero-wealth.png') });
  await ctx.close();

  // --- Add-a-name prompt (unnamed / Player###### profile) ---
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL ?? baseURL, serviceWorkers: 'block' });
  const page2 = await ctx2.newPage();
  await blockLive(page2);
  const anon = { nickname: null, tag: null, character: 'char2', outfit: 0, hidden: false, use_profile: true, name_status: 'ok', suggestion: null };
  await mockApi(page2, anon, null);
  await open(page2, { now: NY_NOON(2026, 11, 23), fresh: true });
  await page2.evaluate(() => localStorage.setItem('pricelife.lb.net', '1'));
  await onboard(page2, 'Dana', 'char2');
  await expect(tid(page2, 'screen-map')).toBeVisible();
  await click(page2, 'nav-leaderboard');
  await expect(tid(page2, 'leaderboard-list')).toBeVisible();
  await expect(tid(page2, 'lb-name-prompt')).toBeVisible({ timeout: 15_000 });
  await expect(tid(page2, 'lb-name-prompt-headline')).toContainText('Add a profile name to keep track of your spot on the leaderboard?');
  await expect(tid(page2, 'btn-name-prompt-add')).toContainText('Add Name');
  await expect(tid(page2, 'btn-name-prompt-later')).toContainText('Later');
  await page2.screenshot({ path: path.join(OUT, '02-add-name-prompt.png') });
  await click(page2, 'btn-name-prompt-add');
  await expect(tid(page2, 'lb-name-prompt')).toHaveCount(0);
  await expect(tid(page2, 'lb-edit')).toBeVisible();
  await click(page2, 'btn-lb-close');
  await expect(tid(page2, 'lb-edit')).toHaveCount(0);
  await expect(tid(page2, 'lb-name-prompt')).toHaveCount(0);
  await ctx2.close();
});
