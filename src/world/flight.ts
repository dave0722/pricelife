/**
 * t967u: flight model for every flying vehicle (helicopters / VTOL and fixed-wing), stepped by physics.stepCar.
 * Delta-time independent (exponential smoothing + rate limits). Same CarState as ground vehicles (shared collisions).
 *  - Helicopter / VTOL: left stick = forward/back + yaw (gentle bank); right stick (inp.climb) = vertical speed, proportional,
 *    centre = altitude hold; the rotor spools up before it lifts; release left = gradual horizontal slow-down.
 *  - Fixed-wing: on the ground the left stick taxis / rolls for take-off; in the air left Y = pitch, left X = roll (banked
 *    turn); lift depends on forward speed (below stall it sinks: no hovering); the right stick adds climb / descent.
 */
import type { WorldVehicle } from './vehicles';

export interface FlightState { x: number; z: number; y: number; heading: number; speed: number; vLat: number; steer: number; yawRate: number; accel: number; vy: number;
  spool?: number; roll?: number; pitch?: number }
export interface FlightInput { throttle: number; steer: number; climb: number; boosting: boolean }
export interface FlightTune { climb: number; descend: number; vAcc: number; yaw: number }
/** configurable climb / descent speeds (m/s), vertical acceleration (m/s2), yaw rate (rad/s) */
export const HELI_TUNE: FlightTune = { climb: 21, descend: 15, vAcc: 18, yaw: 1.15 };
export const PLANE_TUNE: FlightTune = { climb: 36, descend: 30, vAcc: 24, yaw: 0.75 };
export const MAX_VY = 42;

export function isVtol(v: WorldVehicle): boolean { return !!v.hover || /heli|dropship|chinook|apache|blackhawk/i.test(`${v.id} ${v.file}`); }
const cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const ease = (k: number, dt: number) => 1 - Math.exp(-dt * k);
const toward = (v: number, t: number, r: number) => (v < t ? Math.min(t, v + r) : Math.max(t, v - r));

/** one step; `lo` = lowest allowed y here (ground + clearance), `ceil` = world ceiling */
export function stepFlight(s: FlightState, v: WorldVehicle, inp: FlightInput, dt: number, lo: number, ceil: number): void {
  const thr = cl(inp.throttle, -1, 1), st = cl(inp.steer, -1, 1), c = cl(inp.climb, -1, 1); const mul = inp.boosting ? 1.35 : 1;
  const v0 = s.speed; const grounded = s.y <= lo + 0.05;
  if (isVtol(v)) {
    const T = HELI_TUNE; s.spool = Math.min(1, (s.spool ?? 0) + dt / 1.1); const lift = cl((s.spool - 0.3) / 0.45, 0, 1); // t1146u: responsive rotor spin-up
    let tvy = c > 0 ? c * T.climb * lift : c * T.descend; if (grounded && tvy < 0) tvy = 0;
    s.vy = cl(toward(s.vy, tvy, T.vAcc * dt), -MAX_VY, MAX_VY); s.y += s.vy * dt;
    if (s.y <= lo) { s.y = lo; if (s.vy < 0) s.vy = 0; } if (s.y > ceil) { s.y = ceil; s.vy = Math.min(0, s.vy); }
    const air = s.y > lo + 0.3; const top = v.top * mul;
    const ts = air ? (thr >= 0 ? thr * top : thr * top * 0.35) : 0;
    s.speed += (ts - s.speed) * ease(thr !== 0 ? 0.8 : 1.3, dt); if (!air) s.speed *= Math.exp(-dt * 4); // released: ~1.5 s to a stop, no long drift
    if (Math.abs(s.speed) < 0.03 && thr === 0) s.speed = 0;
    s.yawRate += ((s.spool > 0.3 ? st * T.yaw : 0) - s.yawRate) * ease(5, dt);
    s.roll = (s.roll ?? 0) + ((air ? st * (0.06 + 0.22 * Math.min(1, Math.abs(s.speed) / 15)) : 0) - (s.roll ?? 0)) * ease(4, dt);
    const dv = (s.speed - v0) / dt; s.pitch = (s.pitch ?? 0) + ((air ? cl(-s.speed / top * 0.14 - dv * 0.015, -0.3, 0.2) : 0) - (s.pitch ?? 0)) * ease(4, dt);
  } else {
    const T = PLANE_TUNE; const top = v.top * mul; const Vs = v.top * 0.3; s.spool = 1;
    if (grounded) { // taxi / take-off roll / landing roll-out
      const a = thr > 0 ? v.accel * thr * Math.max(0, 1 - s.speed / (top * 0.6)) : thr < 0 ? (s.speed > 0.3 ? -v.brake * -thr : v.accel * 0.3 * thr * (s.speed > -3 ? 1 : 0)) : -Math.sign(s.speed) * 0.6;
      s.speed += a * dt; if (thr === 0 && Math.abs(s.speed) < 0.3) s.speed = 0;
      s.yawRate = Math.abs(s.speed) > 0.2 ? s.speed * Math.tan(st * 0.45) / Math.max(4, v.wheelbase) : 0; s.yawRate = cl(s.yawRate, -0.6, 0.6);
      s.roll = (s.roll ?? 0) * Math.exp(-dt * 6);
    } else { // airborne: auto-throttle to cruise, bank to turn
      const cruise = top * (0.72 + Math.max(-0.22, thr * 0.28)); s.speed += (cruise - s.speed) * ease(0.65, dt) - s.vy * 0.1 * dt;
      s.roll = (s.roll ?? 0) + (st * 0.65 - (s.roll ?? 0)) * ease(3, dt); s.yawRate = (s.roll ?? 0) * T.yaw * 1.6 * Math.min(1, s.speed / 20);
    }
    const L = cl((s.speed - Vs) / (Vs * 0.5), 0, 1); // lift from airspeed
    const cmd = cl((grounded ? 0 : thr) + c, -1, 1);
    let tvy = cmd >= 0 ? cmd * T.climb * L : cmd * T.descend; tvy -= (1 - L) * 6; // too slow = sinks (no hovering)
    if (grounded && tvy < 0) tvy = 0;
    s.vy = cl(toward(s.vy, tvy, T.vAcc * dt), -MAX_VY, MAX_VY); s.y += s.vy * dt;
    if (s.y <= lo) { s.y = lo; if (s.vy < 0) s.vy = 0; } if (s.y > ceil) { s.y = ceil; s.vy = Math.min(0, s.vy); }
    s.pitch = (s.pitch ?? 0) + (cl(Math.atan2(s.vy, Math.max(8, s.speed)), -0.45, 0.45) - (s.pitch ?? 0)) * ease(5, dt);
  }
  s.accel = (s.speed - v0) / dt; s.vLat *= Math.exp(-dt * 6); s.steer = st;
  s.heading += s.yawRate * dt;
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
  s.x += (fx * s.speed + rx * s.vLat) * dt; s.z += (fz * s.speed + rz * s.vLat) * dt;
}
