import { chromium } from 'playwright';
// t1086u flight tests at an Android size (412x915, touch): real CDP finger drags, the synthetic-touch hook, multitouch,
// structures (over / under / around / through), hits only on a real intersection, pickups never inside structures
const PORT = process.env.PORT || 8178; const DIR = '/workspace/rr-runner/shots/flight/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a);
const cdp = await ctx.newCDPSession(p);
const touch = async (type, pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q) => ({ x: q.x, y: q.y, id: q.id ?? 0, radiusX: 4, radiusY: 4, force: 1 })) }); await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(0))))); }; /* Chrome delivers touchmove aligned to animation frames (coalesced): wait two frames so it has landed before the next fixed-clock step */
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
const run = (secs, dt = 1 / 30) => ev(([secs, dt]) => { const S = window.__rrRunner(); const n = Math.round(secs / dt); for (let i = 0; i < n; i++) S.qa.step(1, dt); return S.R.hits; }, [secs, dt]);
const st = () => ev(() => { const S = window.__rrRunner(); return { tx: +S.airTX.toFixed(2), ty: +S.airTY.toFixed(2), x: +S.x.toFixed(2), y: +S.yA.toFixed(2), hits: S.R.hits, paused: !!S.paused }; });
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.qa.setRide('heli'); });
await p.waitForTimeout(5000);
const calm = () => ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.rideLeft = 1e9; S.R.lives = 3; S.invuln = 0; S.R.powers = {}; S.items.forEach((l) => { if (l.alive && l.kind !== 'coin') { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const level = (x = 0, y = 0) => ev(([x, y]) => { const S = window.__rrRunner(); S.airTX = S.x = x; S.airTY = S.yA = y; S.joy = null; }, [x, y]);
await calm(); await level(); await run(1);
const out = { cases: [] }; const ok = (name, pass, info) => { out.cases.push({ name, pass: !!pass, info }); console.error((pass ? 'PASS ' : 'FAIL ') + name + ' ' + JSON.stringify(info)); };
// ---- 1. real finger drags (CDP touch events through the browser's touch pipeline)
const drag = async (x0, y0, dx, dy, n = 10, hold = true) => { await touch('touchStart', [{ x: x0, y: y0 }]); for (let i = 1; i <= n; i++) { await touch('touchMove', [{ x: x0 + (dx * i) / n, y: y0 + (dy * i) / n }]); await run(0.05); } if (!hold) { await touch('touchEnd', []); } };
let a = await st(); await drag(206, 600, -110, 0, 10, false); let c = await st(); ok('drag left steers left', c.tx < a.tx - 3 && Math.abs(c.ty - a.ty) < 0.5, { a, c });
await level(); a = await st(); await drag(206, 600, 110, 0, 10, false); c = await st(); ok('drag right steers right', c.tx > a.tx + 3 && Math.abs(c.ty - a.ty) < 0.5, { a, c });
await level(); a = await st(); await drag(206, 650, 0, -140, 10, false); c = await st(); ok('drag up climbs', c.ty > a.ty + 5 && Math.abs(c.tx - a.tx) < 0.5, { a, c });
await level(0, 10); a = await st(); await drag(206, 500, 0, 140, 10, false); c = await st(); ok('drag down descends', c.ty < a.ty - 5, { a, c });
await level(); a = await st(); await drag(206, 650, 90, -120, 10, false); c = await st(); ok('diagonal drag: steer + climb together', c.tx > a.tx + 2 && c.ty > a.ty + 4, { a, c });
await level(); a = await st(); await drag(206, 600, 7, -6, 3, false); c = await st(); ok('deadzone: a 9 px accidental touch does nothing', c.tx === a.tx && c.ty === a.ty, { a, c });
// stabilisation: after release the heli glides to the held target with no snap, then holds
await level(); await drag(206, 650, 0, -160, 8, false); const tr = await ev(() => { const S = window.__rrRunner(); const ys = []; for (let i = 0; i < 90; i++) { S.qa.step(1, 1 / 30); ys.push(S.yA); } const d = ys.slice(1).map((y, i) => y - ys[i]); return { ty: S.airTY, y0: ys[0], y30: ys[30], y89: ys[89], maxStep: Math.max(...d.map(Math.abs)), mono: d.every((v) => v >= -1e-6) }; });
ok('release: smooth glide to the target, no snap, then holds', tr.maxStep < 1.2 && tr.mono && Math.abs(tr.y89 - tr.ty) < 0.1, tr);
// bank / pitch follow the input
await level(); await ev(() => { const S = window.__rrRunner(); S.input.airAim(8, 12); }); await run(0.15); const pose = await ev(() => { const v = window.__roadDebug?.scene?.(); const S = window.__rrRunner(); return { x: S.x, y: S.yA }; });
// ---- 2. multitouch: finger A keeps flying while finger B taps pause
await level(); await calm(); const pb = await p.locator('[data-testid="rr-run-pause"]').boundingBox();
await touch('touchStart', [{ id: 1, x: 206, y: 650 }]); for (let i = 1; i <= 5; i++) { await touch('touchMove', [{ id: 1, x: 206 + i * 12, y: 650 }]); await run(0.05); }
const mA = await st(); await touch('touchStart', [{ id: 1, x: 266, y: 650 }, { id: 2, x: pb.x + pb.width / 2, y: pb.y + pb.height / 2 }]); await touch('touchMove', [{ id: 1, x: 266, y: 650 }]); /* lifts finger 2 */ await p.waitForTimeout(300);
const pausedNow = await has('[data-testid="rr-run-paused"]'); const mB = await st();
for (let i = 1; i <= 4; i++) await touch('touchMove', [{ id: 1, x: 266 + i * 12, y: 650 }]); await touch('touchEnd', []); const mC = await st();
ok('multitouch: second finger on pause does not move the heli', Math.abs(mB.tx - mA.tx) < 0.01, { mA, mB, pausedNow });
ok('multitouch: pause button works while a flight finger is down', pausedNow, { pausedNow });
if (pausedNow) { await p.click('[data-testid="rr-run-resume"]').catch(() => {}); await p.waitForTimeout(400); }
// hook: two synthetic fingers through the real handlers; the first finger's drag is not hijacked by a stationary second finger
await level(); await ev(() => { const T = window.__rrTouch; T('start', [{ id: 1, x: 200, y: 600 }]); T('move', [{ id: 1, x: 260, y: 600 }]); T('start', [{ id: 1, x: 260, y: 600 }, { id: 2, x: 100, y: 300 }]); T('move', [{ id: 1, x: 300, y: 600 }, { id: 2, x: 100, y: 300 }]); });
c = await st(); await ev(() => window.__rrTouch('end', [])); ok('hook multitouch: finger 1 keeps steering with finger 2 resting', c.tx > 3, c);
// ---- 3. structures
const struct = async (kind, x, y, dt = 1 / 30) => { await calm(); await level(x, y); const h0 = (await st()).hits; const parts = await ev((k) => { const S = window.__rrRunner(); return S.qa.spawnAir(k, S.v * 1.2).parts; }, kind); return { parts, h0 }; };
const fly = async (kind, pick, dt = 1 / 30) => { await calm(); await level(); const parts = await ev((k) => { const S = window.__rrRunner(); return S.qa.spawnAir(k, S.v * 1.2).parts; }, kind); const [x, y] = pick(parts); await level(x, y); const h0 = (await st()).hits; await run(2.2, dt); return { hit: (await st()).hits > h0, x: +x.toFixed(2), y: +y.toFixed(2), parts }; };
const HH = 1.2, HW = 2.0;
for (const dt of [1 / 30, 1 / 10]) {
  let r = await fly('boom', (P) => [0, P[0].h1 + HH + 1.0], dt); ok('over the low crane boom (dt ' + dt.toFixed(3) + ')', !r.hit, r);
  r = await fly('boom', (P) => [0, (P[0].h0 + P[0].h1) / 2], dt); ok('control: into the crane boom hits', r.hit, r);
  r = await fly('deck', (P) => [P[0].x, P[0].h0 - HH - 1.0], dt); ok('under the elevated platform', !r.hit, r);
  r = await fly('deck', (P) => [P[0].x, (P[0].h0 + P[0].h1) / 2], dt); ok('control: into the platform hits', r.hit, r);
  r = await fly('tower', (P) => [Math.max(-9.9, Math.min(9.9, P[0].x - Math.sign(P[0].x || 1) * (P[0].hw + HW + 1.0))), 8], dt); ok('around the floating blimp / balloon', !r.hit, r);
  r = await fly('tower', (P) => [P[0].x, (P[0].h0 + P[0].h1) / 2], dt); ok('control: into the blimp / balloon hits', r.hit, r);
  r = await fly('gate', (P) => { const xs = P.map((q) => q.x), ys = P.map((q) => (q.h0 + q.h1) / 2); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; }, dt); ok('through the ring gate centre', !r.hit, r);
  r = await fly('boom', (P) => [0, P[0].h1 + HH + 0.2], dt); ok('near miss 0.2 m above the boom: no hit', !r.hit, r);
  r = await fly('boom', (P) => [0, P[0].h1 + HH - 0.2], dt); ok('0.2 m into the boom: hit', r.hit, r);
}
// ---- 4. pickups never inside structures (natural spawning, 120 s of flight)
await calm(); await level();
const scan = await ev(() => { const S = window.__rrRunner(); S.nextOb = S.D + 50; S.nextCoin = S.D + 30; S.nextPow = S.D + 80; S.R.nextQAt = 1e9; S.invuln = 1e9; S.rideLeft = 1e9; let structs = new Set(), checked = 0, bad = [];
  for (let i = 0; i < 3600; i++) { S.qa.step(1, 1 / 30); S.invuln = 1e9; if (i % 3) continue; const st2 = S.items.filter((l) => l.alive && l.parts);
    for (const L of st2) structs.add(L); for (const P of S.items) { if (!P.alive || P.kind === 'obstacle') continue; for (const L of st2) { if (Math.abs(P.d - L.d) > L.hl + 1.3) continue; checked++; for (const q of L.parts) if (Math.abs(P.x - q.x) < q.hw + 1.0 && P.y > q.h0 - 1.0 && P.y < q.h1 + 1.0) bad.push({ k: P.kind, x: P.x, y: P.y, part: q }); } } }
  S.invuln = 0; return { structs: structs.size, checked, bad: bad.slice(0, 4), nBad: bad.length }; });
ok('pickups never inside a structure (120 s natural flight)', scan.structs > 5 && scan.nBad === 0, scan);
// ---- 5. floating joystick (pause menu toggle) through real touches
await calm(); await level(0, 8); await ev(() => window.__rrRunner().qa.manual(false));
await p.tap('[data-testid="rr-run-pause"]'); await p.waitForTimeout(500); const ctlBefore = await p.locator('[data-testid="rr-fly-ctl"]').innerText().catch(() => null);
await p.tap('[data-testid="rr-fly-ctl"]'); await p.waitForTimeout(300); const ctlAfter = await p.locator('[data-testid="rr-fly-ctl"]').innerText().catch(() => null); const stored = await ev(() => localStorage.getItem('rr.flyCtl'));
await p.tap('[data-testid="rr-run-resume"]'); await p.waitForTimeout(400); await ev(() => window.__rrRunner().qa.manual(true)); await calm(); await level(0, 8);
ok('settings toggle: drag -> joystick (saved)', /JOYSTICK/i.test(ctlAfter || '') && stored === 'stick', { ctlBefore, ctlAfter, stored });
a = await st(); await touch('touchStart', [{ x: 206, y: 640 }]); await touch('touchMove', [{ x: 236, y: 640 }]); await touch('touchMove', [{ x: 266, y: 640 }]); await p.waitForTimeout(150); const joyVis = await has('[data-testid="rr-fly-joy"]');
await run(0.3); const j1 = await st(); await run(0.3); const j2 = await st();
ok('joystick right: steady lateral rate while held (not a jump)', j1.tx > a.tx + 3 && j2.tx > j1.tx + 2 && j1.tx - a.tx < 7, { a, j1, j2, joyVis });
ok('joystick visual shows under the finger', joyVis, { joyVis });
await touch('touchMove', [{ x: 206, y: 580 }]); await run(0.5); const j3 = await st(); ok('joystick up: climbs', j3.ty > j2.ty + 4 && Math.abs(j3.tx - j2.tx) < 0.5, { j2, j3 });
await touch('touchEnd', []); await run(0.05); const j4 = await st(); await run(1.0); const j5 = await st(); ok('joystick centre / release: holds and stabilises', Math.abs(j5.tx - j4.tx) < 0.01 && Math.abs(j5.ty - j4.ty) < 0.01 && Math.abs(j5.y - j5.ty) < 0.2, { j4, j5 });
await touch('touchStart', [{ x: 206, y: 640 }]); await touch('touchMove', [{ x: 211, y: 643 }]); await run(0.5); const j6 = await st(); await touch('touchEnd', []); ok('joystick deadzone (6 px): no drift', Math.abs(j6.tx - j5.tx) < 0.01 && Math.abs(j6.ty - j5.ty) < 0.01, { j5, j6 });
await ev(() => localStorage.setItem('rr.flyCtl', 'drag'));
console.log(JSON.stringify({ pass: out.cases.filter((c) => c.pass).length, total: out.cases.length, errs }));
await b.close();
