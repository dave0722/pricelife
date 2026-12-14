// t968u gate at hover height + t972u mid-air exit, LIVE preview, real touch
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a); const O = '/workspace/world-proof/v4/t967/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a); const cdp = await ctx.newCDPSession(p);
const shot = async (n) => { await p.screenshot({ path: O + n + '.png', timeout: 300000 }); L('shot', n); };
await p.goto('https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1200000 }); await sleep(3000); L('READY');
await S(() => window.__worldScene.setQuality('medium'));
const box = async (id) => { const e = await p.$(`[data-testid="${id}"]`); return e ? e.boundingBox() : null; };
const pose = () => S(() => { const s = window.__worldScene.pose(); return { x: +s.x.toFixed(1), z: +s.z.toFixed(1), y: +s.y.toFixed(1), sp: +s.speed.toFixed(1), mode: s.mode, alt: document.querySelector('[data-testid="world-flight-mode"]')?.textContent, lift: !!document.querySelector('[data-testid="world-lift-stick"]') }; });
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
await S(() => window.__worldScene.setVehicle('utility-helicopter')); await sleep(5000); await S(() => window.__worldScene.qaTeleport(0, -118, 0)); await sleep(3000);
const g0 = (await pose()).y; const lb = await box('world-joystick'), rb = await box('world-lift-stick'); const lc = [lb.x + lb.width / 2, lb.y + lb.height / 2], rc = [rb.x + rb.width / 2, rb.y + rb.height / 2];
await T('touchStart', [[rc[0], rc[1], 2]]); await T('touchMove', [[rc[0], rc[1] - 50, 2]]); // climb straight up
let ps; for (let i = 0; i < 160; i++) { await sleep(400); ps = await pose(); if (ps.y > g0 + 15) break; } await T('touchMove', [[rc[0], rc[1], 2]]); await T('touchEnd', []); L('hover', JSON.stringify(ps));
await T('touchStart', [[lc[0], lc[1], 1]]); await T('touchMove', [[lc[0], lc[1] - 22, 1]]); // gentle forward toward the gate at z -160
for (let i = 0; i < 300; i++) { await sleep(400); ps = await pose(); if (i % 10 === 0) L('approach', JSON.stringify(ps)); if (ps.z < -150) break; } await T('touchEnd', []);
for (let i = 0; i < 20; i++) { await sleep(400); ps = await pose(); } L('over?', JSON.stringify(ps));
await S(([x, y, z]) => window.__worldScene.freeCam([x + 26, y - 6, z + 22], [x, y - 8, z]), [ps.x, ps.y, ps.z]); await sleep(4000); await shot('1-heli-16m-over-suburban-gate-arch'); await S(() => window.__worldScene.freeCam(null));
await T('touchStart', [[lc[0], lc[1], 1]]); await T('touchMove', [[lc[0], lc[1] - 22, 1]]);
for (let i = 0; i < 200; i++) { await sleep(400); ps = await pose(); if (ps.z < -185) break; } await T('touchEnd', []); L('past gate (not blocked)', JSON.stringify(ps));
// mid-air exit
await sleep(3000); const before = await pose(); const eb = await box('world-exit'); await p.touchscreen.tap(eb.x + eb.width / 2, eb.y + eb.height / 2); L('tapped EXIT at', JSON.stringify(before));
const fall = []; for (let i = 0; i < 6; i++) { await sleep(150); fall.push(await pose()); } L('fall', JSON.stringify(fall));
const f = fall[fall.length - 1]; await S(([x, y, z]) => window.__worldScene.freeCam([x + 14, y + 2, z + 14], [x, y - 4, z]), [f.x, f.y, f.z]); await shot('4-midair-exit-falling'); await S(() => window.__worldScene.freeCam(null));
for (let i = 0; i < 100; i++) { await sleep(400); ps = await pose(); if (i % 10 === 0) L('after', JSON.stringify(ps)); } L('landed on foot', JSON.stringify(ps));
await shot('5-on-foot-after-exit-heli-parked'); await b.close(); L('DONE');
