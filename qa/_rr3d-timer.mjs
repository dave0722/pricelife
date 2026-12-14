// question clock still counts down and auto-submits after moving it into QuestionTimer (e2e build, 127.0.0.1 only)
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`http://127.0.0.1:${process.env.PORT}/?ride=suv&roadtier=low`, { waitUntil: 'domcontentloaded' });
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 240000 }); await sleep(1500);
await p.click('[data-testid="road-submit"]');
await p.waitForSelector('[data-testid="road-timer"]', { timeout: 60000 });
const t1 = await p.textContent('[data-testid="road-timer"]'); await sleep(2500); const t2 = await p.textContent('[data-testid="road-timer"]');
await p.evaluate(() => localStorage.setItem('pricelife.e2e.offsetMs', String(60000)));
let gone = false; for (let i = 0; i < 40; i++) { await sleep(500); if (!(await p.$('[data-testid="road-timer"]'))) { gone = true; break; } }
console.log(JSON.stringify({ t1, t2, autoSubmitted: gone, errs: errs.slice(0, 3) }));
await b.close();
