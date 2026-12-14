// One still per preview ?ride= link. Local preview build only; SW blocked; no outbound requests.
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE || 'http://127.0.0.1:8163';
const OUT = process.env.OUT || '/workspace/rr-work/gfx/preview-rides';
const RIDES = (process.env.RIDES || 'rocket,jet,heli').split(',');
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of RIDES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  // no localStorage seed: the preview ?ride= path must stand on its own and must not touch pricelife.save.v1
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(ride, 'PAGEERR', e.message));
  await p.goto(`${BASE}/?ride=${ride}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 180000 });
  const info = await p.evaluate(() => {
    const s = window.__roadDebug?.scene?.();
    const g = window.__pricelifeGame?.();
    try { s?.setView('chase'); s?.setSpeed(s?.pathAt?.(0)?.v || 60); } catch {}
    const c = document.querySelector('canvas');
    document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; });
    return { fortune: g?.fortune, ride: g?.road?.ride, maxRide: g?.road?.maxRide, saveKey: localStorage.getItem('pricelife.save.v1') ? 'touched' : 'clean' };
  });
  console.log(ride, JSON.stringify(info));
  await p.waitForTimeout(400);
  await p.screenshot({ path: `${OUT}/${ride}.png`, timeout: 240000 });
  await ctx.close();
}
await b.close();
console.log('wrote', OUT);
