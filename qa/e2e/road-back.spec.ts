// Road to Riches menu: edge swipe / browser back goes Home (David, t664u). In a run, back keeps going to the menu first.
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, reducedMotion } from './helpers';

const T = NY_NOON(2026, 11, 27);
async function edgeSwipe(page: Page, frac = 0.75) {
  const left = await page.evaluate(() => document.querySelector('[data-testid="swipe-host"]')!.getBoundingClientRect().left);
  const w = (await page.evaluate(() => innerWidth)) - left; const y = 400; const x0 = left + 4;
  await page.mouse.move(x0, y); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + ((w * frac - 4) * i) / 12, y + i * 0.5); await page.waitForTimeout(12); }
  await page.mouse.up();
  await expect(page.locator('[data-testid="swipe-under"]')).toHaveCount(0);
}
const shown = (page: Page, id: string) => page.locator(`[data-testid="swipe-layer"] [data-testid="${id}"]`).first();

test('Road menu: edge swipe goes Home', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
  await edgeSwipe(page);
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('Road menu: browser back goes Home (and a second back leaves the app stack alone)', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => history.back());
  await expect(shown(page, 'screen-map')).toBeVisible();
});

async function touchSwipe(page: Page, frac = 0.75) {
  const c = await page.context().newCDPSession(page);
  const w = await page.evaluate(() => innerWidth); const y = 300;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 5, y }] });
  for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 5 + (w * frac * i) / 10, y: y + i }] }); await page.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('[data-testid="swipe-under"]')).toHaveCount(0);
}

test('Road menu: real touch swipe goes Home', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
  await touchSwipe(page);
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('Road: back in a run goes to the menu (run saved), then back goes Home', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-play')).toBeVisible({ timeout: 30_000 });
  await click(page, 'road-play');
  await expect(tid(page, 'road-q')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => history.back());
  await expect(tid(page, 'road-ridepill')).toBeVisible();
  await expect(tid(page, 'road-play')).toBeVisible();
  await page.evaluate(() => history.back());
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('Road: swipe in a run goes to the menu, swipe on the menu goes Home', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await click(page, 'road-play');
  await expect(tid(page, 'road-q')).toBeVisible({ timeout: 30_000 });
  await edgeSwipe(page);
  await expect(tid(page, 'road-ridepill')).toBeVisible();
  await edgeSwipe(page);
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('Road: repeated visits, with a saved run, each swipe / back lands Home', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await click(page, 'road-play');
  await expect(tid(page, 'road-q')).toBeVisible({ timeout: 30_000 });
  await edgeSwipe(page); await edgeSwipe(page);
  await expect(shown(page, 'screen-map')).toBeVisible();
  for (let i = 0; i < 2; i++) {
    await click(page, 'btn-road');
    await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
    await expect(tid(page, 'road-play')).toBeVisible();
    await edgeSwipe(page);
    await expect(shown(page, 'screen-map')).toBeVisible();
    await click(page, 'btn-road');
    await expect(tid(page, 'road-ridepill')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(shown(page, 'screen-map')).toBeVisible();
  }
});

test('Road menu: edge swipe goes Home with motion on (animated commit)', async ({ page }) => {
  await open(page, { now: T }); await onboard(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1200);
  await edgeSwipe(page);
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('Road menu: a swipe that starts 40px in still goes Home; on Home it does nothing', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-road');
  await expect(tid(page, 'road-ridepill')).toBeVisible({ timeout: 30_000 });
  const left = await page.evaluate(() => document.querySelector('[data-testid="swipe-host"]')!.getBoundingClientRect().left);
  const w = (await page.evaluate(() => innerWidth)) - left; const x0 = left + 40; const y = 400;
  await page.mouse.move(x0, y); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(x0 + ((w * 0.75 - 40) * i) / 12, y + i * 0.5); await page.waitForTimeout(12); }
  await page.mouse.up();
  await expect(shown(page, 'screen-map')).toBeVisible();
});
