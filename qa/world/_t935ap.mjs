import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const O = '/workspace/world-proof/v4/t935/'; const URL0 = process.env.URL0 ?? 'http://127.0.0.1:8195/';
const L = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const GX = 222, GZ = -1062;
async function open(nw) { L('open', nw);
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  const p = await ctx.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message));
  await p.goto(URL0); await p.waitForFunction(() => typeof window.__goQA === 'function', null, { timeout: 180000 }); await sleep(1000);
  await p.evaluate((nw) => { window.__worldNetWorth = nw; window.__goQA('world'); }, nw); await p.waitForFunction(() => window.__worldScene && window.__worldLoaded, null, { timeout: 700000 }); await sleep(3000);
  await p.evaluate(() => window.__worldScene.setVehicle('kei-van')); await sleep(3000); return p;
}
async function gate(p, tag) {
  await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x, z, Math.PI / 2), [GX + 26, GZ]); await sleep(5000);
  const camGate = () => p.evaluate(([gx, gz]) => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 6, q.y + 7, q.z + 16], [gx, q.y + 1.2, gz]); }, [GX, GZ]);
  await camGate(); await sleep(2500); await p.screenshot({ path: `${O}airport-${tag}-1-gate.png`, timeout: 300000 }); L(tag, 'shot gate');
  await p.evaluate(([x, z]) => { const s = window.__worldScene; s.freeCam(null); s.qaTeleport(x, z, Math.PI / 2); s.qaSpeed(10); }, [GX + 12, GZ]); await p.keyboard.down('KeyW'); let minX = 1e9; for (let i = 0; i < 16; i++) { await sleep(600); const x = (await p.evaluate(() => window.__worldScene.pose())).x; minX = Math.min(minX, x); } await p.keyboard.up('KeyW'); await sleep(500);
  const q = await p.evaluate(() => window.__worldScene.pose()); L(tag, 'furthest west', minX.toFixed(1), `(gate line x=${GX}); now x`, q.x.toFixed(1), q.x < GX - 4 ? 'INSIDE the airport' : 'held at the gate');
  await camGate(); await sleep(1500); await p.screenshot({ path: `${O}airport-${tag}-2-drive-at-gate.png`, timeout: 300000 }); L(tag, 'shot drive');
  await p.evaluate(() => window.__worldScene.freeCam(null)); await p.getByTestId('world-map').click({ force: true }).catch(() => {}); await sleep(2500); await p.screenshot({ path: `${O}airport-${tag}-3-map.png`, timeout: 300000 }); L(tag, 'shot map');
  await p.mouse.click(355, 38); await sleep(1200);
}
async function drive(p) {
  // a $20B player drives in from Downtown: Bay Boulevard north through the Hills gate, right on Summit Road, left on Eastside Avenue, left on Airport Road
  // from the starter garage, $20B, no district claimed yet: claim each gate on arrival (the real UNLOCK button), never past Hills
  await p.evaluate(() => window.__worldScene.qaTeleport(1.7, 100, 0)); await sleep(4000);
  const wps = [[1.7, -935], [236, -941], [238, -1058], [228, -1062], [205, -1062]]; let w = 0; const trail = []; const t0 = Date.now(); const claimed = [];
  const keys = { KeyW: false, KeyA: false, KeyD: false, KeyS: false }; const set = async (k, v) => { if (keys[k] !== v) { keys[k] = v; v ? await p.keyboard.down(k) : await p.keyboard.up(k); } };
  const stopShot = async (name) => { for (const k of Object.keys(keys)) await set(k, false); await p.evaluate(() => window.__worldScene.qaSpeed(0)); await sleep(800); await p.screenshot({ path: `${O}${name}.png`, timeout: 300000 }); L('shot', name); };
  while (w < wps.length && Date.now() - t0 < 1500000) {
    const ub = p.getByTestId('world-unlock'); if (await ub.isVisible().catch(() => false)) { for (const k of Object.keys(keys)) await set(k, false); const txt = (await ub.innerText().catch(() => '')).trim(); const q0 = await p.evaluate(() => window.__worldScene.pose());
      if (claimed.length === 2) await stopShot('drive20b-0-claim-hills-gate'); await ub.click({ force: true }).catch(() => {}); claimed.push(`${txt} @z${q0.z.toFixed(0)}`); L('claimed', txt, 'at z', q0.z.toFixed(0)); await sleep(3500); continue; }
    const q = await p.evaluate(() => window.__worldScene.pose()); trail.push([Math.round(q.x), Math.round(q.z)]); if (trail.length % 100 === 1) L('pos', q.x.toFixed(0), q.z.toFixed(0), 'v', q.speed.toFixed(1), 'wp', w);
    const [tx, tz] = wps[w]; const dx = tx - q.x, dz = tz - q.z; const d = Math.hypot(dx, dz);
    if (d < (w === wps.length - 1 ? 3 : 7)) { L('waypoint', w, 'reached at', q.x.toFixed(0), q.z.toFixed(0)); w++;
      if (w === 1) await stopShot('drive20b-1-through-hills-gate'); if (w === 3) await stopShot('drive20b-2-eastside-at-airport-road'); continue; }
    const want = Math.atan2(-dx, -dz); let e = want - q.heading; e = Math.atan2(Math.sin(e), Math.cos(e));
    await set('KeyA', e > 0.06); await set('KeyD', e < -0.06); const vmax = d < 20 ? 4 : d < 50 ? 8 : 14; await set('KeyW', (Math.abs(e) < 0.9 && q.speed < vmax) || q.speed < 2.5); await set('KeyS', q.speed > vmax + 2);
    await p.evaluate(() => window.__worldScene.advance(0.2)); // fixed physics steps with the held keys (software GL renders ~1 fps)
  }
  for (const k of Object.keys(keys)) await set(k, false); await sleep(1000);
  const q = await p.evaluate(() => window.__worldScene.pose()); L('drive end', q.x.toFixed(1), q.z.toFixed(1), q.x < GX - 4 ? 'INSIDE the airport' : 'NOT inside');
  const bz = [-160, -520, -880, -1255, -1702]; /* suburban, downtown, hills, island ($75B), elite ($1T) */ const crossed = new Set(); for (let i = 1; i < trail.length; i++) for (const z of bz) if ((trail[i - 1][1] - z) * (trail[i][1] - z) < 0) crossed.add(z);
  L('claimed on the way:', JSON.stringify(claimed));
  L('boundaries crossed during the drive:', JSON.stringify([...crossed]), 'min z reached', Math.min(...trail.map((t) => t[1])));
  await p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 20, q.y + 14, q.z + 22], [q.x - 10, q.y, q.z - 6]); }); await sleep(2500); await p.screenshot({ path: `${O}drive20b-3-inside-airport.png`, timeout: 300000 }); L('shot inside');
  await p.evaluate(() => window.__worldScene.freeCam(null)); await sleep(1500); await p.screenshot({ path: `${O}drive20b-4-hud-minimap.png`, timeout: 300000 }); L('shot hud');
}
const which = (process.env.PARTS || 'locked,open,drive').split(',');
if (which.includes('locked')) { const p = await open(19_000_000_000); await gate(p, 'locked'); await p.context().close(); }
if (which.includes('open')) { const p = await open(20_000_000_000); await gate(p, 'open');
  const heli = (await p.evaluate(() => window.__worldScene.qaParked().filter((c) => c.model === 'utility-helicopter')))[0]; L('heli', JSON.stringify(heli));
  if (heli) { await p.evaluate(() => window.__worldScene.setVehicle('walk')); await sleep(2000); await p.evaluate(([x, z]) => window.__worldScene.qaTeleport(x + 3.2, z + 1, 0), [heli.x, heli.z]); await sleep(2500);
    await p.evaluate(() => window.__worldScene.interact()); await sleep(10000); L('state', JSON.stringify(await p.evaluate(() => { const s = window.__worldScene.qaState(); return { mode: s.mode, veh: s.veh }; })));
    await p.keyboard.down('KeyR'); await sleep(8000); await p.keyboard.down('KeyW'); await sleep(6000); await p.keyboard.up('KeyW'); await p.keyboard.up('KeyR');
    await p.evaluate(() => { const s = window.__worldScene; const q = s.pose(); s.freeCam([q.x + 18, q.y + 6, q.z + 18], [q.x, q.y, q.z]); }); await sleep(1500);
    const q = await p.evaluate(() => window.__worldScene.pose()); L('flying: y', q.y.toFixed(0), 'speed', (q.speed * 3.6).toFixed(0), 'km/h'); await p.screenshot({ path: `${O}airport-open-4-flying.png`, timeout: 300000 }); }
  await p.context().close(); }
if (which.includes('drive')) { const p = await open(20_000_000_000); await drive(p); await p.context().close(); }
await b.close();
