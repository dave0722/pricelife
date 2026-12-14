// Road to Riches (the price game) still plays after the World changes: open from Home, type a price, submit, see the result.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8192/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1200);
await p.evaluate(() => window.__goQA('map')); await p.waitForSelector('[data-testid="btn-road"]', { timeout: 60000 }); await sleep(1500);
await p.evaluate(() => document.querySelector('[data-testid="btn-road"]').click());
await p.waitForSelector('[data-testid="road-play"]', { timeout: 300000, state: 'attached' }); await p.evaluate(() => document.querySelector('[data-testid="road-play"]').click());
await p.waitForSelector('[data-testid="road-submit"]', { timeout: 400000, state: 'attached' });
console.log('ids', await p.evaluate(() => [...document.querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid')).filter((t) => /road-(key|typed|submit|q\b)/.test(t)).join(',')));
for (const k of ['1', '2', '5']) { await p.locator('[data-testid="road-key-' + k + '"]').click({ timeout: 20000, force: true, noWaitAfter: true }); } console.log('typed', await p.evaluate(() => document.querySelector('[data-testid="road-typed"]')?.innerText));
await p.locator('[data-testid="road-submit"]').click({ timeout: 20000, force: true, noWaitAfter: true }); await sleep(9000);
await p.screenshot({ path: '/workspace/world-proof/v4/rr/11-rr-after-guess.png', timeout: 240000 }); console.log('rr after guess', await p.evaluate(() => document.body.innerText.slice(0, 300).replace(/\n/g, ' | ')));
await b.close();
