// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Preview screenshots for resume-modes (David, t425u).
// Writes to /workspace/screenshots/resume-modes/. E2E build + route abort: no live Supabase or SW.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, reducedMotion, NY_NOON } from './helpers';

const OUT = '/workspace/screenshots/resume-modes';
fs.mkdirSync(OUT, { recursive: true });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });

async function blockLive(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
}

async function stampExample(page: Page) {
  await page.evaluate(() => {
    if (document.getElementById('example-data-stamp')) return;
    const el = document.createElement('div');
    el.id = 'example-data-stamp';
    el.textContent = 'EXAMPLE DATA';
    el.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:2147483647;padding:6px 10px;border-radius:8px;background:rgba(7,10,30,0.88);color:#E8F7FF;font:700 11px ui-sans-serif,system-ui;letter-spacing:1.2px;border:1px solid #3DE0FF;pointer-events:none';
    document.body.appendChild(el);
  });
}

test.skip('Home Resume button keeps the same frozen time on the resumed question', async ({ page }) => {
  test.setTimeout(120_000);
  await blockLive(page);
  // 2026-11-19 is before Daily Price Ladder start, so Home shows Guess Game clearly.
  await open(page, { now: NY_NOON(2026, 11, 19), fresh: true });
  await onboard(page, 'Alex', 'char2');
  await reducedMotion(page);
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(tid(page, 'timer-secs')).toBeVisible();
  // Let a second or two tick so Resume shows a partial clock (not a fresh 0:10).
  await expect.poll(async () => Number((await tid(page, 'timer-secs').innerText()).trim()), { timeout: 12_000 }).toBeLessThan(10);
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible();
  const label = (await tid(page, 'btn-practice').getAttribute('aria-label')) ?? '';
  const m = /Resume 0:(\d{2})/.exec(label);
  expect(m, `Home Guess Game should say Resume with time left, got "${label}"`).toBeTruthy();
  const leftSecs = String(Number(m![1]));
  // Wall time passing must not drain the frozen clock.
  await page.waitForTimeout(2500);
  expect(await tid(page, 'btn-practice').getAttribute('aria-label')).toBe(label);
  await stampExample(page);
  await page.screenshot({ path: `${OUT}/home-resume.png`, animations: 'disabled' });
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(tid(page, 'timer-secs')).toHaveText(leftSecs, { timeout: 5000 });
  // Hold the clock for the photo so it cannot tick off the second we left with.
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(tid(page, 'timer-secs')).toHaveText(leftSecs);
  await stampExample(page);
  await page.screenshot({ path: `${OUT}/resumed-game.png`, animations: 'disabled' });
  expect((await tid(page, 'timer-secs').innerText()).trim()).toBe(leftSecs);
});
