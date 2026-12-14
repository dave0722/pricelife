// 6-choice round + result (right / wrong) on a Pixel 7 viewport (412x915 @2.625). NEON=1 npx playwright test typed-shots --project=phone-390
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave, pickChoice } from './helpers';
test.skip(!process.env.NEON, 'set NEON=1');
const DIR = process.env.NEON_DIR || 'screenshots/neon';
/** zoomed wordmark crop (top bar) with padding so italic overhang + glow show. */
async function logo(page: any, path: string) {
  const b = await page.getByRole('heading', { name: 'PriceLife' }).first().boundingBox(); const px = b.width * 0.08, py = b.height * 0.15;
  await page.screenshot({ path, scale: 'device', clip: { x: Math.max(0, b.x - px), y: Math.max(0, b.y - py), width: b.width + 2 * px, height: b.height + 2 * py } });
}
// NEON_W / NEON_H override the viewport (e.g. 360x740 @3x for the 360-wide set).
const W = Number(process.env.NEON_W || 412), H = Number(process.env.NEON_H || 915);
test.use({ viewport: { width: W, height: H }, deviceScaleFactor: process.env.NEON_W ? 3 : 2.625, hasTouch: true, isMobile: true });
test('6-choice round + result', async ({ page }) => {
  test.setTimeout(120_000);
  await enablePatches(page);
  await open(page, { now: NY_NOON(2026, 11, 26) });
  await onboard(page, 'David', 'char1');
  await patchSave(page, `s.fortune = 185000; s.stats.dailyPoints = 9600; s.stats.rounds = 120; s.stats.correct = 92; s.daily.streak = 7; s.daily.lastDate = '2026-11-25';`);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: `${DIR}/2-round-choices.png` });
  await logo(page, `${DIR}/logo-check-round.png`);
  await pickChoice(page, ['near', 'p80']);
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${DIR}/3-result-choices-right.png` });
  await logo(page, `${DIR}/logo-check-result.png`);
  await click(page, 'btn-next');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(900);
  await pickChoice(page, false);
  await page.waitForTimeout(1900);
  await page.screenshot({ path: `${DIR}/3b-result-choices-wrong.png` });
});
