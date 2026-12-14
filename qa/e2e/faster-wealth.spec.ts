/**
 * Faster wealth + 5 RIGHT = 2x CASH (David, Nov 22 2026 8:47 / 8:54 PM). Local E2E build only (no live Supabase).
 * 390x844 screenshots of the bigger payouts on results screens, the pop-up and the progress: screenshots/faster-wealth/.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, answer, NY_NOON, enablePatches, patchSave } from './helpers';
const OUT = 'screenshots/faster-wealth';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));

async function guessGame(page: Page, right: (i: number) => boolean) {
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  for (let i = 0; i < 12 && !(await tid(page, 'screen-summary').isVisible()); i++) await answer(page, right(i));
  await expect(tid(page, 'screen-summary')).toBeVisible();
}

test('5 right = 2x, 10 right = 3x on the results screen; bigger payouts and progress (390x844)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await enablePatches(page);
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  // Home Share button (Nov 22 9:23 PM): native share sheet with https://pricelife.app, else copy the line + link
  await expect(tid(page, 'btn-share-app')).toBeVisible();
  await page.waitForTimeout(900);
  await page.evaluate(() => { const w: any = window; w.__shared = null; (navigator as any).share = async (d: any) => { w.__shared = d; }; });
  await click(page, 'btn-share-app');
  await expect.poll(() => page.evaluate(() => (window as any).__shared)).toEqual({ title: 'PriceLife', text: 'Guess the price before time runs out. Can you beat me?', url: 'https://pricelife.app' });
  await page.evaluate(() => { const w: any = window; w.__pricelifeNoWebShare = true; w.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { w.__copied = t; } } }); });
  await click(page, 'btn-share-app');
  await expect.poll(() => page.evaluate(() => (window as any).__copied)).toBe('Guess the price before time runs out. Can you beat me? https://pricelife.app');
  await page.evaluate(() => { (window as any).__pricelifeNoWebShare = false; });
  // first session, $0: 7 right -> 5 RIGHT = 2x CASH!
  await guessGame(page, (i) => i % 3 !== 2);
  await expect(tid(page, 'right-bonus-pop')).toContainText('5 RIGHT = 2x CASH!', { timeout: 4000 });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/01-first-game-5-right-2x-390x844.png` });
  // a richer player ($5M): all right -> 10 RIGHT = 3x CASH!, payouts at the wealth rate
  await patchSave(page, 's.fortune = 5000000; s.highestTierSeen = 3; s.run = null; s.pendingUpgrade = null;');
  await guessGame(page, () => true);
  await expect(tid(page, 'right-bonus-pop')).toContainText('10 RIGHT = 3x CASH!', { timeout: 4000 });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/02-rich-10-right-3x-390x844.png` });
  // progress: home after the game
  await patchSave(page, 's.run = null; s.pendingUpgrade = null;');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/03-home-progress-390x844.png` });
  // Higher or Lower: 6 right then 3 misses -> game over with the pop-up
  const hook = () => page.evaluate(() => (globalThis as any).__pricelifeHol?.() ?? { phase: 'none' });
  await click(page, 'nav-hol');
  await expect(tid(page, 'screen-hol')).toBeVisible();
  for (let k = 0; k < 9; k++) {
    await expect.poll(async () => (await hook()).phase, { timeout: 8000 }).toBe('ask');
    const h = await hook(); const right = k < 6;
    await tid(page, ((h.b > h.a) === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-right-bonus')).toContainText('5 RIGHT = 2x CASH!', { timeout: 10000 });
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${OUT}/04-higher-lower-game-over-2x-390x844.png` });
  await ctx.close();
});
