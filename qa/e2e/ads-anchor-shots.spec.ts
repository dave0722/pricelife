// Dark-theme 390-wide placement shots for the closable bottom anchor.
// Run: ANCHOR_SHOTS=1 npx playwright test ads-anchor-shots --project=phone-390 --workers=1
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { tid, click, NY_NOON } from './helpers';

test.skip(!process.env.ANCHOR_SHOTS, 'set ANCHOR_SHOTS=1 to capture anchor screenshots');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR || 2) });

const OUT = 'screenshots/ads';
fs.mkdirSync(OUT, { recursive: true });

async function shot(page: Page, name: string, wait = 800) {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

test('home with anchor, home after close, in-round with no ad', async ({ page }) => {
  test.setTimeout(120_000);
  const now = NY_NOON(2026, 11, 21);
  await page.addInitScript(([t]) => {
    if (!sessionStorage.getItem('e2e.init')) { localStorage.clear(); sessionStorage.setItem('e2e.init', '1'); }
    if (!localStorage.getItem('pricelife.e2e.nowMs')) {
      localStorage.setItem('pricelife.e2e.nowMs', String(t));
      localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    }
  }, [now] as const);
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
  // The reserved slot must sit above the tab bar, never over it.
  const boxes = await page.evaluate(() => {
    const ad = document.querySelector('[data-testid="anchor-ad"]')!.getBoundingClientRect();
    const tabs = document.querySelector('[data-testid="tab-bar"]')!.getBoundingClientRect();
    const close = document.querySelector('[data-testid="btn-anchor-ad-close"]')!.getBoundingClientRect();
    return { ad, tabs, close };
  });
  expect(boxes.ad.bottom).toBeLessThanOrEqual(boxes.tabs.top + 1);
  expect(boxes.close.width).toBeGreaterThanOrEqual(44);
  expect(boxes.close.height).toBeGreaterThanOrEqual(44);
  await shot(page, '05-home-anchor', 1200);

  await click(page, 'btn-anchor-ad-close');
  await expect(tid(page, 'anchor-ad')).toHaveCount(0);
  await expect(tid(page, 'tab-bar')).toBeVisible();
  await shot(page, '06-home-anchor-closed', 800);

  await click(page, 'btn-daily');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(tid(page, 'anchor-ad')).toHaveCount(0);
  await shot(page, '07-round-no-anchor', 1200);
});
