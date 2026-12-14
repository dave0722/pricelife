/**
 * Wordle-style Share on Daily Run and Showdown results (phone-390).
 * Web Share is forced off so the clipboard fallback and on-screen text can be asserted.
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, answer, playRun, ITEMS } from './helpers';

const T = NY_NOON(2026, 11, 20); // 10-item daily
const DIR = 'screenshots/share';
fs.mkdirSync(DIR, { recursive: true });

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => { (globalThis as any).__pricelifeNoWebShare = true; });
});

test('Daily Run results: Share copies spoiler-free text', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page, 'Dave');
  await playRun(page, 'daily', (i) => (i === 2 ? false : true));
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await expect(tid(page, 'btn-share')).toBeVisible();
  await expect(tid(page, 'btn-summary-continue')).toBeVisible();
  await expect(page.locator('[data-testid="btn-challenge-1v1"]')).toHaveCount(0);

  const tapUntil = async (btn: string, shows: string) => {
    for (let k = 0; k < 6; k++) {
      await click(page, btn);
      try { await expect(tid(page, shows)).toBeVisible({ timeout: 2500 }); return; } catch {}
    }
    await expect(tid(page, shows)).toBeVisible();
  };
  await tapUntil('btn-share', 'share-text');
  const txt = await tid(page, 'share-text').innerText();
  expect(txt.split('\n')[0]).toBe('PriceLife Daily #20 💸');
  expect(Array.from(txt.split('\n')[1])).toHaveLength(10);
  expect(txt.split('\n')[1]).toMatch(/^[🟩🟥⬛]+$/u);
  expect(txt).toMatch(/\d+\/1000/);
  expect(txt).toContain('https://pricelife.app');
  expect(txt).not.toContain('?c=');
  for (const it of Object.values(ITEMS)) expect(txt).not.toContain(it.name);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(txt);
  await expect(tid(page, 'toast')).toContainText('Copied!');
  await expect(tid(page, 'summary-run-score')).toHaveText('9/10');
  await expect(tid(page, 'summary-wealth-bar')).toBeVisible();
  await tid(page, 'share-card').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/daily-summary-390.png`, animations: 'disabled' });
});

test('Showdown results: Share copies win/lose/draw text with real names and points', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page, 'Dave');
  const seed = {
    id: 'e2e-share',
    code: 'SHARE1',
    status: 'done',
    server_now: new Date().toISOString(),
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 86400000).toISOString(),
    start_at: new Date().toISOString(),
    ends_at: new Date().toISOString(),
    duration_s: 120,
    item_count: 10,
    me: { role: 'host', name: 'Dave', character: 'char2', ready: true, score: 655, answered: 10, correct: 7, timeouts: 0, next_allowed_at: null },
    opp: { role: 'guest', name: 'Sam', character: 'char4', ready: true, score: 570, answered: 10, correct: 6, timeouts: 0, next_allowed_at: null },
    result: 'host',
    outcome: 'win',
  };
  const seeded = await page.evaluate((m) => {
    const g = (globalThis as any).__pricelifeGo;
    const s = (globalThis as any).__pricelifeSeedShowdown;
    if (typeof s !== 'function' || typeof g !== 'function') return { ok: false, hasGo: typeof g, hasSeed: typeof s };
    s(m); g('sdResult', { reset: true });
    return { ok: true };
  }, seed);
  expect(seeded).toEqual({ ok: true });
  await expect(tid(page, 'screen-sd-result')).toBeVisible();
  await expect(tid(page, 'sd-outcome')).toBeVisible();
  await expect(tid(page, 'sd-share-result')).toBeVisible();
  await expect(tid(page, 'sd-share-image')).toBeVisible();

  const tapUntil = async (btn: string, shows: string) => {
    for (let k = 0; k < 6; k++) {
      await click(page, btn);
      try { await expect(tid(page, shows)).toBeVisible({ timeout: 2500 }); return; } catch {}
    }
    await expect(tid(page, shows)).toBeVisible();
  };
  await tapUntil('sd-share-result', 'sd-share-text');
  const win = await tid(page, 'sd-share-text').innerText();
  expect(win).toBe('PriceLife Showdown: I beat Sam 655–570 🏆\nhttps://pricelife.app');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(win);
  await expect(tid(page, 'toast')).toContainText('Copied!');
  await tid(page, 'sd-share-result').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/showdown-result-390.png`, animations: 'disabled' });

  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 8000 }),
    click(page, 'sd-share-image'),
  ]);
  expect(dl.suggestedFilename()).toBe('pricelife-showdown.png');
  const imgPath = `${DIR}/showdown-card.png`;
  await dl.saveAs(imgPath);
  expect(fs.statSync(imgPath).size).toBeGreaterThan(10_000);

  // lose + draw variants from the same seeded screen
  for (const [outcome, my, their, want] of [
    ['loss', 570, 655, 'PriceLife Showdown: I lost to Sam 570–655\nhttps://pricelife.app'],
    ['tie', 570, 570, 'PriceLife Showdown: I tied Sam 570–570\nhttps://pricelife.app'],
  ] as const) {
    await page.evaluate(({ outcome, my, their, seed: base }) => {
      const m = JSON.parse(JSON.stringify(base));
      m.outcome = outcome;
      m.result = outcome === 'loss' ? 'guest' : outcome === 'tie' ? 'tie' : 'host';
      m.me.score = my;
      m.opp.score = their;
      (globalThis as any).__pricelifeSeedShowdown(m);
    }, { outcome, my, their, seed });
    await click(page, 'sd-share-result');
    await expect(tid(page, 'sd-share-text')).toHaveText(want, { timeout: 5000 });
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(want);
  }
});
