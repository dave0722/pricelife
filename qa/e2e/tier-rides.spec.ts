/**
 * One ride per level (David, Nov 22 2026 10:38 PM: "Have moped with comfortable, a suv with rich ..."). Local E2E build only.
 * 390x844: Home road with the 10 level stops (name, threshold, ride), Journey's road list, and the new SUV art (Rich).
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave } from './helpers';
const OUT = 'screenshots/tier-rides';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));
const scrollMap = (page: any, top: number) => page.evaluate((t: number) => { const s = document.querySelector('[data-testid="map-scroll"]') as any; s?.scrollTo({ top: t }); }, top);

test('10 levels, one ride each; SUV at Rich (390x844)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await enablePatches(page);
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  // a Rich player ($41M): the SUV on the road, levels up to Rich reached
  await patchSave(page, 's.fortune = 41000000; s.highestTierSeen = 4; s.rideFloor = 0; s.run = null; s.pendingUpgrade = null;');
  for (const id of ['broke', 'starter', 'gettingby', 'comfortable', 'rich', 'wealthy', 'elite', 'billionaire', 'mogul', 'trillionaire']) await expect(tid(page, `milestone-${id}`)).toBeAttached();
  await expect(tid(page, 'map-vehicle')).toHaveAttribute('aria-label', 'SUV');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${OUT}/01-home-road-rich-suv-390x844.png` });
  await scrollMap(page, 0); await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/02-home-road-top-levels-390x844.png` });
  // Journey: every level with its ride
  await click(page, 'nav-journey');
  await expect(tid(page, 'screen-journey')).toBeVisible();
  await expect(tid(page, 'journey-ride')).toContainText('SUV');
  await tid(page, 'journey-tier-broke').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/03-journey-levels-and-rides-390x844.png` });
  await ctx.close();
});
