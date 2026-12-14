// Guess Game removed (David, Nov 25 2026 9:43 AM): practice runs are Road to Riches runs now (qa/e2e flows for the road live in prototype/road-harness/app-shots.mjs).
/**
 * First-visit Play Now shots (David, t460u): Play Now goes straight to Home. Local E2E only: all Supabase
 * calls and the service worker are blocked. Not for deploy.
 */
import { test, expect, Page } from '@playwright/test';
import * as fs from 'fs';
import { open, click, tid, onboard, NY_NOON } from './helpers';

const OUT = '/workspace/screenshots/first-visit-play';
fs.mkdirSync(OUT, { recursive: true });
const T0 = NY_NOON(2026, 11, 24); // example clock, labeled on shots

async function blockLive(page: Page) {
  await page.routeWebSocket(/supabase\.co/i, (ws) => ws.close());
  await page.route('**/sw.js', (route) => route.abort());
  await page.route('**/service-worker.js', (route) => route.abort());
  await page.route(/supabase\.co|gsbijqcjykwrrwqmeevp|sb_publishable_/i, (route) => route.abort());
  await page.addInitScript(() => { localStorage.setItem('pricelife.lb.net', '1'); });
}

async function stamp(page: Page, text: string) {
  await page.evaluate((t) => {
    const el = document.getElementById('example-data-stamp') || document.createElement('div');
    el.id = 'example-data-stamp';
    el.textContent = t;
    el.style.cssText = 'position:fixed;left:12px;top:12px;z-index:2147483647;padding:6px 10px;border-radius:8px;background:rgba(7,10,30,0.88);color:#E8F7FF;font:700 11px ui-sans-serif,system-ui;letter-spacing:1.2px;border:1px solid #3DE0FF;pointer-events:none';
    document.body.appendChild(el);
  }, text);
}

async function shot(page: Page, name: string) {
  await page.waitForTimeout(250);
  await page.screenshot({ path: `${OUT}/${name}.png`, animations: 'disabled' });
}

for (const [w, h] of [[390, 844], [360, 640]] as const) {
  test.describe(`first visit ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h }, deviceScaleFactor: 2, serviceWorkers: 'block', isMobile: true, hasTouch: true });

    test.skip(`Play Now goes straight to Home`, async ({ page }) => {
      await blockLive(page);
      await open(page, { now: T0, fresh: true, fast: true });
      await expect(tid(page, 'btn-play')).toBeVisible();
      await stamp(page, `EXAMPLE DATA · title · ${w}x${h}`);
      await shot(page, `01-title-${w}x${h}`);

      await click(page, 'btn-play');
      await expect(tid(page, 'screen-map')).toBeVisible({ timeout: 20_000 });
      await expect(tid(page, 'btn-practice')).toBeVisible();
      await expect(tid(page, 'btn-ladder').or(tid(page, 'btn-daily'))).toBeVisible();
      await stamp(page, `EXAMPLE DATA · first-time Home after Play Now · ${w}x${h}`);
      await shot(page, `02-home-${w}x${h}`);
    });
  });
}

test.describe('returning player Home 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });

  test.skip('Home is unchanged for a player with a profile', async ({ page }) => {
    await blockLive(page);
    await open(page, { now: T0, fresh: true, fast: true });
    await onboard(page, 'Alex', 'char2');
    await expect(tid(page, 'screen-map')).toBeVisible();
    await expect(tid(page, 'btn-practice')).toBeVisible();
    await expect(tid(page, 'btn-share-app')).toBeVisible();
    await stamp(page, 'EXAMPLE DATA · returning player Home, unchanged');
    await shot(page, '06-returning-home-390x844');
  });
});
