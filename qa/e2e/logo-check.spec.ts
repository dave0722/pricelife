// Wordmark check (David, Nov 20: stray contour lines in P / R). NEON=1 npx playwright test logo-check --project=phone-390
// Captures the title-screen wordmark and the top-bar wordmark at device pixels on a Pixel 7 web viewport and an
// Android-sized 360x800 @3 viewport -> screenshots/logo/*.png (scripts/logo-check.py builds screenshots/neon/logo-check.png).
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, NY_NOON } from './helpers';
test.skip(!process.env.NEON, 'set NEON=1');
/** element box + padding, so italic overhang and glow are visible (the element box itself is tight). */
async function shot(page: any, loc: any, path: string) {
  const b = await loc.boundingBox(); const px = b.width * 0.08, py = b.height * 0.15;
  await page.screenshot({ path, scale: 'device', clip: { x: Math.max(0, b.x - px), y: Math.max(0, b.y - py), width: b.width + 2 * px, height: b.height + 2 * py } });
}
for (const [name, w, h, dpr] of [['pixel7', 412, 915, 2.625], ['android360', 360, 800, 3]] as const) {
  test.describe(name, () => {
    test.use({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true });
    test(`wordmark ${name}`, async ({ page }) => {
      fs.mkdirSync('screenshots/logo', { recursive: true });
      await open(page, { now: NY_NOON(2026, 11, 26) });
      await page.waitForTimeout(1500);
      const wm = page.getByRole('heading', { name: 'PriceLife' }).first();
      await expect(wm).toBeVisible();
      await shot(page, wm, `screenshots/logo/${name}-title.png`);
      await onboard(page, 'David', 'char1');
      await page.waitForTimeout(800);
      await shot(page, page.getByRole('heading', { name: 'PriceLife' }).first(), `screenshots/logo/${name}-topbar.png`);
    });
  });
}
