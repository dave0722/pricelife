import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const OUT = '/workspace/world-proof/v3/entry/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8191/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1500);
console.log('first screen has title?', await p.evaluate(() => document.body.innerText.slice(0, 80).replace(/\n/g, ' | ')));
await p.evaluate(() => window.__goQA('map')); await p.waitForSelector('[data-testid="btn-world"]', { timeout: 60000 }); await sleep(2500);
await p.screenshot({ path: OUT + 'home-world-button.png', timeout: 150000 }); console.log('home shot');
await p.click('[data-testid="btn-world"]'); await p.waitForSelector('[data-testid="world-canvas"]', { timeout: 60000 }); console.log('home -> world OK');
if (process.env.HOMEONLY) { await b.close(); process.exit(0); }
await p.evaluate(() => window.__goQA('road')); await p.waitForSelector('[data-testid="road-btn-world"]', { timeout: 90000 }); await sleep(6000);
await p.screenshot({ path: OUT + 'road-to-riches-world-button.png', timeout: 150000 }); console.log('road shot');
await p.click('[data-testid="road-btn-world"]'); await p.waitForSelector('[data-testid="world-canvas"]', { timeout: 60000 }); console.log('road -> world OK');
await b.close();
