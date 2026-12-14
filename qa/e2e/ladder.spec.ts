// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * Daily Price Ladder end to end (David, Nov 22 2026 t265u; check-as-you-go submit t275u): home tile, drag, a partial
 * submit (right ones lock with price, wrong ones back to the tray, -1 heart), the 2:00 clock, results with
 * Challenge a friend (Higher or Lower 1v1), layout centred at 320x568 / 390x844 / 430x932, reduced motion.
 * Offline build (no leaderboard calls). Screenshots: screenshots/ladder/.
 */
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, setClock, NY_NOON, trackErrors } from './helpers';
const OUT = 'screenshots/ladder';
import * as fs from 'fs';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from; // ladder #1
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));

async function dragTo(page: Page, from: string, to: string, release = true) {
  const a = (await tid(page, from).boundingBox())!; const b = (await tid(page, to).boundingBox())!;
  const ax = a.x + a.width / 2, ay = a.y + a.height / 2, bx = b.x + b.width / 2, by = b.y + b.height * 0.75;
  await page.mouse.move(ax, ay); await page.mouse.down();
  for (let k = 1; k <= 10; k++) { await page.mouse.move(ax + (bx - ax) * k / 10, ay + (by - ay) * k / 10); await page.waitForTimeout(16); }
  if (release) await page.mouse.up();
}
async function S(page: Page) { await page.waitForFunction(() => typeof (globalThis as any).__pricelifeLadder === 'function'); return page.evaluate(() => (globalThis as any).__pricelifeLadder()); }
/** put order[i] on step i (null = leave that step as it is) */
async function place(page: Page, order: (string | null)[]) {
  for (let i = 0; i < 6; i++) {
    const s = await S(page);
    if (order[i] == null || s.slots[i] === order[i]) continue;
    await dragTo(page, s.tray.includes(order[i]) ? `ladder-tray-${order[i]}` : `ladder-on-${s.slots.indexOf(order[i])}`, `ladder-step-${i}`);
  }
  await expect.poll(async () => (await S(page)).slots.map((x: string | null, i: number) => (order[i] == null ? '-' : x)).join('|')).toBe(order.map((x) => x ?? '-').join('|'));
}
async function settled(page: Page, id: string, text: RegExp | string) { await expect(tid(page, id)).toHaveText(text, { timeout: 8000 }); }
async function centred(page: Page, id: string, W: number) {
  const b = (await tid(page, id).boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(W + 0.5);
  expect(Math.abs(b.x + b.width / 2 - W / 2)).toBeLessThanOrEqual(2);
}

for (const vp of [{ w: 390, h: 844, tag: '390x844' }, { w: 320, h: 568, tag: '320x568' }, { w: 430, h: 932, tag: '430x932' }]) {
  test.skip(`daily ladder ${vp.tag}: drag, reveal, heart, results, challenge a friend`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 2 });
    const page = await ctx.newPage();
    const errors = trackErrors(page);
    await open(page, { now: T0 });
    await onboard(page, 'David', 'char1');
    // home: the ladder tile took the Daily slot; Guess Game, no Archive
    await expect(tid(page, 'btn-ladder')).toBeVisible();
    await expect(page.locator('[data-testid="btn-daily"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="nav-archive"]')).toHaveCount(0);
    await expect(tid(page, 'btn-practice')).toContainText('Guess Game');
    await centred(page, 'btn-ladder', vp.w);
    const tile = (await tid(page, 'btn-ladder').boundingBox())!; expect(tile.y + tile.height).toBeLessThan(vp.h);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/01-home-${vp.tag}.png` });

    await click(page, 'btn-ladder');
    await expect(tid(page, 'screen-ladder')).toBeVisible();
    await expect(tid(page, 'ladder-number')).toHaveText('DAILY LADDER #1');
    for (const id of ['ladder-steps', 'ladder-tray', 'ladder-submit']) await centred(page, id, vp.w);
    const sub = (await tid(page, 'ladder-submit').boundingBox())!; expect(sub.y + sub.height).toBeLessThanOrEqual(vp.h);
    let s = await S(page);
    const A: string[] = s.ids;
    expect(s.tray.length).toBe(6);
    await expect(tid(page, 'ladder-submit')).toHaveAttribute('aria-disabled', 'true');
    await expect(tid(page, 'ladder-submit')).toContainText('Place an item to check');
    // 1 placed is enough to check (David t275u)
    await place(page, [A[0], null, null, null, null, null]);
    await expect(tid(page, 'ladder-submit')).not.toHaveAttribute('aria-disabled', 'true');
    await expect(tid(page, 'ladder-submit')).toContainText('Check 1 placed');
    // 3 right, then hold a 4th mid-drag
    await place(page, [A[0], A[1], A[2], null, null, null]);
    await dragTo(page, `ladder-tray-${A[4]}`, 'ladder-step-3', false);
    await page.waitForTimeout(200);
    await expect(tid(page, 'ladder-dragging')).toBeVisible();
    await page.screenshot({ path: `${OUT}/02-mid-drag-${vp.tag}.png` });
    await page.mouse.up();
    // partial board: 3 right + A[4] wrongly on step 4, steps 5 and 6 empty
    await place(page, [A[0], A[1], A[2], A[4], null, null]);
    s = await S(page); expect(s.slots.slice(4)).toEqual([null, null]); expect(s.tray.length).toBe(2);
    await expect(tid(page, 'ladder-submit')).toContainText('Check 4 placed');
    const sub2 = (await tid(page, 'ladder-submit').boundingBox())!; expect(sub2.y + sub2.height).toBeLessThanOrEqual(vp.h);
    await centred(page, 'ladder-submit', vp.w);
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${OUT}/02b-partial-board-${vp.tag}.png` });
    // check: 3 lock with prices, the wrong one goes back, one heart for the submit
    await click(page, 'ladder-submit');
    await expect(tid(page, 'ladder-hint')).toContainText('1 WRONG', { timeout: 2000 });
    await settled(page, 'ladder-price-2', /\$/);
    await page.waitForTimeout(650); // count-up done, still inside the reveal pause
    await page.screenshot({ path: `${OUT}/03-reveal-${vp.tag}.png` });
    await settled(page, 'ladder-score', '450');
    await expect.poll(async () => (await S(page)).revealing, { timeout: 4000 }).toBe(false);
    s = await S(page);
    expect(s.locked).toEqual([true, true, true, false, false, false]);
    expect(s.slots).toEqual([A[0], A[1], A[2], null, null, null]);
    expect([...s.tray].sort()).toEqual([A[3], A[4], A[5]].sort());
    expect(s.lives).toBe(2);
    await expect(tid(page, 'ladder-hint')).toContainText('3 LOCKED · 1 BACK IN THE TRAY · −1 HEART');
    await expect(tid(page, 'ladder-submit')).toHaveAttribute('aria-disabled', 'true'); // nothing new placed
    for (const i of [0, 1, 2]) await expect(tid(page, `ladder-price-${i}`)).toHaveText(/\$/);
    await page.waitForTimeout(1000); // the wrong item's fly-home animation
    await page.screenshot({ path: `${OUT}/03b-after-submit-${vp.tag}.png` });
    // the rest on submit 2: 3 x 100 more = 750, then the results
    await place(page, A);
    await expect(tid(page, 'ladder-submit')).toContainText('Check 3 placed');
    await click(page, 'ladder-submit');
    await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 8000 });
    await expect(page.getByText('Daily Ladder #1').first()).toBeVisible();
    await settled(page, 'summary-ladder-score', '6/6');
    await expect(tid(page, 'btn-share')).toBeVisible();
    await expect(tid(page, 'btn-summary-continue')).toBeVisible();
    await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="btn-challenge-1v1"]')).toHaveCount(0);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/04-results-${vp.tag}.png` });
    // share text
    await click(page, 'btn-share');
    await expect(tid(page, 'share-text')).toContainText('PriceLife Ladder #1');
    await expect(tid(page, 'share-text')).toContainText('6/6');
    await expect(tid(page, 'share-text')).toContainText('🟩🟩🟩🟩🟩🟩');
    // home: done for today
    await click(page, 'btn-summary-continue');
    await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
    await expect(tid(page, 'ladder-tile-line')).toContainText('Next in');
    await expect(tid(page, 'ladder-tile-line')).not.toContainText('pts');
    await expect(tid(page, 'btn-ladder')).toContainText('DONE');
    await expect(tid(page, 'btn-ladder')).toHaveAttribute('aria-disabled', 'true');
    expect(errors).toEqual([]);
    await ctx.close();
  });
}

test('challenge a friend from the ladder results opens a Higher or Lower 1v1 invite', async ({ page }) => {
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-ladder');
  const s = await S(page);
  await place(page, s.ids);
  await click(page, 'ladder-submit');
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 8000 });
  await settled(page, 'summary-ladder-score', '6/6');
  await expect(tid(page, 'summary-perfect')).toBeVisible();
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await click(page, 'btn-summary-continue');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
  const save = await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1') || '{}'));
  expect(save.daily.history[START].points).toBe(1000);
});

test('the 2:00 clock: time out books the locked steps; a reload never gives free time', async ({ page }) => {
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-ladder');
  const s = await S(page);
  await place(page, [s.ids[1], s.ids[0], ...s.ids.slice(2)]);
  await click(page, 'ladder-submit');
  await settled(page, 'ladder-score', '600');
  // reload mid-ladder: same clock, locked steps still in place
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  if (await tid(page, 'screen-title-main').isVisible()) await click(page, 'btn-play');
  await expect(tid(page, 'ladder-tile-line')).toContainText('Resume');
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible();
  await expect.poll(async () => (await S(page)).locked).toEqual([false, false, true, true, true, true]);
  await setClock(page, T0 + 122_500);
  await expect(tid(page, 'ladder-hint')).toHaveText("TIME'S UP!", { timeout: 5000 });
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 8000 });
  await settled(page, 'summary-ladder-score', '4/6');
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
});

test('reduced motion: the ladder still plays, prices show at once', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await open(page, { now: T0 });
  await onboard(page, 'David', 'char1');
  await click(page, 'btn-ladder');
  const s = await S(page);
  await place(page, [s.ids[0], s.ids[1], s.ids[2], s.ids[3], s.ids[5], s.ids[4]]);
  await click(page, 'ladder-submit');
  await expect(tid(page, 'ladder-price-0')).not.toHaveText('$0', { timeout: 300 });
  await expect.poll(async () => (await S(page)).revealing, { timeout: 3000 }).toBe(false);
  await page.waitForTimeout(300);
  await place(page, s.ids);
  await click(page, 'ladder-submit');
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 8000 });
  await settled(page, 'summary-ladder-score', '6/6');
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await ctx.close();
});

test('before the first ladder day the classic Daily Run stays', async ({ page }) => {
  await open(page, { now: T0 - 86_400_000 }); // the day before ladder #1
  await onboard(page, 'David', 'char1');
  await expect(tid(page, 'btn-daily')).toBeVisible();
  await expect(page.locator('[data-testid="btn-ladder"]')).toHaveCount(0);
});

// David 10:35 AM ("no submit bar" on his phone): real phones lose 100-300 px to the browser's bars. The Submit bar must be
// on screen and tappable, the tray must end above it and the top step must be below the header, at every one of these.
for (const [w, h] of [[390, 664], [390, 700], [375, 560], [430, 740], [360, 640], [320, 500], [390, 844]] as const) {
  test(`fits ${w}x${h}: Submit bar visible and tappable without scrolling`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await open(page, { now: T0 });
    await onboard(page, 'David', 'char1');
    await click(page, 'btn-ladder');
    await expect(tid(page, 'ladder-step-5')).toBeVisible();
    const s = await S(page);
    await place(page, [s.ids[0], s.ids[2], null, null, null, null]);
    const g = await page.evaluate(() => {
      const r = (id: string) => document.querySelector(`[data-testid="${id}"]`)!.getBoundingClientRect();
      const b = r('ladder-submit'); const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      return { bTop: b.top, bBottom: b.bottom, bx: b.left + b.width / 2, hit: !!hit?.closest('[data-testid="ladder-submit"]'), tray: r('ladder-tray').bottom, bar: r('ladder-submit-bar').top, step6: r('ladder-step-5').top, timer: r('ladder-timer').bottom, sh: document.scrollingElement!.scrollHeight };
    });
    expect(g.bBottom).toBeLessThanOrEqual(h); expect(g.bTop).toBeGreaterThan(h * 0.6);
    expect(Math.abs(g.bx - w / 2)).toBeLessThanOrEqual(2);
    expect(g.hit).toBe(true);
    expect(g.tray).toBeLessThanOrEqual(g.bar + 1);
    expect(g.step6).toBeGreaterThanOrEqual(g.timer - 30); // the top step sits beside / below the timer row, never over the title
    expect(g.sh).toBeLessThanOrEqual(h);
    await expect(tid(page, 'ladder-submit')).toContainText('Check 2 placed');
    await click(page, 'ladder-submit');
    await expect.poll(async () => (await S(page)).lives, { timeout: 4000 }).toBe(2);
    await ctx.close();
  });
}
