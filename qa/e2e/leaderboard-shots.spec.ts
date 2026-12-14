// Real-player leaderboard screenshots (dark theme, 390x844 @2) against the REAL Supabase board, real clock.
// LB_SHOTS=empty: fresh QA identity, empty board (no join step). LB_SHOTS=board: after `node qa/live/leaderboard-seed.mjs seed`;
// the browser player picks the profile name "QaTestBravo" (already taken), plays today's Daily Run, gets the
// name-taken prompt, takes the suggestion and lands on the board with its avatar.
// Always run `node qa/live/leaderboard-seed.mjs clean` afterwards so the live board starts with real players only.
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { tid, click, onboard, playRun, finishSummary } from './helpers';

const MODE = process.env.LB_SHOTS;
test.skip(!MODE, 'set LB_SHOTS=empty|board');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const OUT = 'screenshots/leaderboard';
fs.mkdirSync(OUT, { recursive: true });
const SECRET_C = 'qa-lbshot-c-0123456789abcdef0123456789abcdef';

async function openAs(page: Page, name: string) {
  await page.addInitScript(([s]) => {
    if (!sessionStorage.getItem('e2e.init')) { localStorage.clear(); sessionStorage.setItem('e2e.init', '1'); }
    localStorage.setItem('pricelife.showdown.id.v1', s);
    localStorage.setItem('pricelife.lb.net', '1');
  }, [SECRET_C] as const);
  await page.goto('/');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
  await onboard(page, name);
}

test('leaderboard screenshots', async ({ page }) => {
  test.setTimeout(240_000);
  if (MODE === 'empty') {
    await openAs(page, 'Charlie');
    await click(page, 'nav-leaderboard');
    await expect(tid(page, 'lb-empty')).toContainText("Be the first on today's board");
    await expect(tid(page, 'lb-me-name')).toContainText('Charlie');
    await expect(page.locator('[data-testid="lb-join"], [data-testid="btn-lb-join"], [data-testid="lb-edit"]')).toHaveCount(0); // no join step
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/04-empty-state.png` });
    return;
  }
  await openAs(page, 'QaTestBravo'); // this profile name already belongs to another player
  await playRun(page, 'daily', true);
  await finishSummary(page);
  await click(page, 'nav-leaderboard');
  // the run auto-registers the profile; the taken name opens the prompt by itself (no join step)
  await expect(tid(page, 'lb-edit')).toBeVisible({ timeout: 60_000 });
  await expect(tid(page, 'lb-edit')).toContainText('That name is taken');
  await expect(tid(page, 'btn-lb-suggestion')).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${OUT}/03-name-taken-prompt.png` });
  // trying the taken name in another casing is rejected with a clear message
  await tid(page, 'input-lb-nickname').fill('qatestbravo');
  await click(page, 'btn-lb-save');
  await expect(tid(page, 'lb-nick-hint')).toContainText('That name is taken');
  await click(page, 'btn-lb-suggestion');
  const chosen = await tid(page, 'input-lb-nickname').inputValue();
  await click(page, 'btn-lb-save');
  await expect(tid(page, 'lb-edit')).toBeHidden();
  await expect(page.locator('[data-testid="lb-join"], [data-testid="lb-name-card"]')).toHaveCount(0);
  await expect(tid(page, 'lb-me')).toContainText(chosen, { timeout: 60_000 });
  await expect(page.locator('[data-testid="lb-row"], [data-testid="lb-me"]')).toHaveCount(3);
  await expect(tid(page, 'lb-me-status')).toContainText('Rank 2 of 3');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1')!).profile.nickname);
  expect(saved).toBe(chosen); // one name everywhere: the profile now matches the board
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/01-today-board.png` });
  await tid(page, 'lb-me-pinned').screenshot({ path: `${OUT}/02-own-rank-row.png` });
  await click(page, 'tab-all');
  await expect(tid(page, 'lb-me')).toContainText(chosen);
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${OUT}/05-all-time.png` });
  await click(page, 'btn-lb-edit');
  await expect(tid(page, 'toggle-lb-hidden')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/06-edit-name-privacy.png` });
});
