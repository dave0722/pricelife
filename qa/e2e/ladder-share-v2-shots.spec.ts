/**
 * Cleaned-up Ladder results (David t424u): essentials only, bigger card, no 750/1000.
 * Preview shots at /workspace/screenshots/ladder-share-v2/. No live Supabase.
 * Rank / percentile / hashtag in these shots are labeled example data (mocked board + seeded wealth).
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, setClock, NY_NOON, enablePatches, patchSave } from './helpers';

const OUT = '/workspace/screenshots/ladder-share-v2';
fs.mkdirSync(OUT, { recursive: true });
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const DAY = (n: number) => {
  const t = Date.UTC(+START.slice(0, 4), +START.slice(5, 7) - 1, +START.slice(8, 10) + n);
  return new Date(t).toISOString().slice(0, 10);
};
const TODAY = DAY(3);
const T0 = NY_NOON(+TODAY.slice(0, 4), +TODAY.slice(5, 7), +TODAY.slice(8, 10));

test.use({ deviceScaleFactor: 2 });

async function blockLive(page: Page) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route) => {
    const url = route.request().url();
    if (/\/rpc\/lb_board/i.test(url)) {
      // EXAMPLE DATA for the preview: #3 today of 24 real-looking board rows, not live traffic.
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({
          period: 'today', day: TODAY, week: TODAY, server_now: new Date(T0).toISOString(), count: 24,
          top: [{ rank: 3, name: 'Alex', character: 'char2', points: 750, me: true }],
          me: { points: 750, rank: 3, listed: true, today_submitted: true },
          profile: { nickname: 'Alex', tag: null, character: 'char2', hidden: false },
        }),
      });
      return;
    }
    await route.abort();
  });
  await page.addInitScript(() => {
    localStorage.setItem('pricelife.lb.net', '1');
    (globalThis as any).__pricelifeNoWebShare = true;
  });
}

async function S(page: Page) {
  await page.waitForFunction(() => typeof (globalThis as any).__pricelifeLadder === 'function');
  return page.evaluate(() => (globalThis as any).__pricelifeLadder());
}
async function dragTo(page: Page, from: string, to: string) {
  const a = (await tid(page, from).boundingBox())!;
  const b = (await tid(page, to).boundingBox())!;
  const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height * 0.75;
  await page.mouse.move(ax, ay); await page.mouse.down();
  for (let k = 1; k <= 8; k++) { await page.mouse.move(ax + (bx - ax) * k / 8, ay + (by - ay) * k / 8); await page.waitForTimeout(12); }
  await page.mouse.up();
}
async function place(page: Page, order: (string | null)[]) {
  for (let i = 0; i < 6; i++) {
    const s = await S(page);
    if (order[i] == null || s.slots[i] === order[i]) continue;
    await dragTo(page, s.tray.includes(order[i]) ? `ladder-tray-${order[i]}` : `ladder-on-${s.slots.indexOf(order[i])}`, `ladder-step-${i}`);
  }
  await expect.poll(async () => (await S(page)).slots.map((x: string | null, i: number) => (order[i] == null ? '-' : x)).join('|')).toBe(order.map((x) => x ?? '-').join('|'));
}

async function seed(page: Page) {
  await enablePatches(page);
  const days = [DAY(0), DAY(1), DAY(2)];
  await patchSave(page, `
    s.fortune = 1_250_000;
    s.highestTierSeen = Math.max(s.highestTierSeen || 0, 6);
    s.daily.history = s.daily.history || {};
    for (const d of ${JSON.stringify(days)}) {
      s.daily.history[d] = { points: 700, wealth: 0, completedAt: ${T0} - 86400000, ladder: { attempts: [[]] } };
    }
    s.daily.lastDate = ${JSON.stringify(DAY(2))};
    s.daily.streak = 3;
    s.daily.bestStreak = 3;
    s.settings = Object.assign({}, s.settings, { reducedMotion: true, pushPrompted: true });
  `);
}

async function playFiveOfSix(page: Page) {
  await enablePatches(page);
  await open(page, { now: T0, fresh: true });
  await onboard(page, 'Alex', 'char2');
  await seed(page);
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible();
  const s = await S(page);
  const A: string[] = s.ids;
  await place(page, [A[0], A[1], A[2], A[3], A[4], null]);
  await click(page, 'ladder-submit');
  await expect.poll(async () => (await S(page)).locked.filter(Boolean).length, { timeout: 8000 }).toBe(5);
  await setClock(page, T0 + 95_000);
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'summary-ladder-score')).toHaveText('5/6');
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  // nothing important clipped
  for (const id of ['share-marks', 'summary-ladder-score', 'summary-ladder-rank', 'btn-share', 'btn-summary-continue']) {
    const box = (await tid(page, id).boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.y, id).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, id).toBeLessThanOrEqual(vp.height + 1);
  }
}

test('390x844 essentials results + share card', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await blockLive(page);
  await playFiveOfSix(page);
  await expect(tid(page, 'summary-ladder-rank')).toContainText('#3 today');
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/01-results-390x844.png` });
  const url = await page.evaluate(() => (globalThis as any).__pricelifeLadderShareCard || null);
  if (typeof url === 'string' && url.startsWith('data:image')) {
    fs.writeFileSync(`${OUT}/03-share-card.png`, Buffer.from(url.split(',')[1], 'base64'));
  }
  fs.writeFileSync(`${OUT}/EXAMPLE-DATA.txt`,
    'Preview only. Rank (#3 today), percentile (Better than 87% of players today), and the wealth hashtag come from a mocked leaderboard and a seeded fortune, not live players.\n');
});

test('360x640 essentials results still fit with no scroll', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await blockLive(page);
  await playFiveOfSix(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/02-results-360x640.png` });
});
