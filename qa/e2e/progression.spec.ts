import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, gtext, playRun, finishSummary, trackErrors, NY_NOON, setClock, reducedMotion , press } from './helpers';

const ORDER = ['Starter', 'Comfortable', 'Rich', 'Elite', 'Billionaire', 'Trillionaire'];
// Reaching Billionaire / Trillionaire takes months by design (tests/unit/pacing.test.ts covers that with the real code);
// in the browser we play a strong player for real through the first week+ up to Rich.
const GOAL = 'Rich';

test('full playthrough Broke -> Rich over several NY days (daily + practice + challenges)', async ({ page }) => {
  test.setTimeout(2_400_000);
  const errors = trackErrors(page);
  const start = NY_NOON(2026, 11, 2);
  await open(page, { now: start });
  await onboard(page, 'Champ', 'char1');
  await reducedMotion(page);
  const ups: string[] = [];
  let day = 0, runs = 0;
  const right = (i: number) => ((i * 37 + runs * 11) % 7) !== 3; // deterministic ~86% right picks: a strong player
  while (runs < 200) {
    if ((await page.evaluate(() => (globalThis as any).__pricelifeRoad?.tierName)) === GOAL) break;
    const dailyOpen = (await tid(page, 'btn-daily').getAttribute('aria-disabled')) !== 'true';
    await playRun(page, dailyOpen ? 'daily' : 'practice', right, (s) => ups.push(s));
    runs++;
    await finishSummary(page);
    await click(page, 'nav-challenges');
    const claim = tid(page, 'btn-claim');
    if ((await claim.getAttribute('aria-disabled')) !== 'true') {
      await claim.click({ force: true });
      await page.waitForTimeout(1500);
      if (await tid(page, 'screen-upgrade').isVisible()) { ups.push(await gtext(page, 'new-status')); await press(page, 'btn-upgrade-continue'); }
      await expect(tid(page, 'btn-claim')).toHaveAttribute('aria-disabled', 'true');
    }
    if (await tid(page, 'screen-challenges').isVisible()) await click(page, 'btn-back');
    await expect(tid(page, 'screen-map')).toBeVisible();
    if (runs % 4 === 0) { // one daily + three practice runs per day
      day++;
      await setClock(page, start + day * 86_400_000);
      await page.reload();
      await click(page, 'btn-play');
      await expect(tid(page, 'screen-map')).toBeVisible();
    }
  }
  await expect.poll(() => page.evaluate(() => (globalThis as any).__pricelifeRoad?.tierName)).toBe(GOAL);
  const idx = ups.map((u) => ORDER.indexOf(u));
  expect(idx.every((x, i) => x >= 0 && (i === 0 || x > idx[i - 1]))).toBe(true); // strictly ascending, never repeated
  expect(ups[ups.length - 1]).toBe(GOAL);
  expect(day + 1).toBeGreaterThanOrEqual(4); // not reachable on day one
  await click(page, 'nav-journey');
  await expect(tid(page, 'screen-journey')).toBeVisible();
  await click(page, 'btn-back');
  await click(page, 'nav-leaderboard');
  await click(page, 'tab-all');
  await expect(tid(page, 'lb-error')).toBeVisible(); // E2E builds: board offline unless a test opts in
  console.log(`RUNS_TO_RICH=${runs} DAYS=${day + 1} UPGRADES=${ups.join('>')}`);
  test.info().annotations.push({ type: 'runs-to-rich', description: `${runs} runs over ${day + 1} days` });
  expect(errors).toEqual([]);
});
