import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t955/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8197/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
await p.evaluate(() => { window.__worldNetWorth = 2e9; window.__goQA('world'); }); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(3000);
await p.evaluate(() => { const s = window.__worldScene; s.setQuality('high'); s.setTimeOfDay('day'); s.setVehicle('walk'); }); await sleep(2500);
await p.evaluate(() => window.__worldScene.qaTeleport(9, 54, Math.PI / 2)); for (let i = 0; i < 90; i++) { const n = await p.evaluate(() => window.__worldScene.qaTraffic().length); if (n >= 12) break; await sleep(2000); }
const near = () => p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); return s.qaTraffic().map((c) => ({ ...c, d: Math.hypot(c.x - q.x, c.z - q.z) })).sort((a, b) => a.d - b.d); });
// stand where the traffic is (on the kerb of the busiest nearby street) so several cars are inside the 80 m driver LOD
let best = null; for (let k = 0; k < 10; k++) { const cs = await near(); const c = cs.find((q) => q.model !== 'city-bus' && q.speed > 2); if (c) { const rx = Math.cos(c.heading), rz = -Math.sin(c.heading); await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x, z, 0), [c.x + rx * 6.5, c.z + rz * 6.5]); await sleep(6000); best = c; break; } await sleep(3000); }
let shown = 0; for (let k = 0; k < 20; k++) { shown = (await p.evaluate(() => window.__worldScene.stats().drivers?.shown)) ?? 0; if (shown >= 3) break; await sleep(3000); }
await p.evaluate(() => window.__worldScene.qaFreeze(true));
const cs = await near(); const vis = cs.filter((c) => c.d < 80); L('cars in LOD', vis.length, 'drivers shown', shown, JSON.stringify(vis.map((c) => [c.model, Math.round(c.d)])));
const pose = await p.evaluate(() => window.__worldScene.pose()); const c0 = vis[0];
await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [[pose.x + 3, pose.y + 9, pose.z + 3], [c0.x, c0.y, c0.z]]); await sleep(3000);
const calls = async () => { const a = []; for (let i = 0; i < 4; i++) { await sleep(700); a.push(await p.evaluate(() => window.__worldScene.stats().calls)); } return a; };
await p.evaluate(() => window.__worldScene.qaDrivers(false)); await sleep(2000); const off = await calls(); await p.screenshot({ path: `${O}drawcalls-before-drivers-off.png`, timeout: 300000 });
await p.evaluate(() => window.__worldScene.qaDrivers(true)); await sleep(2000); const on = await calls(); await p.screenshot({ path: `${O}drawcalls-after-drivers-on.png`, timeout: 300000 });
L('SAME frozen street, drivers shown', shown, '- draw calls OFF', JSON.stringify(off), 'ON', JSON.stringify(on), 'stats', JSON.stringify(await p.evaluate(() => window.__worldScene.stats().drivers)));
let n = 0; for (const c of vis.filter((q) => q.model !== 'city-bus').slice(0, 3)) { const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
  await p.evaluate(([a, l]) => window.__worldScene.freeCam(a, l), [[c.x + fx * 4.6 - rx * 0.9, c.y + 1.55, c.z + fz * 4.6 - rz * 0.9], [c.x - rx * 0.35, c.y + 1.05, c.z - rz * 0.35]]); await sleep(3500);
  await p.screenshot({ path: `${O}driver-windshield-${++n}-${c.model}.png`, timeout: 300000 }); L('shot windshield', c.model, Math.round(c.d), 'm'); }
await b.close();
