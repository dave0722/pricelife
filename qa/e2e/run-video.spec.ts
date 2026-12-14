// Records a full 10-question 6-choice daily run (→ summary → share card) at a phone viewport.
//   VIDEO=1 npx playwright test run-video --project=phone-390 --workers=1 && (ffmpeg step is in scripts/make-run-video.sh)
import { test, expect } from '@playwright/test';
import { open, onboard, tid, NY_NOON, press, click, currentItemId, ITEMS, choiceFor, How } from './helpers';
test.skip(!process.env.VIDEO, 'set VIDEO=1');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, video: { mode: 'on', size: { width: 390, height: 844 } } });

test('daily run video', async ({ page, context }) => {
  test.setTimeout(240_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  await open(page, { now: NY_NOON(2026, 11, 20) });
  await onboard(page, 'David', 'char1');
  await page.waitForTimeout(800);
  await page.locator('[data-testid="btn-daily"]').click({ force: true });
  const plan: How[] = [true, 'near', 'close', 'p80', false, true, 'near', 'p40', 'close', true];
  for (let i = 0; i < 10; i++) {
    await expect(tid(page, 'choice-5')).toBeVisible();
    await page.waitForTimeout(1500 + (i % 3) * 500); // "think" so the timer bar visibly drains
    const id = await currentItemId(page);
    const h = plan[i]; const c = await choiceFor(page, ITEMS[id].price, typeof h === 'boolean' ? h : [h, 'near', 'p80', 'p40', 'close']);
    await click(page, `choice-${c.index}`);
    await expect(tid(page, 'screen-result')).toBeVisible();
    await page.waitForTimeout(2100);
    await press(page, 'btn-next');
    for (;;) {
      const up = tid(page, 'screen-upgrade');
      await expect(up.or(page.locator('[data-testid="screen-round"], [data-testid="screen-summary"]').first())).toBeVisible();
      if (await up.isVisible()) { await page.waitForTimeout(2200); await press(page, 'btn-upgrade-continue'); continue; }
      break;
    }
  }
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await page.waitForTimeout(3500);
  await page.locator('[data-testid="btn-share"]').click({ force: true });
  await tid(page, 'share-text').scrollIntoViewIfNeeded();
  await page.waitForTimeout(2000);
  const v = page.video()!;
  await page.close();
  require('fs').copyFileSync(await v.path(), 'qa/results/run.webm');
});
