// Cold first load on a throttled connection + CPU (production build via qa/serve-prod.mjs, gzip like a CDN).
//   node qa/serve-prod.mjs dist-web 8095 & LOAD=1 npx playwright test load --project=phone-390
import { test, expect } from '@playwright/test';
import * as fs from 'fs';
test.skip(!process.env.LOAD, 'set LOAD=1');
const URL = process.env.LOAD_URL || 'http://localhost:8095/';
const PROFILES = {
  'fast-3g': { latency: 562.5, downloadThroughput: (1.44 * 1024 * 1024) / 8, uploadThroughput: (675 * 1024) / 8 },       // DevTools "Fast 3G"
  'slow-4g': { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 },           // Lighthouse mobile
  '4g': { latency: 70, downloadThroughput: (9 * 1024 * 1024) / 8, uploadThroughput: (1.5 * 1024 * 1024) / 8 },
};
test.use({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
test('cold first load: time to interactive title (PLAY NOW) per network profile, CPU 4x', async ({ browser }) => {
  test.setTimeout(240_000);
  const out: Record<string, any> = {};
  for (const [name, net] of Object.entries(PROFILES)) {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, ...net });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    let bytes = 0; page.on('response', async (r) => { const l = Number((await r.allHeaders())['content-length'] || 0); bytes += l; });
    const t0 = Date.now();
    await page.goto(URL, { waitUntil: 'commit' });
    await expect(page.locator('[data-testid="btn-play"]')).toBeVisible({ timeout: 120_000 });
    const tti = Date.now() - t0;
    const nav = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0] as any; const fcp = performance.getEntriesByName('first-contentful-paint')[0]; return { domContentLoaded: Math.round(n.domContentLoadedEventEnd), fcp: fcp ? Math.round(fcp.startTime) : null, transferKB: Math.round(performance.getEntriesByType('resource').reduce((a: number, r: any) => a + (r.transferSize || 0), 0) / 1024 + n.transferSize / 1024) }; });
    out[name] = { playButtonVisibleMs: tti, ...nav };
    await ctx.close();
  }
  fs.mkdirSync('qa/results', { recursive: true }); fs.writeFileSync('qa/results/load.json', JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out));
});
