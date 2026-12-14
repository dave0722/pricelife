/** Catalog v3 question screens at phone size (390 wide) -> screenshots/items-revamp/. */
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, answer, currentItemId, ITEMS, trackErrors } from './helpers';

// [NY date, question number, expected item, file]: items whose art was a stand-in emoji before the art audit
const SHOTS: [number, number, number, number, string, string][] = [
  [2026, 11, 21, 3, 'v3-blender', '04-blender-fixed-390-centered'],
  [2026, 11, 25, 8, 'v3-air-fryer', '05-air-fryer-fixed-390-centered'],
  [2026, 11, 26, 7, 'v3-f-35-fighter-jet', '06-f-35-fixed-390-centered'],
  [2026, 12, 16, 2, 'v3-hoodie', '07-hoodie-fixed-390-centered'],
];

for (const [y, m, d, q, want, file] of SHOTS) {
  test(`v3 art on the question screen: ${want} (${y}-${m}-${d} Q${q})`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone-390', 'phone-390 only');
    const errors = trackErrors(page);
    await open(page, { now: NY_NOON(y, m, d) });
    await onboard(page);
    await click(page, 'btn-daily');
    for (let i = 1; i < q; i++) await answer(page, i % 2 === 0);
    await expect(tid(page, 'choice-5')).toBeVisible();
    expect(await currentItemId(page)).toBe(want);
    await expect(tid(page, 'item-desc')).toHaveCount(0);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `screenshots/items-revamp/${file}.png` });
    console.log('shot', file, ITEMS[want].name);
    expect(errors.filter((e) => !/Failed to load resource|WebSocket/i.test(e))).toEqual([]);
  });
}

// The pedestal (beam + pad SVG) and the item picture share one centre line, which is the screen centre, at every width.
for (const [w, h] of [[360, 740], [390, 844], [430, 932], [1280, 800]] as const) {
  test(`item picture centred over the pad at ${w}x${h}`, async ({ page }) => {
    test.skip(test.info().project.name !== 'phone-390', 'phone-390 only');
    await page.setViewportSize({ width: w, height: h });
    await open(page, { now: NY_NOON(2026, 11, 21) });
    await onboard(page);
    await click(page, 'btn-daily');
    await expect(tid(page, 'choice-5')).toBeVisible();
    await page.waitForTimeout(900);
    const r = await page.evaluate(() => {
      const img = document.querySelector('[data-testid^="item-image-"]') as HTMLElement;
      const ped = img.closest('[data-testid^="item-image-"]')!.parentElement!.parentElement!.parentElement!.parentElement!;
      const svg = ped.querySelector('svg')!.getBoundingClientRect();
      const choices = document.querySelector('[data-testid="choices"]')!.getBoundingClientRect();
      // the image's layout box (offsets ignore the sway transform)
      let x = 0, el: HTMLElement | null = img; while (el) { x += el.offsetLeft; el = el.offsetParent as HTMLElement | null; }
      return { img: x + img.offsetWidth / 2, svg: svg.left + svg.width / 2, choices: choices.left + choices.width / 2 };
    });
    console.log(w, JSON.stringify(r));
    expect(Math.abs(r.img - r.svg)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(r.svg - r.choices)).toBeLessThanOrEqual(1.5);
  });
}
