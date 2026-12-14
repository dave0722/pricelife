import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t948/';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8192/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(4000);
// a parked car whose long axis runs along z, then line up 0.35 m beside its flank (lane side), driving -z past it
const pk = await p.evaluate(() => window.__worldScene.qaParked());
console.log('parked', pk.length);
const tgt = pk.find((c) => c.model === 'family-minivan') || pk[0]; console.log('target', JSON.stringify(tgt));
const res = await p.evaluate(async (t) => { const s = window.__worldScene; const out = [];
  for (const side of [1, -1]) { const x = t.x + side * (1.06 + 0.8 + 0.12); s.qaTeleport(x, t.z + 8, 0); await new Promise((r) => setTimeout(r, 1500)); const q0 = s.pose(); out.push({ side, start: [q0.x.toFixed(2), q0.z.toFixed(2)] }); }
  return out; }, tgt);
console.log(JSON.stringify(res));
// drive along the flank on the side that is still on the road
const side = 1; await p.evaluate((t) => window.__worldScene.qaTeleport(t.x + (1.06 + 0.8 + 0.12), t.z + 8, 0), tgt); await sleep(1500);
await p.keyboard.down('KeyW'); const t0 = Date.now(); let last;
for (let i = 0; i < 12; i++) { await sleep(1000); last = await p.evaluate(() => window.__worldScene.pose()); if (last.z < tgt.z - 6) break; }
await p.screenshot({ path: O + '1-squeezed-past-parked-van.png', timeout: 240000 }); await p.keyboard.up('KeyW');
console.log('after', JSON.stringify(last), 'passed', last.z < tgt.z - 3, 'secs', (Date.now() - t0) / 1000);
await b.close();
