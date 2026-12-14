// t967u/t968u proof on the LIVE preview: real multitouch on both sticks (CDP touch events), heli over a gate, airplane flying
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a); const O = '/workspace/world-proof/v4/t967/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a); const cdp = await ctx.newCDPSession(p);
const shot = async (n) => { await p.screenshot({ path: O + n + '.png', timeout: 300000 }); L('shot', n); };
await p.goto('https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1200000 }); await sleep(3000); L('READY');
await S(() => window.__worldScene.setQuality('medium'));
const box = async (id) => { const e = await p.$(`[data-testid="${id}"]`); return e ? e.boundingBox() : null; };
const pose = () => S(() => { const s = window.__worldScene.pose(); return { ...s, inp: { t: window.__worldScene.input.throttle, s: window.__worldScene.input.steer, c: window.__worldScene.input.climb } }; });
const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
// --- heli, south of the Suburban Heights gate (x 0, z -160), facing north
await S(() => window.__worldScene.setVehicle('utility-helicopter')); await sleep(5000);
await S(() => window.__worldScene.qaTeleport(0, -110, 0)); await sleep(3000);
const lb = await box('world-joystick'), rb = await box('world-lift-stick'); L('sticks', JSON.stringify({ lb, rb }));
if (!rb) { L('NO LIFT STICK'); }
const lc = [lb.x + lb.width / 2, lb.y + lb.height / 2], rc = [rb.x + rb.width / 2, rb.y + rb.height / 2];
await T('touchStart', [[lc[0], lc[1], 1]]); await T('touchStart', [[lc[0], lc[1], 1], [rc[0], rc[1], 2]]);
await T('touchMove', [[lc[0], lc[1] - 20, 1], [rc[0], rc[1] - 50, 2]]); // left: gentle forward, right: full up
let ps; for (let i = 0; i < 120; i++) { await sleep(500); ps = await pose(); if (ps.y - 0 > 0 && i % 6 === 0) L('climb', JSON.stringify(ps)); if (ps.y > 34) break; }
L('both sticks', JSON.stringify(ps)); await shot('2-heli-both-sticks-climbing');
await T('touchMove', [[lc[0], lc[1] - 40, 1], [rc[0], rc[1], 2]]); await T('touchEnd', [[lc[0], lc[1] - 40, 1]]); // release right (hold altitude), keep left forward
for (let i = 0; i < 200; i++) { await sleep(500); ps = await pose(); if (i % 8 === 0) L('fly', JSON.stringify(ps)); if (ps.z < -168) break; }
await T('touchEnd', []); L('over gate', JSON.stringify(ps));
await S(([x, y, z]) => window.__worldScene.freeCam([x + 34, y + 4, z + 14], [x, y - 12, z + 6]), [ps.x, ps.y, ps.z]); await sleep(5000); await shot('1-heli-over-suburban-gate');
const ps2 = await pose(); L('after (still flying north?)', JSON.stringify(ps2));
await S(() => window.__worldScene.freeCam(null));
// --- airplane: take-off roll on Bay Boulevard going north, then climb
await S(() => window.__worldScene.setVehicle('vintage-prop-fighter')); await sleep(6000); await S(() => window.__worldScene.qaTeleport(0, 200, 0)); await sleep(3000);
const lb2 = await box('world-joystick'), rb2 = await box('world-lift-stick'); const l2 = [lb2.x + lb2.width / 2, lb2.y + lb2.height / 2], r2 = [rb2.x + rb2.width / 2, rb2.y + rb2.height / 2];
await T('touchStart', [[l2[0], l2[1], 1]]); await T('touchMove', [[l2[0], l2[1] - 50, 1]]);
for (let i = 0; i < 200; i++) { await sleep(500); ps = await pose(); if (i % 8 === 0) L('roll', JSON.stringify(ps)); if (Math.abs(ps.speed) > 24) break; }
await T('touchStart', [[l2[0], l2[1] - 50, 1], [r2[0], r2[1], 2]]); await T('touchMove', [[l2[0], l2[1], 1], [r2[0], r2[1] - 50, 2]]);
for (let i = 0; i < 200; i++) { await sleep(500); ps = await pose(); if (i % 8 === 0) L('takeoff', JSON.stringify(ps)); if (ps.y > 60) break; }
await T('touchMove', [[l2[0] - 30, l2[1], 1], [r2[0], r2[1], 2]]); await sleep(4000); ps = await pose(); L('banking', JSON.stringify(ps)); // roll left = banked turn
await shot('3-airplane-flying-banked-turn');
await T('touchEnd', []); fs.writeFileSync(O + 'log.json', JSON.stringify(ps)); await b.close(); L('DONE');
