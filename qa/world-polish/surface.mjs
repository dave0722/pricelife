// dump road-surface scan: node qa/world-polish/parked.mjs <port> <out.json> [quality]

import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, quality = 'medium'] = process.argv.slice(2); const kind = 'phone';
const VP = { width: 390, height: 844 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: VP, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'phone', hasTouch: kind === 'phone' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 200)); });
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(800);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 600000 }); await sleep(2000);
fs.writeFileSync(out, JSON.stringify(await p.evaluate((a) => window.__worldScene.qaSurface(a), process.env.AT ? { x: +process.env.AT.split(',')[0], z: +process.env.AT.split(',')[1] } : undefined))); console.log('surface written'); await b.close();