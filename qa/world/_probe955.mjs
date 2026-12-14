import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const URL0 = 'http://127.0.0.1:8196/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); p.on('console', (m) => { if (/warn|error/.test(m.type())) console.log('CONSOLE', m.text().slice(0, 300)); });
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
await p.evaluate(() => { window.__worldNetWorth = 2e9; window.__goQA('world'); }); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 });
await sleep(3000); await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); });
const st = async (tag) => console.log(tag, JSON.stringify(await p.evaluate(() => { const s = window.__worldScene; return { n: s.qaTraffic().length, d: s.stats().drivers, calls: s.stats().calls, pose: s.pose() }; })));
for (let i = 0; i < 6; i++) { await sleep(4000); await st('load' + i); }
await p.evaluate(() => window.__worldScene.setVehicle('walk')); await sleep(2500); await st('walk');
await p.evaluate(() => window.__worldScene.qaTeleport(9, 54, Math.PI / 2)); for (let i = 0; i < 8; i++) { await sleep(4000); await st('tp' + i); }
await b.close();
