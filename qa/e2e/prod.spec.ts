// Production-readiness checks (David, Nov 20 1:28 AM): crash recovery, legacy saves, double-scoring, same-origin only.
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, trackErrors, currentItemId, ITEMS, choiceFor } from './helpers';

const T = { now: NY_NOON(2026, 11, 20) };

test('error boundary: a render crash shows the friendly recovery screen; Back to Map recovers with progress intact', async ({ page }) => {
  await open(page, T); await onboard(page, 'Crash', 'char1');
  await expect.poll(() => page.evaluate(() => !!localStorage.getItem('pricelife.save.v1'))).toBe(true);
  await page.evaluate(() => localStorage.setItem('pricelife.e2e.crash', '1'));
  await page.reload();
  await expect(tid(page, 'crash-screen')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('Your progress is saved on this device', { exact: false })).toBeVisible();
  await page.evaluate(() => localStorage.removeItem('pricelife.e2e.crash'));
  await click(page, 'btn-crash-map');
  await expect(tid(page, 'screen-map')).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).profile.nickname)).toBe('Crash');
});

// What the previous (Black theme, 4-choice) build left in localStorage, mid-way through a 7-item daily.
const ids = Object.keys(ITEMS).slice(0, 7);
const BLACK_SAVE = {
  version: 2, fortune: 48_250, highestTierSeen: 2, pendingUpgrade: null,
  profile: { characterId: 'max', nickname: 'OldTimer', onboarded: true },
  stats: { rounds: 40, runs: 6, correct: 29, bestCombo: 5, aces: 1, bestRun: 600, bestDaily: 600, totalPoints: 3100, earnedFromChallenges: 0 },
  daily: { history: { '2026-11-18': { points: 500, wealth: 50000, completedAt: 1 }, '2026-11-19': { points: 600, wealth: 60000, completedAt: 2 } }, streak: 2, bestStreak: 2, lastDate: '2026-11-19' },
  challenges: { date: '2026-11-19', items: [] },
  run: { mode: 'daily', date: '2026-11-20', itemIds: ids, index: 2, startedAt: 1, finished: false, qStartedAt: null, vs: null, paid: true,
    guesses: [{ itemId: ids[0], pick: 1, options: [1, 2, 3, 4], correct: true, points: 100 }, { itemId: ids[1], pick: 0, options: [5, 6, 7, 8], correct: false, points: 0 }] },
  settings: { sound: true, haptics: true, reducedMotion: false, quality: 'auto', theme: 'black' },
  archive: {},
};
const V1_SAVE = { ...BLACK_SAVE, version: 1, run: null, stats: { ...BLACK_SAVE.stats, perfects: 3, bestPct: 99, quickPicks: 4, quickPickHits: 2 } };

for (const [name, save] of [['Black-theme build, mid-run', BLACK_SAVE], ['v1 exact-guess build', V1_SAVE]] as const) {
  test(`old save (${name}) loads without a crash and keeps progress`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.addInitScript(([v, now]) => {
      if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
      localStorage.clear(); localStorage.setItem('pricelife.save.v1', v);
      localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    }, [JSON.stringify(save), T.now] as const);
    await page.goto('/');
    await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
    await click(page, 'btn-play');
    await expect(tid(page, 'screen-map')).toBeVisible(); // already onboarded: no character screen
    await expect(page.locator('[data-testid="crash-screen"]')).toHaveCount(0);
    await click(page, 'nav-settings');
    await expect.poll(async () => (await tid(page, 'settings-player-name').textContent())?.trim()).toBe('OldTimer');
    const s = await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!));
    expect(s.fortune).toBe(48_250); expect(s.profile.nickname).toBe('OldTimer'); // (saved back lazily on the next change; the daily-points back-fill is unit-tested)
    // the game is playable afterwards
    await click(page, 'nav-home');
    await expect(tid(page, 'btn-daily').or(tid(page, 'btn-road')).first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('raised outfit thresholds (9K / 27K / 82K) never take an outfit away: a 22,000-pt save from the 7K / 21K / 63K build keeps the Suit', async ({ page }) => {
  const errors = trackErrors(page);
  const save = { ...BLACK_SAVE, run: null, stats: { ...BLACK_SAVE.stats, dailyPoints: 22_000 } };
  delete (save.stats as any).outfitFloor;
  await page.addInitScript(([v, now]) => {
    if (sessionStorage.getItem('seeded')) return; sessionStorage.setItem('seeded', '1');
    localStorage.clear(); localStorage.setItem('pricelife.save.v1', v);
    localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
  }, [JSON.stringify(save), T.now] as const);
  await page.goto('/');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
  await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await click(page, 'btn-menu');
  await expect(tid(page, 'screen-profile')).toBeVisible();
  for (const [i, got] of [[1, 'true'], [2, 'true'], [3, 'true'], [4, 'false']] as const) await expect(tid(page, `outfit-${i}`)).toHaveAttribute('data-got', got);
  await click(page, 'btn-back');
  await click(page, 'nav-settings');
  await expect(tid(page, 'screen-settings')).toContainText('9,000 / 27,000 / 82,000 lifetime points');
  expect(errors).toEqual([]);
});

test('no double-scoring: double-tapping a price and tapping a second one records ONE guess', async ({ page }) => {
  await open(page, T); await onboard(page, 'Twice', 'char1');
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  const id = await currentItemId(page);
  const c = await choiceFor(page, ITEMS[id].price, true);
  await tid(page, `choice-${c.index}`).dblclick();
  await tid(page, `choice-${(c.index + 1) % 6}`).click({ force: true, timeout: 500 }).catch(() => {});
  await expect(tid(page, 'screen-result')).toBeVisible();
  await page.waitForTimeout(800);
  const run = await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).run);
  expect(run.guesses).toHaveLength(1);
  expect(run.guesses[0].points).toBe(100);
  expect(run.guesses[0].pickIndex).toBe(c.index);
});

test('network: every request during first run + a daily question stays on the app origin (no localhost/dev or third-party calls)', async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin; const bad: string[] = [];
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) bad.push(u); });
  await open(page, T); await onboard(page, 'Net', 'char5');
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-0')).toBeVisible();
  await click(page, 'choice-0');
  await expect(tid(page, 'screen-result')).toBeVisible();
  expect(bad).toEqual([]);
});
