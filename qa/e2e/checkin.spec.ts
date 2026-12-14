// Check-in smoke: the app posts pl_checkin on open, and still runs when that request cannot go out.
// dist-e2e has no service worker, so offline is checked on the already-loaded session (no reload).
import { test, expect } from '@playwright/test';

test('anonymous check-in fires on open and the app still works offline', async ({ page, context }) => {
  const calls: any[] = [];
  await page.route('**/rest/v1/rpc/pl_checkin', async (route) => {
    const post = route.request().postDataJSON();
    calls.push(post);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
  });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.locator('[data-testid="screen-title-main"]')).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => calls.length, { timeout: 15_000 }).toBeGreaterThan(0);
  expect(calls[0].p_event).toBe('open');
  expect(calls[0].p_device_hash).toMatch(/^[0-9a-f]{64}$/);
  expect(['pwa', 'browser']).toContain(calls[0].p_platform);

  // Failed / offline check-ins must not crash play. The e2e build has no SW, so stay on the loaded page.
  await page.unroute('**/rest/v1/rpc/pl_checkin');
  await page.route('**/rest/v1/rpc/pl_checkin', (route) => route.abort('failed'));
  await context.setOffline(true);
  await expect(page.locator('[data-testid="screen-title-main"]')).toBeVisible();
  await page.locator('[data-testid="btn-play"]').click({ force: true });
  await expect(page.locator('[data-testid="char1"]')).toBeVisible({ timeout: 15_000 });
  expect(errors).toEqual([]);
  await context.setOffline(false);
});
