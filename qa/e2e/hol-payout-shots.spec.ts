// 2-right Higher or Lower result showing the new session-sized cash (David, t414u).
// Writes to /workspace/screenshots/hol-payout/. E2E build + route abort: no live Supabase or SW.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON } from './helpers';

const OUT = '/workspace/screenshots/hol-payout';
fs.mkdirSync(OUT, { recursive: true });
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });

async function blockLive(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
}

test('Higher or Lower result with 2 right shows at least $12K from $0', async ({ page }) => {
  test.setTimeout(120_000);
  await blockLive(page);
  await open(page, { now: NY_NOON(2026, 11, 23), fresh: true });
  await onboard(page, 'Alex', 'char2');
  const hook = () => page.evaluate(() => (globalThis as any).__pricelifeHol?.() ?? { phase: 'none' });
  await click(page, 'nav-hol');
  await expect(tid(page, 'screen-hol')).toBeVisible();
  for (let k = 0; k < 5; k++) {
    await expect.poll(async () => (await hook()).phase, { timeout: 8000 }).toBe('ask');
    const h = await hook();
    const right = k < 2;
    await tid(page, ((h.b > h.a) === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'hol-final-score')).toContainText('2');
  await expect(tid(page, 'hol-earned')).toContainText(/13\.2K|13,200/);
  await page.waitForTimeout(1000);
  await page.screenshot({ path: `${OUT}/hol-2-right.png` });
});
