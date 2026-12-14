import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t949/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8193/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(3000);
await p.evaluate(() => window.__worldScene.setVehicle('walk')); await sleep(1500);
// pads: hospital + fire station from the street
for (const [n, x, z, cx, cz] of [['hospital-pad', 60, -89, 60, -50], ['fire-pad', -180, 89, -150, 55]]) { await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x, z, 0), [cx, cz]); await sleep(3000);
  await p.evaluate(([x, z, cx, cz]) => { const s = window.__worldScene; const q = s.pose(); s.freeCam([cx, q.y + 6, cz], [x, q.y + 1, z]); }, [x, z, cx, cz]); await sleep(2000); await p.screenshot({ path: `${O}after-${n}.png`, timeout: 300000 }); L('shot', n); }
// fire truck: take it, lights on, look from the side + behind
const ft = (await p.evaluate(() => window.__worldScene.qaParked())).find((c) => c.model === 'fire-truck'); L('fire truck', JSON.stringify(ft));
await p.evaluate(() => window.__worldScene.freeCam(null)); await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x + 3.5, z, 0), [ft.x, ft.z]); await sleep(2500); await p.evaluate(() => window.__worldScene.interact()); await sleep(10000);
L('state', JSON.stringify(await p.evaluate(() => { const s = window.__worldScene.qaState(); return { mode: s.mode, veh: s.veh }; })));
L('siren', await p.evaluate(() => window.__worldScene.toggleSiren()));
for (const [n, r, up, f] of [['front34', 7, 3, 9], ['rear34', -6, 4, -11], ['side', 10, 2.5, 0]]) { await p.evaluate(([r, up, f]) => { const s = window.__worldScene; const q = s.pose(); const h = q.heading; const fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h); s.freeCam([q.x + rx * r + fx * f, q.y + up, q.z + rz * r + fz * f], [q.x, q.y + 2, q.z]); }, [r, up, f]);
  await sleep(1200); await p.screenshot({ path: `${O}after-firetruck-flashers-${n}.png`, timeout: 300000 }); L('shot', n); }
await b.close();
