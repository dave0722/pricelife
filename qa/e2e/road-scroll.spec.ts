/**
 * Scrollable Road to Riches (David, Nov 22 2026 10:56 PM: "Make sure they show when you scroll, the game buttons stay fixed").
 * Local E2E build only. The road scrolls (touch too) from the Broke start to the rocket; the progress row, Ladder card, game
 * buttons and tabs stay put; on open the road is scrolled to the player's level.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, NY_NOON, enablePatches, patchSave } from './helpers';
const OUT = 'screenshots/road-scroll';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));
const box = async (page: Page, id: string) => (await tid(page, id).boundingBox())!;
const scrollTop = (page: Page) => page.evaluate(() => (document.querySelector('[data-testid="map-scroll"]') as any).scrollTop as number);
// set scrollTop directly: RN-web replaces the node's scrollTo with its own ({ x, y } -> {top} reads as y = 0)
const scrollMap = (page: Page, top: number) => page.evaluate((t) => { (document.querySelector('[data-testid="map-scroll"]') as any).scrollTop = t; }, top);
const maxTop = (page: Page) => page.evaluate(() => { const s = document.querySelector('[data-testid="map-scroll"]') as any; return s.scrollHeight - s.clientHeight; });
const BUTTONS = ['btn-ladder', 'btn-road', 'nav-hol', 'nav-showdown', 'btn-share-app'];

async function setup(page: Page, fortune: number, tierSeen: number) {
  await enablePatches(page);
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await patchSave(page, `s.fortune = ${fortune}; s.highestTierSeen = ${tierSeen}; s.rideFloor = 0; s.run = null; s.pendingUpgrade = null;`);
  await expect(tid(page, 'milestone-broke')).toBeAttached();
  await page.waitForTimeout(1200);
}
/** the node is fully between the header and the fixed footer */
async function inRoadWindow(page: Page, id: string) {
  const n = await box(page, id); const foot = await box(page, 'btn-ladder'); const title = await box(page, 'screen-title');
  return n.y > title.y + title.height && n.y + n.height < foot.y - 4;
}

test('road scrolls start -> rocket, buttons fixed, opens on your level (390x844 + 375x667)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await setup(page, 41_000_000, 4); // Rich, SUV
  // opens scrolled to the player's level
  expect(await scrollTop(page)).toBeGreaterThan(0);
  expect(await inRoadWindow(page, 'node-rich')).toBe(true);
  await page.screenshot({ path: `${OUT}/01-open-on-your-level-rich-390x844.png` });
  const fixed = await Promise.all(BUTTONS.map((b) => box(page, b)));
  // bottom: Broke start + cabin (Starter) clear of the fixed footer
  await scrollMap(page, await maxTop(page)); await page.waitForTimeout(700);
  expect(await inRoadWindow(page, 'node-broke')).toBe(true);
  expect(await inRoadWindow(page, 'node-starter')).toBe(true);
  // Broke has no home and no standing figure once you are past it (David, Nov 22 11:21 PM); only your own walker while Broke
  await expect(tid(page, 'broke-figure')).toHaveCount(0);
  expect((await box(page, 'milestone-broke')).y + (await box(page, 'milestone-broke')).height).toBeLessThan((await box(page, 'btn-ladder')).y);
  await page.screenshot({ path: `${OUT}/02-road-bottom-broke-start-cabin-390x844.png` });
  // touch-drag the road (real touch gesture) from the bottom upward toward the middle
  const before = await scrollTop(page);
  const cdp = await ctx.newCDPSession(page);
  const tp = (type: string, y: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 195, y }] });
  await tp('touchStart', 200); for (let y = 200; y <= 420; y += 10) { await tp('touchMove', y); await page.waitForTimeout(16); } await tp('touchEnd', 420);
  await page.waitForTimeout(700);
  expect(await scrollTop(page)).toBeLessThan(before - 100);
  await scrollMap(page, Math.round((await maxTop(page)) / 2)); await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/03-road-middle-390x844.png` });
  // top: penthouse + rocket, Trillionaire tag below the title
  await scrollMap(page, 0); await page.waitForTimeout(700);
  expect(await inRoadWindow(page, 'node-trillionaire')).toBe(true);
  expect(await inRoadWindow(page, 'node-mogul')).toBe(true);
  await page.screenshot({ path: `${OUT}/04-road-top-rocket-390x844.png` });
  // the buttons never moved
  const after = await Promise.all(BUTTONS.map((b) => box(page, b)));
  after.forEach((a, i) => expect(Math.abs(a.y - fixed[i].y)).toBeLessThan(1));
  // Journey: Broke lists no home
  await page.click('[data-testid="nav-journey"]');
  await expect(tid(page, 'journey-tier-broke')).toBeAttached();
  await expect(tid(page, 'journey-tier-broke')).not.toContainText(/camper/i);
  await expect(tid(page, 'journey-tier-starter')).toContainText('Cabin');
  await ctx.close();

  // 375x667: a Starter player opens on the cabin; whole road reachable
  const c2 = await browser.newContext({ viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const p2 = await c2.newPage();
  await setup(p2, 9_000, 1);
  expect(await inRoadWindow(p2, 'node-starter')).toBe(true);
  await p2.screenshot({ path: `${OUT}/05-open-on-your-level-starter-375x667.png` });
  await scrollMap(p2, await maxTop(p2)); await p2.waitForTimeout(600);
  expect(await inRoadWindow(p2, 'node-broke')).toBe(true);
  await expect(tid(p2, 'broke-figure')).toHaveCount(0);
  await p2.screenshot({ path: `${OUT}/06-road-bottom-375x667.png` });
  await scrollMap(p2, 0); await p2.waitForTimeout(600);
  expect(await inRoadWindow(p2, 'node-trillionaire')).toBe(true);
  await p2.screenshot({ path: `${OUT}/07-road-top-375x667.png` });
  await c2.close();
});
