import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block', deviceScaleFactor: 2 });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8192/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 600000 }); await sleep(3000);
for (const q of ['low', 'medium', 'high', 'low']) { await p.evaluate((q) => window.__worldScene.setQuality(q), q); await sleep(6000); const d = await p.evaluate(() => window.__worldScene.qaDraw()); const s = await p.evaluate(() => window.__worldStats()); console.log(q, JSON.stringify(d), 'fps', s.fps.toFixed(1)); }
console.log(JSON.stringify(await p.evaluate(() => Object.entries(window.__byTop).sort((a, b) => b[1] - a[1]).slice(0, 12))));
if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT, timeout: 240000 });
await b.close();
