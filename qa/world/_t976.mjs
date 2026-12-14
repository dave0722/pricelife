// t976u/t979u/t980u/t981u proof. usage: node _t976.mjs <base> <tag> [only]
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE, TAG, ONLY] = process.argv; const O = `/workspace/world-proof/v4/t976/${TAG}/`; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', e.message)); const S = (f, a) => p.evaluate(f, a); const on = (k) => !ONLY || ONLY.split(',').includes(k);
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY');
await S(() => { window.__worldScene.setQuality('medium'); window.__worldScene.setTimeOfDay('day'); });
const shot = async (n, clip) => { await p.screenshot({ path: `${O}${n}.png`, ...(clip ? { clip } : {}), timeout: 300000 }); L('shot', n); };
const tp = (x, z, h, y) => S(([x, z, h, y]) => window.__worldScene.qaTeleport(x, z, h, y), [x, z, h, y]);
const cam = (a, k) => S(([a, k]) => window.__worldScene.freeCam(a, k), [a, k]);
const interact = () => S(() => document.querySelector('[data-testid="world-interact"]')?.textContent ?? null);
if (on('fail')) { // t981u: dropped below the ground and inside a tower in Elite -> back on a valid surface
  await S(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => window.__worldScene.pose().mode === 'foot', null, { timeout: 60000 }); await sleep(6000); await tp(-60, -1900, 0); await sleep(2500);
  const g = await S(() => window.__deckAt(-60, -1900)); await tp(-60, -1900, 0, g - 6); for (let k = 0; k < 15; k++) { await sleep(1000); if (await S(() => window.__failsafe)) break; } const a = await S(() => [window.__worldScene.pose(), window.__failsafe]);
  await tp(-29.6, -1956, 0, 16); for (let k = 0; k < 20; k++) { await sleep(1000); const q = await S(() => [window.__worldScene.pose(), window.__failsafe]); if (q[1] || Math.hypot(q[0].x + 29.6, q[0].z + 1956) > 3) break; } const c = await S(() => [window.__worldScene.pose(), window.__failsafe]); L('FAILSAFE under', JSON.stringify(a), 'inside', JSON.stringify(c));
  fs.writeFileSync(O + 'failsafe.json', JSON.stringify({ under: a, inside: c }, null, 1)); await sleep(1500); await shot('1-failsafe-elite'); }
if (on('plaza')) { // character feet on the raised estate plaza + fountain / supercar
  await tp(20, -899, Math.PI / 2); await sleep(3000); const ps = await S(() => window.__worldScene.pose()); L('plaza pose', JSON.stringify(ps), 'terrain', await S(() => window.__deckAt(20, -899, -99)));
  await cam([ps.x - 2.2, ps.y + 0.9, ps.z + 2.8], [ps.x, ps.y + 0.5, ps.z]); await sleep(3000); await shot('2-feet-on-plaza');
  await cam([6.2, 50, -905.4], [25.8, 35, -905.4]); await sleep(3500); await shot('3-estate-fountain'); await cam(null); }
if (on('roof')) { // land/walk on a flat tower roof
  const r = await S(() => window.__deckAt(-26, -606, 200)); await tp(-26, -606, 0, r); await sleep(3000); const ps = await S(() => window.__worldScene.pose()); L('roof pose', JSON.stringify(ps), 'deck', r);
  await cam([ps.x + 4, ps.y + 2.6, ps.z + 4], [ps.x, ps.y + 0.6, ps.z]); await sleep(3500); await shot('4-rooftop-walk'); await cam(null); }
if (on('enter')) { // t980u: ENTER only right at the car
  await tp(0, 40, 0); await sleep(1500); await S(() => window.__worldScene.setVehicle('sports')); await sleep(6000); await S(() => { const s = window.__worldScene; if (s.pose().mode === 'foot') s.enterVehicle(); }); await sleep(3000);
  const ps = await S(() => window.__worldScene.pose()); await S(() => window.__worldScene.exitVehicle()); await p.waitForFunction(() => window.__worldScene.pose().mode === 'foot', null, { timeout: 60000 }); await sleep(6000); L('car', JSON.stringify(ps)); const rx = Math.cos(ps.heading), rz = -Math.sin(ps.heading); const res = {};
  for (const d of [2.2, 2.8, 3.5, 5.0]) { await tp(ps.x + rx * d, ps.z + rz * d, 0); await sleep(1200); res[d] = await interact(); } L('ENTER by side distance (m from centre)', JSON.stringify(res)); fs.writeFileSync(O + 'enter.json', JSON.stringify(res)); }
if (on('resume')) { // t982u: reload resumes on foot where you were, with your car where you left it
  const a = await S(() => window.__worldScene.pose()); await sleep(4000); await p.reload(); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(3000);
  const c = await S(() => [window.__worldScene.pose(), window.__resumed]); L('RESUME before', JSON.stringify(a), 'after', JSON.stringify(c)); fs.writeFileSync(O + 'resume.json', JSON.stringify({ before: a, after: c })); await shot('5-resumed'); }
if (on('driver')) { // t979u contact sheet: every road vehicle, seated driver, side view
  await tp(2.2, 60, 0); const ids = await S(() => window.__worldVehicleIds()); fs.writeFileSync(O + 'ids.json', JSON.stringify(ids)); const fits = {};
  for (const id of ids) { try { await S((v) => window.__worldScene.setVehicle(v), id); await sleep(4500); await S(() => { const s = window.__worldScene; if (s.pose().mode === 'foot') s.qaEnter(); }); await sleep(2500);
    await tp(2.2, 60, 0); await sleep(1500); const ps = await S(() => window.__worldScene.pose()); const rx = Math.cos(ps.heading), rz = -Math.sin(ps.heading); const fx = -Math.sin(ps.heading), fz = -Math.cos(ps.heading);
    await cam([ps.x - rx * 5.2 + fx * 0.6, ps.y + 1.6, ps.z - rz * 5.2 + fz * 0.6], [ps.x, ps.y + 0.8, ps.z]); await sleep(3000); fits[id] = await S(() => window.__driverFit); await shot('drv-' + id, { x: 0, y: 270, width: 390, height: 330 }); } catch (e) { L('ERR', id, e.message); } }
  fs.writeFileSync(O + 'fits.json', JSON.stringify(fits, null, 1)); }
await b.close(); L('DONE');
