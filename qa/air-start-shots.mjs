import { chromium } from 'playwright';
const BASE = 'http://127.0.0.1:8177'; const RIDE = process.env.RIDE || 'jet'; const TS = (process.env.TS || '1200,2000,2500,2800,3100').split(',').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const click = (p, sel) => p.click(sel, { force: true, timeout: 15000 });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage();
await p.goto(`${BASE}/?ride=${RIDE}&power=${process.env.P || 5}&roadtier=low`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 180000 });
const exact = await p.evaluate(() => window.__roadDebug?.price ?? null);
for (const ch of String(Math.max(1, Math.round(exact || 10)))) await click(p, `[data-testid="road-key-${ch}"]`);
await click(p, '[data-testid="road-submit"]');
await p.waitForSelector('[data-testid="road-drive"]', { timeout: 120000 }); await click(p, '[data-testid="road-drive"]');
let i = 0; const t0 = Date.now();
while (i < TS.length && Date.now() - t0 < 300000) {
  const st = await p.evaluate(() => window.__roadDebug?.coins?.());
  if (st?.active && st.t >= TS[i]) { await p.evaluate(() => window.__roadDebug.scene().setCoinPaused(true)); const s = await p.evaluate(() => window.__roadDebug.scene().stats());
    await p.screenshot({ path: `/workspace/airstart-shots/${RIDE}-p${process.env.P || 5}-${TS[i]}.png`, timeout: 120000 });
    console.log(TS[i], 't', st.t.toFixed(0), 'col', st.collected, 'ride', st.rideX, st.rideY, 'alt', s.alt, 'coins', JSON.stringify(st.coins.slice(0, 8)));
    await p.evaluate(() => window.__roadDebug.scene().setCoinPaused(false)); i++; }
  await sleep(20);
}
await b.close();
