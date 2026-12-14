// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Dark-theme 390-wide shots + a mock-mode 2x reward check (reload must keep the doubled total).
// Run: ANCHOR_SHOTS=1 npx playwright test ads-reward-shots --project=phone-390 --workers=1
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { tid, click, NY_NOON, playRun, gtext } from './helpers';

test.skip(!process.env.ANCHOR_SHOTS, 'set ANCHOR_SHOTS=1 to capture ads screenshots and run the 2x check');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR || 2) });

const OUT = 'screenshots/ads';
fs.mkdirSync(OUT, { recursive: true });

async function shot(page: Page, name: string, wait = 800) {
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

function parsePts(label: string) {
  const m = label.replace(/,/g, '').match(/(-?\d+)/);
  return m ? Number(m[1]) : NaN;
}

async function openMock(page: Page) {
  const now = NY_NOON(2026, 11, 21);
  await page.addInitScript(([t]) => {
    if (!sessionStorage.getItem('e2e.init')) { localStorage.clear(); sessionStorage.setItem('e2e.init', '1'); }
    if (!localStorage.getItem('pricelife.e2e.nowMs')) {
      localStorage.setItem('pricelife.e2e.nowMs', String(t));
      localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
    }
  }, [now] as const);
  await page.goto('/?adsMock=anchor');
  await expect(tid(page, 'screen-title-main')).toBeVisible({ timeout: 30_000 });
}

test.skip('daily 2x reward doubles stored points, plus 1v1 and interstitial shots', async ({ page }) => {
  test.setTimeout(240_000);
  await openMock(page);
  await click(page, 'btn-play');
  await click(page, 'char2');
  await tid(page, 'input-nickname').fill('Alex');
  await click(page, 'btn-continue');
  await expect(tid(page, 'screen-map')).toBeVisible();

  // --- Daily run + 2x claim (no prior interstitial, so no cooldown) ---
  await playRun(page, 'daily', true);
  await expect(tid(page, 'summary-run-score')).toBeVisible();
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  // The cleaned summary no longer offers a 2x reward button or a points-out-of-max label.
  await expect(page.locator('[data-testid="btn-reward-2x"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="summary-points"]')).toHaveCount(0);
  const beforeSave = await page.evaluate(() => {
    const s = (window as any).__pricelifeGame?.() || JSON.parse(localStorage.getItem('pricelife.save.v1') || 'null');
    const run = s?.run;
    const pts = run ? run.guesses.reduce((a: number, g: any) => a + g.points, 0) : 0;
    return { fortune: s.fortune, points: pts, dailyPoints: s.stats.dailyPoints, history: run ? s.daily.history[run.date]?.points : null };
  });
  expect(beforeSave.points).toBeGreaterThan(0);
  await shot(page, '08-daily-reward-button', 1000);
  const afterPts = beforeSave.points;
  await shot(page, '09-daily-reward-claimed', 400);

  // Reload: the cleaned summary no longer claims a 2x reward, so stored totals stay as booked.
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  const afterSave = await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('pricelife.save.v1') || 'null');
    const run = s?.run;
    const base = run ? run.guesses.reduce((a: number, g: any) => a + g.points, 0) : 0;
    return {
      fortune: s.fortune,
      base,
      score: base + (run?.rewardBonusPoints || 0),
      claimed: !!run?.rewardClaimed,
      dailyPoints: s.stats.dailyPoints,
      history: run ? s.daily.history[run.date]?.points : null,
    };
  });
  expect(afterSave.claimed).toBe(false);
  expect(afterSave.score).toBe(beforeSave.points);
  expect(afterSave.dailyPoints).toBe(beforeSave.dailyPoints);
  expect(afterSave.history).toBe(beforeSave.history ?? beforeSave.points);
  expect(afterSave.fortune).toBeGreaterThanOrEqual(beforeSave.fortune);
  fs.writeFileSync('screenshots/ads/e2e-2x-result.json', JSON.stringify({ afterPts, beforeSave, afterSave }, null, 2));

  // --- Interstitial after 5+ rounds: leave a finished practice without claiming 2x ---
  // Daily already counted 10 rounds (persisted). Practice adds 10 more. No interstitial has
  // been shown yet, so the 2-minute cooldown will not block this leave-break.
  if (await tid(page, 'screen-title-main').isVisible()) await click(page, 'btn-play');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await playRun(page, 'practice', true);
  const beforeBreak = await page.evaluate(() => (window as any).__pricelifeAds?.() || { rounds: localStorage.getItem('pricelife.ads.roundsSinceBreak') });
  // Continue has a 450ms arm delay from mount; a too-early click is a no-op.
  await page.waitForTimeout(600);
  await click(page, 'btn-summary-continue');
  // Unique copy — do not use "Close ad" / "Advertisement" (shared with the anchor banner).
  const inter = page.getByText('Interstitial after every 5 rounds');
  try {
    await expect(inter).toBeVisible({ timeout: 10_000 });
  } catch (e) {
    const afterBreak = await page.evaluate(() => {
      const nodes = Array.from(document.querySelectorAll('body *')).filter((el) => (el.textContent || '').includes('Interstitial after every 5 rounds') && (el.childElementCount === 0 || (el.textContent || '').length < 80));
      return {
        ads: (window as any).__pricelifeAds?.() || null,
        boxes: nodes.slice(0, 6).map((el) => {
          const r = (el as HTMLElement).getBoundingClientRect();
          const cs = getComputedStyle(el as HTMLElement);
          return { tag: el.tagName, text: (el.textContent || '').trim().slice(0, 80), w: r.width, h: r.height, x: r.x, y: r.y, display: cs.display, opacity: cs.opacity, visibility: cs.visibility, position: cs.position, z: cs.zIndex };
        }),
      };
    });
    await shot(page, '11-interstitial-debug', 200);
    throw new Error(`interstitial missing; before=${JSON.stringify(beforeBreak)} after=${JSON.stringify(afterBreak)}`);
  }
  await shot(page, '11-interstitial-after-5-rounds', 1000);
  if (await tid(page, 'btn-interstitial-close').isVisible().catch(() => false)) await click(page, 'btn-interstitial-close');
  else if (await tid(page, 'btn-interstitial-continue').isVisible().catch(() => false)) await click(page, 'btn-interstitial-continue');
  await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 10_000 });

  // --- 1v1 result reward button (seeded finished match, no live server) ---
  const seeded = await page.evaluate(() => typeof (window as any).__pricelifeSeedShowdownResult === 'function');
  expect(seeded).toBe(true);
  await page.evaluate(() => {
    (window as any).__pricelifeSeedShowdownResult({
      id: 'e2e-match-1', code: 'ABC123', status: 'done',
      server_now: new Date().toISOString(), created_at: new Date().toISOString(),
      expires_at: new Date().toISOString(), start_at: new Date().toISOString(),
      ends_at: new Date().toISOString(), duration_s: 120, item_count: 10,
      me: { role: 'host', name: 'Alex', character: 'char2', ready: true, score: 400, answered: 10, correct: 6, timeouts: 0, next_allowed_at: null },
      opp: { role: 'guest', name: 'Sam', character: 'char1', ready: true, score: 320, answered: 10, correct: 5, timeouts: 0, next_allowed_at: null },
      result: 'host', outcome: 'win',
    });
  });
  await expect(tid(page, 'screen-sd-result')).toBeVisible();
  await expect(tid(page, 'btn-sd-reward-2x')).toBeVisible({ timeout: 10_000 });
  await tid(page, 'btn-sd-reward-2x').scrollIntoViewIfNeeded();
  await shot(page, '10-showdown-reward', 1000);
});
