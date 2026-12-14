// t974u: dealership shows a locked ✦ extra with its unlock price (normal preview, no unlockAll), + garage hides repair panel on foot
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a); const O = '/workspace/world-proof/v4/t974/';
import fs from 'fs'; fs.mkdirSync(O, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.addInitScript(() => { window.__worldQA = true; window.__worldNetWorth = 20000; });
const p = await ctx.newPage(); p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a);
await p.goto('https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/'); await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 300000 }); await sleep(1000);
await S(() => window.__openWorld()); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY', JSON.stringify(await S(() => window.__worldScene.pose())));
await S(() => window.__worldScene.setQuality('medium')); await S(() => window.__worldScene.setTimeOfDay('day'));
for (const x of [-22, -18, -26, -14, -30]) { await S(([x]) => window.__worldScene.qaTeleport(x, 150, Math.PI / 2), [x]); await sleep(6000); if (await p.$('[data-testid="world-dealer-panel"]')) { L('dealer at', x); break; } }
await sleep(3000); const t = await S(() => [...document.querySelectorAll('[data-testid^="world-price-"],[data-testid^="world-buy-"]')].map((e) => e.getAttribute('data-testid') + ':' + e.textContent));
L('prices', JSON.stringify(t)); await S(() => document.querySelector('[data-testid="world-price-kei-van"]')?.scrollIntoView({ block: 'center' })); await sleep(1500); await p.screenshot({ path: O + '1-dealer-locked-extra-price.png', timeout: 300000 }); L('shot dealer');
await b.close(); L('DONE');
