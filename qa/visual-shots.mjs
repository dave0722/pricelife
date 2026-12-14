// car / walking / jet stills from a local E2E+PREVIEW build via ?ride= (no save touched, every non-127.0.0.1 request aborted, SW blocked)
import { chromium } from 'playwright';
import fs from 'node:fs';
const BASE = process.env.BASE; const OUT = process.env.OUT; const TAG = process.env.TAG || '';
const RIDES = (process.env.RIDES || 'sports,walk,jet').split(',');
fs.mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const ride of RIDES) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, serviceWorkers: 'block' });
  await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
  if (process.env.FX) await ctx.addInitScript(([fx, look]) => { globalThis.__roadFx = fx; if (look) globalThis.__roadLook = look; }, [process.env.FX, process.env.LOOK || '']);
  await ctx.addInitScript(() => { globalThis.__roadQA = 1; });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log(ride, 'PAGEERR', e.message));
  p.on('console', (m) => { if (m.type() === 'error' || /shader|webgl/i.test(m.text())) console.log(ride, 'CON', m.text().slice(0, 600)); });
  await p.goto(`${BASE}/?ride=${ride}${process.env.TIER ? "&roadtier=" + process.env.TIER : ""}`, { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__roadStats && window.__roadStats().frames > 3, null, { timeout: 180000 });
  await p.evaluate(() => { const s = window.__roadDebug?.scene?.(); try { s?.setView('chase'); s?.setSpeed(s?.pathAt?.(0)?.v || 30); } catch {}
    const c = document.querySelector('canvas'); document.querySelectorAll('body *').forEach((el) => { if (!el.contains(c)) el.style.visibility = 'hidden'; }); });
  await p.waitForTimeout(+(process.env.WAIT || 2500));
  const st = await p.evaluate(() => window.__roadStats());
  if (process.env.DBG) console.log('shadow', JSON.stringify(await p.evaluate(() => { const d = globalThis.__roadShadowDbg?.(); if (!d) return null; const { catcher, shadowLight, ...r } = d; return r; })));
  console.log(ride, JSON.stringify(st).slice(0, 300));
  await p.screenshot({ path: `${OUT}/${TAG}${ride}.png`, timeout: 240000 });
  await ctx.close();
}
await b.close(); console.log('wrote', OUT);
