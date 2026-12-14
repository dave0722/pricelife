/**
 * Wealth hashtags on Profile + leaderboard, and the home profile chip / road character.
 * Local e2e only: service worker blocked, every Supabase call answered locally, never the live project.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { open, onboard, tid, click, enablePatches, patchSave, NY_NOON } from './helpers';

const OUT = path.join(__dirname, '../../screenshots/hashtag-build');
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };
const FORTUNE = 21_473;

async function assertLogoClear(page: Page) {
  const logo = await tid(page, 'wordmark').boundingBox();
  const pill = await tid(page, 'status-pill').boundingBox();
  expect(logo && pill, 'wordmark and status pill should be visible').toBeTruthy();
  expect(pill!.x, 'status pill overlaps the PRICELIFE wordmark').toBeGreaterThanOrEqual(logo!.x + logo!.width);
}

test('390x844: home profile chip, profile #Scrappy, leaderboard tags', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    baseURL: info.project.use.baseURL ?? baseURL,
    serviceWorkers: 'block',
  });
  await ctx.route('**/*', (route) => {
    const url = route.request().url();
    const u = new URL(url);
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (local) return route.continue();
    if (/supabase\.co|pricelife\.app/i.test(url)) return route.abort();
    return route.abort();
  });
  const page = await ctx.newPage();
  await page.route(/supabase\.co\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = (req.url().match(/rpc\/([a-z_]+)/) || [])[1] || '';
    const body = req.postDataJSON() || {};
    const ok = (d: unknown) => route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(d) });
    const profile = { nickname: 'Dave', tag: null, character: 'char1', outfit: 0, hidden: false, use_profile: true, name_status: 'ok', suggestion: null };
    const row = (name: string, character: string, wealth: number, rank: number, me: boolean) => ({
      rank, name, tag: null, character, outfit: 0, value: wealth, wealth, tier: wealth >= 600_000 ? 2 : wealth >= 5_000 ? 1 : 0, me,
    });
    const top = [
      row('Kay', 'char2', 720_000, 1, false),
      row('Amanda', 'char4', 55_000, 2, false),
      row('Dave', 'char1', FORTUNE, 3, true),
    ];
    if (fn === 'lb_whoami') return ok({ registered: true, profile, wealth: FORTUNE });
    if (fn === 'lb_wealth_board') return ok({ period: body.p_period, day: '2026-11-23', week: '2026-11-23', count: 3, top, me: { value: FORTUNE, rank: 3, wealth: FORTUNE, listed: true }, profile });
    if (fn === 'lb_board') return ok({ period: body.p_period, day: '2026-11-23', week: '2026-11-23', server_now: new Date().toISOString(), count: 3, top: top.map((r) => ({ ...r, points: r.wealth })), me: { points: 0, rank: 3, listed: true, today_submitted: false }, profile });
    if (fn === 'lb_check_name' || fn === 'lb_claim_name' || fn === 'lb_profile') return ok(profile);
    if (fn === 'lb_wealth' || fn === 'lb_wealth_seed') return ok({ wealth: FORTUNE, seeded: true, today: 0, week: 0, all: FORTUNE, day: '2026-11-23' });
    if (fn === 'lb_percentile') return ok({ pct: null, reason: 'few_players', players: 3 });
    return ok({});
  });

  await enablePatches(page);
  await page.addInitScript(() => localStorage.setItem('pricelife.lb.net', '1'));
  await open(page, { now: NY_NOON(2026, 11, 23), fresh: true });
  await onboard(page, 'Dave', 'char1');
  await patchSave(page, `s.fortune = ${FORTUNE}; s.highestTierSeen = 1; s.run = null; s.pendingUpgrade = null;`);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect(tid(page, 'btn-menu')).toBeVisible();
  await expect(tid(page, 'map-vehicle')).toBeVisible();
  // home no longer shows the tier/progress bar
  await expect(page.locator('[data-testid="tier-progress"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="tier-name"]')).toHaveCount(0);
  await page.waitForTimeout(400);
  await assertLogoClear(page);
  await page.screenshot({ path: path.join(OUT, '01-home.png'), animations: 'disabled' });

  // tapping the character/vehicle on the road opens Profile
  await click(page, 'map-vehicle');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible();

  // avatar chip also opens Profile
  await click(page, 'btn-menu');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  await expect(tid(page, 'profile-name')).toHaveText('Dave');
  await expect(tid(page, 'profile-tag')).toHaveText('#Scrappy');
  await expect(tid(page, 'profile-tag-progress')).toHaveText('$21.5K / $40K to #Paid');
  await expect(page.locator('[data-testid="screen-profile"]')).not.toContainText('LEVEL ');
  await expect(page.locator('[data-testid="screen-profile"]')).not.toContainText('Wealth Hashtag');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '02-profile.png'), animations: 'disabled' });

  await click(page, 'btn-back');
  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'screen-leaderboard')).toBeVisible();
  await expect(tid(page, 'leaderboard-list')).toBeVisible();
  await expect(tid(page, 'lb-me')).toContainText('#Scrappy');
  await expect(page.locator('[data-testid="lb-row"]').first()).toContainText('#Bossin');
  await expect(page.locator('[data-testid="screen-leaderboard"]')).toContainText('#Paid');
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(OUT, '03-leaderboard.png'), animations: 'disabled' });
  await ctx.close();
});

test('360x640: status pill does not cover the wordmark E', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'run once from the phone-390 project');
  const ctx = await browser.newContext({
    viewport: { width: 360, height: 640 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    baseURL: info.project.use.baseURL ?? baseURL,
    serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  await enablePatches(page);
  await open(page, { now: NY_NOON(2026, 11, 23), fresh: true });
  await onboard(page, 'Dave', 'char1');
  await patchSave(page, `s.fortune = ${FORTUNE}; s.highestTierSeen = 1; s.run = null; s.pendingUpgrade = null;`);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await assertLogoClear(page);
  await page.screenshot({ path: path.join(OUT, '01-home-360.png'), animations: 'disabled' });
  await ctx.close();
});
