// driver-fit proof: for each car a low side shot from outside (is any head/hair above the roofline?) + the measured gap. usage: node _fit986.mjs <base> <tag> id1,id2,...
import { chromium } from 'playwright'; import fs from 'fs';
const [, , BASE, TAG, IDS] = process.argv; const O = `/workspace/world-proof/v4/fit986/${TAG}/`; fs.mkdirSync(O, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' }); const p = await ctx.newPage();
p.on('pageerror', (e) => L('PAGEERR', (e.stack||e.message).slice(0,500))); const S = (f, a) => p.evaluate(f, a);
await p.goto(BASE + '/?unlockAll=1'); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 1500000 }); await sleep(2000); L('READY');
await S(() => { window.__worldScene.setQuality('medium'); window.__worldScene.setTimeOfDay('day'); });
const res = {};
for (const id of IDS.split(',')) { try {
  await S((v) => { window.__driverFit = null; window.__worldScene.setVehicle(v); }, id); await sleep(5000); await S(() => { const s = window.__worldScene; if (s.pose().mode === 'foot') s.qaEnter(); });
  await S(() => window.__worldScene.qaTeleport(2.2, 60, 0)); await p.waitForFunction(() => window.__driverFit && (window.__driverFit.open || window.__driverFit.gap >= 0.085 || window.__driverFit.iter > 30), null, { timeout: 180000 }).catch(() => {}); await sleep(6000);
  const ps = await S(() => window.__worldScene.pose()); const rx = Math.cos(ps.heading), rz = -Math.sin(ps.heading), fx = -Math.sin(ps.heading), fz = -Math.cos(ps.heading); const fit = await S(() => window.__driverFit); res[id] = fit;
  await S(([a, k]) => window.__worldScene.freeCam(a, k), [[ps.x - rx * 3.4 + fx * 0.3, ps.y + 0.75, ps.z - rz * 3.4 + fz * 0.3], [ps.x, ps.y + 0.85, ps.z]]); await sleep(3500);
  await p.screenshot({ path: `${O}${id}.png`, clip: { x: 0, y: 280, width: 390, height: 300 }, timeout: 300000 }); L('shot', id, JSON.stringify(fit)); } catch (e) { L('ERR', id, e.message); } }
fs.writeFileSync(O + 'fits.json', JSON.stringify(res, null, 1)); await b.close(); L('DONE');
