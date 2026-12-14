// Opt-in push UI smoke + 390x844 screenshots. Uses e2e flags only (no live Supabase, no real permission).
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { tid, click, onboard, NY_NOON } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const OUT = 'screenshots/push';
fs.mkdirSync(OUT, { recursive: true });
const shot = async (page: Page, name: string, wait = 600) => {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};

async function openPush(page: Page, flags: Record<string, string> = {}) {
  const now = NY_NOON(2026, 11, 22);
  await page.addInitScript(([ms, flags]) => {
    if (!sessionStorage.getItem('e2e.init')) {
      localStorage.clear();
      sessionStorage.setItem('e2e.init', '1');
    }
    localStorage.setItem('pricelife.e2e.nowMs', String(ms));
    localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    for (const [k, v] of Object.entries(flags as Record<string, string>)) {
      localStorage.setItem('pricelife.e2e.' + k, v);
    }
  }, [now, flags] as const);
  await page.goto('/');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
}

test('opt-in prompt, settings toggle, iPhone hint, and a sample notification', async ({ page }) => {
  // 1. In-game opt-in prompt
  await openPush(page, { pushShot: 'prompt' });
  await expect(tid(page, 'push-prompt')).toBeVisible();
  await expect(tid(page, 'push-prompt-title')).toContainText('Never miss a Daily');
  await expect(tid(page, 'push-prompt-body')).toContainText('Daily Ladder');
  await expect(tid(page, 'btn-push-yes')).toBeVisible();
  await expect(tid(page, 'btn-push-later')).toBeVisible();
  await shot(page, '01-opt-in-prompt', 800);

  await click(page, 'btn-push-later');
  await expect(page.locator('[data-testid="push-prompt"]')).toHaveCount(0);

  // 2. Settings toggle (on)
  const settingsPage = await page.context().newPage();
  await openPush(settingsPage, { pushState: 'on' });
  await onboard(settingsPage, 'Riley');
  await click(settingsPage, 'nav-settings');
  await expect(tid(settingsPage, 'screen-settings')).toBeVisible();
  await expect(tid(settingsPage, 'toggle-push')).toBeVisible();
  await expect(tid(settingsPage, 'toggle-push')).toHaveAttribute('aria-checked', 'true');
  await expect(tid(settingsPage, 'push-settings-note')).toContainText('morning');
  await tid(settingsPage, 'toggle-push').scrollIntoViewIfNeeded();
  await shot(settingsPage, '02-settings-toggle', 700);
  await settingsPage.close();

  // 3. iPhone Add to Home Screen hint (settings, no dead toggle)
  const iosPage = await page.context().newPage();
  await openPush(iosPage, { pushIos: '1' });
  await onboard(iosPage, 'Riley');
  await click(iosPage, 'nav-settings');
  await expect(tid(iosPage, 'push-homescreen-hint')).toBeVisible();
  await expect(iosPage.locator('[data-testid="toggle-push"]')).toHaveCount(0);
  await expect(tid(iosPage, 'push-settings-hint')).toContainText('Add to Home Screen');
  await tid(iosPage, 'push-homescreen-hint').scrollIntoViewIfNeeded();
  await shot(iosPage, '03-iphone-homescreen-hint', 700);
  await iosPage.close();

  // 4. Sample notification banner over the title screen
  const banner = await page.context().newPage();
  await openPush(banner, { pushShot: 'banner' });
  await expect(tid(banner, 'push-banner-shot')).toBeVisible();
  await expect(tid(banner, 'push-banner-shot')).toContainText("Today's Daily Ladder is ready");
  await shot(banner, '04-sample-notification', 800);
  await banner.close();
});
