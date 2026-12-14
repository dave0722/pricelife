// Home (MapScreen) after shrinking the top banner ~15–20%, plus the bottom ad placeholder.
// Writes to /workspace/screenshots/home-banner/. E2E build + route abort: no live Supabase.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON } from './helpers';

const OUT = '/workspace/screenshots/home-banner';
fs.mkdirSync(OUT, { recursive: true });
const T = NY_NOON(2026, 11, 23);
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function blockLive(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
}

test('Home with the smaller top banner', async ({ page }) => {
  await blockLive(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'Alex', 'char2');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect(tid(page, 'screen-title')).toContainText(/road to riches/i);
  await expect(page.getByText('GUESS THE PRICE. UPGRADE YOUR LIFE.')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/home.png` });
});

test('Home with the bottom ad placeholder showing', async ({ page }) => {
  await blockLive(page);
  await page.addInitScript(([t]) => {
    if (!sessionStorage.getItem('e2e.init')) { localStorage.clear(); sessionStorage.setItem('e2e.init', '1'); }
    if (!localStorage.getItem('pricelife.e2e.nowMs')) {
      localStorage.setItem('pricelife.e2e.nowMs', String(t));
      localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    }
  }, [T] as const);
  await page.goto('/?adsMock=anchor');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
  await click(page, 'btn-play');
  await click(page, 'char2');
  await tid(page, 'input-nickname').fill('Alex');
  await click(page, 'btn-continue');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect(tid(page, 'anchor-ad')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'anchor-ad-placeholder')).toBeVisible();
  await expect(tid(page, 'tab-bar')).toBeVisible();
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/home-anchor.png` });
});
