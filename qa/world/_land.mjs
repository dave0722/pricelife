import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = process.env.O || '/workspace/world-proof/v4/land/'; const URL0 = process.env.URL0 || 'http://127.0.0.1:8193/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); });
const views = (process.env.VIEWS || 'A,B,C,D').split(',');
const V = { A: [[0, 300, 760], [0, 0, -500], '1-mainland-coast-ocean-from-south'], B: [[-700, 110, -980], [0, 10, -1420], '2-bridge-island-across-water'], C: [[-372, 7, -120], [-405, -1, -420], '3-west-coast-beach'], D: [[0, 2300, -700], [0, 0, -720], '4-overview-landmass-ocean'], E: [[0, 40, -1050], [0, 8, -1500], '5-from-hills-toward-island'] };
for (const k of views) { const [pos, look, name] = V[k]; await p.evaluate(([a, c]) => window.__worldScene.freeCam(a, c), [pos, look]); await sleep(5000); await p.screenshot({ path: `${O}${name}.png`, timeout: 240000 }); console.log('shot', name); }
console.log(JSON.stringify(await p.evaluate(() => window.__worldScene.qaDraw())));
await b.close();
