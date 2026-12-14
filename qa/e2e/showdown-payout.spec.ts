/**
 * Showdown results: "+$X added to your wealth" on phone-390, credited once per match.
 */
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid } from './helpers';
import { earningsFor } from '../../src/game/tiers';
import { formatMoney } from '../../src/game/format';

const T = Date.UTC(2026, 10, 20, 17);
const DIR = 'screenshots/showdown';
fs.mkdirSync(DIR, { recursive: true });

const seed = (id: string, score: number, outcome: 'win' | 'loss' | 'tie' = 'win') => ({
  id,
  code: 'PAYOUT1',
  status: 'done',
  server_now: new Date().toISOString(),
  created_at: new Date().toISOString(),
  expires_at: new Date(Date.now() + 86400000).toISOString(),
  start_at: new Date().toISOString(),
  ends_at: new Date().toISOString(),
  duration_s: 120,
  item_count: 10,
  me: { role: 'host', name: 'Dave', character: 'char2', ready: true, score, answered: 10, correct: 7, timeouts: 0, next_allowed_at: null },
  opp: { role: 'guest', name: 'Sam', character: 'char4', ready: true, score: 570, answered: 10, correct: 6, timeouts: 0, next_allowed_at: null },
  result: outcome === 'loss' ? 'guest' : outcome === 'tie' ? 'tie' : 'host',
  outcome,
});

async function openResult(page: import('@playwright/test').Page, match: ReturnType<typeof seed>) {
  const seeded = await page.evaluate((m) => {
    const g = (globalThis as any).__pricelifeGo;
    const s = (globalThis as any).__pricelifeSeedShowdown;
    if (typeof s !== 'function' || typeof g !== 'function') return { ok: false };
    s(m); g('sdResult', { reset: true });
    return { ok: true };
  }, match);
  expect(seeded).toEqual({ ok: true });
  await expect(tid(page, 'screen-sd-result')).toBeVisible();
}

test('Showdown results show +$X added to your wealth and credit the save once', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page, 'Dave');
  const points = 655;
  const dollars = earningsFor(points, 0, false, 1);
  expect(dollars).toBe(1769);
  await openResult(page, seed('e2e-payout', points));
  await expect(tid(page, 'sd-fortune-added')).toHaveText(`+${formatMoney(dollars)} added to your wealth`, { timeout: 8_000 });
  await expect(tid(page, 'sd-fortune-cap')).toHaveCount(0);
  const fortune = () => page.evaluate(() => { try { return JSON.parse(localStorage.getItem('pricelife.save.v1') || 'null')?.fortune ?? null; } catch { return null; } });
  await expect.poll(fortune).toBe(dollars);
  await tid(page, 'sd-fortune-added').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${DIR}/07-result-fortune-390.png`, animations: 'disabled' });

  // reopen the same result: line stays, fortune does not grow
  await openResult(page, seed('e2e-payout', points));
  await expect(tid(page, 'sd-fortune-added')).toHaveText(`+${formatMoney(dollars)} added to your wealth`);
  expect(await fortune()).toBe(dollars);

  // spoofing a higher score on the same match id does not pay more
  await openResult(page, seed('e2e-payout', 9999));
  await expect(tid(page, 'sd-fortune-added')).toHaveText(`+${formatMoney(dollars)} added to your wealth`);
  expect(await fortune()).toBe(dollars);
});
