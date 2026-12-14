// Production smoke test: runs against any deployed URL (default: the local production build on :8090).
//   SMOKE_URL=https://xyz.trycloudflare.com npx playwright test web-smoke --project=pixel-7
import { test, expect } from '@playwright/test';
const URL = process.env.SMOKE_URL || 'http://localhost:8090/';
test.skip(!process.env.SMOKE, 'set SMOKE=1 (production build must be served)');

test('production PWA loads, installs (manifest + SW), plays a prompt, works offline', async ({ page, context, browserName }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await expect(page.locator('[data-testid="screen-title-main"]')).toBeVisible({ timeout: 60_000 });
  const m = await page.evaluate(async () => {
    const link = document.querySelector('link[rel="manifest"]') as HTMLLinkElement;
    const j = await (await fetch(link.href)).json();
    const vp = document.querySelector('meta[name="viewport"]')!.getAttribute('content');
    return { name: j.name, display: j.display, icons: j.icons.length, vp, apple: !!document.querySelector('meta[name="apple-mobile-web-app-capable"]') };
  });
  expect(m.display).toBe('standalone');
  expect(m.icons).toBeGreaterThanOrEqual(2);
  expect(m.vp).toContain('viewport-fit=cover');
  expect(m.apple).toBe(true);
  await page.locator('[data-testid="btn-play"]').click({ force: true });
  await page.locator('[data-testid="char1"]').click({ force: true });
  await page.locator('[data-testid="input-nickname"]').fill('Smoke');
  await page.locator('[data-testid="btn-continue"]').click({ force: true });
  await page.locator('[data-testid="btn-daily"]').click({ force: true });
  await expect(page.locator('[data-testid="timer-ring"]')).toBeVisible();
  await page.locator('[data-testid="choice-0"]').click({ force: true });
  await expect(page.locator('[data-testid="screen-result"]')).toBeVisible();
  // saved progress survives a reload
  await page.reload();
  await page.locator('[data-testid="btn-play"]').click({ force: true });
  await expect(page.locator('[data-testid="btn-daily"]')).toContainText('Resume');
  if (browserName === 'chromium') {
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 30_000 }).catch(() => {});
    await page.reload();
    await page.waitForFunction(() => navigator.serviceWorker?.controller != null, null, { timeout: 30_000 });
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('[data-testid="screen-title-main"]')).toBeVisible({ timeout: 30_000 });
    await context.setOffline(false);
  }
  expect(errors).toEqual([]);
});
