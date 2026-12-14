// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
// Question clock (David, Nov 20 2:19 PM; 10 s since Nov 21 8:19 PM): pill ~15-20% larger, neon red + pulse in the last 3 s, fits 360x640 without
// crowding the 6 choices, reduced motion = no pulse. Screenshots: screenshots/timer/<project>-{15s,4s}.png
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, reducedMotion } from './helpers';

const T = NY_NOON(2026, 11, 20);
const DIR = 'screenshots/fixes-1121'; // 10 s clock shots (Nov 21)
async function advance(page: Page, ms: number) {
  await page.evaluate((d) => {
    const n = Number(localStorage.getItem('pricelife.e2e.nowMs')); const at = Number(localStorage.getItem('pricelife.e2e.setAt'));
    localStorage.setItem('pricelife.e2e.nowMs', String(n + (Date.now() - at) + d)); localStorage.setItem('pricelife.e2e.setAt', String(Date.now()));
  }, ms);
}
/** Jumps the clock so `left` seconds remain: waits for the display to tick (then exactly ~s remain), then advances. */
async function toLeft(page: Page, left: number) {
  const s0 = await secs(page);
  await expect.poll(() => secs(page), { intervals: [20] }).toBeLessThan(s0);
  const s = await secs(page);
  await advance(page, Math.round((s - left) * 1000));
}
const secs = async (page: Page) => Number(await tid(page, 'timer-secs').innerText());
const pill = (page: Page) => tid(page, 'timer-pill');
const look = (page: Page) => page.evaluate(() => {
  const ring = document.querySelector('[data-testid="timer-ring"]') as HTMLElement; const p = document.querySelector('[data-testid="timer-pill"]') as HTMLElement;
  const cs = getComputedStyle(p); const r = p.getBoundingClientRect();
  return { warn: ring.dataset.warn, border: cs.borderTopColor, anim: cs.animationName, w: r.width, h: r.height, font: parseFloat(getComputedStyle(p.querySelector('[data-testid="timer-secs"]')!).fontSize), scroll: document.scrollingElement!.scrollHeight <= innerHeight + 1,
    fill: (() => { const b = document.querySelector('[data-testid="timer-bar"]') as HTMLElement; return b.getBoundingClientRect().width / b.parentElement!.getBoundingClientRect().width; })() };
});
async function clearOfChoices(page: Page) {
  const p = (await pill(page).boundingBox())!; const g = (await tid(page, 'choices').boundingBox())!;
  expect(p.y + p.height + 8).toBeLessThanOrEqual(g.y); // at least 8 px of air above the grid
  for (let i = 0; i < 6; i++) await expect(tid(page, `choice-${i}`)).toBeInViewport({ ratio: 1 });
  await expect(tid(page, 'timer-ring')).toBeInViewport({ ratio: 1 });
}

for (const mode of ['daily', 'practice'] as const) {
  test.skip(`${mode} round: 10 s clock, bigger pill, normal at 7 s, neon red in the last 3 s, fits with the 6 choices`, async ({ page }, info) => {
    await open(page, { now: T });
    await onboard(page);
    await click(page, mode === 'daily' ? 'btn-daily' : 'btn-practice');
    if (mode === 'practice' && !(await tid(page, 'screen-round').isVisible().catch(() => false))) {
      const start = page.locator('[data-testid^="btn-practice-"], [data-testid="btn-start-practice"]').first();
      if (await start.isVisible().catch(() => false)) await start.click();
    }
    await expect(tid(page, 'choice-5')).toBeVisible();
    await expect.poll(() => secs(page)).toBeGreaterThanOrEqual(9); // a 10 s clock
    expect(await secs(page)).toBeLessThanOrEqual(10);
    await toLeft(page, 6.9);
    await expect.poll(() => secs(page), { intervals: [20] }).toBeLessThanOrEqual(7);
    expect(await secs(page)).toBeGreaterThanOrEqual(5); // ~7 s (slack for slow emulated devices)
    let l = await look(page);
    expect(l.warn).toBe('0'); expect(l.border).toBe('rgb(34, 230, 255)'); expect(l.anim).toBe('none');
    expect(l.h).toBeGreaterThanOrEqual(30); expect(l.w).toBeGreaterThanOrEqual(47); expect(l.font).toBeGreaterThanOrEqual(15);
    expect(l.scroll).toBe(true);
    expect(l.fill).toBeGreaterThan(0.5); expect(l.fill).toBeLessThan(0.8); // the bar drains with the clock
    await clearOfChoices(page);
    if (mode === 'daily') await page.screenshot({ path: `${DIR}/timer-daily-7s-${info.project.name}.png` });
    await toLeft(page, 2.95);
    await expect.poll(() => secs(page), { intervals: [20] }).toBeLessThanOrEqual(3);
    l = await look(page);
    if (mode === 'daily') await page.screenshot({ path: `${DIR}/timer-daily-3s-${info.project.name}.png` });
    expect(l.warn).toBe('1'); expect(l.border).toBe('rgb(255, 45, 85)'); expect(l.anim).not.toBe('none'); // pulse when motion is on
    expect(l.scroll).toBe(true);
    expect(l.fill).toBeLessThan(0.35);
    await clearOfChoices(page); // the pulse (max 1.08x) never reaches the grid
    await advance(page, 1000);
    await expect.poll(() => secs(page)).toBeLessThanOrEqual(2);
    expect(await secs(page)).toBeGreaterThanOrEqual(1);
    expect((await look(page)).warn).toBe('1');
  });
}

test('reduced motion: the red clock does not pulse', async ({ page }) => {
  await open(page, { now: T });
  await onboard(page);
  await reducedMotion(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await advance(page, 7300);
  await expect.poll(() => secs(page)).toBeLessThanOrEqual(3);
  const l = await look(page);
  expect(l.warn).toBe('1'); expect(l.border).toBe('rgb(255, 45, 85)'); expect(l.anim).toBe('none');
});
