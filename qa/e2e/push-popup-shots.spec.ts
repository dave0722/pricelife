// Official 390x844 push pop-up screenshots for David (t402u).
// Writes to /workspace/screenshots/push-popup/. E2E build + route abort: no live Supabase,
// including from a service worker (e2e also skips SW registration when nowMs is set).
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { tid, NY_NOON } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const OUT = '/workspace/screenshots/push-popup';
fs.mkdirSync(OUT, { recursive: true });

async function blockLive(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
}

async function openShot(page: Page, shot: string) {
  const now = NY_NOON(2026, 11, 23);
  await blockLive(page);
  await page.addInitScript(([ms, shot]) => {
    if (!sessionStorage.getItem('e2e.init')) {
      localStorage.clear();
      sessionStorage.setItem('e2e.init', '1');
    }
    localStorage.setItem('pricelife.e2e.nowMs', String(ms));
    localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    localStorage.setItem('pricelife.e2e.pushShot', shot as string);
  }, [now, shot] as const);
  await page.goto('/');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
}

const shot = async (page: Page, name: string) => {
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${name}.png` });
};

test('a) Android/Chrome Allow pop-up', async ({ page }) => {
  await openShot(page, 'allow');
  await expect(tid(page, 'push-prompt')).toBeVisible();
  await expect(tid(page, 'push-prompt-title')).toContainText('Never miss a Daily');
  await expect(tid(page, 'push-prompt-body')).toContainText('Daily Ladder');
  await expect(tid(page, 'btn-push-yes')).toContainText(/allow/i);
  await expect(tid(page, 'btn-push-later')).toBeVisible();
  await shot(page, 'a-android-chrome-allow');
});

test('b) iPhone Safari Add-to-Home-Screen pop-up', async ({ page }) => {
  await openShot(page, 'homescreen');
  await expect(tid(page, 'push-homescreen-hint')).toBeVisible();
  await expect(tid(page, 'push-homescreen-title')).toContainText('Add PriceLife to your Home Screen');
  await expect(tid(page, 'push-step-share')).toContainText('Share');
  await expect(tid(page, 'push-step-add')).toContainText('Add to Home Screen');
  await expect(page.locator('[data-testid="btn-push-yes"]')).toHaveCount(0);
  await shot(page, 'b-iphone-safari-homescreen');
});

test('c) iPhone standalone Allow pop-up', async ({ page }) => {
  await openShot(page, 'standalone');
  await expect(tid(page, 'push-prompt')).toBeVisible();
  await expect(tid(page, 'btn-push-yes')).toContainText(/allow/i);
  await shot(page, 'c-iphone-standalone-allow');
});

test('d) in-app browser hint', async ({ page }) => {
  await openShot(page, 'inapp');
  await expect(tid(page, 'push-inapp-hint')).toBeVisible();
  await expect(tid(page, 'push-inapp-title')).toContainText('daily reminders');
  await expect(tid(page, 'push-inapp-body')).toContainText('TikTok');
  await expect(tid(page, 'btn-push-copy')).toBeVisible();
  await expect(page.locator('[data-testid="btn-push-yes"]')).toHaveCount(0);
  await shot(page, 'd-inapp-browser-hint');
});
