import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8193/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
const ids = () => p.evaluate(() => [...document.querySelectorAll('[data-testid^="world-"]')].map((e) => e.getAttribute('data-testid')).filter((t) => /brake|boost|exit|siren/.test(t)).join(','));
const close = async (front = 1) => p.evaluate((f) => { const s = window.__worldScene; const q = s.pose(); const fx = -Math.sin(q.heading), fz = -Math.cos(q.heading); const rx = Math.cos(q.heading), rz = -Math.sin(q.heading);
  s.freeCam([q.x + fx * 3.6 * f - rx * 2.6, q.y + 2.6, q.z + fz * 3.6 * f - rz * 2.6], [q.x, q.y + 0.7, q.z]); }, front);
const shot = async (veh, file, extra) => { await p.evaluate((v) => window.__worldScene.setVehicle(v), veh); await sleep(4000); await p.evaluate(() => window.__worldScene.qaTeleport(2, 60, 0)); await sleep(1500);
  if (extra) await extra(); await p.keyboard.down('KeyA'); await sleep(1800); console.log('steer', JSON.stringify(await p.evaluate(() => window.__worldScene.qaState()))); await close(); await sleep(2500);
  await p.screenshot({ path: '/workspace/world-proof/v4/t945/' + file, timeout: 240000 }); await p.keyboard.up('KeyA'); await p.evaluate(() => window.__worldScene.freeCam(null));
  console.log(veh, JSON.stringify(await p.evaluate(() => window.__worldScene.charDebug())), await ids(), JSON.stringify(await p.evaluate(() => window.__worldScene.qaState()))); };
await shot('golf-cart', '1-golf-cart-seated-front-wheels-steered.png');
await shot('police-car', '2-police-lights-siren.png', async () => { console.log('siren ->', await p.evaluate(() => window.__worldScene.toggleSiren())); });

console.log('police in traffic/parked', JSON.stringify(await p.evaluate(() => window.__worldScene.qaParked().filter((c) => c.model === 'police-car').length)));
await b.close();
