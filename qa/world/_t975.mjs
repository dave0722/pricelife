// t975u brake-light alignment: golf cart behind / rear-left / rear-right / side + every road vehicle's rear. usage: node _t975.mjs <base> <tag> [cartOnly]
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE, TAG, CART] = process.argv; const O = `/workspace/world-proof/v4/t975/${TAG}/`; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a);
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY');
await S(() => { window.__worldScene.setQuality('medium'); window.__worldScene.setTimeOfDay('night'); window.__qaBrakeHold = 1; });
const shoot = async (id, views) => { await S((v) => window.__worldScene.setVehicle(v), id); await sleep(5000); await S(() => window.__worldScene.qaTeleport(2.2, 60, 0)); await sleep(3000);
  const ps = await S(() => window.__worldScene.pose()); const fx = -Math.sin(ps.heading), fz = -Math.cos(ps.heading), rx = Math.cos(ps.heading), rz = -Math.sin(ps.heading);
  for (const [n, back, right, up, d] of views) { const cam = [ps.x - fx * back * d + rx * right * d, ps.y + up, ps.z - fz * back * d + rz * right * d];
    await S(([a, k]) => window.__worldScene.freeCam(a, k), [cam, [ps.x, ps.y + 0.7, ps.z]]); await sleep(3500); await p.screenshot({ path: `${O}${id}-${n}.png`, clip: { x: 0, y: 260, width: 390, height: 400 }, timeout: 300000 }); L('shot', id, n); } };
await shoot('golf-cart', [['1-behind', 1, 0, 1.1, 4.2], ['2-rear-left', 0.75, -0.65, 1.2, 4.2], ['3-rear-right', 0.75, 0.65, 1.2, 4.2], ['4-side', 0.05, 1, 1.0, 4.4]]);
if (!CART) { const ids = await S(() => window.__worldVehicleIds?.() ?? null); const list = ids ?? ['kei-van', 'hatchback', 'delivery-van', 'estate-car', 'family-minivan', 'yellow-taxi', 'city-bus', 'pickup-truck', 'dune-buggy', 'classic-coupe', 'rally-car', 'motorhome', 'non-step-city-bus', 'police-car', 'ambulance', 'fire-truck', 'suv', 'muscle', 'egt', 'sports', 'limo', 'gwagon', 'moped', 'sportbike'];
  for (const id of list) { try { await shoot(id, [['rear', 1, 0, 1.4, 6.5]]); } catch (e) { L('ERR', id, e.message); } } }
await b.close(); L('DONE');
