// t926u tuning + wall tone-down proof: full map (title fix), hunt reveal + delivery pay at the tuned rate, boundary wall view.
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const O = '/workspace/world-proof/v3/tune/';
const ONLY = process.env.ONLY;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
const shot = async (f) => { await p.screenshot({ path: O + f, timeout: 240000 }); console.log('shot', f); };
const txt = async (id) => p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`)?.innerText?.replace(/\n/g, ' ') ?? null, id);
const tap = async (id) => { await p.evaluate((id) => document.querySelector(`[data-testid="${id}"]`).click(), id); };
const waitId = (id, t = 240000) => p.waitForFunction((id) => !!document.querySelector(`[data-testid="${id}"]`), id, { timeout: t });
const tp = (x, z, h = 0) => p.evaluate(([x, z, h]) => window.__worldScene.qaTeleport(x, z, h), [x, z, h]);
await p.goto('http://127.0.0.1:8191/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && !document.querySelector('[data-testid="world-loading"]'), null, { timeout: 400000 }); await sleep(2000);
// boundary wall (Starter -> Suburban), looking north
// t936u: hop into a street-parked car, drive it, exit; your own car stays put and shows on the minimap
await p.evaluate(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'foot' && !q.tr; }, null, { timeout: 240000 }); await sleep(1500);
const pk = await p.evaluate(() => { const s = window.__worldScene.pose(); return window.__worldScene.qaParked().map((q) => ({ ...q, d: Math.hypot(q.x - s.x, q.z - s.z) })).sort((a, b) => a.d - b.d)[0]; });
console.log('nearest parked', JSON.stringify(pk));
await tp(pk.x + 3.2, pk.z + 0.5, 0); await p.waitForFunction(() => /ENTER/.test(document.querySelector('[data-testid="world-interact"]')?.innerText ?? ''), null, { timeout: 240000 }); await sleep(2500);
await shot('6-enter-street-car-popup.png');
await tap('world-interact'); await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'drive' && !q.tr; }, null, { timeout: 240000 }); await sleep(2500);
console.log('borrowed', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState())));
await p.evaluate(() => { const i = window.__worldScene.input; i.throttle = 1; }); await sleep(5000); await p.evaluate(() => { const i = window.__worldScene.input; i.throttle = 0; i.brake = true; }); await sleep(3000); await p.evaluate(() => { window.__worldScene.input.brake = false; });
await shot('7-driving-borrowed-car-own-car-on-minimap.png');
await p.evaluate(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'foot' && !q.tr; }, null, { timeout: 240000 }); await sleep(2500);
console.log('after exit', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState())), await txt('world-cash'));
await shot('8-exited-borrowed-car.png');
// own car: walk back to it (teleport near it), ENTER, borrowed one stays on the street
const own = await p.evaluate(() => window.__worldScene.qaState().ghosts.find((g) => g.own)); console.log('own ghost', JSON.stringify(own));
if (own) { await tp(own.x + 3.2, own.z + 0.5, 0); await p.waitForFunction(() => /ENTER/.test(document.querySelector('[data-testid="world-interact"]')?.innerText ?? ''), null, { timeout: 240000 }); await tap('world-interact');
  await p.waitForFunction(() => { const q = window.__worldScene.qaState(); return q.mode === 'drive' && !q.tr; }, null, { timeout: 240000 }); console.log('back in own', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState()))); }
// t937u pause menu
await tap('world-back'); await waitId('world-pause'); await sleep(800); await shot('9-pause-menu.png');
await tap('world-pause-resume'); await sleep(800); console.log('paused gone', !(await p.evaluate(() => !!document.querySelector('[data-testid="world-pause"]'))));
// t938u: Mini Games has no World button
await p.evaluate(() => window.__goQA('minigames')); await waitId('screen-minigames', 60000); await sleep(1500); console.log('minigames world btn present:', await p.evaluate(() => !!document.querySelector('[data-testid="nav-world"]'))); await shot('10-minigames-no-world.png');
await b.close();
