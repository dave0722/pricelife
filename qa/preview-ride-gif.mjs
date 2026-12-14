// Preview ?ride= link: answer question 1, then step the coin drive in fixed 0.16 s frames and save a still per step.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8164'; const RIDE = process.env.RIDE || 'rocket';
const OUT = process.env.OUT || `/tmp/pv-${RIDE}`; const FR = +(process.env.FRAMES || 50); const DT = +(process.env.DT || 0.16); const SC = +(process.env.SCALE || 1);
fs.mkdirSync(OUT, { recursive: true });
const click = (p, sel) => p.click(sel, { force: true, timeout: 15000 });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SC, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(`${BASE}/?ride=${RIDE}`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || '';
const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
const guess = nums.length >= 2 ? Math.round(Math.sqrt(nums[0] * nums[1])) : 100; // geometric mean of the range ~ the real price
for (const ch of String(guess)) await click(p, `[data-testid="road-key-${ch}"]`);
await click(p, '[data-testid="road-submit"]');
await p.waitForSelector('[data-testid="road-drive"]', { timeout: 240000 });
await p.evaluate((dt) => { globalThis.__roadStepDt = dt; globalThis.__roadSteps = 0; }, DT);
for (let t = 0; t < 8; t++) {
  await p.waitForTimeout(4000);
  await p.evaluate(() => { globalThis.__roadSteps = 3; });
  await click(p, '[data-testid="road-drive"]');
  if (await p.locator('[data-testid="road-steer"]').isVisible().catch(() => false)) break;
  await p.waitForTimeout(6000);
  if (await p.locator('[data-testid="road-steer"]').isVisible().catch(() => false)) break;
}
await p.waitForSelector('[data-testid="road-steer"]', { timeout: 120000 });
await p.evaluate(() => { const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
for (let i = 0; i < FR; i++) {
  await p.evaluate(() => { globalThis.__roadSteps = 1; });
  await p.waitForFunction(() => globalThis.__roadSteps === 0, null, { timeout: 120000 });
  await p.screenshot({ path: `${OUT}/f${String(i).padStart(3, '0')}.png`, timeout: 120000 });
}
await b.close(); console.log('wrote', OUT);
