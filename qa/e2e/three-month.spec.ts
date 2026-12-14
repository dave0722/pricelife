/**
 * Three-month road (David, Nov 22 2026 10:18 PM). Local E2E build only (no live Supabase).
 * 390x844 screenshots: a 10-right Higher or Lower game over with the new pay, Home at $0 (skateboard at $5K),
 * Journey on the respaced rides. Into screenshots/three-month/.
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave } from './helpers';
const OUT = 'screenshots/three-month';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));

test('3-month road: bigger early pay, respaced rides (390x844)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await enablePatches(page);
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/01-home-start-12-per-pt-390x844.png` });
  // Higher or Lower from $0: 10 right, then 3 misses -> 10 RIGHT = 3x CASH, first-day ceiling $250K
  const hook = () => page.evaluate(() => (globalThis as any).__pricelifeHol?.() ?? { phase: 'none' });
  await click(page, 'nav-hol');
  await expect(tid(page, 'screen-hol')).toBeVisible();
  for (let k = 0; k < 13; k++) {
    await expect.poll(async () => (await hook()).phase, { timeout: 8000 }).toBe('ask');
    const h = await hook(); const right = k < 10;
    await tid(page, ((h.b > h.a) === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-right-bonus')).toContainText('10 RIGHT = 3x CASH!', { timeout: 10000 });
  await expect(tid(page, 'hol-earned')).toContainText(/250K|250,000/);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/02-higher-lower-10-right-3x-new-pay-390x844.png` });
  // Journey: an 8-month-road save at $3.6M keeps its moped (new moped = $5M); the road lists the respaced rides per stop
  await patchSave(page, 's.fortune = 3600000; s.highestTierSeen = 3; s.rideFloor = 3; s.run = null; s.pendingUpgrade = null;');
  await click(page, 'hol-home').catch(() => {});
  await click(page, 'nav-journey');
  await expect(tid(page, 'screen-journey')).toBeVisible();
  await expect(tid(page, 'journey-ride')).toContainText('Moped');
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/03-journey-moped-kept-390x844.png` });
  await tid(page, 'journey-tier-broke').scrollIntoViewIfNeeded();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/04-journey-road-rides-per-stop-390x844.png` });
  await ctx.close();
});
