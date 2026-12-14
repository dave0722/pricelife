// 3 proof shots on the deployed preview: driver in the Lambo, rooftop walk, night street
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE] = process.argv; const O = '/workspace/world-proof/v4/deploy-f8501bc/'; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a);
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY');
await S(() => { window.__worldScene.setQuality('medium'); window.__worldScene.setTimeOfDay('day'); });
const tp = (x, z, h, y) => S(([x, z, h, y]) => window.__worldScene.qaTeleport(x, z, h, y), [x, z, h, y]); const cam = (a, k) => S(([a, k]) => window.__worldScene.freeCam(a, k), [a, k]);
const SKIP1 = process.argv[3] === 'skip1'; if (!SKIP1) { await S(() => window.__worldScene.setVehicle('sports')); await sleep(7000); } await tp(2.2, 60, 0); await sleep(2500);
let ps = await S(() => window.__worldScene.pose()); L('mode', ps.mode, JSON.stringify(await S(() => window.__driverFit)));
const rx = Math.cos(ps.heading), rz = -Math.sin(ps.heading), fx = -Math.sin(ps.heading), fz = -Math.cos(ps.heading);
if (!SKIP1) await cam([ps.x - rx * 3.6 + fx * 0.8, ps.y + 1.5, ps.z - rz * 3.6 + fz * 0.8], [ps.x, ps.y + 0.7, ps.z]); if (!SKIP1) { await sleep(3500); await p.screenshot({ path: O + '1-driver-in-lambo.png', clip: { x: 0, y: 250, width: 390, height: 360 }, timeout: 300000 }); L('shot 1'); }
await cam(null); await S(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => window.__worldScene.pose().mode === 'foot', null, { timeout: 60000 }); await sleep(5000);
await sleep(6000); const r = await S(() => window.__deckAt(-22.8, -599.8, 200)); for (let k = 0; k < 4; k++) { await tp(-22.8, -599.8, Math.PI * 0.75, r); await sleep(4000); ps = await S(() => window.__worldScene.pose()); if (Math.abs(ps.y - r) < 1) break; } L('roof', JSON.stringify(ps), r);
await cam([ps.x + 4.5, ps.y + 3.5, ps.z + 4.5], [ps.x, ps.y + 0.5, ps.z]); await sleep(3500); await p.screenshot({ path: O + '2-rooftop-walk.png', timeout: 300000 }); L('shot 2'); await cam(null);
if (process.argv[4] === 'roofonly') { await b.close(); process.exit(0); } await S(() => window.__worldScene.setTimeOfDay('night')); await tp(2.2, 100, 0); await sleep(4000); await cam([-7, 4, 92], [3, 5, 55]); await sleep(6000); await p.screenshot({ path: O + '3-night-street.png', timeout: 300000 }); L('shot 3');
await b.close(); L('DONE');
