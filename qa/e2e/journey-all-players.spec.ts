// Journey percentile line with every All Time player in the population (David, t405u).
// Mocked lb_percentile only; every Supabase call (and any SW request) is blocked from live.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave } from './helpers';

const OUT = '/workspace/screenshots/journey-all-players';
fs.mkdirSync(OUT, { recursive: true });
const T = NY_NOON(2026, 11, 23);
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'content-type': 'application/json' };

async function mockAndBlock(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const fn = (req.url().match(/rpc\/([a-z_]+)/) || [])[1] || '';
    if (fn === 'lb_percentile') {
      // Live-shaped example: rank 5 of 24, 82% ahead (see read-only live SQL in the report).
      return route.fulfill({ status: 200, headers: CORS, body: JSON.stringify({ pct: 82, reason: null, players: 24 }) });
    }
    return route.fulfill({ status: 404, headers: CORS, body: '{"message":"not_local"}' });
  });
  await page.addInitScript(() => localStorage.setItem('pricelife.lb.net', '1'));
}

test('Journey comparison line uses all All Time players', async ({ page }) => {
  await mockAndBlock(page);
  await enablePatches(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'Riley', 'char1');
  await patchSave(page, 's.fortune = 11196; s.coins = 11196; s.stats = { ...(s.stats || {}), dailyPoints: 200 };');
  await click(page, 'nav-journey');
  await expect(tid(page, 'journey-percentile')).toContainText("You're ahead of 82% of PriceLife players");
  await expect(tid(page, 'journey-percentile')).toContainText('Ranked by all-time wealth');
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/journey-all-players.png` });
});
