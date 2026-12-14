// t967u flight model checks (headless): heli spool/climb/hold/descend/land/slow-down; plane take-off, no hovering, banked turn
import { stepFlight, HELI_TUNE, PLANE_TUNE, MAX_VY, type FlightState } from '../../src/world/flight';
const heli: any = { id: 'utility-helicopter', file: 'utility-helicopter.glb', top: 40, accel: 8, brake: 12, wheelbase: 5, fly: true };
const plane: any = { id: 'vintage-prop-fighter', file: 'vintage-prop-fighter.glb', top: 60, accel: 9, brake: 12, wheelbase: 6, fly: true };
const S = (): FlightState => ({ x: 0, z: 0, y: 0.7, heading: 0, speed: 0, vLat: 0, steer: 0, yawRate: 0, accel: 0, vy: 0 });
let fail = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fail++; };
ok(HELI_TUNE.climb === 21 && HELI_TUNE.descend === 15 && HELI_TUNE.vAcc === 18, `heli vertical 3x (climb ${HELI_TUNE.climb}, descend ${HELI_TUNE.descend}, vAcc ${HELI_TUNE.vAcc})`);
ok(PLANE_TUNE.climb === 36 && PLANE_TUNE.descend === 30 && PLANE_TUNE.vAcc === 24, `plane vertical 3x (climb ${PLANE_TUNE.climb}, descend ${PLANE_TUNE.descend}, vAcc ${PLANE_TUNE.vAcc})`);
ok(MAX_VY === 42, `MAX_VY 3x (${MAX_VY})`);
ok(HELI_TUNE.yaw === 1.15 && PLANE_TUNE.yaw === 0.75, 'yaw rates unchanged');

for (const fps of [60, 24]) { const dt = 1 / fps; const run = (s: FlightState, v: any, inp: any, sec: number) => { for (let t = 0; t < sec; t += dt) stepFlight(s, v, { boosting: false, ...inp }, dt, 0.7, 480); };
  const h = S(); run(h, heli, { throttle: 0, steer: 0, climb: 1 }, 0.6); ok(h.y < 0.75, `${fps}fps heli: no lift before the rotor spools (y ${h.y.toFixed(2)})`);
  run(h, heli, { throttle: 0, steer: 0, climb: 1 }, 6); ok(h.y > 15 && h.vy > 20.5 && h.vy <= 21.01, `${fps}fps heli: climbs smoothly, capped at 3x (y ${h.y.toFixed(1)}, vy ${h.vy.toFixed(2)})`);
  const y0 = h.y; run(h, heli, { throttle: 0, steer: 0, climb: 0 }, 4); ok(Math.abs(h.vy) < 0.05 && h.y - y0 < 5, `${fps}fps heli: centre = altitude hold, eases to a stop (overshoot ${(h.y - y0).toFixed(2)} m)`);
  run(h, heli, { throttle: 1, steer: 0, climb: 0.5 }, 5); ok(h.speed > 25 && h.vy > 3, `${fps}fps heli: forward + climb at once (speed ${h.speed.toFixed(1)}, vy ${h.vy.toFixed(1)})`);
  run(h, heli, { throttle: 0, steer: 0, climb: 0 }, 3); ok(h.speed < 2.5, `${fps}fps heli: release left = slows to ${h.speed.toFixed(2)} m/s in 3 s`);
  run(h, heli, { throttle: 0, steer: 1, climb: 0 }, 1); ok(h.yawRate > 0.9 && (h.roll ?? 0) > 0, `${fps}fps heli: yaw + gentle bank (yaw ${h.yawRate.toFixed(2)}, roll ${(h.roll ?? 0).toFixed(2)})`);
  run(h, heli, { throttle: 0, steer: 0, climb: -1 }, 30); ok(h.y === 0.7 && h.vy === 0, `${fps}fps heli: descends and lands (y ${h.y}, vy ${h.vy})`);
  const p = S(); run(p, plane, { throttle: 0, steer: 0, climb: 1 }, 3); ok(p.y === 0.7, `${fps}fps plane: cannot lift at 0 speed (no hovering)`);
  run(p, plane, { throttle: 1, steer: 0, climb: 0 }, 6); const vr = p.speed; run(p, plane, { throttle: 1, steer: 0, climb: 1 }, 6); ok(p.y > 10, `${fps}fps plane: take-off roll ${vr.toFixed(1)} m/s then climbs (y ${p.y.toFixed(1)})`);
  run(p, plane, { throttle: 0, steer: 1, climb: 0 }, 3); ok((p.roll ?? 0) > 0.4 && p.yawRate > 0.3, `${fps}fps plane: roll = banked turn (roll ${(p.roll ?? 0).toFixed(2)}, yaw ${p.yawRate.toFixed(2)})`);
  const q = { ...p, speed: 10 }; run(q, plane, { throttle: 0, steer: 0, climb: 0 }, 0.5); ok(q.vy < 0, `${fps}fps plane: below stall it sinks (vy ${q.vy.toFixed(2)})`); }
// ground + ceiling clamps still hold at the faster vertical rate (120 Hz, 24 Hz)
for (const fps of [120, 24]) {
  const dt = 1 / fps;
  const run = (s: FlightState, v: any, inp: any, sec: number) => { for (let t = 0; t < sec; t += dt) stepFlight(s, v, { boosting: false, ...inp }, dt, 0.7, 80); };
  const ceil = S(); ceil.y = 20; ceil.spool = 1; run(ceil, heli, { throttle: 0, steer: 0, climb: 1 }, 8);
  ok(ceil.y === 80 && ceil.vy <= 0, `${fps}fps heli: climb stops at ceiling (y ${ceil.y}, vy ${ceil.vy})`);
  const land = S(); land.y = 40; land.spool = 1; run(land, heli, { throttle: 0, steer: 0, climb: -1 }, 8);
  ok(land.y === 0.7 && land.vy === 0, `${fps}fps heli: fast descent does not go through the ground (y ${land.y}, vy ${land.vy})`);
  const pceil = S(); pceil.y = 20; pceil.speed = 50; run(pceil, plane, { throttle: 1, steer: 0, climb: 1 }, 8);
  ok(pceil.y === 80 && pceil.vy <= 0, `${fps}fps plane: climb stops at ceiling (y ${pceil.y}, vy ${pceil.vy})`);
  const pdown = S(); pdown.y = 40; pdown.speed = 50; run(pdown, plane, { throttle: 0, steer: 0, climb: -1 }, 8);
  ok(pdown.y === 0.7 && pdown.vy === 0, `${fps}fps plane: fast descent does not go through the ground (y ${pdown.y}, vy ${pdown.vy})`);
}
console.log(fail ? `${fail} FAILED` : 'ALL PASS'); process.exit(fail ? 1 : 0);
