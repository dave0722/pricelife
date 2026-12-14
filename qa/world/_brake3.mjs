import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t954/'; const TAG = process.env.TAG; const URL0 = process.env.URL0;
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(4000);
const behind = () => p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 2.5, q.y + 3.2, q.z + 9], [q.x, q.y + 0.9, q.z]); });
const sp = async () => Math.round(Math.abs((await p.evaluate(() => window.__worldScene.pose())).speed) * 3.6);
const go = (z) => p.evaluate((z) => { const s = window.__worldScene; s.qaTeleport(-238.6, z, 0); s.qaSpeed?.(10.3); }, z);
// coasting at 37 km/h
await go(60); await sleep(300); await go(60); await behind(); console.log(TAG, 'coast kmh', await sp()); await p.screenshot({ path: `${O}${TAG}-1-coast37.png`, timeout: 240000 });
// braking from 37 km/h
await go(60); await p.keyboard.down('KeyS'); await sleep(350); await behind(); console.log(TAG, 'brake kmh', await sp()); await p.screenshot({ path: `${O}${TAG}-2-brake.png`, timeout: 240000 }); await p.keyboard.up('KeyS');
// accelerating at speed
await go(60); await p.keyboard.down('KeyW'); await sleep(400); await go(60); await sleep(200); await behind(); console.log(TAG, 'accel kmh', await sp()); await p.screenshot({ path: `${O}${TAG}-3-accel.png`, timeout: 240000 }); await p.keyboard.up('KeyW');
// idle stopped
await p.evaluate(() => window.__worldScene.qaTeleport(-238.6, 60, 0)); await sleep(800); await behind(); console.log(TAG, 'idle kmh', await sp()); await p.screenshot({ path: `${O}${TAG}-4-idle.png`, timeout: 240000 });
await b.close();
