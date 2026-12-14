// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Back navigation + bottom clearance (David, Nov 20 1:29 PM): edge swipe back, browser back -> in-app back, never inside a
// timed round; and no bottom button sits under a host corner badge (Netlify's "Powered by Netlify" iframe).
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, reducedMotion, pickChoice, playRun } from './helpers';

const T = NY_NOON(2026, 11, 20);
async function vw(page: Page) { return page.evaluate(() => innerWidth); }
/** Drag from the left edge (mouse/pen pointer path; works in every project). */
async function edgeSwipe(page: Page, frac = 0.7, startX0 = 4, y?: number) {
  const left = await page.evaluate(() => document.querySelector('[data-testid="swipe-host"]')!.getBoundingClientRect().left);
  const startX = left + startX0; const w = (await vw(page)) - left; const yy = y ?? Math.round((await page.evaluate(() => innerHeight)) * 0.45);
  await page.mouse.move(startX, yy); await page.mouse.down();
  const steps = 12; for (let i = 1; i <= steps; i++) { await page.mouse.move(startX + ((w * frac - startX0) * i) / steps, yy + i * 0.5); await page.waitForTimeout(12); }
  await page.mouse.up();
  await expect(page.locator('[data-testid="swipe-under"]')).toHaveCount(0); // settled (committed or sprung back)
}
/** The screen actually shown (not the one parallaxing underneath during a swipe). */
const shown = (page: Page, id: string) => page.locator(`[data-testid="swipe-layer"] [data-testid="${id}"]`).first();
/** Real touch events through CDP (Chromium only). */
async function touchSwipe(page: Page, frac = 0.7) {
  const c = await page.context().newCDPSession(page);
  const w = await vw(page); const y = 300;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 5, y }] });
  for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 5 + (w * frac * i) / 10, y: y + i }] }); await page.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(page.locator('[data-testid="swipe-under"]')).toHaveCount(0);
}

test('edge swipe from the left goes back: Settings -> Home, Profile -> Home, Legal -> Settings; a short drag springs back', async ({ page }) => {
  await open(page, { now: T }); await onboard(page);
  await click(page, 'nav-settings');
  await expect(shown(page, 'screen-settings')).toBeVisible();
  await edgeSwipe(page, 0.15); // too short: springs back
  await expect(shown(page, 'screen-settings')).toBeVisible();
  await expect.poll(() => page.evaluate(() => (document.querySelector('[data-testid="swipe-layer"]') as HTMLElement).style.transform || 'none')).toMatch(/none|translate3d\(0px/);
  await edgeSwipe(page, 0.75);
  await expect(shown(page, 'screen-map')).toBeVisible();
  await expect(page.locator('[data-testid="screen-settings"]')).toHaveCount(0);
  await click(page, 'btn-menu');
  await expect(shown(page, 'screen-profile')).toBeVisible();
  await edgeSwipe(page, 0.75);
  await expect(shown(page, 'screen-map')).toBeVisible();
  // a drag that does not start at the edge never navigates
  await click(page, 'nav-settings');
  await expect(shown(page, 'screen-settings')).toBeVisible();
  const hb = (await page.locator('[data-testid="screen-settings"] [data-testid="screen-title"]').first().boundingBox())!;
  await edgeSwipe(page, 0.8, 80, Math.round(hb.y + hb.height / 2)); // over the heading, so the drag can't also click a button
  await expect(shown(page, 'screen-settings')).toBeVisible();
});

test('edge swipe works with real touch events (Chromium touch emulation)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'CDP touch only');
  await open(page, { now: T }); await onboard(page);
  await click(page, 'nav-settings');
  await expect(shown(page, 'screen-settings')).toBeVisible();
  await touchSwipe(page, 0.75);
  await expect(shown(page, 'screen-map')).toBeVisible();
});

test('swipe back mid-question pauses the run and returns Home, Resume continues it', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  const item = await page.locator('[data-testid^="item-image-"]').first().getAttribute('data-testid');
  await edgeSwipe(page, 0.8);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'btn-daily');
  await expect(tid(page, 'screen-round')).toBeVisible();
  expect(await page.locator('[data-testid^="item-image-"]').first().getAttribute('data-testid')).toBe(item);
});

test.skip('browser back button = in-app back (Settings -> Legal -> Settings -> Home); on Home it leaves the in-app stack alone', async ({ page }) => {
  await open(page, { now: T }); await onboard(page);
  await click(page, 'nav-settings');
  await expect(tid(page, 'screen-settings')).toBeVisible();
  const legal = page.locator('[data-testid^="btn-legal"], [data-testid="btn-privacy"]').first();
  if (await legal.count()) {
    await legal.click({ force: true });
    await expect(tid(page, 'screen-legal')).toBeVisible();
    await page.evaluate(() => history.back());
    await expect(tid(page, 'screen-settings')).toBeVisible();
  }
  await page.evaluate(() => history.back());
  await expect(tid(page, 'screen-map')).toBeVisible();
  expect(await page.evaluate(() => location.pathname)).toBe('/'); // still the app (same document)
  // summary: back finishes the run like Continue
  await playRun(page, 'practice', false);
  await page.evaluate(() => history.back());
  await expect(tid(page, 'screen-map')).toBeVisible();
});

/** Fake of the host badge Netlify injects (same id, position, size and clip as the live one on pricelife.netlify.app). */
async function injectBadge(page: Page) {
  await page.evaluate(() => {
    const f = document.createElement('iframe'); f.id = 'nl-badge-frame'; f.title = 'Powered by Netlify';
    f.style.cssText = 'position:fixed;bottom:0;right:0;border:0;margin:0;padding:0;background:#0e1e25;z-index:2147483645;width:195px;height:64px;clip-path:path("M 3 3 H 182 V 51 H 3 Z");';
    document.body.appendChild(f);
  });
}
async function assertClear(page: Page, ids: string[]) {
  const res = await page.evaluate((ids) => {
    const f = document.getElementById('nl-badge-frame')!.getBoundingClientRect();
    const bx = { l: f.left + 3, t: f.top + 3, r: f.left + 182, b: f.top + 51 };
    return ids.map((id) => {
      const e = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null; if (!e) return { id, missing: true };
      const r = e.getBoundingClientRect();
      const overlap = Math.max(0, Math.min(r.right, bx.r) - Math.max(r.left, bx.l)) * Math.max(0, Math.min(r.bottom, bx.b) - Math.max(r.top, bx.t));
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { id, overlap: Math.round(overlap), tappable: !!hit && (hit === e || e.contains(hit)), inView: r.top >= 0 && r.bottom <= innerHeight, gap: Math.round(bx.t - r.bottom) };
    });
  }, ids);
  for (const r of res as any[]) { expect(r.missing, r.id).toBeFalsy(); expect(r.overlap, r.id).toBe(0); expect(r.tappable, r.id).toBe(true); expect(r.inView, r.id).toBe(true); }
}

test.skip('bottom buttons stay above a Netlify-style corner badge (home tabs + CTAs, 6 choices, NEXT) and above the safe area', async ({ page }) => {
  await open(page, { now: T }); await onboard(page); await reducedMotion(page);
  await injectBadge(page);
  await page.waitForTimeout(400);
  await assertClear(page, ['btn-daily', 'btn-practice', 'nav-archive', 'nav-home', 'nav-journey', 'nav-challenges', 'nav-leaderboard', 'nav-settings']);
  await click(page, 'btn-practice');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(500);
  await assertClear(page, ['choice-0', 'choice-1', 'choice-2', 'choice-3', 'choice-4', 'choice-5']);
  await page.screenshot({ path: `screenshots/bottom/${test.info().project.name}-round-badge.png` });
  await pickChoice(page, true);
  await page.waitForTimeout(700);
  await assertClear(page, ['btn-next']);
  await page.screenshot({ path: `screenshots/bottom/${test.info().project.name}-result-badge.png` });
  // the badge goes away (visitor hides it / setting off): the layout gives the space back
  await page.evaluate(() => document.getElementById('nl-badge-frame')!.remove());
  await tid(page, 'btn-next').click({ force: true });
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `screenshots/bottom/${test.info().project.name}-round.png` });
  for (let i = 0; i < 6; i++) await expect(tid(page, `choice-${i}`)).toBeInViewport({ ratio: 1 });
  await pickChoice(page, ['p40', 'near', 'p80', 'close']);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `screenshots/bottom/${test.info().project.name}-result.png` });
  await expect(tid(page, 'btn-next')).toBeInViewport({ ratio: 1 });
});
