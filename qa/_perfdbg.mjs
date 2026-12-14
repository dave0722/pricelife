import { chromium } from 'playwright';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => { if (m.type() !== 'log') console.log('CON', m.type(), m.text().slice(0, 200)); });
await p.goto(`http://127.0.0.1:8151/?ride=skate&perf=1&roadtier=low`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 });
for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 3000)); console.log(await p.evaluate(() => JSON.stringify({ s: location.search, perf: typeof window.__roadPerf, dbg: typeof window.__roadDebug, sc: !!window.__roadDebug?.scene?.(), st: typeof window.__roadStats }))); }
await b.close();
