import { chromium } from 'playwright';
const K = +(process.env.K || 10); // runner SPEED_K: spawn distances and press gaps scale with speed (constant reaction time)
// deterministic runner tests: the road runs on a fixed-step clock (S.qa.manual + S.qa.step), never on real-time key timing
const DIR = '/workspace/rr-runner/shots/polish/'; const PORT = process.env.PORT || 8178;
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info'] });
const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
await ctx.route('**/*', (r) => (/^http:\/\/127\.0\.0\.1/.test(r.request().url()) ? r.continue() : r.abort()));
await ctx.addInitScript((k) => { window.__runLog = []; window.K = k; }, K);
const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e).slice(0, 200))); const ev = (f, a) => p.evaluate(f, a);
const has = async (s) => { try { return !!(await p.$(s)); } catch { return false; } };
const shot = (n) => p.screenshot({ path: DIR + 'after-' + n + '.png' });
await p.goto('http://127.0.0.1:' + PORT + '/play.html?runner=1&roadtier=low', { waitUntil: 'commit', timeout: 120000 });
for (let i = 0; i < 180 && !(await has('[data-testid="rr-runner"]')); i++) await p.waitForTimeout(1000);
await p.waitForTimeout(2000);
await ev(() => { const S = window.__rrRunner(); S.qa.manual(true); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive) { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.invuln = 0; });
// run the fixed clock until cond (page-side), max seconds
const run = (secs, dt) => ev(([secs, dt]) => { const S = window.__rrRunner(); const n = Math.round(secs / dt); for (let i = 0; i < n; i++) { try { S.qa.step(1, dt); } catch (e) { throw new Error('STEP ' + String(e.stack).slice(0, 700)); } } return { D: S.D - S.D0, hits: S.R.hits, y: S.y, lives: S.R.lives }; }, [secs, dt]);
const until = (gap, dt, kinds = ['obstacle', 'qmark', 'ride']) => ev(([gap, dt, kinds]) => { const S = window.__rrRunner(); for (let i = 0; i < 2000; i++) { const L = S.items.find((l) => l.alive && kinds.includes(l.kind)); if (!L || L.d - S.D <= gap) return L ? +(L.d - S.D).toFixed(2) : null; S.qa.step(1, dt); } return 'timeout'; }, [gap, dt, kinds]);
const reset = () => ev(() => { const S = window.__rrRunner(); S.R.nextQAt = 1e9; S.items.forEach((l) => { if (l.alive && l.kind === 'qmark') { l.alive = false; l.obj.parent?.remove(l.obj); } }); S.R.lives = 3; S.R.state = 'run'; S.invuln = 0; S.lane = 0; S.R.powers = {}; if (S.input?.air?.().on) { S.airTX = 0; S.airTY = 0; S.yA = 0; S.x = 0; S.joy = null; } /* t1085u: air cases start level at the centre (altitude bands) */ S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); });
const out = { cases: [] };
const tcase = async (name, dt, spawn, action, gap, expectHit, startLane = 0) => {
  await reset(); await ev((l) => { const S = window.__rrRunner(); S.lane = l; S.x = l * S.qa.lanes().w; }, startLane); await run(0.6, dt); const h0 = (await run(0, dt)).hits;
  await ev((sp) => { const S = window.__rrRunner(); S.qaSpawn(sp.kind, sp); }, spawn);
  const g = await until(gap * K, dt, ['obstacle']); if (action) await ev((a) => { const S = window.__rrRunner(); if (a === 'right') S.input.laneTo(1); else if (a === 'left') S.input.laneTo(-1); else S.input[a](); }, action);
  const vAt = await ev(() => +window.__rrRunner().v.toFixed(2)); const f0 = await ev(() => window.__rrRunner().frames.length); const r = await run(2.0, dt); const hit = r.hits > h0; const stall = g === 'timeout' ? { f0, f1: await ev(() => window.__rrRunner().frames.length), D: await ev(() => +(window.__rrRunner().D - window.__rrRunner().D0).toFixed(1)), runLog: await ev(() => (window.__runLog ?? []).slice(-6)), runId: await ev(() => window.__rrRunner().runId) } : null; if (stall) console.error('STALL', name, JSON.stringify(stall)); out.cases.push({ name, dt: +dt.toFixed(3), pressedAtGap: g, v: vAt, hit, pass: hit === expectHit && g !== 'timeout' }); console.error('case', name, dt.toFixed(3), hit === expectHit && g !== 'timeout' ? 'PASS' : 'FAIL', g, 'v', vAt, hit !== expectHit ? JSON.stringify(await ev(() => { const S = window.__rrRunner(); return { st: S.R.state, paused: S.paused, pend: !!S.pending, q: S.R.qOut, lives: S.R.lives, hitLog: (S.hitLog ?? []).slice(-2), x: S.x, lane: S.lane, obs: S.items.filter((l) => l.alive && l.kind === 'obstacle').map((l) => [l.ob, l.lane, +(l.d - S.D).toFixed(1)]) }; })) : '');
};
for (const dt of [1 / 60, 1 / 30, 1 / 10]) {
  await tcase('jump over barrier', dt, { kind: 'obstacle', ob: 'jump', ahead: K * (20), lane: 0 }, 'jump', 3.0, false);
  await tcase('slide under bar', dt, { kind: 'obstacle', ob: 'slide', ahead: K * (20), lane: 0 }, 'slide', 3.0, false);
  await tcase('lane change past block', dt, { kind: 'obstacle', ob: 'block', ahead: K * (20), lane: 0 }, 'right', 7.0, false);
  await ev(() => { const S = window.__rrRunner(); S.lane = 0; }); await run(0.5, dt);
  await tcase('control: no dodge hits', dt, { kind: 'obstacle', ob: 'block', ahead: K * (20), lane: 0 }, null, 3.0, true);
  await tcase('control: late jump hits', dt, { kind: 'obstacle', ob: 'jump', ahead: K * (20), lane: 0 }, 'jump', 0.0, true);
}
// min spawn distance: a QA spawn asked for 2 m ahead is placed at >= 10 m
out.minSpawn = await ev(() => { const S = window.__rrRunner(); S.qaSpawn('coin', { ahead: 2, lane: 1 }); const L = S.items[S.items.length - 1]; return +(L.d - S.D).toFixed(2); });
await run(1.5, 1 / 30);
// question mark close-up + panel + exact resume
await reset(); await ev(() => { const S = window.__rrRunner(); S.lane = 0; S.qaSpawn('qmark', { ahead: K * (24), lane: 0 }); S.R.qOut = true; }); await until(9 * K, 1 / 30); await p.waitForTimeout(1200); await shot('qmark-close');
await until(-1, 1 / 30); await run(0.5, 1 / 30); await p.waitForTimeout(1500);
out.panel = await has('[data-testid="rr-run-question"]'); await shot('question');
const before = await ev(() => { const S = window.__rrRunner(); return { D: S.D, x: S.x, lane: S.lane, v: S.v }; }); await run(1, 1 / 30); const frozen = await ev(() => window.__rrRunner().D);
out.frozenWhileOpen = frozen === before.D;
await ev(() => { const S = window.__rrRunner(); const it = S.g.run.itemIds[S.g.run.index]; window.__qaPrice = Math.round(S.g.run.priceOf?.[it] ?? 0); }); for (const ch of String(await ev(() => { const S = window.__rrRunner(); return Math.max(1, Math.round((S.qa.qItem?.() ?? {}).price ?? 1)); }))) await p.click('[data-testid="road-key-' + ch + '"]'); await p.click('[data-testid="road-submit"]'); await ev(() => { window.__rrRunner().R.nextQAt = 1e9; }); await p.waitForTimeout(400); await shot('answer'); await p.waitForTimeout(3000);
await run(0.2, 1 / 30); const after = await ev(() => { const S = window.__rrRunner(); return { D: S.D, x: S.x, lane: S.lane, v: S.v }; });
out.resume = { dD: +(after.D - before.D).toFixed(2), sameLane: after.lane === before.lane, dx: +(after.x - before.x).toFixed(3), v0: +before.v.toFixed(2), v1: +after.v.toFixed(2) };
// coins: flight to the counter
const c0 = await ev(() => window.__rrRunner().R.coinValue); await ev(() => { const S = window.__rrRunner(); for (let i = 0; i < 4; i++) S.qaSpawn('coin', { ahead: K * (12 + i * 2.6), lane: S.lane }); }); await until(0.5, 1 / 30); await run(1.0, 1 / 30); await p.waitForTimeout(1200); await shot('coin-flight-det'); await run(2.5, 1 / 30); out.coins = (await ev(() => window.__rrRunner().R.coinValue)) - c0;
// ground ride (borrowed sports car): lanes, block hit + dodge, Grip
const keep = await ev(() => { const S = window.__rrRunner(); return { answered: S.R.answered, coins: S.R.coinValue }; });
await ev(() => window.__rrRunner().qa.setRide('sports')); await p.waitForTimeout(6000);
// setRide restarts the natural obstacle schedule: switch it off again, or a natural block can land in the lane the car test dodges into (the old 1/30 flake)
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); }); await run(1.6, 1 / 30);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('power', { ahead: K * (14), lane: S.lane, power: 'grip' }); }); await run(2.5, 1 / 30); out.grip = await ev(() => window.__rrRunner().R.powers.grip != null);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('coin', { ahead: K * (16), lane: S.lane }); S.qaSpawn('obstacle', { ahead: K * (30), lane: 1, ob: 'block' }); }); await run(0.5, 1 / 30); await p.waitForTimeout(1500); await shot('ride-car'); await ev(() => { const S = window.__rrRunner(); S.items.forEach((l) => { if (l.alive && l.kind === 'obstacle') { l.alive = false; l.obj.parent?.remove(l.obj); } }); }); await run(1, 1 / 30);
for (const dt of [1 / 30, 1 / 10]) { await tcase('car: lane change past traffic car', dt, { kind: 'obstacle', ob: 'car', ahead: K * (40), lane: 0 }, 'right', 11.0, false); await ev(() => { window.__rrRunner().lane = 0; }); await run(0.6, dt); await tcase('car: traffic car control hit', dt, { kind: 'obstacle', ob: 'car', ahead: K * (40), lane: 0 }, null, 3.0, true); }
for (const dt of [1 / 30, 1 / 10]) { await tcase('car: lane change past block', dt, { kind: 'obstacle', ob: 'block', ahead: K * (30), lane: 0 }, 'right', 9.0, false); await ev(() => { window.__rrRunner().lane = 0; }); await run(0.6, dt); await tcase('car: control hit', dt, { kind: 'obstacle', ob: 'block', ahead: K * (30), lane: 0 }, null, 3.0, true); }
out.carVehicle = await ev(() => window.__roadDebug?.scene?.()?.stats?.()?.dim ?? null);
// aircraft (borrowed helicopter): 3 lanes x 3 bands, altitude obstacle, Stabilizer
await ev(() => window.__rrRunner().qa.setRide('heli')); await p.waitForTimeout(5000);
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; S.rideLeft = 1e9; }); await run(2, 1 / 30);
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('power', { ahead: K * (20), lane: S.lane, power: 'stab', band: S.band }); }); await run(3, 1 / 30); out.stab = await ev(() => window.__rrRunner().R.powers.stab != null);
for (const dt of [1 / 30, 1 / 10]) { await ev(() => { const S = window.__rrRunner(); S.band = 0; }); await run(1, dt);
  await tcase('air: climb over band-0 block', dt, { kind: 'obstacle', ob: 'air', band: 0, ahead: K * (40), lane: 0 }, 'jump', 22.0, false); await ev(() => { const S = window.__rrRunner(); S.band = 0; }); await run(1, dt);
  await tcase('air: control hit in band', dt, { kind: 'obstacle', ob: 'air', band: 0, ahead: K * (40), lane: 0 }, null, 3.0, true); }
await ev(() => { const S = window.__rrRunner(); S.qaSpawn('obstacle', { ahead: K * (40), lane: 1, ob: 'air', band: 0 }); S.qaSpawn('coin', { ahead: K * (30), lane: 0, band: 0 }); }); await run(0.7, 1 / 30); await p.waitForTimeout(1500); await shot('ride-heli');
const kept = await ev(() => { const S = window.__rrRunner(); return { answered: S.R.answered, coins: S.R.coinValue, modes: S.R.modes }; }); out.roundCarried = { before: keep, after: kept };
await ev(() => window.__rrRunner().qa.setRide('walk')); await p.waitForTimeout(4000); await run(1, 1 / 30);
// edge lanes (full-width road): clamping at both edges, dodging inward from an edge lane, edge-lane hits and jumps
await ev(() => { const S = window.__rrRunner(); S.nextOb = S.nextCoin = S.nextPow = S.nextRide = 1e12; }); // natural spawns off (setRide re-arms them)
out.lanes = await ev(() => window.__rrRunner().qa.lanes());
out.clamp = await ev(() => { const S = window.__rrRunner(); const H = S.qa.lanes().half; S.lane = H; S.input.laneTo(1); const a = S.lane; S.lane = -H; S.input.laneTo(-1); const b = S.lane; S.lane = 0; return { right: a, left: b, half: H, ok: a === H && b === -H }; });
for (const dt of [1 / 30, 1 / 10]) { const H = out.lanes.half;
  await tcase('edge: dodge left from right edge lane', dt, { kind: 'obstacle', ob: 'block', ahead: K * 20, lane: H }, 'left', 7.0, false, H);
  await tcase('edge: dodge right from left edge lane', dt, { kind: 'obstacle', ob: 'block', ahead: K * 20, lane: -H }, 'right', 7.0, false, -H);
  await tcase('edge: control hit in left edge lane', dt, { kind: 'obstacle', ob: 'block', ahead: K * 20, lane: -H }, null, 3.0, true, -H);
  await tcase('edge: jump bar in right edge lane', dt, { kind: 'obstacle', ob: 'jump', ahead: K * 20, lane: H }, 'jump', 3.0, false, H);
  await tcase('edge: neighbour-lane block misses edge runner', dt, { kind: 'obstacle', ob: 'block', ahead: K * 20, lane: H - 1 }, null, 3.0, false, H);
}
await reset();
// districts: shot in real time by qa/_rr-zones-rt.mjs (manual-clock shots dropped the runner)
// long run: heap + pool over 60 s of game time with natural spawns
out.heapA = await ev(() => performance.memory.usedJSHeapSize); await run(60, 1 / 30); out.heapB = await ev(() => performance.memory.usedJSHeapSize);
out.pool = await ev(() => { const S = window.__rrRunner(); return { live: S.items.filter((l) => l.alive).length, pooled: Object.values(S.pool).reduce((a, v) => a + v.length, 0), layer: S.items.length }; });
out.stats = await ev(() => window.__roadStats?.()); out.errors = errs.slice(0, 5);
console.log(JSON.stringify(out)); await b.close();