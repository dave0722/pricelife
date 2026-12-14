/**
 * Hashtag-road payout (David, Nov 23 2026 2:27 PM). Local e2e only: SW blocked, no live Supabase.
 * Screenshot: a 10-right Higher or Lower result from $0 hits the $250K first-day ceiling (3x would be $342K).
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { open, onboard, tid, click, NY_NOON, enablePatches } from './helpers';

const OUT = path.join(__dirname, '../../screenshots/hashtag-payout');

test('10-right High/Low result from $0 hits the $250K first-day ceiling (390x844)', async ({ browser, baseURL }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    baseURL: info.project.use.baseURL ?? baseURL,
    serviceWorkers: 'block',
  });
  await ctx.route(/supabase\.co/i, (route) => route.abort());
  await ctx.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  const page = await ctx.newPage();
  await enablePatches(page);
  await open(page, { now: NY_NOON(2026, 11, 23), fresh: true });
  await onboard(page, 'Dave', 'char1');

  const hook = () => page.evaluate(() => (globalThis as any).__pricelifeHol?.() ?? { phase: 'none' });
  await click(page, 'nav-hol');
  await expect(tid(page, 'screen-hol')).toBeVisible();
  for (let k = 0; k < 13; k++) {
    await expect.poll(async () => (await hook()).phase, { timeout: 8000 }).toBe('ask');
    const h = await hook();
    const right = k < 10;
    await tid(page, ((h.b > h.a) === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-right-bonus')).toContainText('10 RIGHT = 3x CASH!', { timeout: 10000 });
  await expect(tid(page, 'hol-earned')).toContainText(/250K|250,000/);
  await page.waitForTimeout(1400);
  await page.screenshot({ path: path.join(OUT, '01-hol-10-right-250k.png'), animations: 'disabled' });
  await ctx.close();
});
