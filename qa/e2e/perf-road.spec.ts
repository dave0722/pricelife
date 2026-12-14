// Frame-timing benchmark for the pixel road, at a mobile viewport with the CPU throttled 4x (CDP).
//   PERF_ROAD=1 npx playwright test perf-road --project=phone-390 --workers=1
// Writes qa/results/perf-road.json (per-scene p50/p95/p99/max, frames > 32 ms) and a Chromium trace.
import { test, expect, devices } from '@playwright/test';
import * as fs from 'fs';
import { open, onboard, tid, NY_NOON, pickChoice, press, nextFromResult } from './helpers';

test.skip(!process.env.PERF_ROAD, 'set PERF_ROAD=1');
test.use({ ...devices['Pixel 7'], launchOptions: { executablePath: process.env.CHROME || '/opt/google/chrome/chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] } });

/** One real tap (like a player), after the button's arm delay; no retry-spam that would add main-thread work. */
async function tap(page: any, id: string) {
  await page.waitForTimeout(500);
  const box = await tid(page, id).boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator(`[data-testid="${id}"]`)).toHaveCount(0, { timeout: 10_000 });
}

test('pixel road: 60 fps target at 4x CPU throttle', async ({ page, browser }) => {
  test.setTimeout(300_000);
  // page-level frame recorder (independent of the engine): every rAF delta, tagged with the visible screen
  await page.addInitScript(() => {
    const w = window as any; w.__ft = []; let last = 0;
    const tick = (t: number) => {
      if (last) { const s = document.querySelector('[data-testid^="screen-"]')?.getAttribute('data-testid') || '?'; w.__ft.push([w.__scene || s, t - last]); }
      last = t; requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await open(page, { now: NY_NOON(2026, 11, 19) });
  await onboard(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.THROTTLE || 4) });
  await browser.startTracing(page, { path: 'qa/results/trace-road.json', screenshots: false, categories: (process.env.TRACE_CATS || 'devtools.timeline,disabled-by-default-devtools.timeline.frame,blink.user_timing').split(',') });
  const scene = (n: string) => page.evaluate((x) => { (window as any).__scene = x; }, n);
  // let the tracer + CPU throttle settle (starting a trace stalls a frame or two by itself), then measure
  await page.waitForTimeout(800);
  await page.evaluate(() => { (window as any).__ft = []; });
  await scene('transition:map→round');
  await page.locator('[data-testid="btn-daily"]').click({ force: true });
  await expect(tid(page, 'screen-round')).toBeVisible();
  for (let i = 0; i < 7; i++) {
    await scene('round(timer ring, idle road)');
    await page.waitForTimeout(1200);
    await scene('travel(pick→result, road moving)');
    await pickChoice(page, i !== 3);
    await page.waitForTimeout(1800);
    await scene('transition:result→next');
    await tap(page, 'btn-next');
    for (;;) {
      const up = tid(page, 'screen-upgrade');
      await expect(up.or(page.locator('[data-testid="screen-round"], [data-testid="screen-summary"]').first())).toBeVisible();
      if (await up.isVisible()) { await scene('upgrade cutscene'); await page.waitForTimeout(1500); await tap(page, 'btn-upgrade-continue'); continue; }
      break;
    }
  }
  await scene('summary(end-of-day road reveal)');
  await expect(tid(page, 'screen-summary')).toBeVisible();
  await page.waitForTimeout(3500);
  await browser.stopTracing();
  const ft: [string, number][] = await page.evaluate(() => (window as any).__ft);
  const engine = await page.evaluate(() => { const e = (window as any).__pricelifeRoad; return e && e.frames ? Array.from(e.frames.slice(0, Math.min(e.frameCount, e.frames.length))) : []; });
  const stats = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b); const q = (p: number) => +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1);
    return { frames: s.length, fps: +(1000 / (xs.reduce((a, b) => a + b, 0) / xs.length)).toFixed(1), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +s[s.length - 1].toFixed(1), over32: s.filter((x) => x > 32).length, over20: s.filter((x) => x > 20).length };
  };
  const by: Record<string, number[]> = {};
  for (const [k, v] of ft) (by[k] ||= []).push(v);
  const out: any = { throttle: Number(process.env.THROTTLE || 4), device: 'Pixel 7 (412x915 @2.625)', overall: stats(ft.map((x) => x[1])), engineLoop: engine.length ? stats(engine as number[]) : null, scenes: {} };
  for (const k of Object.keys(by)) out.scenes[k] = stats(by[k]);
  fs.writeFileSync('qa/results/perf-road.json', JSON.stringify(out, null, 2));
  console.log('PERF_ROAD ' + JSON.stringify(out, null, 1));
});
