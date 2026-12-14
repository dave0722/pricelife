// t966u brake-light proof on the LIVE preview (?unlockAll=1): golf cart night cruise (dim) vs braking (bright) vs day cruise (off), + brake logic samples
import { chromium } from 'playwright'; import fs from 'fs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const URL0 = process.env.URL0 || 'https://pricelife-preview-2f6f0adbfa.pricelife.workers.dev/?unlockAll=1'; const O = '/workspace/world-proof/v4/t966/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => L('PAGEERR', e.message));
const S = (f, a) => p.evaluate(f, a); const shot = async (n) => { await p.screenshot({ path: `${O}${n}.png`, timeout: 300000 }); L('shot', n); };
await p.goto(URL0); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1200000 }); await sleep(3000); L('READY');
await S(() => window.__worldScene.setQuality('high'));
await S(() => window.__worldScene.setVehicle('golf-cart')); await sleep(4000);
const setT = (t) => S((t) => { window.__worldScene.input.throttle = t; window.__worldScene.input.steer = 0; }, t);
const sample = async (ms) => { const out = []; const t0 = Date.now(); while (Date.now() - t0 < ms) { out.push(await S(() => ({ ...window.__brakeLogic }))); await sleep(150); } return { n: out.length, braking: out.filter((o) => o.braking).length, maxDecel: Math.max(...out.map((o) => o.decelF ?? 0)).toFixed(2), v: out.map((o) => +(o.v ?? 0).toFixed(1)).slice(-3) }; };
const start = async () => { await S(() => window.__worldScene.qaTeleport(-300, -60, -Math.PI / 2)); await sleep(2500); };
const chase = async () => { const ps = await S(() => window.__worldScene.pose()); const bx = Math.sin(ps.heading), bz = Math.cos(ps.heading); await S(([a, l]) => window.__worldScene.freeCam(a, l), [[ps.x + bx * 7, ps.y + 2.6, ps.z + bz * 7], [ps.x, ps.y + 0.6, ps.z]]); };
const res = {};
// logic samples (night)
await S(() => window.__worldScene.setTimeOfDay('night')); await start(); L('mode', JSON.stringify(await S(() => window.__worldScene.pose())));
await setT(1); await sleep(3000); res.cruiseFull = await sample(3000);
await setT(0.5); res.cruiseHalf = await sample(2500);
await setT(-0.2); res.slightBack = await sample(1500);
await setT(1); await sleep(1500); await setT(0); res.coast = await sample(2500);
await setT(1); await sleep(2000); await setT(-1); res.pullBack = await sample(900); await setT(0); await sleep(1500);
L('logic', JSON.stringify(res));
// visuals: night cruise (natural state, no override)
await start(); await setT(0.6); await sleep(4000); await chase(); await sleep(2500); L('state at cruise shot', JSON.stringify(await S(() => window.__brakeLogic))); await shot('1-golfcart-night-cruising-dim');
// night braking (visual held at the braking level so the slow software renderer can capture it)
await S(() => { window.__qaBrakeHold = 1; }); await chase(); await sleep(2500); await shot('2-golfcart-night-braking-bright'); await S(() => { window.__qaBrakeHold = undefined; });
// day cruising
await S(() => window.__worldScene.setTimeOfDay('day')); await start(); await setT(0.6); await sleep(4000); await chase(); await sleep(2500); L('state at day shot', JSON.stringify(await S(() => window.__brakeLogic))); await shot('3-golfcart-day-cruising-off');
await setT(0); await S(() => window.__worldScene.freeCam(null));
// bridge approach trees
await S(() => window.__worldScene.qaTeleport(-120, -330, 0)); await sleep(5000);
await S(() => window.__worldScene.freeCam([-120, 70, -312], [-120, 0, -313])); await sleep(8000); await shot('4-maple-bridge-topdown-no-trees');
await S(() => window.__worldScene.freeCam([-60, 45, -250], [-120, 0, -312])); await sleep(8000); await shot('5-maple-bridge-high-no-trees');
fs.writeFileSync(O + 'logic.json', JSON.stringify(res, null, 1)); await b.close(); L('DONE');
