import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto('https://pricelife-preview.pricelife.workers.dev/?ride=heli&perf=1', { waitUntil: 'domcontentloaded' });
let ok = false; try { await p.waitForSelector('[data-testid="road-perf-hud"]', { timeout: 120000 }); ok = true; } catch {}
const hud = ok ? await p.textContent('[data-testid="road-perf-hud"]') : null;
console.log(JSON.stringify({ hudShown: ok, hud: hud?.slice(0, 300), errs: errs.slice(0, 3) }));
await b.close();
