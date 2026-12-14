import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(() => { window.__worldQA = true; window.__worldNetWorth = 50000; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: 'low' })); });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8191/'); await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__openWorld()); await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 280000 }); await sleep(1500);
const S = (f) => p.evaluate(f); const log = async (l) => console.log(l, JSON.stringify(await S(() => { const s = window.__worldScene, d = s.charDebug(); const q = s.pose(); return { st: d.state, tr: d.tr, mode: d.mode, w: d.walk, x: q.x.toFixed(1), z: q.z.toFixed(1) }; })));
console.log('exit', await S(() => window.__worldScene.exitVehicle()));
for (let i = 0; i < 6; i++) { await sleep(700); await log('t' + i); }
await S(() => { const i = window.__worldScene.input; i.mz = -1; }); for (let i = 0; i < 4; i++) { await sleep(700); await log('walk' + i); }
await S(() => { const i = window.__worldScene.input; i.mz = 0; }); await sleep(1500);
console.log('interact target', JSON.stringify(await S(() => 1)));
await S(() => window.__worldScene.interact()); for (let i = 0; i < 8; i++) { await sleep(700); await log('enter' + i); }
await b.close();
