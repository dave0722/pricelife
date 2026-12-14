// Speedway QA (t1025u): node qa/world/_speedway1025.mjs <port> <outdir> <step> [quality]
import { chromium } from 'playwright';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [port, out, step = 'view', quality = 'medium', kind = 'desktop'] = process.argv.slice(2);
const vp = kind === 'mobile' ? { width: 390, height: 844 } : kind === 'small' ? { width: 640, height: 400 } : { width: 1100, height: 700 };
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 1, serviceWorkers: 'block', isMobile: kind === 'mobile', hasTouch: kind === 'mobile' });
await ctx.route('**/*', (r) => (/^http:\/\/(127\.0\.0\.1|localhost)/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript(([q]) => { window.__worldQA = true; window.__worldNetWorth = 500000; localStorage.setItem('pricelife.world.v1', JSON.stringify({ unlocked: [], quality: q })); }, [quality]);
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', (e) => errs.push('pageerror: ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text().slice(0, 240)); });
await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' });
await p.waitForFunction(() => typeof window.__openWorld === 'function', null, { timeout: 120000 }); await sleep(1500);
await p.evaluate(() => window.__openWorld()); await p.waitForSelector('[data-testid="world-canvas"]', { timeout: 60000 });
await p.waitForFunction(() => window.__worldLoaded === true, null, { timeout: 240000 }); await sleep(2000);
const shot = async (name) => { await p.screenshot({ path: `${out}/${kind}-${name}.png`, timeout: 180000 }); console.log('shot', name); };
const W = (lx, lz) => [lx + 354, lz];
if (step === 'view') {
  const cams = [
    ['overview', [354 + 60, 190, 40], [354 - 20, 0, 40]], ['pits', [354 - 6, 7, 60], [354 - 28, 2, 10]], ['grandstand', [354 - 20, 6, 8], [354 - 46, 3, -12]],
    ['kiosk', [354 - 46, 8, 100], [354 - 46, 2, 70]], ['gate', [354 - 60, 5, 62], [354 - 22, 4, 60]], ['start', [354 - 4, 6, 34], [354 - 4, 4, -2]], ['hairpin', [354 - 20, 60, -60], [354 - 60, 0, -100]],
  ];
  if (process.env.SITE === 'parcel') { const X = -638, Z = 959, Y = 6.5; cams.length = 0; cams.push(['pc-overview', [X + 60, 190, Z + 170], [X - 10, 0, Z - 10]], ['pc-start', [X + 62, Y + 6, Z + 24], [X - 20, Y + 2, Z + 16]], ['pc-kiosk', [X - 27, Y + 9, Z + 96], [X - 50, Y + 2, Z + 58]], ['pc-tip', [X + 36, Y + 40, Z - 20], [X - 6, Y, Z - 78]], ['pc-pits', [X - 10, Y + 9, Z + 10], [X - 60, Y + 2, Z - 8]], ['pc-gate', [X - 27, Y + 5, Z + 104], [X - 27, Y + 4, Z + 70]], ['pc-grid', [X + 56, Y + 4, Z + 18], [X + 10, Y + 1, Z + 18]], ['pc-edge', [X - 200, Y + 30, Z - 120], [X - 60, Y, Z - 20]]); }
  const only = process.argv[7]; for (const [n, pos, look] of cams) { if (only && only !== n) continue; await p.evaluate(([a, c]) => window.__worldScene.freeCam(a, c), [pos, look]); await sleep(1800); const st = await p.evaluate(() => { const x = window.__worldScene.stats(); return { fps: x.fps, ms: x.frameMsAvg, calls: x.calls, tris: x.tris }; }); console.log(n, JSON.stringify(st)); await shot('v-' + n); }
}

// ---------------------------------------------------------------- pilot (real scene input, like a thumb on the stick)
await p.evaluate(() => {
  const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const veh = () => window.__worldScene;
  window.__goTo = (wps, vmax = 8, tol = 3, finalStop = true, maxMs = 90000) => new Promise((res) => { let i = 0; const s = veh(); const t0 = performance.now(); const tick = () => {
    const q = s.pose(); window.__goDbg = { i, x: +q.x.toFixed(1), z: +q.z.toFixed(1), v: +q.speed.toFixed(1) };
    if (performance.now() - t0 > maxMs) { s.input.throttle = 0; s.input.steer = 0; s.input.brake = false; return res({ stuck: true, i, ...q }); } const w = wps[i]; const dx = w[0] - q.x, dz = w[1] - q.z; const d = Math.hypot(dx, dz); const last = i === wps.length - 1;
    if (d < tol) { if (!last) { i++; } else if (!finalStop || Math.abs(q.speed) < 1.2) { s.input.throttle = 0; s.input.steer = 0; s.input.brake = false; return res({ ...q }); } }
    const err = wrap(Math.atan2(-dx, -dz) - q.heading); s.input.steer = Math.max(-1, Math.min(1, err * 2.2));
    const vt = last && finalStop ? Math.min(vmax, d * 0.55) : vmax * (Math.abs(err) > 0.9 ? 0.4 : 1); s.input.throttle = q.speed < vt ? 1 : 0; s.input.brake = q.speed > vt + 1.5; requestAnimationFrame(tick); }; tick(); });
  window.__lap = (stopFn) => new Promise((res) => { const s = veh(); const R = window.__worldRace; const tick = () => { const r = R(); const q = s.pose(); if (!r.sim || r.sim.phase === 'finished' || stopFn()) { s.input.throttle = 0; s.input.steer = 0; s.input.brake = false; return res(true); }
    const T = r.T; const pl = r.sim.player; const n = T.n; let bi = pl.hint; const look = 9 + 0.32 * Math.abs(q.speed); const li = (bi + Math.round(look / T.ds)) % n; const tp = T.pts[li];
    const err = wrap(Math.atan2(-(tp.x - q.x), -(tp.z - q.z)) - q.heading); s.input.steer = Math.max(-1, Math.min(1, err * 2.0));
    let k = 0; for (let j = 0; j < 40; j += 2) k = Math.max(k, Math.abs(T.pts[(bi + j) % n].k)); const vt = Math.min(24, Math.sqrt(30 / Math.max(k, 1e-3)));
    s.input.throttle = q.speed < vt ? 1 : 0; s.input.brake = q.speed > vt + 2; requestAnimationFrame(tick); }; tick(); });
});
const st = () => p.evaluate(() => { const r = window.__worldRace?.(); return r ? { stage: r.ui?.stage ?? null, ui: r.ui ? { place: r.ui.place, lap: r.ui.lap, t: +r.ui.seconds.toFixed(1), staged: r.ui.staged, hint: r.ui.stagedHint, lights: r.ui.lights, res: r.ui.result ? { place: r.ui.result.place, reward: r.ui.result.reward, paid: r.ui.result.paid, total: r.ui.result.total } : null } : null, phase: r.sim?.phase ?? null } : null; });
const stats = () => p.evaluate(() => { const x = window.__worldScene.stats(); return { fps: +x.fps.toFixed(1), ms: +x.frameMsAvg.toFixed(1), p95: +x.p95.toFixed(1), calls: x.calls, tris: x.tris }; });
const click = async (id) => { await p.evaluate((i) => document.querySelector(`[data-testid="${i}"]`)?.click(), id); await sleep(500); };
const has = (id) => p.evaluate((i) => !!document.querySelector(`[data-testid="${i}"]`), id);
const text = (id) => p.evaluate((i) => document.querySelector(`[data-testid="${i}"]`)?.innerText ?? null, id);
const ledger = () => p.evaluate(() => JSON.parse(localStorage.getItem('pricelife.world.economy.v1') ?? localStorage.getItem('pl.world.ledger.v1') ?? 'null'));
const toKiosk = async () => {
  await p.evaluate(() => { const s = window.__worldScene; s.setVehicle('hatchback'); }); await sleep(2500); await p.evaluate(() => window.__worldScene.qaEnter()); await sleep(800);
  await p.evaluate(() => window.__worldScene.qaTeleport(280, 60, -Math.PI / 2)); await sleep(1500);
  console.log('toKiosk', JSON.stringify(await p.evaluate(() => window.__goTo([[300, 60], [308, 63.8]], 9, 2.5, true, 600000)))); console.log('stats', JSON.stringify(await stats())); await sleep(500);
};
if (step === 'exitdrive') { // register, exit, then drive away: cleanup + normal driving
  await toKiosk(); await p.evaluate(() => window.__worldScene.interact()); await sleep(1500); await click('race-register'); await sleep(2000); console.log('registered', JSON.stringify(await st()));
  await click('race-exit'); await sleep(1500); console.log('exited', JSON.stringify(await st()));
  const q0 = await p.evaluate(() => window.__worldScene.pose()); await p.evaluate(() => { const s = window.__worldScene; s.input.brake = false; s.input.throttle = 1; s.input.steer = 0.15; }); await sleep(20000);
  const q1 = await p.evaluate(() => window.__worldScene.pose()); await p.evaluate(() => { window.__worldScene.input.throttle = 0; }); console.log('drove', Math.hypot(q1.x - q0.x, q1.z - q0.z).toFixed(1), 'm, speed', q1.speed.toFixed(1), 'mode', q1.mode); await shot('x1-drive-after-exit');
}
if (step === 'flow' || step === 'race') {
  const [fmt = 'sprint', diff = 'normal'] = (process.argv[7] || '').split(':');
  await toKiosk(); console.log('pose', JSON.stringify(await p.evaluate(() => ({ ...window.__worldScene.pose(), veh: window.__worldScene.vehicleId() }))));
  console.log('interact', JSON.stringify(await p.evaluate(() => window.__worldScene.qaInteract())));
  await p.evaluate(() => window.__worldScene.interact()); await sleep(1500); console.log('kiosk open', await has('race-kiosk')); await shot('f1-kiosk');
  await click('race-format-' + fmt); await click('race-diff-' + diff); await shot('f2-kiosk-' + fmt);
  console.log('req', await text('race-req')); await click('race-register'); await sleep(1500); console.log('after register', JSON.stringify(await st())); await shot('f3-to-grid');
  // drive to the grid: gate, pit entry, pit lane, apron, slot
  const slotXZ = await p.evaluate(() => { const r = window.__worldRace(); const g = r.T.grid[r.sim.player.slot]; return [g.x, g.z, g.h]; });
  console.log('slot', JSON.stringify(slotXZ));
  const gp = p.evaluate(([sx, sz]) => window.__goTo([[326, 60], [332, 60], [337, 57], [340, 48], [sx, sz + 9], [sx, sz]], 8, 2.5, true, 400000), slotXZ);
  let done = null; gp.then((r) => { done = r; }); while (!done) { await sleep(5000); console.log('go', JSON.stringify(await p.evaluate(() => window.__goDbg)), JSON.stringify((await st())?.ui)); }
  console.log('goTo', JSON.stringify(done));
  await sleep(500); console.log('at slot', JSON.stringify(await st())); await shot('f4-grid');
  for (let i = 0; i < 40 && (await st())?.stage !== 'countdown'; i++) await sleep(500);
  console.log('countdown?', JSON.stringify(await st())); await sleep(2200); await shot('f5-lights');
  for (let i = 0; i < 40 && (await st())?.stage !== 'racing'; i++) await sleep(400);
  console.log('racing?', JSON.stringify(await st())); await sleep(600); await shot('f6-go');
  const fps0 = await stats(); console.log('stats start', JSON.stringify(fps0));
  const ov = () => p.evaluate(() => { const o = window.__worldScene.overlay; let meshes = 0, inst = 0; o?.traverse((c) => { if (c.isInstancedMesh) inst++; else if (c.isMesh || c.isSprite) meshes++; }); return { children: o?.children.length ?? -1, meshes, inst }; });
  console.log('overlay', JSON.stringify(await ov()));
  await p.evaluate(() => { window.__worldScene.overlay.visible = false; }); await sleep(2500); console.log('stats overlay hidden', JSON.stringify(await stats())); await p.evaluate(() => { window.__worldScene.overlay.visible = true; }); await sleep(2500); console.log('stats overlay shown', JSON.stringify(await stats()));
  p.evaluate(() => window.__lap(() => false)); // drive the race
  let shots = 0; const t0 = Date.now();
  while (Date.now() - t0 < (fmt === 'sprint' ? 400000 : 900000)) { await sleep(2500); const s2 = await st(); if (s2?.stage === 'results') break; if (shots < 3 && s2?.ui?.t > 8 * (shots + 1)) { await shot('f7-racing-' + shots); shots++; console.log('mid', JSON.stringify(s2), JSON.stringify(await stats())); } }
  console.log('end', JSON.stringify(await st())); await sleep(3000); await shot('f8-results'); console.log('results text', (await text('race-results'))?.replace(/\n/g, ' | '));
  console.log('ledger', JSON.stringify(await ledger()));
  if (process.env.POST) {
    const before = await ov(); console.log('overlay at results', JSON.stringify(before));
    await click('race-again'); await sleep(2500); console.log('race again ->', JSON.stringify(await st()), JSON.stringify(await p.evaluate(() => window.__worldScene.pose())));
    await click('race-restart'); await sleep(2500); console.log('restart ->', JSON.stringify(await st()));
    await click('race-exit'); await sleep(2500); console.log('exit ->', JSON.stringify(await st()), 'sim', await p.evaluate(() => !!window.__worldRace().sim));
    console.log('overlay after exit', JSON.stringify(await ov()), 'dyn colliders near', await p.evaluate(() => { const q = window.__worldScene.pose(); return (window.__worldScene.collidersNear?.(q.x, q.z, 60) ?? []).filter((c) => c.id === 'grid' || c.id === 'racer' || String(c.id).startsWith('ai')).length; }));
    const p0 = await p.evaluate(() => window.__worldScene.pose()); await p.evaluate(() => { const s = window.__worldScene; s.input.brake = false; s.input.throttle = 1; s.input.steer = 0; }); await sleep(20000); await p.evaluate(() => { const s = window.__worldScene; s.input.throttle = 0; s.input.brake = true; }); await sleep(3000); await p.evaluate(() => { window.__worldScene.input.brake = false; });
    const p1 = await p.evaluate(() => window.__worldScene.pose()); console.log('free drive after exit: moved', Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1), 'm, mode', p1.mode); await shot('f9-after-exit');
    console.log('ledger after post', JSON.stringify((await ledger())?.tx?.length));
    if (kind === 'mobile') { // real touch on the on-screen stick (CDP touch events), like a thumb
      const r = await p.evaluate(() => { const e = document.querySelector('[data-testid="world-joystick"]'); const b = e?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + b.height / 2, h: b.height } : null; }); console.log('stick', JSON.stringify(r));
      if (r) { const cdp = await ctx.newCDPSession(p); const q0 = await p.evaluate(() => window.__worldScene.pose()); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] });
        for (let k = 1; k <= 6; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: r.x, y: r.y - (r.h * 0.4 * k) / 6 }] }); await sleep(60); }
        await sleep(300); await p.evaluate(() => { window.__worldScene.input.brake = false; }); const mid = await p.evaluate(() => ({ t: window.__worldScene.input.throttle, st: window.__worldScene.input.steer })); await sleep(15000);
        const q1 = await p.evaluate(() => window.__worldScene.pose()); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(800);
        console.log('touch stick: input', JSON.stringify(mid), 'moved', Math.hypot(q1.x - q0.x, q1.z - q0.z).toFixed(1), 'm, speed', q1.speed.toFixed(1), 'released throttle', await p.evaluate(() => window.__worldScene.input.throttle)); await shot('f10-touch'); } }
  } console.log('save', JSON.stringify(await p.evaluate(() => { const r = window.__worldRace(); return { stats: r.save.stats, best: r.save.best, champ: r.save.champ }; })));
}
console.log('errors', JSON.stringify(errs.slice(0, 8))); await b.close();
