/**
 * David, Nov 22 2026 9:53 / 9:54 PM: a labeled SHARE GAME WITH FRIENDS button on Home next to Showdown 1v1,
 * clear of the logo and the other buttons at 390x844 and 375x667. Native share sheet, else copy the line + link.
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON } from './helpers';
const OUT = 'screenshots/faster-wealth';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));
const overlap = (a: any, b: any) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

for (const [w, h] of [[390, 844], [375, 667]] as const) {
  test(`Home: SHARE GAME WITH FRIENDS, visible and clear at ${w}x${h}`, async ({ browser }, info) => {
    test.skip(info.project.name !== 'phone-390', 'phone-390 only');
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
    const page = await ctx.newPage();
    await open(page, { now: T0 });
    await onboard(page, 'David', 'char1');
    const btn = tid(page, 'btn-share-app');
    await expect(btn).toBeVisible();
    await expect(btn).toContainText(/share game with friends/i);
    const b = (await btn.boundingBox())!;
    // next to Showdown (David 9:54 PM): same row, same size; the label is not cut off
    const sd = (await tid(page, 'nav-showdown').boundingBox())!;
    expect(Math.abs(sd.y - b.y)).toBeLessThan(2); expect(Math.abs(sd.height - b.height)).toBeLessThan(2); expect(Math.abs(sd.width - b.width)).toBeLessThan(2);
    const cut = await btn.evaluate((el) => [...el.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && /share game with friends/i.test(d.textContent || '')).map((d) => d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1));
    expect(cut).toEqual([false]);
    const sdCut = await tid(page, 'nav-showdown').evaluate((el) => [...el.querySelectorAll('div')].filter((d) => d.childElementCount === 0 && /showdown 1v1/i.test(d.textContent || '')).map((d) => d.scrollHeight > d.clientHeight + 1 || d.scrollWidth > d.clientWidth + 1));
    expect(sdCut).toEqual([false]);
    expect(b.y + b.height).toBeLessThanOrEqual(h);
    for (const id of ['nav-home', 'screen-title', 'btn-road', 'nav-hol']) { const o = await tid(page, id).boundingBox(); if (o) expect(overlap(b, o), id).toBe(false); }
    const logo = await page.locator('[aria-label="PriceLife"], [data-testid="wordmark"]').first().boundingBox().catch(() => null);
    if (logo) expect(overlap(b, logo)).toBe(false);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/home-share-game-with-friends-${w}x${h}.png` });
    await page.evaluate(() => { const g: any = window; g.__shared = null; (navigator as any).share = async (d: any) => { g.__shared = d; }; });
    await click(page, 'btn-share-app');
    await expect.poll(() => page.evaluate(() => (window as any).__shared)).toEqual({ title: 'PriceLife', text: 'Guess the price before time runs out. Can you beat me?', url: 'https://pricelife.app' });
    await page.evaluate(() => { const g: any = window; g.__pricelifeNoWebShare = true; g.__copied = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { g.__copied = t; } } }); });
    await click(page, 'btn-share-app');
    await expect.poll(() => page.evaluate(() => (window as any).__copied)).toBe('Guess the price before time runs out. Can you beat me? https://pricelife.app');
    await ctx.close();
  });
}
