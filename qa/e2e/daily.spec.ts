// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, trackErrors, click, NY_NOON, press, gtext, pickChoice, answer, nextFromResult, ITEMS, currentItemId } from './helpers';
import { formatMoney } from '../../src/game/format';
import { TRAVEL_MODES } from '../../src/game/tiers';

const T = NY_NOON(2026, 11, 19);
const SHOTS = '/workspace/pricillion/screenshots';

/** Moves the E2E game clock forward by `ms` (keeps running in real time afterwards). */
async function advance(page: Page, ms: number) {
  await page.evaluate((d) => {
    const n = Number(localStorage.getItem('pricelife.e2e.nowMs')); const at = Number(localStorage.getItem('pricelife.e2e.setAt'));
    localStorage.setItem('pricelife.e2e.nowMs', String(n + (Date.now() - at) + d)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
  }, ms);
}
/** Edits the save between page loads (applied by an init script before the app boots, after the old page's unload flush). */
async function patchSave(page: Page, fn: string) {
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('pricelife.save.v1'))).toBe(true);
  await page.evaluate((src) => sessionStorage.setItem('e2e.patch', src), fn);
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  if (await tid(page, 'screen-title-main').isVisible()) await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
}
async function enablePatches(page: Page) {
  await page.addInitScript(() => {
    const src = sessionStorage.getItem('e2e.patch'); if (!src) return;
    sessionStorage.removeItem('e2e.patch');
    const k = 'pricelife.save.v1'; const s = JSON.parse(localStorage.getItem(k)!); (new Function('s', src))(s); localStorage.setItem(k, JSON.stringify(s));
  });
}

test('timer: the 10 s countdown expires into a "Time\'s Up!" result with 0 points and a ⬛ mark', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: T });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'timer-ring')).toBeVisible();
  const s0 = Number(await tid(page, 'timer-secs').innerText());
  expect(s0).toBeGreaterThanOrEqual(9);
  expect(s0).toBeLessThanOrEqual(10);
  await advance(page, 6000);
  await expect.poll(async () => Number(await tid(page, 'timer-secs').innerText())).toBeLessThanOrEqual(4);
  await advance(page, 5000);
  await expect(tid(page, 'screen-result')).toBeVisible({ timeout: 5000 });
  await expect(tid(page, 'screen-title')).toHaveAttribute('aria-label', 'Way Off'); // empty at the buzzer
  expect(await gtext(page, 'your-pick')).toBe('—');
  await expect(tid(page, 'accuracy')).toHaveText('No guess');
  // play the remaining 6 quickly (right) and check the share squares
  await nextFromResult(page);
  for (let i = 1; i < 7; i++) await answer(page, true);
  await expect(tid(page, 'screen-summary')).toBeVisible();
  expect(await tid(page, 'share-marks').getAttribute('aria-label')).toBe('⬛🟩🟩🟩🟩🟩🟩');
  expect(errors).toEqual([]);
});

test('timer: a pick in the final second still counts; the 6 buttons lock after a pick', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await advance(page, 9300);
  const r = await pickChoice(page, true);
  await expect.poll(() => gtext(page, 'points-pill')).toBe('100 points');
  await expect.poll(() => gtext(page, 'your-pick')).toBe(formatMoney(ITEMS[r.id].price));
});

test('timer: a reload mid-question does not reset the clock', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'timer-ring')).toBeVisible();
  await advance(page, 7000);
  await page.reload();
  await click(page, 'btn-play').catch(() => {});
  await click(page, 'btn-daily');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect.poll(async () => Number(await tid(page, 'timer-secs').innerText()), { timeout: 3000 }).toBeLessThanOrEqual(3);
});

test('no speed bonus: an exact pick at 7 s still scores 100', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page);
  await click(page, 'btn-daily');
  await pickChoice(page, true);
  const fast = Number((await gtext(page, 'run-points')).replace(/\D/g, ''));
  expect(fast).toBe(100);
  await nextFromResult(page);
  await advance(page, 7000); // 7 s of 10, leaves headroom for slow WebKit under full parallel load
  await pickChoice(page, true);
  const total = Number((await gtext(page, 'run-points')).replace(/\D/g, ''));
  expect(total - fast).toBe(100);
});

test('share card: Web Share unavailable → clipboard fallback, text shown on screen', async ({ page, context, browserName }) => {
  if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  await open(page, { now: T });
  await onboard(page, 'Dave');
  await click(page, 'btn-daily');
  for (let i = 0; i < 7; i++) await answer(page, i !== 2);
  await expect(tid(page, 'screen-summary')).toBeVisible();
  // WebKit under full parallel load sometimes drops a tap that lands during the summary's entrance animation: retry the tap
  const tapUntil = async (btn: string, shows: string) => { for (let k = 0; k < 6; k++) { await click(page, btn); try { await expect(tid(page, shows)).toBeVisible({ timeout: 2500 }); return; } catch {} } await expect(tid(page, shows)).toBeVisible(); };
  await tapUntil('btn-share', 'share-text');
  const txt = await tid(page, 'share-text').innerText();
  expect(txt.split('\n')[0]).toBe('PriceLife Daily #19 💸');
  expect(txt.split('\n')[1]).toMatch(/^[🟩🟥⬛]+$/u);
  expect(txt).toMatch(/\d+\/700/);
  expect(txt).toContain('https://pricelife.app');
  expect(txt).not.toContain('?c=');
  if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(txt);
  for (const it of Object.values(ITEMS)) expect(txt).not.toContain(it.name);
  await expect(page.locator('[data-testid="btn-challenge"]')).toHaveCount(0);
});

test('challenge link landing: friend score, same set, vs result', async ({ page }) => {
  const errors = trackErrors(page);
  await page.addInitScript(([now]) => { if (!localStorage.getItem('pricelife.e2e.nowMs')) { localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); } }, [T]);
  await page.goto('/?c=2026-11-18&s=420&n=Sam');
  await expect(tid(page, 'screen-challenge')).toBeVisible({ timeout: 30_000 });
  expect(await gtext(page, 'challenge-headline')).toBe('Sam challenges you!');
  await expect(tid(page, 'challenge-score')).toHaveText('420 / 700');
  await expect(tid(page, 'challenge-number')).toHaveText(/PriceLife #18/i);
  expect(page.url()).not.toContain('?c=');
  await click(page, 'btn-accept-challenge');
  await expect(tid(page, 'screen-round')).toBeVisible();       // first-time player can play without a profile
  await expect(tid(page, 'screen-round')).toContainText('ARCHIVE #18');
  for (let i = 0; i < 7; i++) await answer(page, true);
  await expect(tid(page, 'vs-result')).toContainText('You beat Sam!');
  expect(errors).toEqual([]);
});

test('challenge link: future and garbage links are rejected safely', async ({ page }) => {
  await page.addInitScript(([now]) => { localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); }, [T]);
  await page.goto('/?c=2026-11-25&s=700&n=Cheater');
  await expect(tid(page, 'challenge-error')).toBeVisible({ timeout: 30_000 });
  expect(await gtext(page, 'challenge-error')).toContain("aren't out yet");
  await page.goto('/?c=%3Cscript%3E&s=-5');
  await expect(tid(page, 'challenge-error')).toBeVisible({ timeout: 30_000 });
  expect(await gtext(page, 'challenge-error')).toContain('broken');
  await click(page, 'btn-skip-challenge');
  await expect(tid(page, 'screen-title-main')).toBeVisible();
});

test.skip('archive: past days are listed, replay the same set, no streak change', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page);
  await click(page, 'btn-daily');
  for (let i = 0; i < 7; i++) await answer(page, true);
  await press(page, 'btn-summary-continue');
  const streak = await gtext(page, 'streak');
  await click(page, 'nav-archive');
  await expect(tid(page, 'screen-archive')).toBeVisible();
  await expect(tid(page, 'archive-2026-11-18')).toBeVisible();
  await expect(page.locator('[data-testid^="archive-2026-"]')).toHaveCount(18);
  await expect(page.locator('[data-testid="archive-2026-11-19"]')).toHaveCount(0);
  await click(page, 'archive-2026-11-12');
  await expect(tid(page, 'screen-round')).toContainText('ARCHIVE #12');
  for (let i = 0; i < 7; i++) await answer(page, false);
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await press(page, 'btn-summary-continue');
  expect(await gtext(page, 'streak')).toBe(streak);
  await click(page, 'nav-archive');
  await expect(tid(page, 'archive-2026-11-12')).toContainText('Best 0/700 · 1 play');
});

test.skip('travel modes: all 10 rides in order across the 7 tiers (walk ... rocket ship)', async ({ page }) => {
  test.setTimeout(240_000);
  await enablePatches(page);
  await open(page, { now: T });
  await onboard(page);
  for (let i = 0; i < TRAVEL_MODES.length; i++) {
    const m = TRAVEL_MODES[i];
    await patchSave(page, `s.fortune = ${m.threshold + 1}; s.pendingUpgrade = null; s.run = null;`);
    await expect(tid(page, 'screen-map')).toBeVisible();
    await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeRoad?.mode)).toBe(m.mode);
    await expect(tid(page, 'map-vehicle')).toBeVisible();
    await page.waitForTimeout(900); // after the move settles
    if (test.info().project.name === 'phone-390') await page.screenshot({ path: `${SHOTS}/mode-${i + 1}-${m.mode}.png` });
  }
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(tid(page, 'round-counter')).toContainText(/OF 10/i);
});

test('rename: a save under the old pre-PriceLife key carries over (migrated once, old key removed)', async ({ page }) => {
  // runs before the app boots on the next load (after the old page's unload flush): rewrite the save as an older build left it
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('e2e.legacy')) return; sessionStorage.removeItem('e2e.legacy');
    const s = JSON.parse(localStorage.getItem('pricelife.save.v1')!); s.fortune = 123_456;
    localStorage.setItem('pricillion.save.v1', JSON.stringify(s)); localStorage.removeItem('pricelife.save.v1');
  });
  await open(page, T); await onboard(page);
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('pricelife.save.v1'))).toBe(true);
  await page.evaluate(() => sessionStorage.setItem('e2e.legacy', '1'));
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1') || '{}').fortune)).toBe(123_456);
  expect(await page.evaluate(() => localStorage.getItem('pricillion.save.v1'))).toBeNull();
  await expect(page).toHaveTitle(/PriceLife/);
  expect(await page.content()).not.toMatch(/pricillion/i);
});
