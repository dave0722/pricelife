/**
 * Home share button color (David t447u / AYE-57).
 * Local E2E build only: all Supabase calls and the service worker are blocked.
 * Shots land in /workspace/screenshots/home-share-color/. Set SHARE_COLOR_PHASE=before|after.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, reducedMotion, NY_NOON } from './helpers';

const OUT = '/workspace/screenshots/home-share-color';
fs.mkdirSync(OUT, { recursive: true });

const PHASE = (process.env.SHARE_COLOR_PHASE === 'before' ? 'before' : 'after') as 'before' | 'after';
const T0 = NY_NOON(2026, 11, 24);

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });

async function blockLive(page: Page) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.addInitScript(() => {
    localStorage.setItem('pricelife.lb.net', '1');
    (globalThis as any).__pricelifeNoWebShare = true;
  });
}

async function stampExample(page: Page) {
  await page.evaluate(() => {
    if (document.getElementById('example-data-stamp')) return;
    const el = document.createElement('div');
    el.id = 'example-data-stamp';
    el.textContent = 'EXAMPLE DATA';
    el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:2147483647;padding:6px 10px;border-radius:8px;background:rgba(7,10,30,0.88);color:#E8F7FF;font:700 11px ui-sans-serif,system-ui;letter-spacing:1.2px;border:1px solid #3DE0FF;pointer-events:none';
    document.body.appendChild(el);
  });
}

test(`Home share button ${PHASE} at 390x844`, async ({ page }) => {
  await blockLive(page);
  await open(page, { now: T0, fresh: true, fast: true });
  await onboard(page, 'Alex', 'char2');
  await reducedMotion(page);
  await expect(tid(page, 'screen-map')).toBeVisible();
  await expect(tid(page, 'btn-share-app')).toBeVisible();
  await expect(tid(page, 'btn-share-app')).toContainText(/share game with friends/i);
  await expect(tid(page, 'nav-showdown')).toBeVisible();
  await expect(tid(page, 'nav-hol')).toBeVisible();
  await stampExample(page);
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/${PHASE}-home-390x844.png`, animations: 'disabled' });
  const box = await tid(page, 'btn-share-app').boundingBox();
  expect(box).toBeTruthy();
  const pad = 16;
  await page.screenshot({
    path: `${OUT}/${PHASE}-share-crop.png`,
    animations: 'disabled',
    clip: {
      x: Math.max(0, box!.x - pad),
      y: Math.max(0, box!.y - pad),
      width: Math.min(390, box!.width + pad * 2),
      height: box!.height + pad * 2,
    },
  });
});
