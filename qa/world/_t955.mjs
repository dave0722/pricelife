import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t955/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8196/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function open(noDrivers) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
  await p.evaluate((nd) => { window.__worldNoDrivers = nd; window.__worldNetWorth = 2e9; window.__goQA('world'); }, noDrivers); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(3000);
  await p.evaluate(() => { window.__worldScene.setQuality('high'); window.__worldScene.setTimeOfDay('day'); }); return p;
}
// identical frozen scene for both: walk to Market Street, let traffic build up 40 s, freeze it, same fixed camera, sample draw calls
async function measure(p, tag) {
  await p.evaluate(() => { const s = window.__worldScene; s.setVehicle('walk'); }); await sleep(2500); await p.evaluate(() => window.__worldScene.qaTeleport(9, 54, Math.PI / 2)); await sleep(5000);
  for (let i = 0; i < 90; i++) { const n = await p.evaluate(() => window.__worldScene.qaTraffic().length); if (n >= 10) break; await sleep(2000); } await sleep(15000);
  await p.evaluate(() => { const s = window.__worldScene; s.qaFreeze(true); s.freeCam([30, 14, 70], [-20, 1, 48]); }); await sleep(4000);
  const xs = []; for (let i = 0; i < 6; i++) { await sleep(700); xs.push(await p.evaluate(() => { const s = window.__worldScene.stats(); return { calls: s.calls, tris: s.tris, drivers: s.drivers }; })); }
  const tr = await p.evaluate(() => window.__worldScene.qaTraffic().length);
  if (tag.startsWith('after')) { await p.evaluate(() => window.__worldScene.qaDrivers(false)); await sleep(2500); const off = []; for (let i = 0; i < 4; i++) { await sleep(600); off.push(await p.evaluate(() => window.__worldScene.stats().calls)); }
    await p.evaluate(() => window.__worldScene.qaDrivers(true)); await sleep(2500); const on = []; for (let i = 0; i < 4; i++) { await sleep(600); on.push(await p.evaluate(() => window.__worldScene.stats().calls)); }
    L('SAME frozen scene: draw calls drivers OFF', JSON.stringify(off), 'ON', JSON.stringify(on)); }
  L(tag, 'traffic cars', tr, 'samples', JSON.stringify(xs.map((x) => x.calls)), 'tris', xs[xs.length - 1].tris, 'drivers', JSON.stringify(xs[xs.length - 1].drivers));
  await p.screenshot({ path: `${O}${tag}-street-view.png`, timeout: 300000 }); await p.evaluate(() => window.__worldScene.qaFreeze(false));
}
if (!process.env.SKIP_BEFORE) { const p = await open(true); await measure(p, 'before-no-drivers'); await p.context().close(); }
const p = await open(false); if (!process.env.SKIP_MEASURE) await measure(p, 'after-drivers'); else { await p.evaluate(() => window.__worldScene.setVehicle('walk')); await sleep(2500); await p.evaluate(() => window.__worldScene.qaTeleport(9, 54, Math.PI / 2)); for (let i = 0; i < 90; i++) { if ((await p.evaluate(() => window.__worldScene.qaTraffic().length)) >= 10) break; await sleep(2000); } }
// close-up through the windshield of the nearest car (frozen)
const near = async () => p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); return s.qaTraffic().map((c) => ({ ...c, d: Math.hypot(c.x - q.x, c.z - q.z) })).sort((a, b) => a.d - b.d); });
await p.evaluate(() => window.__worldScene.qaFreeze(true)); let cs = await near(); L('nearest cars', JSON.stringify(cs.slice(0, 3).map((c) => [c.model, c.d.toFixed(0)])));
if (!process.env.SKIP_WS) for (const [k, c] of cs.filter((c) => c.model !== 'city-bus').slice(0, 2).entries()) { const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
  await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [[c.x + fx * 4.6 - rx * 0.9, c.y + 1.55, c.z + fz * 4.6 - rz * 0.9], [c.x - rx * 0.35, c.y + 1.05, c.z - rz * 0.35]]); await sleep(3500);
  await p.screenshot({ path: `${O}driver-${k + 1}-windshield-${c.model}.png`, timeout: 300000 }); L('shot windshield', c.model); }
// carjack: walk up to a car, it stops, ENTER; the driver hops out and becomes a pedestrian
await p.evaluate(() => window.__worldScene.qaFreeze(false)); await p.evaluate(() => window.__worldScene.freeCam(null));
let done = false;
for (let tries = 0; tries < 8 && !done; tries++) {
  cs = (await near()).filter((c) => c.model !== 'city-bus'); const c = cs[0]; if (!c) { await sleep(5000); continue; }
  const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
  // stand in the lane a little ahead of it, on the driver's side: it brakes for a pedestrian
  await p.evaluate(([x, z, h]) => window.__worldScene.qaTeleport(x, z, h), [c.x + fx * 9 - rx * 1.6, c.z + fz * 9 - rz * 1.6, c.heading + Math.PI]); await sleep(5000);
  const c2 = (await near()).find((q) => q.i === c.i); if (!c2) continue; L('car', c2.model, 'speed', c2.speed.toFixed(2), 'd', c2.d.toFixed(1));
  if (c2.speed > 0.6) { await sleep(3000); }
  const c3 = (await near()).find((q) => q.i === c.i); if (!c3 || c3.speed > 0.6) continue;
  const hx = -Math.sin(c3.heading), hz = -Math.cos(c3.heading), lx = -Math.cos(c3.heading), lz = Math.sin(c3.heading);
  await p.evaluate(([x, z, h]) => window.__worldScene.qaTeleport(x, z, h), [c3.x + lx * 2.0 + hx * 0.4, c3.z + lz * 2.0 + hz * 0.4, c3.heading - Math.PI / 2]); await sleep(1500);
  const cam = [c3.x + lx * 6 + hx * 7, c3.y + 3.4, c3.z + lz * 6 + hz * 7], look = [c3.x + lx * 0.6 - hx * 0.5, c3.y + 1, c3.z + lz * 0.6 - hz * 0.5];
  await p.evaluate(() => window.__worldScene.qaFreeze(true)); await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [cam, look]); await sleep(2500);
  await p.screenshot({ path: `${O}hopout-0-before-seated.png`, timeout: 300000 }); L('shot seated');
  await p.evaluate(() => { window.__worldScene.qaFreeze(false); window.__worldScene.interact(); }); await sleep(250);
  const e0 = await p.evaluate(() => window.__worldScene.qaExit()); L('exit actor', JSON.stringify(e0)); if (!e0) { L('no exit actor; state', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState().mode))); continue; }
  // advance the (slow software-GL) sim until the hop-out reaches the wanted phase + time, freeze, shoot
  const snap = async (name, want, minMs) => { await p.evaluate(() => window.__worldScene.qaFreeze(false)); const t1 = Date.now(); for (let i = 0; i < 200; i++) { const e = await p.evaluate(() => window.__worldScene.qaExit()); if (!e || (e.phase === want && Date.now() - t1 >= minMs)) break; await sleep(60); }
    await p.evaluate(() => window.__worldScene.qaFreeze(true)); L(name, JSON.stringify(await p.evaluate(() => window.__worldScene.qaExit()))); await sleep(600); await p.screenshot({ path: `${O}${name}.png`, timeout: 300000 }); L('shot', name); };
  await snap('hopout-1-seated', 'seated', 0); await snap('hopout-2-stepping-out', 'out', 300); await snap('hopout-3-walking-round-the-car', 'walk', 1500);
  await p.evaluate(() => window.__worldScene.qaFreeze(false)); for (let i = 0; i < 600; i++) { await sleep(400); if (!(await p.evaluate(() => window.__worldScene.qaExit()))) break; }
  L('handed off to pedestrians; exit actor now', JSON.stringify(await p.evaluate(() => window.__worldScene.qaExit())), 'mode', JSON.stringify(await p.evaluate(() => { const s = window.__worldScene.qaState(); return { mode: s.mode, veh: s.veh }; })));
  // look along the kerb on the car's own (right) side, behind it, where the walker carries on
  { const rx = Math.cos(c3.heading), rz = -Math.sin(c3.heading); const bx = -hx, bz = -hz; await sleep(1500);
    await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [[c3.x + rx * 9 + bx * 2, c3.y + 7, c3.z + rz * 9 + bz * 2], [c3.x + rx * 4.5 + bx * 12, c3.y + 0.5, c3.z + rz * 4.5 + bz * 12]]); }
  await sleep(2500); await p.evaluate(() => window.__worldScene.qaFreeze(true)); await p.screenshot({ path: `${O}hopout-4-walking-on-sidewalk.png`, timeout: 300000 }); L('shot sidewalk'); done = true;
}
L('done', done); await b.close();
