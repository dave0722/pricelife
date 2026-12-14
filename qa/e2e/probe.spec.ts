import { test, expect } from '@playwright/test';
import { open, onboard, tid, trackErrors, click, NY_NOON, press } from './helpers';
test.skip(!process.env.PROBE, 'probe only');
test('probe', async ({ page }) => {
  const errs = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: '/tmp/p-round.png' });
  await click(page, 'choice-0');
  await expect(tid(page, 'screen-result')).toBeVisible();
  await page.waitForTimeout(1600);
  await page.screenshot({ path: '/tmp/p-result.png' });
  console.log(errs.join('\n'));
});
