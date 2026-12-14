/**
 * Ladder share / results preview shots (David t421u, plus t414u rank on the card).
 * Writes to /workspace/screenshots/ladder-share/. E2E build + mocked lb_board: no live Supabase.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, setClock, NY_NOON, enablePatches, patchSave } from './helpers';

const OUT = '/workspace/screenshots/ladder-share';
fs.mkdirSync(OUT, { recursive: true });

const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from; // 2026-11-22
const DAY = (n: number) => {
  const t = Date.UTC(+START.slice(0, 4), +START.slice(5, 7) - 1, +START.slice(8, 10) + n);
  return new Date(t).toISOString().slice(0, 10);
};
// Play on ladder #4 (2026-11-25) so we can seed a 3-day streak behind it.
const TODAY = DAY(3);
const T0 = NY_NOON(+TODAY.slice(0, 4), +TODAY.slice(5, 7), +TODAY.slice(8, 10));

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function blockAndMockBoard(page: Page, opts: { rank?: number | null; count?: number; nickname?: string } = {}) {
  const rank = opts.rank === undefined ? 3 : opts.rank;
  const count = opts.count ?? 24;
  const nickname = opts.nickname ?? 'Alex';
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route) => {
    const url = route.request().url();
    const post = route.request().postData() || '';
    if (/\/rpc\/lb_board/i.test(url) || /lb_board/.test(post) || /\/rpc\/lb_board/.test(url)) {
      const body = {
        period: 'today',
        day: TODAY,
        week: TODAY,
        server_now: new Date(T0).toISOString(),
        count,
        top: rank != null ? [{ rank, name: nickname, character: 'char2', points: 750, me: true }] : [],
        me: rank != null
          ? { points: 750, rank, listed: true, today_submitted: true }
          : { points: null, rank: null, listed: false, today_submitted: true },
        profile: { nickname, tag: null, character: 'char2', hidden: false },
      };
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
      return;
    }
    if (/\/rpc\/lb_whoami|\/rpc\/lb_percentile|\/rpc\/lb_wealth|\/rpc\/lb_profile|\/rpc\/lb_start|\/rpc\/lb_ladder_submit|\/rpc\/lb_submit/i.test(url)) {
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ registered: false }) });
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

async function seedStreakAndWealth(page: Page) {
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

test('results 5/6 with squares, Share, rank, share image, home done-state, share text', async ({ page }) => {
  await blockAndMockBoard(page, { rank: 3, count: 24, nickname: 'Alex' });
  await enablePatches(page);
  await open(page, { now: T0, fresh: true });
  await onboard(page, 'Alex', 'char2');
  await seedStreakAndWealth(page);

  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible();
  const s = await S(page);
  const A: string[] = s.ids;
  // 5 correct, leave the last empty, then time out → 5/6 with a 🟥
  await place(page, [A[0], A[1], A[2], A[3], A[4], null]);
  await click(page, 'ladder-submit');
  await expect.poll(async () => (await S(page)).locked.filter(Boolean).length, { timeout: 8000 }).toBe(5);
  await setClock(page, T0 + 95_000);
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'share-marks')).toBeVisible();
  await expect(tid(page, 'summary-ladder-score')).toHaveText('5/6');
  await expect(tid(page, 'summary-ladder-rank')).toContainText('#3 today');
  await expect(tid(page, 'summary-ladder-rank')).toHaveText(/#3 today\s+·\s+#\w+/);
  await expect(tid(page, 'summary-ladder-streak')).toContainText('🔥4');
  await expect(tid(page, 'summary-ladder-percentile')).toContainText('Better than');
  await expect(tid(page, 'btn-share')).toBeVisible();
  // let the share-image canvas paint
  await expect(tid(page, 'ladder-share-image')).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/01-results-5of6.png` });

  // save a full-size share card PNG from the canvas data URL
  const dataUrl = await tid(page, 'ladder-share-image').evaluate((el: HTMLElement) => {
    const img = el.querySelector('img') || el;
    return (img as HTMLImageElement).src || el.getAttribute('src') || (el as any).src;
  }).catch(async () => page.evaluate(() => {
    const el = document.querySelector('[data-testid="ladder-share-image"]') as HTMLImageElement | null;
    return el?.src || el?.getAttribute('src') || null;
  }));
  const src = dataUrl || await page.evaluate(() => {
    const n = document.querySelector('[data-testid="ladder-share-image"]');
    if (!n) return null;
    const img = n.tagName === 'IMG' ? n as HTMLImageElement : n.querySelector('img');
    return img?.src ?? null;
  });
  if (src && src.startsWith('data:image')) {
    const b64 = src.split(',')[1];
    fs.writeFileSync(`${OUT}/02-share-card.png`, Buffer.from(b64, 'base64'));
  } else {
    const box = await tid(page, 'ladder-share-image').boundingBox();
    if (box) await page.screenshot({ path: `${OUT}/02-share-card.png`, clip: { x: box.x, y: box.y, width: box.width, height: box.height } });
  }

  await click(page, 'btn-share');
  await expect(tid(page, 'share-text')).toBeVisible();
  const text = (await tid(page, 'share-text').innerText()).trim();
  expect(text).toContain('PriceLife Ladder #');
  expect(text).toContain('5/6');
  expect(text).toContain('🟩🟩🟩🟩🟩🟥');
  expect(text).toContain('#3 today');
  expect(text).toMatch(/#\w+/);
  expect(text).toContain('🔥4');
  expect(text).toContain('https://pricelife.app');
  expect(text).not.toMatch(/\$\d/);
  fs.writeFileSync(`${OUT}/share-text.txt`, text + '\n');

  await click(page, 'btn-summary-continue');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
  // dismiss any leftover name prompt if it appears
  const later = page.locator('[data-testid="btn-name-later"], [data-testid="name-prompt-later"]');
  if (await later.count()) await later.first().click({ force: true }).catch(() => {});
  await expect(tid(page, 'ladder-tile-art')).toBeVisible();
  await expect(tid(page, 'ladder-tile-art')).toHaveAttribute('aria-label', '🟩🟩🟩🟩🟩🟥');
  await expect(page.locator('[data-testid="ladder-tile-squares"]')).toHaveCount(0);
  await expect(tid(page, 'ladder-tile-streak')).toContainText('🔥4');
  await expect(tid(page, 'ladder-tile-line')).toContainText('Next in');
  await expect(tid(page, 'ladder-tile-line')).not.toContainText('pts');
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/03-home-done.png` });
});

test('perfect ladder celebration', async ({ page }) => {
  await blockAndMockBoard(page, { rank: 3, count: 24, nickname: 'Alex' });
  await enablePatches(page);
  await open(page, { now: T0, fresh: true });
  await onboard(page, 'Alex', 'char2');
  await seedStreakAndWealth(page);
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible();
  const s = await S(page);
  await place(page, s.ids);
  await click(page, 'ladder-submit');
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'summary-perfect')).toBeVisible();
  await expect(tid(page, 'summary-ladder-score')).toHaveText('6/6');
  await expect(tid(page, 'summary-ladder-rank')).toContainText('#3 today');
  await expect(tid(page, 'share-marks')).toHaveAttribute('aria-label', '🟩🟩🟩🟩🟩🟩');
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/04-perfect.png` });
});


async function touchSwipe(page: Page, frac = 0.75) {
  const c = await page.context().newCDPSession(page);
  const w = await page.evaluate(() => innerWidth);
  const y = 360;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 6, y }] });
  for (let i = 1; i <= 10; i++) {
    await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 6 + (w * frac * i) / 10, y: y + i }] });
    await page.waitForTimeout(16);
  }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('[data-testid="swipe-under"]')).toHaveCount(0);
}

async function touchTap(page: Page, id: string) {
  const box = (await tid(page, id).boundingBox())!;
  const c = await page.context().newCDPSession(page);
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  await page.waitForTimeout(40);
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('ladder results Share, Home, and swipe-back work under touch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP touch only');
  await blockAndMockBoard(page, { rank: 3, count: 24, nickname: 'Alex' });
  await enablePatches(page);
  await open(page, { now: T0, fresh: true });
  await onboard(page, 'Alex', 'char2');
  await seedStreakAndWealth(page);
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible();
  const s = await S(page);
  await place(page, s.ids);
  await click(page, 'ladder-submit');
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });

  // Share and Home must sit in the 390x844 viewport and receive the tap
  for (const id of ['btn-share', 'btn-summary-continue']) {
    const box = (await tid(page, id).boundingBox())!;
    expect(box.y, id + ' y').toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, id + ' bottom').toBeLessThanOrEqual(844 + 1);
    const hit = await page.evaluate(({ x, y, id }) => {
      const el = document.querySelector(`[data-testid="${id}"]`);
      const n = document.elementFromPoint(x, y);
      return !!el && !!n && (n === el || el.contains(n));
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2, id });
    expect(hit, id + ' tappable').toBe(true);
  }

  await page.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  await page.evaluate(() => { const g: any = window; g.__copied = null; try { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { g.__copied = t; } } }); } catch {} });
  await touchTap(page, 'btn-share');
  await expect(tid(page, 'share-text')).toBeVisible({ timeout: 8000 });

  // A fresh run of the results for swipe-back: go Home via touch swipe, not the button
  // (Share already happened; swipe should still finish the run like Home)
  await touchSwipe(page, 0.75);
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
});
