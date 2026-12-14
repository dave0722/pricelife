// static road-mesh triangle totals (whole world, not frustum): node qa/world-polish/roadtris.mjs <port> [quality]
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const [port, quality = 'low'] = process.argv.slice(2);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: true, hasTouch: true });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 2e12; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q, previewUnlocked: ['suburban', 'downtown', 'hills', 'island', 'elite', 'airport'] })); }, [quality]);
const p = await ctx.newPage(); await p.goto(`http://127.0.0.1:${port}/?unlockAll=1`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(800);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 600000 }); await sleep(2000);
console.log(JSON.stringify(await p.evaluate(() => window.__worldScene.qaRoadTris()))); await b.close();
