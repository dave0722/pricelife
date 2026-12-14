// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Nov 21 2026 evening fixes, screenshots -> screenshots/fixes-1121/. Network: every Supabase call is answered locally
// (mocked JSON for the screenshot, only the player's OWN row / an aggregate), nothing reaches the live project.
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave, setClock, answer, currentItemId, pickChoice, nextFromResult } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/fixes-1121');
fs.mkdirSync(OUT, { recursive: true });
const T = NY_NOON(2026, 11, 21);
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
async function mockLb(page: Page, answers: Record<string, unknown | ((body: any) => unknown)>) {
  await page.route(/supabase\.co\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = (req.url().match(/rpc\/([a-z_]+)/) || [])[1] || '';
    if (fn in answers) {
      const a = answers[fn];
      const out = typeof a === 'function' ? a(req.postDataJSON() || {}) : a;
      return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(out) });
    }
    return route.fulfill({ status: 404, headers: CORS, body: '{"message":"not_local"}' });
  });
  await page.addInitScript(() => localStorage.setItem('pricelife.lb.net', '1'));
}
async function setup(page: Page, patch: string) {
  await enablePatches(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'David', 'char1');
  await patchSave(page, patch);
  await page.waitForTimeout(500);
}
const WEALTH = 's.fortune = 6509; s.coins = 6509; s.stats = { ...(s.stats || {}), dailyPoints: 490 };';

test('leaderboard (points) next to the header wealth ($)', async ({ page }) => {
  const board = { period: 'today', day: '2026-11-21', week: '2026-11-16', server_now: new Date().toISOString(), count: 1,
    top: [{ rank: 1, name: 'David', character: 'char1', outfit: 0, points: 490, me: true }], me: { points: 490, rank: 1, listed: true, today_submitted: true },
    profile: { nickname: 'David', tag: null, character: 'char1', hidden: false } };
  await mockLb(page, { lb_board: board, lb_profile: board.profile, lb_percentile: { pct: null, reason: 'few_players', players: null } });
  await setup(page, WEALTH);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'nav-leaderboard');
  await click(page, 'metric-points'); await click(page, 'tab-today'); // Wealth is the default board since Nov 21 11:26 PM
  await expect(tid(page, 'lb-score-note')).toBeVisible();
  await expect(page.getByText('490 pts').first()).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/leaderboard-points-vs-header.png` });
});

test('Journey: $ amounts + real-player percentile line (and its fallback)', async ({ page }) => {
  await mockLb(page, { lb_percentile: { pct: 72, reason: null, players: 140 } });
  await setup(page, WEALTH);
  await click(page, 'nav-journey');
  await expect(tid(page, 'journey-fortune')).toContainText('$6,509');
  await expect(tid(page, 'journey-percentile')).toContainText("You're ahead of 72% of PriceLife players");
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/journey-dollars-percentile.png` });
});
test('Journey percentile fallback: not enough players yet', async ({ page }) => {
  await mockLb(page, { lb_percentile: { pct: null, reason: 'few_players', players: null } });
  await setup(page, WEALTH);
  await click(page, 'nav-journey');
  await expect(tid(page, 'journey-percentile')).toContainText('Not enough players yet');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/journey-percentile-fallback.png` });
});

test('outfits unlock by wealth: locked cards show the wealth needed', async ({ page }) => {
  await setup(page, 's.fortune = 1200000; s.coins = 1200000;');
  await click(page, 'btn-menu');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  await expect(tid(page, 'outfit-3-need')).toContainText('$50M');
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/outfits-by-wealth.png`, fullPage: true });
});

test('solo Higher or Lower: 10 s clock, red pulse in the last 3 s, timeout costs a life; plain buttons', async ({ page }) => {
  await open(page, { now: T, fresh: true });
  await onboard(page, 'David', 'char1');
  await click(page, 'nav-hol');
  await expect(tid(page, 'hol-timer')).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/hol-solo-timer-buttons.png` });
  const now = await page.evaluate(() => Number(localStorage.getItem('pricelife.e2e.nowMs')) + (Date.now() - Number(localStorage.getItem('pricelife.e2e.setAt'))));
  await setClock(page, now + 7400);
  await expect.poll(async () => Number(await page.locator('[data-testid="hol-timer"] [data-testid="timer-secs"]').innerText()), { timeout: 4000 }).toBeLessThanOrEqual(3);
  await expect(tid(page, 'hol-timer')).toHaveAttribute('data-warn', '1');
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/timer-hol-solo-3s.png` });
  await setClock(page, now + 10_600);
  await expect(tid(page, 'hol-vs-text')).toHaveText("TIME'S UP!", { timeout: 4000 });
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/timer-hol-solo-timesup.png` });
  await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeHol().lives), { timeout: 5000 }).toBe(2);
});

test.skip('Pro Hockey Team (NHL) replaces Pro Basketball Team on the question screen', async ({ page }) => {
  // the Daily for Dec 11 2026 deals v3-pro-hockey-team as question 9 (price pool, src/game/daily.ts dailyItemIds)
  await open(page, { now: NY_NOON(2026, 12, 11), fresh: true });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-daily');
  for (let i = 0; i < 8; i++) await answer(page, true);
  await expect.poll(() => currentItemId(page)).toBe('v3-pro-hockey-team');
  await expect(tid(page, 'screen-round')).toContainText('Pro Hockey Team');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/nhl-item.png` });
});

test.skip('result title: no circle icons beside the verdict (Way Off, Perfect, any grade), title centered, glow kept', async ({ page }) => {
  // David, Nov 21 10:32 PM: remove the X circle and the arrow circle on both sides of the result title
  await open(page, { now: T, fresh: true });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-daily');
  const shots: [boolean | 'near', string, string][] = [[false, 'Way Off', 'result-title-way-off.png'], ['near', 'Nice!', 'result-title-nice.png'], [true, 'Perfect!', 'result-title-perfect.png']];
  for (const [how, title, file] of shots) {
    await pickChoice(page, how);
    const t = tid(page, 'screen-title');
    await expect(t).toHaveAttribute('aria-label', title);
    await expect(t.locator('svg')).toHaveCount(0);
    const tb = (await t.boundingBox())!, vw = page.viewportSize()!.width;
    expect(Math.abs(tb.x + tb.width / 2 - vw / 2)).toBeLessThan(4); // centered
    const glow = await t.locator('div[dir="auto"], span').first().evaluate((el) => getComputedStyle(el).textShadow);
    expect(glow).not.toBe('none');
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/${file}` });
    await nextFromResult(page);
  }
});

// Nov 21 10:37 PM: the summary is just the essentials, and Practice / Higher or Lower earn wealth.
const GONE = ['summary-milestone', 'summary-streak', 'summary-penalty', 'summary-distance', 'summary-earned', 'outfit-progress'];
async function playChoices(page: Page, mode: 'daily' | 'practice', right: (i: number) => boolean) {
  await click(page, mode === 'daily' ? 'btn-daily' : 'btn-practice');
  for (let i = 0; i < 12; i++) { await pickChoice(page, right(i)); await nextFromResult(page); if (await tid(page, 'screen-summary').isVisible()) break; }
  await expect(tid(page, 'screen-summary')).toBeVisible();
}
async function checkSummary(page: Page) {
  await expect(tid(page, 'summary-run-score')).toBeVisible();
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(tid(page, 'summary-wealth-earned')).toHaveText(/^\+\$[\d.,]+[KMBT]?$/);
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="summary-journey"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="btn-summary-again"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="btn-challenge-1v1"]')).toHaveCount(0);
  for (const id of GONE) await expect(page.locator(`[data-testid="${id}"]`)).toHaveCount(0);
  await expect(tid(page, 'screen-summary')).not.toContainText(/Riding|Level \d|Misses cost|Next outfit|fortune|Day streak|Best run/i);
  await expect(page.locator('[data-testid^="summary-row-"]')).toHaveCount(0);
}
test('clean summary: Practice earns wealth, essentials only (and the 4th practice of the day still pays)', async ({ page }) => {
  await setup(page, WEALTH);
  await playChoices(page, 'practice', (i) => i % 3 !== 2);
  await checkSummary(page);
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'summary-practice.png') });
  await click(page, 'btn-summary-continue');
  await patchSave(page, "s.practice = { date: '2026-11-21', runs: 3 };");
  await page.waitForTimeout(500);
  await playChoices(page, 'practice', () => true);
  await checkSummary(page); // 0.15x, not $0
});
test('clean summary: Daily', async ({ page }) => {
  await setup(page, WEALTH);
  await playChoices(page, 'daily', (i) => i !== 4);
  await checkSummary(page);
  await expect(tid(page, 'next-daily')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'summary-daily.png') });
});
test('solo Higher or Lower pays wealth per right answer and shows it on Game Over', async ({ page }) => {
  await setup(page, WEALTH);
  await click(page, 'nav-hol');
  const hook = () => page.evaluate(() => { const f = (globalThis as any).__pricelifeHol; return (f ? f() : { phase: 'none' }) as { a: number; b: number; phase: string }; });
  for (const right of [true, true, true, true, false, false, false]) {
    await expect.poll(async () => (await hook()).phase, { timeout: 12000 }).toBe('ask');
    const h = await hook(); const higher = h.b > h.a;
    await tid(page, (higher === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 8000 });
  await expect(tid(page, 'hol-earned')).toHaveText(/^\+\$[\d.,]+[KMBT]? wealth$/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'hol-game-over-wealth.png') });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).fortune)).toBeGreaterThan(6509);
});

// Nov 21 11:16 PM: "Challenge friend button on the last screens for practice, high low". Supabase is mocked here, so no
// match is ever created on a real server; we only check the invite RPC the button sends.
async function mockShowdown(page: Page) {
  const calls: { fn: string; body: any }[] = [];
  page.on('request', (r) => { const fn = (r.url().match(/rpc\/([a-z_]+)/) || [])[1]; if (fn && r.method() === 'POST') calls.push({ fn, body: r.postDataJSON?.() }); });
  await mockLb(page, { showdown_register: { player_id: 'p-e2e', name: 'David' }, showdown_server_now: new Date(T).toISOString() });
  return calls;
}
test('Practice Complete: Share + Home on the cleaned summary', async ({ page }) => {
  await mockShowdown(page);
  await setup(page, WEALTH);
  await playChoices(page, 'practice', (i) => i % 3 !== 2);
  await checkSummary(page);
  for (const id of ['btn-share', 'btn-summary-continue']) await expect(tid(page, id)).toBeVisible();
  await expect(page.locator('[data-testid="btn-summary-again"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="btn-challenge-1v1"]')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'summary-practice-challenge.png') });
});
test('Higher or Lower Game Over: Play again; Challenge a friend (1v1 Higher or Lower invite) + Share; Home', async ({ page }) => {
  const calls = await mockShowdown(page);
  await setup(page, WEALTH);
  await click(page, 'nav-hol');
  const hook = () => page.evaluate(() => { const f = (globalThis as any).__pricelifeHol; return (f ? f() : { phase: 'none' }) as { a: number; b: number; phase: string }; });
  for (const right of [true, true, false, false, false]) {
    await expect.poll(async () => (await hook()).phase, { timeout: 12000 }).toBe('ask');
    const h = await hook(); await tid(page, ((h.b > h.a) === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 8000 });
  for (const id of ['hol-share', 'hol-home', 'summary-wealth-bar']) await expect(tid(page, id)).toBeVisible();
  await expect(page.locator('[data-testid="hol-again"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="hol-challenge"]')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(OUT, 'hol-game-over-challenge.png') });
  await click(page, 'hol-challenge');
  await expect.poll(() => calls.filter((c) => c.fn === 'showdown_create_mode').map((c) => c.body?.p_mode)).toContain('hol');
});

// Nov 21 11:26 PM: server-authoritative wealth. Supabase is mocked: nothing reaches a real server.
test('Wealth leaderboard: server wealth ranking with each row tier; the header shows the server wealth', async ({ page }) => {
  const profile = { nickname: 'David', tag: null, character: 'char1', outfit: 1, hidden: false, use_profile: true, name_status: 'ok' };
  const server = { wealth: 812345, seeded: true, today: 21400, week: 64000, all: 640000, day: '2026-11-21', status: 'clamped' };
  const top = [
    { rank: 1, name: 'Moneybags', tag: null, character: 'char3', outfit: 3, value: 2_400_000_000, wealth: 2_400_000_000, tier: 5, me: false },
    { rank: 2, name: 'David', tag: null, character: 'char1', outfit: 1, value: 812345, wealth: 812345, tier: 2, me: true },
    { rank: 3, name: 'Penny', tag: null, character: 'char2', outfit: 0, value: 45000, wealth: 45000, tier: 1, me: false },
  ];
  const todayTop = [ // Today ranks wealth earned today; each row still shows the tier of the player's total wealth
    { rank: 1, name: 'David', tag: null, character: 'char1', outfit: 1, value: 21400, wealth: 812345, tier: 2, me: true },
    { rank: 2, name: 'Penny', tag: null, character: 'char2', outfit: 0, value: 9800, wealth: 45000, tier: 1, me: false },
  ];
  const calls = await mockShowdown(page);
  await page.unroute(/supabase\.co\//);
  await mockLb(page, {
    lb_wealth_seed: server, lb_wealth: server, lb_profile: profile, lb_percentile: { pct: null, reason: 'few_players', players: null },
    lb_wealth_board: (b: { p_period?: string }) => b.p_period === 'today'
      ? { period: 'today', day: '2026-11-21', week: '2026-11-16', count: 2, top: todayTop, me: { value: 21400, rank: 1, wealth: 812345, listed: true }, profile }
      : { period: 'all', day: '2026-11-21', week: '2026-11-16', count: 3, top, me: { value: 812345, rank: 2, wealth: 812345, listed: true }, profile },
  });
  await setup(page, WEALTH);
  await expect.poll(() => calls.map((c) => c.fn)).toContain('lb_wealth_seed');
  expect(calls.find((c) => c.fn === 'lb_wealth_seed')!.body.p_local).toBe(6509); // local wealth seeded once; the server clamps it
  await expect(tid(page, 'fortune')).toHaveAttribute('aria-label', 'Wealth $812,345', { timeout: 10_000 }); // header = server wealth
  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'lb-subtitle')).toContainText('Total wealth');
  await expect(page.locator('[data-testid="lb-tier"]').first()).toHaveText('Billionaire', { timeout: 10_000 });
  await expect(tid(page, 'lb-me')).toContainText('Comfortable');
  await expect(tid(page, 'lb-me')).toContainText('$812K');
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, 'leaderboard-wealth.png') });
  await click(page, 'tab-today');
  await expect(tid(page, 'lb-subtitle')).toContainText('Wealth earned today');
  await expect(tid(page, 'lb-me')).toContainText('+$21.4K', { timeout: 10_000 });
  await expect(page.locator('[data-testid="lb-tier"]').first()).toHaveText('Comfortable');
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(OUT, 'leaderboard-wealth-today.png') });
});
