// Home road traffic (David, Nov 21 2026 8:14-8:15 PM): a car, a limo and a sports car drive up the painted road at random
// times, shrink with the perspective and vanish at the far end, going BEHIND the pines and the Comfortable house where
// the road does. Frame captures at the occlusion points -> screenshots/fixes-1121/cars-*.png, clip -> cars-clip.webm.
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, NY_NOON, reducedMotion } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/fixes-1121');
fs.mkdirSync(OUT, { recursive: true });
const T = NY_NOON(2026, 11, 21);
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function setup(page: Page) {
  await open(page, { now: T, fresh: true });
  await page.evaluate(() => localStorage.setItem('pricelife.ambient', 'fast'));
  await onboard(page, 'David', 'char1');
  await expect(tid(page, 'screen-map')).toBeVisible();
  await page.waitForTimeout(600);
}
/** css px of a map point inside the page */
async function mapToPage(page: Page, x: number, y: number) {
  return page.evaluate(([x, y]) => { const m = document.querySelector('[data-testid="map-neon"]')!.getBoundingClientRect(); const k = m.width / 720; return { x: m.left + x * k, y: m.top + y * k, k }; }, [x, y] as const);
}
async function scrollTo(page: Page, y: number) {
  await page.evaluate((yy) => { const s = document.querySelector('[data-testid="map-scroll"]') as any; const m = document.querySelector('[data-testid="map-neon"]')!.getBoundingClientRect(); const k = m.width / 720; const cur = s.scrollTop ?? 0; s.scrollTo({ top: Math.max(0, cur + m.top + yy * k - innerHeight * 0.45) }); }, y);
  await page.waitForTimeout(250);
}
async function freezeNear(page: Page, kind: string, x: number, y: number, du = 0) {
  await page.evaluate(([k, x, y, du]) => { const R = (globalThis as any).__pricelifeRoadCars; R.freeze(k, R.uNear(x, y) + du); }, [kind, x, y, du] as const);
  await page.waitForTimeout(120);
}

test('cars drive the road, scale with depth, and go behind the pines and the Comfortable house', async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(String(e)));
  await setup(page);
  // random traffic shows up on its own (fast debug cadence) and is click-through
  await expect(page.locator('[data-testid^="road-car-"]').first()).toBeAttached({ timeout: 15_000 });
  expect(await tid(page, 'road-traffic').evaluate((e) => getComputedStyle(e).pointerEvents)).toBe('none');
  // the foreground cut-outs are drawn after (= over) the cars
  expect(await page.evaluate(() => { const c = document.querySelector('[data-testid="road-traffic"]')!; const o = document.querySelector('[data-testid="road-occluders"]')!; return !!(c.compareDocumentPosition(o) & Node.DOCUMENT_POSITION_FOLLOWING); })).toBe(true);

  // perspective: the same car is much smaller far up the road than near the bottom
  await scrollTo(page, 900);
  await freezeNear(page, 'sports', 470, 916);
  const near = (await tid(page, 'road-car-sports').boundingBox())!;
  await page.screenshot({ path: `${OUT}/cars-home-near.png` });
  await scrollTo(page, 500);
  await freezeNear(page, 'sports', 520, 552);
  const far = (await tid(page, 'road-car-sports').boundingBox())!;
  expect(far.width).toBeLessThan(near.width * 0.6);
  await page.screenshot({ path: `${OUT}/cars-home-far.png` });

  // occlusion frames: three steps through each point, cropped and zoomed
  const points: { name: string; kind: string; x: number; y: number; steps: number[] }[] = [
    { name: 'right-pine', kind: 'car', x: 596, y: 857, steps: [-0.012, -0.004, 0.002] },          // turns up into the trees
    { name: 'house-pine', kind: 'limo', x: 262, y: 885, steps: [-0.003, 0.004, 0.012] },          // comes out from behind the pine by the Comfortable house
    { name: 'comfortable-roof', kind: 'car', x: 365, y: 747, steps: [-0.006, 0, 0.006] },          // skims behind the Comfortable house roof + chimney
    { name: 'horizon', kind: 'sports', x: 440, y: 424, steps: [-0.03, -0.012, -0.003] },           // shrinks and vanishes at the mansion hedge
  ];
  for (const p of points) {
    await scrollTo(page, p.y);
    for (let i = 0; i < p.steps.length; i++) {
      await freezeNear(page, p.kind, p.x, p.y, p.steps[i]);
      const c = await mapToPage(page, p.x, p.y);
      const w = 200 * c.k, h = 140 * c.k;
      await page.screenshot({ path: `${OUT}/cars-occlusion-${p.name}-${i + 1}.png`, clip: { x: Math.min(390 - w, Math.max(0, c.x - w / 2)), y: Math.max(0, c.y - h * 0.6), width: w, height: h } });
    }
  }
  // close-up of the roof ridge + chimney the road skims behind (the Rich card sits over part of it)
  await scrollTo(page, 747);
  for (const [i, du] of [[1, -0.004], [2, 0], [3, 0.004]] as const) {
    await freezeNear(page, 'limo', 365, 746, du);
    const c = await mapToPage(page, 365, 746);
    await page.screenshot({ path: `${OUT}/cars-occlusion-roof-closeup-${i}.png`, clip: { x: c.x - 45 * c.k, y: c.y - 30 * c.k, width: 90 * c.k, height: 50 * c.k } });
  }
  // inside the hidden stretch (behind the trees and the Comfortable house) the car is not drawn at all
  await page.evaluate(() => { const R = (globalThis as any).__pricelifeRoadCars; R.freeze('car', R.uNear(588, 857) + 0.03); });
  await page.waitForTimeout(120);
  expect(Number(await tid(page, 'road-car-car').evaluate((e) => getComputedStyle(e).opacity))).toBe(0);
  expect(errors).toEqual([]);
});

test('reduced motion: no road traffic', async ({ page }) => {
  await open(page, { now: T, fresh: true });
  await page.evaluate(() => localStorage.setItem('pricelife.ambient', 'fast'));
  await onboard(page, 'David', 'char1');
  await reducedMotion(page);
  await page.waitForTimeout(3000);
  await expect(tid(page, 'road-traffic')).toHaveCount(0);
});

test('short clip of the road traffic', async ({ browser }) => {
  test.skip(!process.env.ROAD_CLIP, 'set ROAD_CLIP=1 to record');
  test.setTimeout(90_000);
  const dir = path.join(OUT, '_clip'); fs.rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, recordVideo: { dir, size: { width: 390, height: 844 } } });
  const page = await ctx.newPage();
  await setup(page);
  await page.waitForTimeout(22_000);
  await ctx.close();
  const f = fs.readdirSync(dir).find((x) => x.endsWith('.webm'))!;
  fs.renameSync(path.join(dir, f), path.join(OUT, 'cars-clip.webm')); fs.rmSync(dir, { recursive: true, force: true });
});
