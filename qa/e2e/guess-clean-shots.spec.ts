// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * Guess Game (and the same summary for archive) essentials cleanup (David, t432u).
 * Shots at /workspace/screenshots/guess-clean/. No live Supabase, including the service worker.
 * These are Guess Game results (header "Guess Game Done!"), not a Daily Run.
 */
import { test, expect, Page, Route } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave, playRun, press } from './helpers';

const OUT = '/workspace/screenshots/guess-clean';
fs.mkdirSync(OUT, { recursive: true });
const TODAY = '2026-11-23';
const T0 = NY_NOON(2026, 11, 23);

test.use({ deviceScaleFactor: 2 });

async function blockLive(page: Page, allowClaim: { on: boolean }) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route: Route) => {
    const url = route.request().url();
    // Guess Game has no today-board rank. Do not invent one.
    if (/\/rpc\/lb_check_name/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true, suggestion: null }) });
      return;
    }
    if (/\/rpc\/lb_claim_name|\/rpc\/lb_profile/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      let name = 'Tester';
      try { const body = route.request().postDataJSON() as { p_name?: string }; if (body?.p_name) name = body.p_name; } catch {}
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ nickname: name, tag: null, character: 'char2', hidden: false, name_status: 'ok' }),
      });
      return;
    }
    await route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('pricelife.lb.net', '1');
    (globalThis as any).__pricelifeNoWebShare = true;
  });
}

async function throughUpgrade(page: Page) {
  for (let i = 0; i < 6; i++) {
    const up = tid(page, 'screen-upgrade');
    const sum = tid(page, 'screen-summary');
    await expect(up.or(sum)).toBeVisible({ timeout: 15_000 });
    if (await up.isVisible()) { await press(page, 'btn-upgrade-continue'); continue; }
    break;
  }
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
}

async function playGuess(page: Page, name: string) {
  await enablePatches(page);
  await open(page, { now: T0, fresh: true, fast: true });
  await onboard(page, name);
  await patchSave(page, `s.settings = Object.assign({}, s.settings, { reducedMotion: true });`);
  await playRun(page, 'practice', true);
  await throughUpgrade(page);
}

async function inView(page: Page, id: string) {
  const box = (await tid(page, id).boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y, id).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, id).toBeLessThanOrEqual(vp.height + 2);
}

test.skip('01 Guess Game 390x844 with first-name prompt', async ({ page }) => {
  const allowClaim = { on: false };
  await page.setViewportSize({ width: 390, height: 844 });
  await blockLive(page, allowClaim);
  await playGuess(page, 'Tester');
  await expect(page.getByText(/guess game done/i).first()).toBeVisible();
  await expect(page.getByText(/daily #\d+/i)).toHaveCount(0);
  await expect(tid(page, 'summary-run-score')).toBeVisible();
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="summary-wealth"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="summary-journey"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="btn-challenge-1v1"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="btn-challenge"]')).toHaveCount(0);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'first-name-prompt-headline')).toContainText('Pick a name to join the leaderboard');
  await expect(tid(page, 'first-name-prompt-headline')).not.toContainText('You beat');
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  for (const id of ['summary-run-score', 'first-name-prompt', 'btn-share', 'btn-summary-continue']) await inView(page, id);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/01-guess-390x844-prompt.png` });
});

test.skip('02 Guess Game 360x640 with first-name prompt still fits', async ({ page }) => {
  const allowClaim = { on: false };
  await page.setViewportSize({ width: 360, height: 640 });
  await blockLive(page, allowClaim);
  await playGuess(page, 'Tester');
  await expect(page.getByText(/guess game done/i).first()).toBeVisible();
  await expect(page.getByText(/daily #\d+/i)).toHaveCount(0);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  for (const id of ['summary-run-score', 'first-name-prompt', 'btn-share', 'btn-summary-continue']) await inView(page, id);
  const scroll = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="screen-summary"]');
    if (!el) return { sh: 0, ch: 0 };
    return { sh: (el as HTMLElement).scrollHeight, ch: (el as HTMLElement).clientHeight };
  });
  expect(scroll.sh, 'Guess Game result should not need to scroll').toBeLessThanOrEqual(scroll.ch + 2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/02-guess-360x640-prompt.png` });
});

test.skip('03 Guess Game 390x844 named player, no prompt', async ({ page }) => {
  const allowClaim = { on: true };
  await page.setViewportSize({ width: 390, height: 844 });
  await blockLive(page, allowClaim);
  await playGuess(page, 'Dana');
  await expect(page.getByText(/guess game done/i).first()).toBeVisible();
  await expect(page.getByText(/daily #\d+/i)).toHaveCount(0);
  await expect(tid(page, 'summary-run-score')).toBeVisible();
  await expect(page.locator('[data-testid="first-name-prompt"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  for (const id of ['summary-run-score', 'btn-share', 'btn-summary-continue']) await inView(page, id);
  const scroll = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="screen-summary"]');
    if (!el) return { sh: 0, ch: 0 };
    return { sh: (el as HTMLElement).scrollHeight, ch: (el as HTMLElement).clientHeight };
  });
  expect(scroll.sh, 'named Guess Game result should not need to scroll').toBeLessThanOrEqual(scroll.ch + 2);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/03-guess-390x844-named.png` });
});

test.afterAll(() => {
  fs.writeFileSync(`${OUT}/EXAMPLE-DATA.txt`,
    'Preview only. Guess Game results (not a Daily Run). No today-board rank or percentile is shown because Guess Game has no today board; none was invented. The wealth hashtag, if present, comes from the seeded/earned fortune on this device. The named-player shot claims the name through a mocked lb_claim_name, not live Supabase.\n');
});
