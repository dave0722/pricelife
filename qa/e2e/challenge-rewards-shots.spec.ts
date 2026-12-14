// Challenges screen at $0 and ~$50M, showing the new session-sized dollar amounts.
// Writes to /workspace/screenshots/challenge-rewards/. E2E build + route abort: no live Supabase.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, enablePatches, patchSave } from './helpers';

const OUT = '/workspace/screenshots/challenge-rewards';
fs.mkdirSync(OUT, { recursive: true });
const T = NY_NOON(2026, 11, 23);
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function blockLive(page: Page) {
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
}

async function openChallenges(page: Page, patch?: string) {
  await blockLive(page);
  await enablePatches(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'Alex', 'char2');
  if (patch) await patchSave(page, patch);
  await click(page, 'nav-challenges');
  await expect(tid(page, 'screen-challenges')).toBeVisible();
}

test('Challenges at $0 show a session-sized day ($50K / $75K / $125K)', async ({ page }) => {
  await openChallenges(page);
  await expect(tid(page, 'screen-challenges')).toContainText(/\$50K|\$75K|\$125K/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/challenges-0.png` });
});

test('Challenges at ~$50M show the scaled dollar amounts', async ({ page }) => {
  await openChallenges(page, 's.fortune = 50000000; s.highestTierSeen = 4; s.rideFloor = 4; s.run = null; s.pendingUpgrade = null;');
  await expect(tid(page, 'screen-challenges')).toContainText(/\$\d+(\.\d+)?[MBK]/);
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/challenges-50m.png` });
});
