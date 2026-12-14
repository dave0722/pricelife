// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * Slot-machine price reveal preview (David, Nov 23 2026). Local mocked e2e only: SW blocked, no live Supabase.
 * Clean chest-screen stills + clip land in /workspace/screenshots/slot-reveal-clean/.
 */
import { test, expect, Browser, Page } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';
import { open, onboard, tid, click, press, currentItemId, ITEMS, NY_NOON } from './helpers';
import { SLOT_REVEAL_MS } from '../../src/ui/neon/slotReveal';

const OUT = '/workspace/screenshots/slot-reveal-clean';
const REPO_OUT = path.join(__dirname, '../../screenshots/slot-reveal-clean');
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
  return { id, price, value };
}
/** formatMoney only prints a decimal for prices under $100 with cents — needed to show the spinning-dot spacing fix. */
function hasDecimal(price: number) {
  return price < 100 && Math.round(price * 100) % 100 !== 0;
}
async function skipToDecimalPrice(page: Page) {
  for (let i = 0; i < 12; i++) {
    const id = await currentItemId(page);
    if (hasDecimal(ITEMS[id].price)) return;
    await guess(page, 1.04);
    await seek(page, SLOT_REVEAL_MS);
    await page.waitForTimeout(350);
    const awesome = page.getByRole('button', { name: /Awesome/i });
    for (let t = 0; t < 16 && !(await awesome.isVisible().catch(() => false)); t++) await page.waitForTimeout(150);
    if (await awesome.isVisible().catch(() => false)) {
      // UpgradeScreen's NeonButton uses armDelay={450}; a click during the arm window is ignored.
      await page.waitForTimeout(500);
      await awesome.click();
      await expect(awesome).toBeHidden({ timeout: 3000 });
    }
    const next = tid(page, 'btn-next');
    if (await next.count() && /see results/i.test((await next.innerText().catch(() => '')) || '')) return;
    await press(page, 'btn-next');
    if (await awesome.isVisible().catch(() => false)) {
      await page.waitForTimeout(500);
      await awesome.click();
      await expect(awesome).toBeHidden({ timeout: 3000 });
      await press(page, 'btn-next');
    }
    await expect(tid(page, 'screen-round')).toBeVisible();
  }
}

test.skip('cleaned chest-screen stills + short clip (mocked)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  fs.mkdirSync(REPO_OUT, { recursive: true });

  const stills = await newPage(browser, info.project.use.baseURL);
  await toGuessGame(stills.page);
  await skipToDecimalPrice(stills.page);
  await guess(stills.page, 1.04);
  await seek(stills.page, 160);
  await stills.page.screenshot({ path: path.join(OUT, '01-spinning.png'), animations: 'allow' });
  await seek(stills.page, SLOT_REVEAL_MS);
  await stills.page.waitForTimeout(420);
  await expect(tid(stills.page, 'screen-title')).toContainText(/SO CLOSE/i);
  await stills.page.screenshot({ path: path.join(OUT, '02-so-close.png'), animations: 'allow' });
  await click(stills.page, 'btn-next');
  await expect(tid(stills.page, 'screen-round')).toBeVisible();
  await guess(stills.page, 2.4);
  await seek(stills.page, SLOT_REVEAL_MS);
  await stills.page.waitForTimeout(420);
  await expect(tid(stills.page, 'screen-title')).toBeVisible();
  await expect(tid(stills.page, 'screen-title')).not.toContainText(/SO CLOSE/i);
  await stills.page.screenshot({ path: path.join(OUT, '03-way-off.png'), animations: 'allow' });
  await stills.ctx.close();

  const small = await newPage(browser, info.project.use.baseURL, { w: 360, h: 740 });
  await toGuessGame(small.page);
  await skipToDecimalPrice(small.page);
  await guess(small.page, 1.04);
  await seek(small.page, SLOT_REVEAL_MS);
  await small.page.waitForTimeout(420);
  await expect(tid(small.page, 'screen-title')).toContainText(/SO CLOSE/i);
  await small.page.screenshot({ path: path.join(OUT, '04-so-close-small-phone.png'), animations: 'allow' });
  await small.ctx.close();

  const videoDir = path.join(OUT, '_video');
  fs.mkdirSync(videoDir, { recursive: true });
  const rec = await newPage(browser, info.project.use.baseURL, { videoDir });
  await toGuessGame(rec.page);
  await skipToDecimalPrice(rec.page);
  const tGuess1 = Date.now();
  await guess(rec.page, 1.04);
  await rec.page.waitForTimeout(SLOT_REVEAL_MS + 550);
  await expect(tid(rec.page, 'screen-title')).toContainText(/SO CLOSE/i);
  await click(rec.page, 'btn-next');
  await expect(tid(rec.page, 'screen-round')).toBeVisible();
  await guess(rec.page, 2.4);
  await rec.page.waitForTimeout(SLOT_REVEAL_MS + 600);
  await expect(tid(rec.page, 'screen-title')).toBeVisible();
  await expect(tid(rec.page, 'screen-title')).not.toContainText(/SO CLOSE/i);
  await rec.page.waitForTimeout(300);
  const tEnd = Date.now();
  const vidPath = await rec.page.video()?.path();
  await rec.ctx.close();
  expect(vidPath, 'playwright video').toBeTruthy();

  const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', vidPath!], { encoding: 'utf8' });
  const vidDur = parseFloat(probe);
  const postGuess = (tEnd - tGuess1) / 1000;
  const start = Math.max(0, vidDur - postGuess - 0.12);
  const dur = Math.min(5.4, Math.max(4.5, vidDur - start));
  const mp4 = path.join(OUT, '05-slot-reveal.mp4');
  execFileSync('ffmpeg', [
    '-y', '-ss', start.toFixed(3), '-i', vidPath!,
    '-t', dur.toFixed(3),
    '-vf', 'scale=780:1688:flags=lanczos,fps=30',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-movflags', '+faststart',
    '-an', mp4,
  ], { stdio: 'pipe' });
  for (const name of ['01-spinning.png', '02-so-close.png', '03-way-off.png', '04-so-close-small-phone.png', '05-slot-reveal.mp4']) {
    fs.copyFileSync(path.join(OUT, name), path.join(REPO_OUT, name));
  }
  expect(fs.statSync(mp4).size).toBeGreaterThan(20_000);
});
