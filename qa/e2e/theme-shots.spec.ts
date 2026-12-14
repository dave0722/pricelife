// Title / round (timer) / result in each colour theme. THEMES=1 npx playwright test theme-shots --project=phone-390
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, pickChoice } from './helpers';
import { THEMES } from '../../src/ui/themes';
test.skip(!process.env.THEMES, 'set THEMES=1');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
for (const t of THEMES) {
  test(`theme ${t.id}`, async ({ page }) => {
    test.setTimeout(120_000);
    await open(page, { now: NY_NOON(2026, 11, 19) });
    await onboard(page, 'David', 'char1');
    await click(page, 'nav-settings');
    await click(page, `theme-${t.id}`);
    await expect(tid(page, `theme-${t.id}`)).toHaveAttribute('aria-checked', 'true').catch(() => {});
    await page.waitForTimeout(600);
    await page.screenshot({ path: `screenshots/themes/${t.id}-settings.png` });
    await page.reload();
    await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `screenshots/themes/${t.id}-1-title.png` });
    await click(page, 'btn-play');
    await click(page, 'btn-daily');
    await expect(tid(page, 'timer-ring')).toBeVisible();
    await page.waitForTimeout(3200);
    await page.screenshot({ path: `screenshots/themes/${t.id}-2-round.png` });
    await pickChoice(page, true);
    await page.waitForTimeout(1900);
    await page.screenshot({ path: `screenshots/themes/${t.id}-3-result.png` });
  });
}
