// Trillionaire = a big hovering rocket in the top-right of the Home sky (David, Nov 21 2:39 PM: "Just stick with a
// bigger, hovering rocket instead of moon"). No dashed lines, no moon.
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, enablePatches, patchSave, NY_NOON } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/rocket-top');
const T = NY_NOON(2026, 11, 21);
const BILLION = `s.fortune = 200000000000; s.stats.dailyPoints = 60000; s.stats.outfitFloor = 4; s.highestTierSeen = 8; s.pendingUpgrade = null; s.run = null;`;
const TRILLION = `s.fortune = 1500000000000; s.stats.dailyPoints = 90000; s.stats.outfitFloor = 4; s.highestTierSeen = 9; s.pendingUpgrade = null; s.run = null;`;

async function toTop(page: Page) {
  await page.waitForTimeout(700);
  await expect.poll(async () => page.evaluate(() => { const s = document.querySelector('[data-testid="map-scroll"]') as any; s.scrollTop = 0; return s.scrollTop; })).toBe(0);
  await page.waitForTimeout(400);
}
const rect = (page: Page, sel: string) => page.evaluate((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, w: r.width, h: r.height }; }, sel);
const overlap = (a: any, b: any) => a.x < b.r && a.r > b.x && a.y < b.b && a.b > b.y;

test('big hovering rocket sits top-right beside the Trillionaire tier; becomes the player once reached', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'visual check is on the phone-390 project');
  test.setTimeout(180_000);
  fs.mkdirSync(OUT, { recursive: true });
  for (const who of ['fresh', 'billionaire', 'trillionaire'] as const) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: who === 'fresh' ? 4 : 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
    const page = await ctx.newPage();
    await enablePatches(page);
    await open(page, { now: T, fresh: true });
    await onboard(page, 'David', 'char1');
    if (who === 'billionaire') await patchSave(page, BILLION);
    if (who === 'trillionaire') await patchSave(page, TRILLION);
    await toTop(page);
    await expect(page.locator('[data-testid="moon"], [data-testid="moon-mansion"], [data-testid="sky-path"]')).toHaveCount(0);
    const sel = who === 'trillionaire' ? '[data-top-rocket="player"]' : '[data-testid="top-rocket"]';
    await expect(page.locator('[data-top-rocket]')).toHaveCount(1); // never two big rockets
    const rk = await rect(page, sel);
    const card = await rect(page, '[data-testid="milestone-trillionaire"]');
    const node = await rect(page, '[data-testid="node-trillionaire"]');
    const header = await rect(page, '[data-testid="screen-title"]');
    const footer = await rect(page, '[data-testid="btn-daily"]');
    expect(rk.h).toBeGreaterThan(55); // bigger than the road marker
    expect(rk.x).toBeGreaterThan(390 / 2);
    expect(rk.r).toBeLessThanOrEqual(390);
    expect(rk.y - 6).toBeGreaterThan(header.b); // incl. hover travel
    expect(rk.b + 30).toBeLessThan(footer.y); // incl. flame
    expect(rk.x - node.r).toBeLessThan(60);
    expect(overlap(card, rk)).toBe(false);
    expect(await page.locator(sel).evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
    const hov = await page.evaluate((s) => { const cs = getComputedStyle(document.querySelector(s)!.querySelector('[data-testid="top-rocket-hover"]')!); return { n: cs.animationName, d: cs.animationDuration }; }, sel);
    expect(hov).toEqual({ n: 'pl-challenges-bob', d: '2.3s' });
    const op = await tid(page, 'milestone-trillionaire').evaluate((el) => getComputedStyle(el).opacity);
    expect(op).toBe(who === 'trillionaire' ? '1' : '0.88');
    if (who === 'billionaire') {
      // marker waits at the Mogul stop, the level below Trillionaire (no path to the rocket; 10 levels since Nov 22)
      const v = await rect(page, '[data-testid="map-vehicle"]');
      const bn = await rect(page, '[data-testid="node-mogul"]');
      expect(Math.abs(v.x + v.w / 2 - (bn.x + bn.w / 2))).toBeLessThan(4);
    }
    if (who === 'trillionaire') {
      await expect(tid(page, 'map-vehicle')).toHaveAttribute('aria-label', 'Rocket ship');
      await page.screenshot({ path: path.join(OUT, '03-reached.png') });
    }
    if (who === 'fresh') {
      await page.screenshot({ path: path.join(OUT, '01-home-top.png'), scale: 'css' });
      await page.screenshot({ path: path.join(OUT, '02-closeup.png'), clip: { x: card.x - 6, y: rk.y - 14, width: 390 - card.x + 6, height: rk.h + 50 } });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="top-rocket-hover"]')!).animationName)).toBe('none');
    }
    await ctx.close();
  }
});
