// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * Layout B (result card) is now the default Guess Game result screen (David, t413u).
 * Local mocked e2e only: service worker blocked, no live Supabase.
 * Stills land in /workspace/screenshots/chest-layout-b/.
 */
import { test, expect, Browser, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { open, onboard, tid, click, press, currentItemId, ITEMS, NY_NOON } from './helpers';
import { SLOT_REVEAL_MS } from '../../src/ui/neon/slotReveal';

const OUT = '/workspace/screenshots/chest-layout-b';
const OUT_360 = '/tmp/chest-layout-b-360';
const START: string = JSON.parse(fs.readFileSync('src/game/ladderDays.json', 'utf8')).from;
const T0 = NY_NOON(+START.slice(0, 4), +START.slice(5, 7), +START.slice(8, 10));

async function newPage(browser: Browser, baseURL: string | undefined, opts?: { w?: number; h?: number; videoDir?: string }) {
  const w = opts?.w ?? 390;
  const h = opts?.h ?? 844;
  const ctx = await browser.newContext({
    viewport: { width: w, height: h },
    deviceScaleFactor: 2,
    colorScheme: 'dark',
    baseURL,
    serviceWorkers: 'block',
    ...(opts?.videoDir ? { recordVideo: { dir: opts.videoDir, size: { width: w, height: h } } } : {}),
  });
  await ctx.addInitScript(() => { (globalThis as any).__pricelifeSlotForce = true; });
  await ctx.route(/supabase\.co/i, (route) => route.abort());
  await ctx.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  const page = await ctx.newPage();
  return { ctx, page };
}
async function toGuessGame(page: Page) {
  await open(page, { now: T0, fresh: true });
  await onboard(page, 'Dave', 'char1');
  await click(page, 'btn-practice');
  await expect(tid(page, 'screen-round')).toBeVisible();
  await expect(page.getByText('GUESS GAME', { exact: true }).first()).toBeVisible();
}
async function slot(page: Page) {
  return expect.poll(async () => page.evaluate(() => (globalThis as any).__pricelifeSlot ?? null)).not.toBeNull();
}
async function seek(page: Page, ms: number) {
  await slot(page);
  await page.evaluate((t) => (globalThis as any).__pricelifeSlot.seek(t), ms);
  await page.waitForTimeout(60);
}
async function guess(page: Page, factor: number) {
  const id = await currentItemId(page);
  const price = ITEMS[id].price;
  const value = Math.round(price * factor * 100) / 100;
  const ok = await page.evaluate((v) => (globalThis as any).__pricelifeGuess(v), value);
  expect(ok, 'guess hook').toBe(true);
  await expect(tid(page, 'screen-result')).toBeVisible();
  await expect(tid(page, 'actual-price')).toBeVisible();
  await expect(tid(page, 'result-card')).toBeVisible();
  return { id, price, value };
}
async function dismissUnlock(page: Page) {
  const awesome = page.getByRole('button', { name: /Awesome/i });
  for (let t = 0; t < 16 && !(await awesome.isVisible().catch(() => false)); t++) await page.waitForTimeout(150);
  if (await awesome.isVisible().catch(() => false)) {
    await page.waitForTimeout(500);
    await awesome.click();
    await expect(awesome).toBeHidden({ timeout: 3000 });
  }
}
async function goNext(page: Page) {
  await dismissUnlock(page);
  const next = tid(page, 'btn-next');
  if (await next.count() && /see results/i.test((await next.innerText().catch(() => '')) || '')) return false;
  await press(page, 'btn-next');
  if (await page.getByRole('button', { name: /Awesome/i }).isVisible().catch(() => false)) {
    await page.waitForTimeout(500);
    await page.getByRole('button', { name: /Awesome/i }).click();
    await expect(page.getByRole('button', { name: /Awesome/i })).toBeHidden({ timeout: 3000 });
    await press(page, 'btn-next');
  }
  await expect(tid(page, 'screen-round')).toBeVisible();
  return true;
}
async function reveal(page: Page) {
  await seek(page, SLOT_REVEAL_MS);
  await page.waitForTimeout(420);
}

test.skip('result-card (layout B) default stills (mocked)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(OUT_360, { recursive: true });

  const stills = await newPage(browser, info.project.use.baseURL);
  await toGuessGame(stills.page);

  await guess(stills.page, 1.04);
  await reveal(stills.page);
  await expect(tid(stills.page, 'screen-title')).toContainText(/SO CLOSE/i);
  await stills.page.screenshot({ path: path.join(OUT, 'so-close.png'), animations: 'allow' });
  expect(await goNext(stills.page)).toBe(true);

  await guess(stills.page, 1.08);
  await reveal(stills.page);
  await expect(tid(stills.page, 'screen-title')).toBeVisible();
  // 6–10% hit: green "NICE!" and +60, distinct from the gold ≤5% "SO CLOSE!".
  await expect(tid(stills.page, 'screen-title')).toContainText(/NICE/i);
  await expect(tid(stills.page, 'chest-open')).toBeVisible();
  await expect(tid(stills.page, 'points-value')).toContainText(/60/);
  await stills.page.screenshot({ path: path.join(OUT, 'win.png'), animations: 'allow' });
  expect(await goNext(stills.page)).toBe(true);

  await guess(stills.page, 2.4);
  await reveal(stills.page);
  await expect(tid(stills.page, 'screen-title')).toBeVisible();
  await expect(tid(stills.page, 'screen-title')).not.toContainText(/SO CLOSE/i);
  await expect(tid(stills.page, 'chest-closed')).toBeVisible();
  await stills.page.screenshot({ path: path.join(OUT, 'way-off.png'), animations: 'allow' });
  await stills.ctx.close();

  const small = await newPage(browser, info.project.use.baseURL, { w: 360, h: 740 });
  await toGuessGame(small.page);
  await guess(small.page, 1.04);
  await reveal(small.page);
  await expect(tid(small.page, 'screen-title')).toContainText(/SO CLOSE/i);
  await small.page.screenshot({ path: path.join(OUT, 'so-close-small-phone.png'), animations: 'allow' });
  await small.page.screenshot({ path: path.join(OUT_360, 'so-close.png'), animations: 'allow' });
  expect(await goNext(small.page)).toBe(true);
  await guess(small.page, 2.4);
  await reveal(small.page);
  await small.page.screenshot({ path: path.join(OUT_360, 'way-off.png'), animations: 'allow' });
  await small.ctx.close();

  const videoDir = path.join(OUT, '_video');
  fs.mkdirSync(videoDir, { recursive: true });
  const rec = await newPage(browser, info.project.use.baseURL, { videoDir });
  await toGuessGame(rec.page);
  const tGuess = Date.now();
  await guess(rec.page, 1.04);
  await rec.page.waitForTimeout(SLOT_REVEAL_MS + 700);
  await expect(tid(rec.page, 'screen-title')).toContainText(/SO CLOSE/i);
  const tEnd = Date.now();
  const vidPath = await rec.page.video()?.path();
  await rec.ctx.close();
  expect(vidPath, 'playwright video').toBeTruthy();
  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', vidPath!], { encoding: 'utf8' });
  const vidDur = parseFloat(probe);
  const postGuess = (tEnd - tGuess) / 1000;
  const start = Math.max(0, vidDur - postGuess - 0.12);
  const dur = Math.min(5.8, Math.max(3.5, vidDur - start));
  const mp4 = path.join(OUT, 'result-card.mp4');
  execFileSync('ffmpeg', [
    '-y', '-ss', start.toFixed(3), '-i', vidPath!,
    '-t', dur.toFixed(3),
    '-vf', 'scale=780:1688:flags=lanczos,fps=30',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart',
    '-an', mp4,
  ], { stdio: 'pipe' });
  fs.rmSync(videoDir, { recursive: true, force: true });
  expect(fs.statSync(mp4).size).toBeGreaterThan(20_000);

  for (const name of ['so-close.png', 'way-off.png', 'win.png', 'so-close-small-phone.png']) {
    expect(fs.existsSync(path.join(OUT, name)), name).toBe(true);
    expect(fs.statSync(path.join(OUT, name)).size).toBeGreaterThan(8_000);
  }
});
