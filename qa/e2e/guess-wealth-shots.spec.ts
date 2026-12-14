// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * Clean results + wealth bar (David t433u / t435u) and Home ladder tile (t434u).
 * Shots at /workspace/screenshots/guess-wealth/. No live Supabase, including the service worker.
 */
import { test, expect, Page, Route } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { execSync } from 'child_process';
import { open, onboard, tid, click, setClock, NY_NOON, enablePatches, patchSave, playRun, press } from './helpers';

const OUT = '/workspace/screenshots/guess-wealth';
fs.mkdirSync(OUT, { recursive: true });
const TODAY = '2026-11-23';
const T0 = NY_NOON(2026, 11, 23);
const DAILY_T0 = NY_NOON(2026, 11, 21);

test.use({ deviceScaleFactor: 2 });

async function blockLive(page: Page, allowClaim: { on: boolean }) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, async (route: Route) => {
    const url = route.request().url();
    // Do not invent a today-board rank or percentile.
    if (/\/rpc\/lb_check_name/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ available: true, suggestion: null }) });
      return;
    }
    if (/\/rpc\/lb_claim_name|\/rpc\/lb_profile/i.test(url)) {
      if (!allowClaim.on) { await route.abort(); return; }
      let name = 'Tester';
      try { const body = route.request().postDataJSON() as { p_name?: string }; if (body?.p_name) name = body.p_name; } catch {}
      await route.fulfill({
        status: 200, contentType: 'application/json',
        body: JSON.stringify({ nickname: name, tag: null, character: 'char2', hidden: false, name_status: 'ok' }),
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

async function throughUpgrade(page: Page) {
  for (let i = 0; i < 8; i++) {
    const up = tid(page, 'screen-upgrade');
    const sum = tid(page, 'screen-summary');
    await expect(up.or(sum)).toBeVisible({ timeout: 15_000 });
    if (await up.isVisible()) { await press(page, 'btn-upgrade-continue'); continue; }
    break;
  }
  await expect(tid(page, 'screen-summary')).toBeVisible({ timeout: 10_000 });
}

async function stillFits(page: Page) {
  for (const id of ['summary-wealth-bar', 'btn-share', 'btn-summary-continue']) {
    const box = (await tid(page, id).boundingBox())!;
    const vp = page.viewportSize()!;
    expect(box.y, id).toBeGreaterThanOrEqual(-1);
    expect(box.y + box.height, id).toBeLessThanOrEqual(vp.height + 2);
  }
  const scroll = await page.evaluate(() => {
    const el = document.querySelector('[data-testid="screen-summary"], [data-testid="hol-over"]');
    if (!el) return { sh: 0, ch: 0 };
    return { sh: (el as HTMLElement).scrollHeight, ch: (el as HTMLElement).clientHeight };
  });
  expect(scroll.sh, 'result should not need to scroll').toBeLessThanOrEqual(scroll.ch + 4);
}

async function boot(page: Page, name: string, allowClaim: boolean, reduced: boolean, now = T0) {
  await enablePatches(page);
  await open(page, { now, fresh: true, fast: true });
  await onboard(page, name);
  if (reduced) await patchSave(page, `s.settings = Object.assign({}, s.settings, { reducedMotion: true });`);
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
}

async function playLadderToSummary(page: Page) {
  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible({ timeout: 10_000 });
  const s = await S(page);
  const A: string[] = s.ids;
  await place(page, [A[0], A[1], A[2], A[3], A[4], null]);
  await click(page, 'ladder-submit');
  await expect.poll(async () => (await S(page)).locked.filter(Boolean).length, { timeout: 8000 }).toBe(5);
  await setClock(page, T0 + 200_000);
  await throughUpgrade(page);
  await expect(tid(page, 'summary-ladder-score')).toHaveText('5/6');
}

async function playHolOver(page: Page) {
  await click(page, 'nav-hol');
  const hook = () => page.evaluate(() => { const f = (globalThis as any).__pricelifeHol; return (f ? f() : { phase: 'none' }) as { a: number; b: number; phase: string }; });
  for (const right of [true, true, true, false, false, false]) {
    await expect.poll(async () => (await hook()).phase, { timeout: 12_000 }).toBe('ask');
    const h = await hook();
    const higher = h.b > h.a;
    await tid(page, (higher === right) ? 'hol-up' : 'hol-down').click();
  }
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 8_000 });
}

test.skip('01 Guess Game 390x844 with name prompt and wealth bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: false };
  await blockLive(page, allow);
  await boot(page, 'Tester', false, true);
  await playRun(page, 'practice', true);
  await throughUpgrade(page);
  await expect(page.getByText(/guess game done/i).first()).toBeVisible();
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(tid(page, 'summary-wealth-earned')).toBeVisible();
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  await stillFits(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/01-guess-390x844-prompt.png` });
});

test.skip('02 Guess Game 360x640 with name prompt still fits', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  const allow = { on: false };
  await blockLive(page, allow);
  await boot(page, 'Tester', false, true);
  await playRun(page, 'practice', true);
  await throughUpgrade(page);
  await expect(tid(page, 'first-name-prompt')).toBeVisible({ timeout: 8_000 });
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await stillFits(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/02-guess-360x640-prompt.png` });
});

test.skip('03 Guess Game 390x844 named, wealth bar, no prompt', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, true);
  await playRun(page, 'practice', true);
  await throughUpgrade(page);
  await expect(page.getByText(/guess game done/i).first()).toBeVisible();
  await expect(page.locator('[data-testid="first-name-prompt"]')).toHaveCount(0);
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await stillFits(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/03-guess-390x844-named.png` });
});

test('04 Ladder result 390x844 with wealth bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, true);
  await playLadderToSummary(page);
  await expect(page.getByText(/daily ladder/i).first()).toBeVisible();
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(tid(page, 'btn-share')).toBeVisible();
  await stillFits(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/05-ladder-390x844-named.png` });
});

test('05 High/Low Game Over 390x844 with wealth bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, true);
  await playHolOver(page);
  await expect(page.getByText(/game over/i).first()).toBeVisible();
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await expect(tid(page, 'hol-share')).toBeVisible();
  await expect(tid(page, 'hol-home')).toBeVisible();
  await expect(page.locator('[data-testid="hol-again"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="hol-challenge"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="hol-earned"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/06-hol-390x844-named.png` });
});

test('06 legacy Daily result 390x844 with wealth bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, true, DAILY_T0);
  await playRun(page, 'daily', true);
  await throughUpgrade(page);
  await expect(page.getByText(/daily #\d+/i).first()).toBeVisible();
  await expect(tid(page, 'summary-run-score')).toBeVisible();
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await stillFits(page);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/07-daily-390x844-named.png` });
});

test('07 Home ladder tile: not started, Resume, and done', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, true);
  await expect(tid(page, 'btn-ladder')).toBeVisible();
  await expect(tid(page, 'btn-ladder')).toContainText(/PRICE LADDER/i);
  await expect(tid(page, 'ladder-tile-line')).not.toContainText('pts');
  await expect(tid(page, 'ladder-tile-art')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/15-home-ladder-fresh-q.png` });

  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(800);
  await click(page, 'btn-back');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'ladder-tile-line')).toContainText('Resume');
  await expect(tid(page, 'ladder-tile-line')).not.toContainText('pts');
  await expect(tid(page, 'ladder-tile-art')).toBeVisible();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/13-home-ladder-resume-stair.png` });

  await click(page, 'btn-ladder');
  await expect(tid(page, 'screen-ladder')).toBeVisible({ timeout: 10_000 });
  const s = await S(page);
  const A: string[] = s.ids;
  await place(page, [A[0], A[1], A[2], A[3], A[4], null]);
  await click(page, 'ladder-submit');
  await expect.poll(async () => (await S(page)).locked.filter(Boolean).length, { timeout: 8000 }).toBe(5);
  await setClock(page, T0 + 200_000);
  await throughUpgrade(page);
  await click(page, 'btn-summary-continue');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });
  await expect(tid(page, 'btn-ladder')).toContainText('DONE');
  await expect(tid(page, 'ladder-tile-line')).toContainText('Next in');
  await expect(tid(page, 'ladder-tile-line')).not.toContainText('pts');
  await expect(tid(page, 'ladder-tile-art')).toBeVisible();
  await expect(page.locator('[data-testid="ladder-tile-squares"]')).toHaveCount(0);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${OUT}/16-home-ladder-circles.png` });
});

test.skip('08 wealth bar animation mid-frames and short MP4', async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const allow = { on: true };
  await blockLive(page, allow);
  await boot(page, 'Dana', true, false); // motion on
  await playRun(page, 'practice', true);
  await throughUpgrade(page);
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  const framesDir = path.join(OUT, 'frames');
  fs.mkdirSync(framesDir, { recursive: true });
  const times = [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 2000, 2400, 2800];
  const t0 = Date.now();
  for (let i = 0; i < times.length; i++) {
    const wait = times[i] - (Date.now() - t0);
    if (wait > 0) await page.waitForTimeout(wait);
    const file = path.join(framesDir, `frame-${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: file });
    if (times[i] === 0) fs.copyFileSync(file, `${OUT}/04a-bar-start.png`);
    if (times[i] === 800) fs.copyFileSync(file, `${OUT}/04b-bar-mid.png`);
    if (times[i] === 2000) fs.copyFileSync(file, `${OUT}/04c-bar-end.png`);
  }
  execSync(`ffmpeg -y -framerate 5 -i ${framesDir}/frame-%02d.png -c:v libx264 -pix_fmt yuv420p -movflags +faststart -t 3 ${OUT}/04-bar-anim.mp4`, { stdio: 'pipe' });
});

test.afterAll(() => {
  fs.writeFileSync(`${OUT}/EXAMPLE-DATA.txt`,
    'Preview only. Guess Game, Ladder, High/Low, and legacy Daily results share the same essentials card and wealth bar. No today-board ranks or percentiles were invented (lb_board is blocked). The wealth hashtag and bar use this device’s fortune plus cash this run actually paid. Named shots claim a name through a mocked lb_claim_name, not live Supabase. The bar animation MP4 and mid-frames are local, with motion on.\n');
});
