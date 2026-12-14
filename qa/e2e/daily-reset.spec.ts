import { test, expect } from '@playwright/test';
import { challengesForDate } from '../../src/game/challenges';
import { gtext, open, onboard, tid, click, playRun, finishSummary, trackErrors, setClock, reducedMotion , press } from './helpers';

// 2026-11-19 23:58 EST = 2026-11-20 04:58 UTC
const BEFORE = Date.UTC(2026, 10, 20, 4, 58);
const AFTER = Date.UTC(2026, 10, 20, 5, 1);

test('daily + challenges reset at New York midnight; streak continues, breaks after a missed day', async ({ page }) => {
  const errors = trackErrors(page);
  await open(page, { now: BEFORE });
  await onboard(page);
  await reducedMotion(page);
  await playRun(page, 'daily', true);
  await finishSummary(page);
  await click(page, 'nav-challenges');
  // Nov 19 set (easy / medium / hard); its medium is "Play 20 Rounds": that (v1, 7-question) daily counts 7
  const nov19 = challengesForDate('2026-11-19');
  for (let i = 0; i < 3; i++) await expect(tid(page, `challenge-slot-${i}`)).toHaveAttribute('data-challenge', nov19[i].id);
  await expect(tid(page, 'challenge-rounds20-progress')).toContainText('7/20');
  await expect(tid(page, 'challenge-reset')).toHaveAttribute('aria-label', /New challenges in 0h 0[12]m/);
  await click(page, 'btn-back');
  await expect(tid(page, 'btn-daily')).toContainText('Next in 0h');
  await setClock(page, AFTER);
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'btn-daily')).toContainText('Play Daily Run');
  await click(page, 'nav-challenges');
  const nov20 = challengesForDate('2026-11-20');
  for (let i = 0; i < 3; i++) {
    await expect(tid(page, `challenge-slot-${i}`)).toHaveAttribute('data-challenge', nov20[i].id); // a new set…
    await expect(tid(page, `challenge-${nov20[i].id}-progress`)).toContainText(/^0\//); // …with progress reset
  }
  await click(page, 'btn-back');
  await playRun(page, 'daily', (i) => i !== 2);
  await finishSummary(page);
  await expect.poll(() => gtext(page, 'streak')).toMatch(/^2( day streak)?$/);
  await setClock(page, AFTER + 2 * 86_400_000);
  await page.reload();
  await click(page, 'btn-play');
  await expect.poll(() => gtext(page, 'streak')).toMatch(/^0( day streak)?$/);
  expect(errors).toEqual([]);
});

test('DST fall-back day (Nov 1 2026): exactly one rollover at local midnight', async ({ page }) => {
  await open(page, { now: Date.UTC(2026, 10, 1, 3, 50) }); // Oct 31 23:50 EDT
  await onboard(page);
  await reducedMotion(page);
  await playRun(page, 'daily', true);
  await finishSummary(page);
  await setClock(page, Date.UTC(2026, 10, 1, 4, 5)); // Nov 1 00:05 EDT
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'btn-daily')).toContainText('Play Daily Run');
  await playRun(page, 'daily', true);
  await finishSummary(page);
  await setClock(page, Date.UTC(2026, 10, 2, 4, 30)); // Nov 1 23:30 EST, still Nov 1
  await page.reload();
  await click(page, 'btn-play');
  await expect(tid(page, 'btn-daily')).toContainText('Next in 0h');
});

test('challenges screen left open across midnight swaps to the new day\'s set without a reload', async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, { now: Date.UTC(2026, 10, 21, 4, 59, 50) }); // Nov 20 23:59:50 EST
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'nav-challenges');
  const nov20 = challengesForDate('2026-11-20');
  const nov21 = challengesForDate('2026-11-21');
  await expect(tid(page, 'challenge-slot-0')).toHaveAttribute('data-challenge', nov20[0].id);
  await expect(tid(page, 'challenge-slot-0')).toHaveAttribute('data-challenge', nov21[0].id, { timeout: 40_000 }); // 15 s tick
  await expect(tid(page, 'challenge-reset')).toHaveAttribute('data-day', '2026-11-21');
  await expect(tid(page, 'challenge-reset')).toHaveAttribute('aria-label', /New challenges in 23h 59m/);
});
