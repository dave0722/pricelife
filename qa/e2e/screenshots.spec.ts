// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Captures every screen to screenshots/. Run: SHOTS=1 npx playwright test screenshots --workers=1
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, tid, click, press, NY_NOON, answer, pickChoice, nextFromResult } from './helpers';

test.skip(!process.env.SHOTS, 'set SHOTS=1 to capture screenshots');
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: Number(process.env.DPR || 2) });
const OUT = 'screenshots';
fs.mkdirSync(OUT, { recursive: true });
const shot = async (page: Page, name: string, wait = 1800) => { await page.waitForTimeout(wait); await page.screenshot({ path: `${OUT}/${name}.png` }); };

test.skip('capture all screens', async ({ page: first, context }) => {
  let page = first;
  test.setTimeout(300_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await shot(page, '01-title', 3000);
  await click(page, 'btn-play');
  await click(page, 'char1');
  await tid(page, 'input-nickname').fill('Max');
  await shot(page, '02-character', 2500);
  await click(page, 'btn-continue');
  await shot(page, '03-map-start', 3500);
  await click(page, 'btn-daily');
  await shot(page, '05-round', 1200);
  await page.waitForTimeout(3600);
  await shot(page, '05a-round-timer-running', 0);
  await pickChoice(page, true);
  await shot(page, '06-result-right', 2200);
  await press(page, 'btn-next');
  await expect(tid(page, 'screen-upgrade')).toBeVisible();
  await shot(page, '07-upgrade', 2200);
  await press(page, 'btn-upgrade-continue');
  await answer(page, true);
  await expect(tid(page, 'combo-chip')).toBeVisible();
  await shot(page, '05b-round-combo', 2200);
  await pickChoice(page, true);
  await shot(page, '06b-result-combo', 2200);
  await nextFromResult(page);
  await pickChoice(page, false);
  await shot(page, '06c-result-wrong', 2200);
  await nextFromResult(page);
  for (let i = 4; i < 7; i++) await answer(page, true);
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await shot(page, '08-summary', 900);       // mid road reveal (pan down from the start)
  await shot(page, '08a-summary-distance', 2600); // reveal done: how far down the road you got
  await click(page, 'btn-share');
  await expect(tid(page, 'share-text')).toBeVisible();
  await tid(page, 'share-text').scrollIntoViewIfNeeded();
  await shot(page, '08b-share-card', 800);
  await press(page, 'btn-summary-continue');
  await shot(page, '04-map-progress', 3500);
  await click(page, 'nav-challenges');
  await shot(page, '10-challenges', 1500);
  await click(page, 'btn-back');
  await click(page, 'nav-leaderboard');
  await shot(page, '09-leaderboard', 1500);
  await click(page, 'btn-back');
  await click(page, 'nav-journey');
  await shot(page, '11-journey', 2000);
  await click(page, 'btn-back');
  await click(page, 'nav-settings');
  await shot(page, '12-settings', 1200);
  await click(page, 'btn-privacy');
  await shot(page, '13-legal-privacy', 800);
  await click(page, 'btn-back');
  await click(page, 'quality-off');
  await click(page, 'btn-back');
  await shot(page, '14-map-2d-fallback', 1200);
  // late game: bump fortune to show the top of the road
  await click(page, 'nav-settings');
  await click(page, 'quality-high');
  await click(page, 'btn-back');
  await page.waitForTimeout(800);
  const save = await page.evaluate(() => localStorage.getItem('pricelife.save.v1'));
  const late = JSON.parse(save!); late.fortune = 2_400_000_000; late.pendingUpgrade = null;
  const p2 = await page.context().newPage();
  await p2.addInitScript((v) => { if (!sessionStorage.getItem('late')) { localStorage.setItem('pricelife.save.v1', v); sessionStorage.setItem('late', '1'); } }, JSON.stringify(late));
  await page.close();
  page = p2;
  await page.goto('/');
  await click(page, 'btn-play');
  await shot(page, '15-map-billionaire', 3500);
  await click(page, 'nav-journey');
  await shot(page, '16-journey-billionaire', 2000);
});

/** Patch the save between loads (applied before the app boots). */
async function patched(page: Page, src: string) {
  await page.waitForTimeout(800);
  await page.evaluate((x) => sessionStorage.setItem('e2e.patch', x), src);
  await page.reload();
  await expect(tid(page, 'screen-title-main').or(tid(page, 'screen-map'))).toBeVisible({ timeout: 30_000 });
  if (await tid(page, 'screen-title-main').isVisible()) await click(page, 'btn-play');
}

test.skip('capture daily features: challenge landing, archive, bike unlock', async ({ page }) => {
  test.setTimeout(300_000);
  await page.addInitScript(([now]) => {
    if (!localStorage.getItem('pricelife.e2e.nowMs')) { localStorage.setItem('pricelife.e2e.nowMs', String(now)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now())); }
    const src = sessionStorage.getItem('e2e.patch'); if (src) { sessionStorage.removeItem('e2e.patch'); const k = 'pricelife.save.v1'; const s = JSON.parse(localStorage.getItem(k)!); (new Function('s', src))(s); localStorage.setItem(k, JSON.stringify(s)); }
  }, [NY_NOON(2026, 11, 19)]);
  await page.goto('/?c=2026-11-18&s=420&n=Sam');
  await expect(tid(page, 'screen-challenge')).toBeVisible({ timeout: 30_000 });
  await shot(page, '17-challenge-landing', 1500);
  await click(page, 'btn-accept-challenge');
  await click(page, 'char2');
  await tid(page, 'input-nickname').fill('Pat');
  await click(page, 'btn-continue');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await shot(page, '18-challenge-round', 1500);
  for (let i = 0; i < 7; i++) await answer(page, i !== 3);
  await expect(tid(page, 'vs-result')).toBeVisible();
  await shot(page, '19-challenge-result', 3200);
  await press(page, 'btn-summary-continue');
  await click(page, 'nav-archive');
  await shot(page, '20-archive', 1200);
  // bike unlock: Broke -> Starter cutscene
  await click(page, 'btn-back');
  await patched(page, 's.fortune = 0; s.run = null; s.pendingUpgrade = null;');
  await click(page, 'btn-practice');
  await pickChoice(page, true);
  await patched(page, 's.fortune = 20000; s.pendingUpgrade = { from: 0, to: 1 };');
  await click(page, 'btn-practice');
  await press(page, 'btn-next');
  await expect(tid(page, 'screen-upgrade')).toBeVisible();
  await shot(page, '07b-upgrade-bike', 1600);
});
