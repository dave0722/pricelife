// Road to Riches load-time probe: a fresh phone profile opens the app, Title -> Play -> Map, then taps Road to Riches;
// measures tap -> first frame with the ride + backdrop drawn (performance mark road:ready, scene.ts), cold (first
// visit) and warm (reload, service worker caches). CPU throttled via CDP (CPU=4), network shaped by qa/serve-shaped.mjs
// (or NET=cdp: CDP slow-4G emulation, for a remote BASE; the SW is then blocked so every request is throttled).
// env: BASE, CPU=4, RIDE (preview ?ride=), DWELL=2500 (ms on Title and on Map before each tap), RUNS=cold,warm
import { chromium } from 'playwright';
const BASE = process.env.BASE || 'http://127.0.0.1:8160';
const CPU = Number(process.env.CPU || 4), DWELL = Number(process.env.DWELL || 2500), NET = process.env.NET || 'server';
const RIDE = process.env.RIDE || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 393, height: 851 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, serviceWorkers: NET === 'cdp' || process.env.SW === 'block' ? 'block' : 'allow',
  userAgent: 'Mozilla/5.0 (Linux; Android 11; Pixel 4a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
const origin = new URL(BASE).origin;
await ctx.route('**/*', (r) => (r.request().url().startsWith(origin) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.error('PAGEERR', e.message));
const cdp = await ctx.newCDPSession(p);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU });
if (NET === 'cdp') { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1600 * 1000) / 8, uploadThroughput: (750 * 1000) / 8 }); }
async function run(label) {
  const t0 = Date.now();
  await p.goto(`${BASE}/${RIDE ? '?ride=' + RIDE : ''}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid="btn-play"]', { timeout: 180000 });
  const titleMs = Date.now() - t0;
  await sleep(DWELL);
  await p.click('[data-testid="btn-play"]', { force: true });
  await p.waitForSelector('[data-testid="btn-road"]', { timeout: 60000 });
  await sleep(DWELL);
  await p.evaluate(() => { window.__lt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask' }); } catch {} performance.clearResourceTimings(); performance.setResourceTimingBufferSize(2000);
    document.addEventListener('pointerdown', () => { if (!window.__tap) window.__tap = performance.now(); }, { capture: true, once: false }); window.__tap = 0; });
  await p.tap('[data-testid="btn-road"]');
  const ok = await p.waitForFunction(() => performance.getEntriesByName('road:ready').length > 0, null, { timeout: 240000, polling: 100 }).then(() => true).catch(() => false);
  await sleep(300);
  const r = await p.evaluate(() => {
    const tap = window.__tap; const m = {}; for (const e of performance.getEntriesByType('mark')) if (e.name.startsWith('road:')) m[e.name.slice(5)] = Math.round(e.startTime - tap);
    const res = performance.getEntriesByType('resource').filter((e) => e.startTime >= tap - 5 && e.startTime - tap < (m.ready ?? 1e9)).map((e) => ({ u: new URL(e.name).pathname.replace(/^\/road\//, ''), start: Math.round(e.startTime - tap), end: Math.round(e.responseEnd - tap), kb: Math.round((e.transferSize || 0) / 1024), body: Math.round((e.encodedBodySize || 0) / 1024) }));
    const lt = window.__lt.filter(([s]) => s >= tap).map(([s, d]) => [Math.round(s - tap), d]);
    return { marks: m, res, longTasksMs: lt.reduce((a, [, d]) => a + d, 0), longest: lt.sort((a, b) => b[1] - a[1]).slice(0, 6) };
  });
  console.log(JSON.stringify({ label, ok, titleMs, ...r, kbBeforeReady: r.res.reduce((a, x) => a + x.kb, 0) }));
}
for (const label of (process.env.RUNS || 'cold,warm').split(',')) await run(label);
await b.close();
