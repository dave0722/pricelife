import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8163';
const OUT = process.env.OUT || '/workspace/rr-work/gfx/preview-rides';
const RIDES = (process.env.RIDES || 'jet,heli').split(',');
fs.mkdirSync(OUT, { recursive: true });
const click = (p, sel) => p.click(sel, { force: true, timeout: 15000 });
const typeNum = async (p, n) => {
  const s = String(Math.max(1, Math.round(n)));
  for (const ch of s) await click(p, `[data-testid="road-key-${ch}"]`);
};
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of RIDES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(ride, 'PAGEERR', e.message));
  await p.goto(`${BASE}/?ride=${ride}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('[data-testid="road-submit"]', { timeout: 180000 });
  const hint = (await p.locator('[data-testid="road-hint"]').innerText().catch(() => '')) || '';
  const nums = [...hint.matchAll(/\$?([\d,]+)/g)].map((m) => Number(m[1].replace(/,/g, ''))).filter((n) => n > 0);
  const guess = nums.length >= 2 ? Math.round((nums[0] + nums[1]) / 2) : (nums[0] || 100);
  console.log(ride, 'question', JSON.stringify({ hint, guess }));
  await typeNum(p, guess);
  await click(p, '[data-testid="road-submit"]');
  await p.waitForSelector('[data-testid="road-drive"]', { timeout: 180000 });
  console.log(ride, 'reveal');
  await click(p, '[data-testid="road-drive"]');
  const drive = await p.waitForSelector('[data-testid="road-drive-timer"], [data-testid="road-steer"]', { timeout: 30000 }).catch(() => null);
  await p.waitForTimeout(drive ? 1000 : 500);
  await p.screenshot({ path: `${OUT}/${ride}.png`, timeout: 240000 });
  console.log(ride, 'wrote', `${OUT}/${ride}.png`, 'drive', !!drive);
  await ctx.close();
}
await b.close();
console.log('wrote', OUT);
