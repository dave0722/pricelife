// Daily Challenges road: character is centered and hovers in place (David, Nov 20 8:18 PM).
import { test, expect, Page } from '@playwright/test';
import { open, onboard, tid, click, enablePatches, patchSave, NY_NOON } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/challenges-hero');
const T = NY_NOON(2026, 11, 20);
const VIEWS = [
  { name: 'phone-390', width: 390, height: 844 },
  { name: 'phone-360x740', width: 360, height: 740 },
] as const;

// Skateboard ($3k–$10k) matches David's screenshot; limo is a wide sprite that must clear the chest.
const SKATE = `s.fortune = 5000; s.stats.dailyPoints = 4000; s.stats.outfitFloor = 1; s.highestTierSeen = 1; s.pendingUpgrade = null; s.run = null;`;
const LIMO = `s.fortune = 15000000; s.stats.dailyPoints = 20000; s.stats.outfitFloor = 2; s.highestTierSeen = 4; s.pendingUpgrade = null; s.run = null;`;

type Box = { x: number; y: number; w: number; h: number; midX: number };

async function box(page: Page, id: string): Promise<Box> {
  const el = tid(page, id);
  await expect(el).toBeVisible();
  const r = await el.boundingBox();
  expect(r, id).toBeTruthy();
  return { x: r!.x, y: r!.y, w: r!.width, h: r!.height, midX: r!.x + r!.width / 2 };
}

function overlap(a: Box, b: Box) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

async function bobStyle(page: Page) {
  return page.evaluate(() => {
    const el = document.querySelector('[data-testid="challenges-hero-bob"]') as HTMLElement | null;
    if (!el) return null;
    const cs = getComputedStyle(el);
    return {
      animationName: cs.animationName,
      animationDuration: cs.animationDuration,
      animationTimingFunction: cs.animationTimingFunction,
      animationIterationCount: cs.animationIterationCount,
      transform: cs.transform,
    };
  });
}

async function goChallenges(page: Page) {
  if (!(await tid(page, 'screen-challenges').isVisible().catch(() => false))) {
    await click(page, 'nav-challenges');
  }
  await expect(tid(page, 'screen-challenges')).toBeVisible();
  await expect(tid(page, 'challenges-hero')).toBeVisible();
  await expect(tid(page, 'challenges-chest')).toBeVisible();
}

async function assertCenteredClear(page: Page, label: string) {
  const scene = await box(page, 'challenges-scene');
  const hero = await box(page, 'challenges-hero-bob');
  const chest = await box(page, 'challenges-chest');
  expect(Math.abs(hero.midX - (scene.x + scene.w / 2)), `${label} hero mid`).toBeLessThan(8);
  expect(overlap(hero, chest), `${label} hero overlaps chest`).toBe(false);
  expect(chest.x, `${label} chest is to the right of the hero`).toBeGreaterThan(hero.x + hero.w);
  return { scene, hero, chest };
}

test('challenges character is centered on the road, clears the chest, and hovers in place', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone-390', 'visual check is on the phone-390 project');
  test.setTimeout(180_000);
  fs.mkdirSync(OUT, { recursive: true });

  await enablePatches(page);
  await open(page, { now: T, fresh: true });
  await onboard(page, 'David', 'char1');
  await patchSave(page, SKATE);

  for (const vp of VIEWS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await goChallenges(page);
    await expect(tid(page, 'challenges-hero')).toHaveAttribute('aria-label', 'Skateboard');
    await expect.poll(() => page.locator('[data-testid="challenges-hero"]').getAttribute('data-mode')).toBe('skate');
    await assertCenteredClear(page, vp.name);

    const style = await bobStyle(page);
    expect(style, `${vp.name} bob style`).toBeTruthy();
    expect(style!.animationName, `${vp.name} bob name`).not.toBe('none');
    const durSec = parseFloat(style!.animationDuration);
    expect(durSec, `${vp.name} bob duration`).toBeGreaterThanOrEqual(2);
    expect(durSec, `${vp.name} bob duration`).toBeLessThanOrEqual(2.5);
    expect(style!.animationTimingFunction, `${vp.name} bob ease`).toMatch(/ease-in-out/i);
    expect(style!.animationIterationCount, `${vp.name} bob loop`).toBe('infinite');
    await expect(tid(page, 'challenges-hero-shadow')).toBeVisible();

    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(OUT, `${vp.name}-skate.png`) });
  }

  // Wide ride (stretch limo) must stay centered and still clear the chest on the narrower phone.
  await patchSave(page, LIMO);
  await page.setViewportSize({ width: 360, height: 740 });
  await goChallenges(page);
  await expect(tid(page, 'challenges-hero')).toHaveAttribute('aria-label', 'Stretch limo');
  await assertCenteredClear(page, 'limo');
  await page.screenshot({ path: path.join(OUT, 'phone-360x740-limo.png') });

  // prefers-reduced-motion: no bob.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect.poll(async () => {
    const s = await bobStyle(page);
    return !s?.animationName || s.animationName === 'none';
  }).toBe(true);
  await page.screenshot({ path: path.join(OUT, 'phone-360x740-limo-reduced.png') });
});
