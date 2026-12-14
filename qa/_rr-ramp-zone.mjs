import { chromium } from 'playwright';
// t1096u vehicle speed ramp (2x every 10 min active play), t1098u districts by active time (>= 120 s), car stunt ramps + shield coin
const DIR = '/workspace/rr-runner/shots/ramp/';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await b.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a); const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
await p.goto('http://127.0.0.1:8178/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(3000);
const out = { checks: [] }; const ok = (n, c, i) => { out.checks.push({ n, pass: !!c }); console.error((c ? 'PASS ' : 'FAIL ') + n + ' ' + JSON.stringify(i)); };
const setup = (ride) => ev((r) => { const S = window.__rrRunner(); S.qa.manual(true); S.qa.setRide(r); }, ride);
const calm = () => ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.rideLeft = 1e9; S.invuln = 0; S.R.lives = 3; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const run = (s, dt = 1 / 30) => ev(([s, dt]) => { const S = window.__rrRunner(); for (let i = 0; i < Math.round(s / dt); i++) { S.qa.step(1, dt); S.rideLeft = 1e9; S.nextRide = 1e12; } }, [s, dt]);
await setup('walk'); await p.waitForTimeout(2500); await calm();
// ---- speed ramp
out.speed = {};
for (const ride of ['walk', 'sports', 'heli']) {
  await ev((r) => window.__rrRunner().qa.setRide(r), ride); await p.waitForTimeout(ride === 'walk' ? 500 : 5000); await calm();
  const row = [];
  for (const t of [0, 300, 600, 900, 1200]) { const v = await ev((t) => { const S = window.__rrRunner(); S.R.active = t; for (let i = 0; i < 600; i++) { S.qa.step(1, 1 / 30); S.R.active = t; S.rideLeft = 1e9; } return { v: +S.v.toFixed(1), ride: S.ride }; }, t); row.push({ t, ...v }); }
  out.speed[ride] = row;
}
const sp = out.speed.sports, he = out.speed.heli, ft = out.speed.foot ?? out.speed.walk;
const ratio = (r, a, b) => r.find((x) => x.t === b).v / r.find((x) => x.t === a).v;
ok('car doubles every 10 min', Math.abs(ratio(sp, 0, 600) - 2) < 0.03 && Math.abs(ratio(sp, 600, 1200) - 2) < 0.03, sp);
ok('heli doubles every 10 min', Math.abs(ratio(he, 0, 600) - 2) < 0.03 && Math.abs(ratio(he, 600, 1200) - 2) < 0.03, he);
// t1104u: rides halved: start = foot start (~82), 164 at 10 min, 328 at 20 min
const at = (r, t) => r.find((x) => x.t === t).v;
ok('car / heli start = foot start ~82 (t1104u half speed)', Math.abs(sp[0].v / ft[0].v - 1) < 0.03 && Math.abs(he[0].v / ft[0].v - 1) < 0.03 && Math.abs(sp[0].v - 82) < 2 && Math.abs(he[0].v - 82) < 2, { foot: ft[0], car: sp[0], heli: he[0] });
ok('car / heli ~164 at 10 min and ~328 at 20 min', Math.abs(at(sp, 600) - 164) < 3 && Math.abs(at(he, 600) - 164) < 3 && Math.abs(at(sp, 1200) - 328) < 6 && Math.abs(at(he, 1200) - 328) < 6, { car: sp, heli: he });
ok('foot unchanged (ramps to ~135)', ft[ft.length - 1].v < 140, ft);
// continuous: no step > 1% per second at 20 min pace
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(4000); await calm();
const cont = await ev(() => { const S = window.__rrRunner(); S.R.active = 1195; const vs = []; for (let i = 0; i < 300; i++) { S.qa.step(1, 1 / 30); vs.push(S.v); } let mx = 0; for (let i = 1; i < vs.length; i++) mx = Math.max(mx, Math.abs(vs[i] - vs[i - 1]) / vs[i - 1]); return { maxStep: +mx.toFixed(5), v0: +vs[0].toFixed(1), v1: +vs.at(-1).toFixed(1) }; });
ok('speed continuous across 20 min', cont.maxStep < 0.01, cont);
// reaction time at 20 min: rows seconds apart, spawn lookahead >= 1.5 s
const react = await ev(() => { const S = window.__rrRunner(); S.R.active = 1200; for (let i = 0; i < 300; i++) { S.qa.step(1, 1 / 30); S.R.active = 1200; } S.nextOb = S.D; const rows = []; let last = null; for (let i = 0; i < 30 * 40; i++) { S.qa.step(1, 1 / 30); S.R.active = 1200; S.invuln = 1e9; for (const L of S.items) if (L.alive && L.kind === 'obstacle' && !rows.includes(Math.round(L.d))) rows.push(Math.round(L.d)); } S.invuln = 0; rows.sort((a, b) => a - b); const gaps = rows.slice(1).map((d, i) => (d - rows[i]) / S.v).filter((g) => g > 0.05).sort((a, b) => a - b); return { v: +S.v.toFixed(0), rows: rows.length, medGapS: +gaps[Math.floor(gaps.length / 2)]?.toFixed(2), minGapS: +gaps[0]?.toFixed(2) }; });
ok('car at 20 min: rows >= 1.5 s apart (median)', react.medGapS >= 1.5, react);
// ---- districts by active time
await ev(() => window.__rrRunner().qa.setRide('walk')); await p.waitForTimeout(3000); await calm();
const zones = await ev(() => { const S = window.__rrRunner(); const z = []; let prev = S.zone; const marks = []; for (let t = 0; t < 370; t += 0.5) { S.R.active = t; S.qa.step(1, 1 / 30); S.R.active = t; if (S.zone !== prev) { marks.push(t); prev = S.zone; } } return { marks, zoneS: S.qa.zoneS }; });
ok('districts switch every 120 s of active play', zones.marks.length >= 3 && zones.marks.slice(1).every((m, i) => Math.abs(m - (120 * (i + 1) - 3)) < 1.5), zones);
// ---- ramps
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(5000); await calm();
const ramp = (lane, aheadS = 1.2) => ev(([lane, aheadS]) => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: S.v * aheadS, lane, ob: 'ramp' }); }, [lane, aheadS]);
await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.x = 0; }); await ramp(0);
const arc = await ev(() => { const S = window.__rrRunner(); const ys = []; let h0 = S.R.hits; for (let i = 0; i < 90; i++) { S.qa.step(1, 1 / 30); ys.push(+S.y.toFixed(2)); } return { max: Math.max(...ys), end: ys.at(-1), hits: S.R.hits - h0, airborneFrames: ys.filter((y) => y > 0.05).length }; });
ok('ramp launches the car on an arc and it lands, no hit on the ramp', arc.max > 3 && arc.end === 0 && arc.hits === 0 && arc.airborneFrames > 20, arc);
// shield coin at the top
await calm(); await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.x = 0; S.R.powers = {}; }); await ramp(0);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('power', { ahead: S.v * 1.2 + S.v * 0.65, lane: 0, power: 'shield' }); const L = S.items[S.items.length - 1]; L.y = 4.8; L.h0 = 3.8; L.h1 = 5.8; L.rampCoin = true; });
await run(2.6); const got = await ev(() => window.__rrRunner().R.powers.shield != null);
ok('shield coin at the top of the arc collected by taking the ramp', got, { got });
await calm(); await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.x = 0; S.R.powers = {}; });
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('power', { ahead: S.v * 1.5, lane: 0, power: 'shield' }); const L = S.items[S.items.length - 1]; L.y = 4.8; L.h0 = 3.8; L.h1 = 5.8; L.rampCoin = true; });
await run(2.2); const got2 = await ev(() => window.__rrRunner().R.powers.shield != null);
ok('shield coin NOT collected without the ramp', !got2, { got2 });
// ramp in another lane: no launch
await calm(); await ev(() => { const S = window.__rrRunner(); S.lane = -1; S.x = -S.qa.lanes().w; }); await ramp(1); await run(2.2);
const nl = await ev(() => ({ y: window.__rrRunner().y, hits: window.__rrRunner().R.hits }));
ok('ramp in another lane does not launch and is not a hit', nl.y === 0 && nl.hits === 0, nl);
// shot: mid-jump with shield coin (natural ramp spawn: ramp + shield coin at the apex + row behind)
await calm(); await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.x = 0; S.R.powers = {}; S.R.active = 0; });
let placed = null;
for (let tries = 0; tries < 40 && !placed; tries++) {
  placed = await ev(() => { const S = window.__rrRunner(); S.nextOb = S.D; for (let k = 0; k < 30 * 3 && !S.items.some((l) => l.alive && l.ob === 'ramp'); k++) { S.qa.step(1, 1 / 30); S.rideLeft = 1e9; S.nextRide = 1e12; S.invuln = 1e9; }
    const Rp = S.items.find((l) => l.alive && l.ob === 'ramp'); if (!Rp) return null; S.lane = Rp.lane; S.x = Rp.x; S.invuln = 0;
    return { lane: Rp.lane, ahead: +(Rp.d - S.D).toFixed(0), coin: S.items.some((l) => l.alive && l.rampCoin), behind: S.items.filter((l) => l.alive && l.kind === 'obstacle' && l.ob !== 'ramp' && l.d > Rp.d).length }; });
}
console.error('PLACED', JSON.stringify(placed));
let best = null; const trace = [];
for (let i = 0; i < 2400; i++) { const st = await ev(() => { const S = window.__rrRunner(); S.qa.step(1, 1 / 60); const C = S.items.find((l) => l.alive && l.rampCoin); const Rp = S.items.find((l) => l.alive && l.ob === 'ramp' && l.d > S.D - 4); if (Rp) for (const l of S.items) if (l.alive && l.kind === 'obstacle' && l.ob !== 'ramp' && l.d < Rp.d - 1) { l.alive = false; l.obj.parent?.remove(l.obj); } /* shot only: clear traffic between the car and the ramp */ return { y: S.y, c: C ? C.d - S.D : null, air: !!S.airborne }; }); if (i % 10 === 0) trace.push({ i, y: +st.y.toFixed(2), c: st.c == null ? null : +st.c.toFixed(0) }); if (st.y > 2.5 && st.c != null && st.c > 8 && st.c < 24) { best = st; break; } } console.error('TRACE', JSON.stringify(trace));
console.error('SHOT', JSON.stringify(best));
await p.waitForTimeout(500); await p.screenshot({ path: DIR + 'car-mid-jump-shield.png' });
out.errs = errs; console.log(JSON.stringify({ pass: out.checks.filter((c) => c.pass).length, total: out.checks.length, speed: out.speed, errs })); await b.close();
