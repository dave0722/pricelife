// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/** Combined smoke for the Nov 22 ship (faster wealth + 2x pop-up, push reminders, save codes, home share). Local E2E build only. */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, answer, NY_NOON } from './helpers';
const OUT = 'screenshots/ship-smoke';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));
test.skip('ship smoke 390x844: home share next to Showdown, 2x pop-up, settings save code + reminders', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await expect(tid(page, 'btn-share-app')).toContainText(/share game with friends/i);
  const a = (await tid(page, 'btn-share-app').boundingBox())!, b = (await tid(page, 'nav-showdown').boundingBox())!;
  expect(Math.abs(a.y - b.y)).toBeLessThan(2);
  await page.waitForTimeout(800); await page.screenshot({ path: `${OUT}/01-home.png` });
  await click(page, 'btn-practice');
  for (let i = 0; i < 12 && !(await tid(page, 'screen-summary').isVisible()); i++) await answer(page, i % 3 !== 2);
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await expect(tid(page, 'right-bonus-pop')).toContainText('5 RIGHT = 2x CASH!', { timeout: 4000 });
  await page.waitForTimeout(1200); await page.screenshot({ path: `${OUT}/02-summary-2x.png` });
  if (await tid(page, 'btn-push-later').isVisible().catch(() => false)) { await page.screenshot({ path: `${OUT}/02b-push-prompt.png` }); await click(page, 'btn-push-later'); }
  await page.waitForTimeout(500); await click(page, 'btn-summary-continue');
  if (await tid(page, 'btn-push-later').isVisible().catch(() => false)) await click(page, 'btn-push-later');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 8000 });
  await click(page, 'nav-settings');
  await expect(tid(page, 'screen-settings')).toBeVisible();
  await expect(tid(page, 'push-settings')).toBeVisible();
  await tid(page, 'save-code-panel').scrollIntoViewIfNeeded();
  await expect(tid(page, 'save-code-panel')).toBeVisible();
  await page.waitForTimeout(500); await page.screenshot({ path: `${OUT}/03-settings.png`, fullPage: true });
  await ctx.close();
});
