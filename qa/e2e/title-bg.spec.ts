// Splash background must stay still when the phone moves or Chrome's toolbar shows/hides (David, Nov 20).
import { test, expect, Page } from '@playwright/test';
import { open, tid } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

const OUT = path.join(__dirname, '../../screenshots/title-bg');

async function mapBox(page: Page) {
  return page.evaluate(() => {
    const host = document.querySelector('[data-testid="title-bg"]') as HTMLElement | null;
    const img = document.querySelector('[data-testid="title-bg-map"]') as HTMLElement | null;
    if (!host || !img) return null;
    const el = (img.querySelector('img') as HTMLElement) || img;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      x: r.x, y: r.y, w: r.width, h: r.height,
      transform: cs.transform,
      left: cs.left, top: cs.top, width: cs.width, height: cs.height,
    };
  });
}

async function fireTilt(page: Page, gamma: number, beta: number) {
  await page.evaluate(([g, b]) => {
    const ev = new Event('deviceorientation') as DeviceOrientationEvent;
    Object.defineProperty(ev, 'gamma', { value: g });
    Object.defineProperty(ev, 'beta', { value: b });
    Object.defineProperty(ev, 'alpha', { value: 0 });
    window.dispatchEvent(ev);
  }, [gamma, beta] as const);
}

test('title background does not move or scale on toolbar-sized resize, scroll, or device tilt', async ({ page }) => {
  fs.mkdirSync(OUT, { recursive: true });
  await open(page);
  await expect(tid(page, 'screen-title-main')).toBeVisible();
  await expect(tid(page, 'title-bg-map')).toBeAttached();
  await page.waitForTimeout(200);

  const before = await mapBox(page);
  expect(before).toBeTruthy();
  await page.screenshot({ path: path.join(OUT, 'phone-390-before.png') });

  // Simulate Chrome's address bar hiding, then showing (height-only resize).
  const { width } = page.viewportSize()!;
  const startH = page.viewportSize()!.height;
  await page.setViewportSize({ width, height: startH - 84 });
  await page.waitForTimeout(250);
  const afterHide = await mapBox(page);
  await page.setViewportSize({ width, height: startH + 56 });
  await page.waitForTimeout(250);
  const afterShow = await mapBox(page);

  // Scroll / overscroll should not shift the painted map.
  await page.mouse.wheel(0, 400);
  await page.evaluate(() => window.scrollTo(0, 200));
  await page.waitForTimeout(150);
  const afterScroll = await mapBox(page);

  // Raw deviceorientation events (the old tilt parallax input).
  await fireTilt(page, 35, 10);
  await page.waitForTimeout(100);
  await fireTilt(page, -40, 80);
  await page.waitForTimeout(100);
  await fireTilt(page, 0, 45);
  await page.waitForTimeout(200);
  const afterTilt = await mapBox(page);

  await page.setViewportSize({ width, height: startH });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(OUT, 'phone-390-after.png') });

  for (const [label, box] of [['toolbar-hide', afterHide], ['toolbar-show', afterShow], ['scroll', afterScroll], ['tilt', afterTilt]] as const) {
    expect(box, label).toBeTruthy();
    expect(box!.w, `${label} width`).toBeCloseTo(before!.w, 0);
    expect(box!.h, `${label} height`).toBeCloseTo(before!.h, 0);
    expect(box!.x, `${label} x`).toBeCloseTo(before!.x, 0);
    expect(box!.y, `${label} y`).toBeCloseTo(before!.y, 0);
    expect(box!.width, `${label} css width`).toBe(before!.width);
    expect(box!.height, `${label} css height`).toBe(before!.height);
  }
});
