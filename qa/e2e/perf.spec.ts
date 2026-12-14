// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, click, NY_NOON, trackErrors , press } from './helpers';

// CI renders WebGL on CPU (SwiftShader), so absolute numbers are a worst case — far below a real phone GPU.
// We record fps per scene/quality, assert the app stays responsive, and that "auto" degrades to low on slow hardware.
const results: any[] = [];
test.describe.configure({ mode: 'serial' });

async function fps(page: any, ms = 4000) {
  await page.waitForTimeout(ms);
  return await page.evaluate(() => (globalThis as any).__pricelifeFps ?? null);
}

for (const quality of ['low', 'high', 'auto'] as const) {
  test.skip(`neon frame rate on ${quality}`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = trackErrors(page);
    await open(page, { now: NY_NOON(2026, 11, 19) });
    const row: any = { quality };
    row.title = await fps(page);
    await onboard(page);
    await click(page, 'nav-settings');
    await click(page, `quality-${quality}`);
    await click(page, 'btn-back');
    await expect(tid(page, 'map-neon')).toBeVisible();
    row.map = await fps(page);
    await click(page, 'btn-practice');
    row.round = await fps(page);
    // input latency while the neon scene is animating
    await expect(tid(page, 'choice-0')).toBeVisible();
    const t0 = Date.now();
    await tid(page, 'choice-0').click({ force: true });
    await expect(tid(page, 'screen-result')).toBeVisible();
    row.tapToResultMs = Date.now() - t0; // includes the intentional 220 ms pick pop
    row.tapLatencyMs = row.tapToResultMs - 220;
    if (quality === 'auto') row.autoDroppedToLow = await page.evaluate(() => (globalThis as any).__pricelifeFps < 28);
    results.push(row);
    fs.mkdirSync('qa/results', { recursive: true });
    fs.writeFileSync('qa/results/perf.json', JSON.stringify(results, null, 2));
    console.log('PERF', JSON.stringify(row));
    expect(row.tapLatencyMs).toBeLessThan(1500);
    expect(errors).toEqual([]);
  });
}

test.skip('double-tapping a price / Next records exactly one answer', async ({ page }) => {
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  await click(page, 'btn-practice');
  await page.waitForTimeout(700);
  await tid(page, 'choice-0').dblclick({ force: true });
  await tid(page, 'choice-1').click({ force: true, timeout: 500 }).catch(() => {}); // and a second option too
  await expect(tid(page, 'screen-result')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(tid(page, 'screen-result')).toBeVisible(); // ghost second tap did not skip the result
  const n = tid(page, 'btn-next');
  await page.waitForTimeout(700);
  await n.dblclick({ force: true });
  await expect(tid(page, 'screen-round').or(tid(page, 'screen-upgrade'))).toBeVisible();
  if (await tid(page, 'screen-upgrade').isVisible()) await press(page, 'btn-upgrade-continue');
  await expect(tid(page, 'round-counter')).toHaveAttribute('aria-label', '2/10'); // practice is 10 questions
  const n2 = await page.evaluate(() => JSON.parse(localStorage.getItem('pricelife.save.v1') || '{}').run?.guesses?.length);
  expect(n2).toBe(1);
});
