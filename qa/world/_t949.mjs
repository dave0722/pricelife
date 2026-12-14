import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
await p.goto('http://127.0.0.1:8193/'); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 120000 }); await sleep(1000);
await p.evaluate(() => window.__goQA('world')); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(2000);
const S = () => p.evaluate(() => window.__worldScene);
// 1) fire station overview
await p.evaluate(() => window.__worldScene.qaTeleport(-160, 52, 0)); await sleep(2500);
const y = (await p.evaluate(() => window.__worldScene.pose())).y;
await p.evaluate((y) => window.__worldScene.freeCam([-150, y + 13, 46], [-182, y + 3, 82]), y); await sleep(5000);
await p.evaluate((y) => window.__worldScene.freeCam([42, y + 13, -46], [62, y + 4, -84]), y); await sleep(5000);
await p.screenshot({ path: '/workspace/world-proof/v4/t949/2-hospital-ambulances.png', timeout: 240000 }); console.log('hospital shot');
await p.evaluate(() => window.__worldScene.freeCam(null));
const pk = await p.evaluate(() => window.__worldScene.qaParked().filter((c) => /fire|amb|police/.test(c.model)));
console.log('emergency parked', JSON.stringify(pk.slice(0, 12)));
// 2) drive the fire truck with lights + siren
await p.evaluate(() => window.__worldScene.setVehicle('fire-truck')); await sleep(4000); await p.evaluate(() => window.__worldScene.qaTeleport(-150, 56, Math.PI / 2)); await sleep(1500);
console.log('siren', await p.evaluate(() => window.__worldScene.toggleSiren()));
await p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x - 7, q.y + 3.2, q.z + 6], [q.x, q.y + 1.5, q.z]); }); await sleep(3000);
await p.screenshot({ path: '/workspace/world-proof/v4/t949/3-fire-truck-lights-siren.png', timeout: 240000 }); console.log('truck shot', await p.evaluate(() => [...document.querySelectorAll('[data-testid^="world-"]')].map((e) => e.getAttribute('data-testid')).filter((t) => /brake|boost|exit|siren/.test(t)).join(',')));
await p.evaluate(() => window.__worldScene.freeCam(null));
// 3) squeeze past a parked minivan on the lane side
await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(4000);
const tgt = (await p.evaluate(() => window.__worldScene.qaParked())).filter((c) => c.z > -140 && c.z < 220 && !/fire|amb|police/.test(c.model) && Math.abs(Math.abs(c.x - Math.round(c.x / 120) * 120) - 3.35) < 0.3).sort((a, b) => (b.model === 'family-minivan') - (a.model === 'family-minivan'))[0]; console.log('cands');
const ax = await p.evaluate(() => 0); const x0 = tgt.x - Math.sign(tgt.x - Math.round(tgt.x / 120) * 120 || 1) * (1.06 + 0.8 + 0.12); await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x, z + 9, 0), [x0, tgt.z]); await sleep(1500);
const st = await p.evaluate(() => window.__worldScene.pose()); console.log('squeeze start', JSON.stringify(st), 'target', JSON.stringify(tgt));
await p.keyboard.down('KeyW'); let last; const t0 = Date.now();
for (let i = 0; i < 40; i++) { await sleep(1500); last = await p.evaluate(() => window.__worldScene.pose()); if (last.z < tgt.z - 7) break; }
await p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x - 4, q.y + 9, q.z - 9], [q.x + 1, q.y, q.z + 3]); }); await sleep(2500);
await p.screenshot({ path: '/workspace/world-proof/v4/t948/1-squeezed-past-parked-minivan.png', timeout: 240000 }); await p.keyboard.up('KeyW');
console.log('squeeze end', JSON.stringify(last), 'passed', last.z < tgt.z - 3, 'minX gap', (tgt.x - 1.06 - (last.x + 0.8)).toFixed(2), 's', (Date.now() - t0) / 1000);
await b.close();
