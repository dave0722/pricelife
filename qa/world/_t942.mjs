import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t942/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const txt = (id) => p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.innerText?.replace(/\n/g, ' ') ?? null, id);
const tap = (id) => p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), id);
const st = () => p.evaluate(() => window.__worldScene.qaState());
const idle = () => p.waitForFunction(() => { const q = window.__worldScene.qaState(); return !q.tr; }, null, { timeout: 240000 });
await p.goto('http://127.0.0.1:8192/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 600000 }); await sleep(2000);
await p.evaluate(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'foot' && !q.tr; }, null, { timeout: 240000 }); await sleep(1000);
const tp = (x, z, h = 0) => p.evaluate(([x, z, h]) => window.__worldScene.qaTeleport(x, z, h), [x, z, h]);
const label = async () => { await sleep(1500); return txt('world-interact'); };
// 1) street-parked car: approach from the FRONT/back bumper end and from the side
const pk = await p.evaluate(() => window.__worldScene.qaParked()); const c = pk.sort((a, b) => Math.hypot(a.x - 2, a.z - 112) - Math.hypot(b.x - 2, b.z - 112))[0];
await tp(c.x + 4.6, c.z, 0); console.log('parked side 4.6m from centre:', await label());
await tp(c.x, c.z + 5.3, 0); console.log('parked bumper end 5.3m from centre:', await label());
await tp(c.x, c.z + 9, 0); console.log('parked 9m away (expect none):', await label());
// 2) dealership display car
const dl = await p.evaluate(() => (window.__worldData?.dealers ?? null)); console.log('dealers data', !!dl);
// 3) garage: pick another car while on foot -> appears next to the player, ENTER shows
await tp(2, 112, 0); await sleep(500);
await p.evaluate(() => window.__worldScene.setVehicle('pickup-truck')); await sleep(4000); console.log('after garage pick:', JSON.stringify(await st()), await label());
await p.screenshot({ path: O + '1-garage-pick-car-spawns-enter-popup.png', timeout: 240000 });
// top bar home button
console.log('home btn:', await p.evaluate(() => { const e = document.querySelector('[data-testid="world-back"]'); const r = e.getBoundingClientRect(); return [e.getAttribute('aria-label'), Math.round(r.x), Math.round(r.y)]; }));
await tap('world-interact'); await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'drive' && !q.tr; }, null, { timeout: 240000 }); console.log('driving:', JSON.stringify(await st()), 'prefs', await p.evaluate(() => localStorage.getItem('pricelife.world.prefs.v1') ?? Object.keys(localStorage).join(',')));
await sleep(1500); await p.screenshot({ path: O + '2-top-bar-home-button.png', timeout: 240000 });
await b.close();
