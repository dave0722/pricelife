// draw-call breakdown at spawn: node qa/world-rebuild/drawprobe.mjs <port> <quality> [phone|desktop]
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, quality = 'low', kind = 'phone'] = process.argv.slice(2);
const vp = kind === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'phone', hasTouch: kind === 'phone' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage();
await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(800);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 400000 }); await sleep(4000);
const r = await p.evaluate(() => { const s = window.__worldScene; const d = s.qaDraw(); return { d, byTop: Object.entries(window.__byTop || {}).sort((a, b) => b[1] - a[1]).slice(0, 15), tris: window.__trisBySlug }; });
console.log(JSON.stringify(r));
await b.close();
