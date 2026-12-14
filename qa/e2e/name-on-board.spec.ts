/**
 * The name picked on first run is claimed immediately and shown on the leaderboard.
 * Every Supabase call is answered locally (e2e-guard on). Nothing reaches the live project.
 */
import { test, expect, Page } from '@playwright/test';
import * as path from 'path';
import * as fs from 'fs';
import { open, tid, click, NY_NOON } from './helpers';

const OUT = path.join(__dirname, '../../screenshots/name-on-board');
fs.mkdirSync(OUT, { recursive: true });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };

test('390x844: pick a name and it shows on the leaderboard (mocked API, no live writes)', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL ?? baseURL });
  const page = await ctx.newPage();

  let claimed: { nickname: string; character: string; outfit: number } | null = null;
  await page.route(/supabase\.co\//, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = (req.url().match(/rpc\/([a-z_]+)/) || [])[1] || '';
    const body = req.postDataJSON() || {};
    const ok = (d: unknown) => route.fulfill({ status: 200, headers: CORS, body: JSON.stringify(d) });
    const profile = claimed
      ? { nickname: claimed.nickname, tag: null, character: claimed.character, outfit: claimed.outfit, hidden: false, use_profile: true, name_status: 'ok', suggestion: null }
      : null;
    if (fn === 'lb_check_name') return ok({ available: true, reason: null, name: body.p_name });
    if (fn === 'lb_claim_name' || fn === 'lb_profile') {
      claimed = { nickname: body.p_name, character: body.p_character, outfit: body.p_outfit ?? 0 };
      return ok({ nickname: claimed.nickname, tag: null, character: claimed.character, outfit: claimed.outfit, hidden: false, use_profile: true, name_status: 'ok', suggestion: null });
    }
    if (fn === 'lb_whoami') return ok(claimed ? { registered: true, profile, wealth: 0 } : { registered: false });
    if (fn === 'lb_wealth_board') {
      const row = claimed ? [{ rank: 1, name: claimed.nickname, tag: null, character: claimed.character, outfit: claimed.outfit, value: 0, wealth: 0, tier: 0, me: true }] : [];
      return ok({ period: body.p_period, day: '2026-11-22', week: '2026-11-16', count: row.length, top: row, me: claimed ? { value: 0, rank: 1, wealth: 0, listed: true } : null, profile });
    }
    if (fn === 'lb_board') {
      const row = claimed ? [{ rank: 1, name: claimed.nickname, tag: null, character: claimed.character, outfit: claimed.outfit, points: 0, me: true }] : [];
      return ok({ period: body.p_period, day: '2026-11-22', week: '2026-11-16', server_now: new Date().toISOString(), count: row.length, top: row, me: claimed ? { points: 0, rank: 1, listed: true, today_submitted: false } : null, profile });
    }
    if (fn === 'lb_wealth' || fn === 'lb_wealth_seed') return ok({ wealth: 0, seeded: true, today: 0, week: 0, all: 0, day: '2026-11-22' });
    if (fn === 'lb_percentile') return ok({ pct: null, reason: 'no_score', players: null });
    return ok({});
  });

  await open(page, { now: NY_NOON(2026, 11, 22), fresh: true });
  await page.evaluate(() => localStorage.setItem('pricelife.lb.net', '1'));

  await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'nav-settings');
  await click(page, 'btn-change-character');
  await expect(tid(page, 'screen-character')).toBeVisible();
  await click(page, 'char2');
  await tid(page, 'input-nickname').fill('Dana');
  await expect(tid(page, 'btn-continue')).toBeEnabled();
  await page.screenshot({ path: path.join(OUT, '01-pick-name.png') });

  await click(page, 'btn-continue');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect.poll(() => claimed?.nickname ?? null).toBe('Dana');

  await click(page, 'nav-leaderboard');
  await expect(tid(page, 'screen-leaderboard')).toBeVisible();
  await expect(tid(page, 'lb-me-name')).toContainText('Dana');
  await expect(page.getByText('Dana').first()).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '02-name-on-board.png') });
  await ctx.close();
});
