// Higher or Lower mode (David, Nov 21 2026 4:14 PM). Solo run: entry on Home, arrows zoom, right / wrong reveal,
// 3 lives, game over with Best streak + Play again, personal best kept, reduced motion.
// npx playwright test higher-lower --project=phone-390  -> screenshots/higher-lower/ + hol-run.mp4
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON, trackErrors } from './helpers';
import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';

const OUT = path.join(__dirname, '../../screenshots/higher-lower');
type Hook = { a: number; b: number; phase: string; score: number; lives: number; ids: string[] };
const hook = (page: Page) => page.evaluate(() => { const f = (globalThis as any).__pricelifeHol; return (f ? f() : { phase: 'none' }) as Hook; });
async function ask(page: Page) { await expect.poll(async () => (await hook(page)).phase, { timeout: 8000 }).toBe('ask'); return hook(page); }
async function answer(page: Page, right: boolean) {
  const h = await ask(page);
  const higher = h.b > h.a;
  await tid(page, (higher === right) ? 'hol-up' : 'hol-down').click();
  return h;
}

test('Higher or Lower: solo run end to end', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  const errors = trackErrors(page);
  await open(page, { now: NY_NOON(2026, 11, 21) });
  await onboard(page);
  await expect(tid(page, 'nav-hol')).toBeVisible();
  await page.waitForTimeout(900);
  await page.screenshot({ path: path.join(OUT, '01-home-entry.png') });
  await click(page, 'nav-hol');
  await expect(tid(page, 'screen-hol')).toBeVisible();
  const h0 = await ask(page);
  await expect(tid(page, 'hol-lives-on')).toBeVisible();
  expect(await page.locator('[data-testid="hol-lives-on"]').count()).toBe(3);
  await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(OUT, '02-question.png') });
  // mystery price hidden, known price shown
  await expect(tid(page, 'hol-mystery-price')).toContainText('?');
  expect(h0.a).toBeGreaterThan(0);
  // gap rule on the very first pair
  const r0 = Math.max(h0.a, h0.b) / Math.min(h0.a, h0.b);
  expect(r0).toBeGreaterThanOrEqual(1.3); expect(r0).toBeLessThanOrEqual(10.0001);

  // arrow zoom mid-flight
  const higher = h0.b > h0.a;
  await tid(page, higher ? 'hol-up' : 'hol-down').click();
  await page.waitForTimeout(140);
  await page.screenshot({ path: path.join(OUT, '03-arrow-zoom.png') });
  await expect(tid(page, 'hol-verdict-right')).toBeVisible({ timeout: 4000 });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(OUT, '04-reveal-right.png') });
  await expect(tid(page, 'hol-score')).toContainText('1');

  // 4 more right -> streak milestone at 5
  for (let i = 0; i < 4; i++) await answer(page, true);
  await expect(tid(page, 'hol-milestone')).toBeVisible({ timeout: 5000 });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(OUT, '05-streak-milestone.png') });

  // wrong -> one life gone
  await answer(page, false);
  await expect(tid(page, 'hol-verdict-wrong')).toBeVisible({ timeout: 4000 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.join(OUT, '06-reveal-wrong.png') });
  await expect.poll(async () => page.locator('[data-testid="hol-lives-on"]').count()).toBe(2);
  // no repeats so far
  const seen = (await ask(page)).ids; expect(new Set(seen).size).toBe(seen.length);

  await answer(page, false);
  await answer(page, false);
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 6000 });
  await page.waitForTimeout(1400);
  await expect(tid(page, 'hol-final-score')).toHaveText('5');
  await expect(tid(page, 'hol-best-streak')).toHaveText('5');
  await expect(tid(page, 'hol-new-best')).toBeVisible();
  await page.screenshot({ path: path.join(OUT, '07-game-over.png') });
  await click(page, 'hol-share');
  await expect(tid(page, 'hol-share-text')).toContainText('5 right');

  // play again: personal best stays
  await click(page, 'hol-again');
  await expect(tid(page, 'hol-over')).toHaveCount(0);
  await ask(page);
  await expect(tid(page, 'hol-best-top')).toContainText('5');
  // persisted
  const save = await page.evaluate(() => Object.entries(localStorage).find(([k]) => k.includes('save'))?.[1] ?? '');
  expect(save).toContain('"hol"');
  expect(errors).toEqual([]);
  await ctx.close();
});

test('Higher or Lower: reduced motion (OS setting) = no zoom, instant reveal', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await open(page, { now: NY_NOON(2026, 11, 21) });
  await onboard(page);
  await click(page, 'nav-hol');
  const h = await ask(page);
  const anims = await page.evaluate(() => [...document.querySelectorAll('[data-testid="screen-hol"] *')].filter((e) => getComputedStyle(e).animationName !== 'none' && getComputedStyle(e).animationIterationCount === 'infinite').length);
  expect(anims).toBe(0);
  await tid(page, h.b > h.a ? 'hol-up' : 'hol-down').click();
  await expect(tid(page, 'hol-verdict-right')).toBeVisible({ timeout: 600 });
  await page.screenshot({ path: path.join(OUT, '08-reduced-motion.png') });
  await ctx.close();
});

test('Higher or Lower: short clip (zoom, right, wrong, game over)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  const dir = path.join(__dirname, '../../test-results/hol-video');
  fs.rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', baseURL: info.project.use.baseURL, recordVideo: { dir, size: { width: 390, height: 844 } } });
  const page = await ctx.newPage();
  await open(page, { now: NY_NOON(2026, 11, 21) });
  await onboard(page);
  await page.waitForTimeout(600);
  await click(page, 'nav-hol');
  await ask(page); await page.waitForTimeout(900);
  await answer(page, true); await ask(page); await page.waitForTimeout(500);
  await answer(page, true); await ask(page); await page.waitForTimeout(500);
  await answer(page, false); await ask(page); await page.waitForTimeout(500);
  await answer(page, true); await ask(page); await page.waitForTimeout(400);
  await answer(page, false); await ask(page); await page.waitForTimeout(400);
  await answer(page, false);
  await expect(tid(page, 'hol-over')).toBeVisible({ timeout: 6000 });
  await page.waitForTimeout(2200);
  const v = page.video()!;
  await ctx.close();
  const webm = await v.path();
  const mp4 = path.join(OUT, 'hol-run.mp4');
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', webm, '-ss', '2.5', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '24', '-movflags', '+faststart', mp4]);
  expect(fs.statSync(mp4).size).toBeGreaterThan(50_000);
});
