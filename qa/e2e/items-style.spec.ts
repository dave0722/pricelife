// Items move like the characters (David, Nov 21 3:45 PM: "Make the items the same animation style as the houses/characters").
// STAGE=before|after npx playwright test items-style --project=phone-390  -> screenshots/items-style/
import { test, expect } from '@playwright/test';
import { open, onboard, tid, click, NY_NOON } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/items-style');
const STAGE = process.env.STAGE || 'after';

test('question-screen item: hover like the characters (frames + style)', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390', 'phone-390 only');
  fs.mkdirSync(OUT, { recursive: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, colorScheme: 'dark', baseURL: info.project.use.baseURL });
  const page = await ctx.newPage();
  await open(page, { now: NY_NOON(2026, 11, 21) });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(OUT, `${STAGE}-01-round.png`) });
  const img = page.locator('[data-testid^="item-image-"]').first();
  const box = (await img.boundingBox())!;
  const clip = { x: Math.max(0, box.x - 60), y: Math.max(0, box.y - 30), width: Math.min(390, box.width + 120), height: box.height + 90 };
  for (let i = 0; i < 6; i++) {
    await page.screenshot({ path: path.join(OUT, `.frame-${STAGE}-${i}.png`), clip });
    await page.waitForTimeout(460);
  }
  if (STAGE === 'after') {
    const s = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="item-hover"]')!;
      const cs = getComputedStyle(el); const sh = getComputedStyle(document.querySelector('[data-testid="item-shadow"]')!);
      return { n: cs.animationName, d: cs.animationDuration, e: cs.animationTimingFunction, sh: sh.animationName };
    });
    expect(s).toEqual({ n: 'pl-challenges-bob', d: '2.3s', e: 'ease-in-out', sh: 'pl-challenges-shadow' });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.querySelector('[data-testid="item-hover"]')!).animationName)).toBe('none');
  }
  await ctx.close();
});

test('question-screen item float: short recording', async ({ browser }, info) => {
  test.skip(info.project.name !== 'phone-390' || STAGE !== 'after', 'phone-390, after only');
  const dir = path.join(__dirname, '../../test-results/items-style-video');
  fs.rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark', baseURL: info.project.use.baseURL, recordVideo: { dir, size: { width: 390, height: 844 } } });
  const page = await ctx.newPage();
  await open(page, { now: NY_NOON(2026, 11, 21) });
  await onboard(page);
  await click(page, 'btn-daily');
  await expect(tid(page, 'choice-5')).toBeVisible();
  await page.waitForTimeout(8000);
  const v = page.video();
  await ctx.close();
  fs.copyFileSync(await v!.path(), '/workspace/items-float-raw.webm');
});
