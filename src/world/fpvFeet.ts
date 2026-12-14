/**
 * First-person look + stick feel for Lamborfeeties only (the Broke-tier on-foot 'walk' vehicle).
 * Third-person and every other vehicle keep the existing raw look / stick values in scene.ts.
 */
import type { WorldVehicle } from './vehicles';

/** Existing on-foot look (third-person / other modes) — documented so tests can pin the halved FPV values. */
export const LOOK_YAW_SENS = 0.0065;
export const LOOK_PITCH_SENS = 0.004;
export const LOOK_PITCH_MIN = -0.15;
export const LOOK_PITCH_MAX = 1.1;

/** t1017u: FPV Lamborfeeties — roughly half the touch-drag look sensitivity. */
export const FPV_FEET_YAW_SENS = 0.00325;
export const FPV_FEET_PITCH_SENS = 0.002;
/** Sensible FPV pitch: look down at the ground, not flip over; look up without going past vertical. */
export const FPV_FEET_PITCH_MIN = -0.7;
export const FPV_FEET_PITCH_MAX = 0.85;
/** Ignore tiny per-event finger jitter (pixels). */
export const FPV_FEET_LOOK_DEAD_PX = 2;
/** Look yaw/pitch exponential damp rate (higher = snappier). */
export const FPV_FEET_LOOK_SMOOTH = 10;
/** Stick dead zone (both axes, then renormalised) on top of the existing 0.12 throttle-only Stick dead zone. */
export const FPV_FEET_STICK_DEAD = 0.16;
export const FPV_FEET_STICK_SMOOTH = 8;
/** Multiplier on stepFoot's 11 / 5 rad/s heading-turn rate. */
export const FPV_FEET_TURN_MUL = 0.5;
/** FPV camera follow rate (was an instant copy). t1057u: 24 so lag stays ~0.6 m at the 2× sprint cap (was 12 at 7.2 m/s). */
export const FPV_FEET_CAM_SMOOTH = 24;

export function isLamborfeetiesFpv(camMode: string, veh: Pick<WorldVehicle, 'id' | 'foot'> | null | undefined): boolean {
  return camMode === 'first' && !!veh && (veh.foot === true || veh.id === 'walk');
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

/** Apply a pointer-move delta to the look target. Only call when isLamborfeetiesFpv is true. */
export function applyFeetFpvLookDrag(lookYaw: number, lookPitch: number, dx: number, dy: number): { lookYaw: number; lookPitch: number } {
  let ddx = dx, ddy = dy;
  const mag = Math.hypot(dx, dy);
  if (mag < FPV_FEET_LOOK_DEAD_PX) { ddx = 0; ddy = 0; }
  else { const s = (mag - FPV_FEET_LOOK_DEAD_PX) / mag; ddx *= s; ddy *= s; }
  return {
    lookYaw: lookYaw - ddx * FPV_FEET_YAW_SENS,
    lookPitch: clamp(lookPitch + ddy * FPV_FEET_PITCH_SENS, FPV_FEET_PITCH_MIN, FPV_FEET_PITCH_MAX),
  };
}

export function dampFeetFpvLook(curYaw: number, curPitch: number, tgtYaw: number, tgtPitch: number, dt: number, rate = FPV_FEET_LOOK_SMOOTH): { yaw: number; pitch: number } {
  const k = 1 - Math.exp(-Math.max(0, dt) * rate);
  let d = tgtYaw - curYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  return { yaw: curYaw + d * k, pitch: curPitch + (tgtPitch - curPitch) * k };
}

/** Dead-zone + exponential smoothing on the move stick. `enabled` false returns the raw values unchanged. */
export function filterFeetFpvStick(rawSteer: number, rawThrottle: number, prevSteer: number, prevThr: number, dt: number, enabled: boolean): { steer: number; throttle: number; filtSteer: number; filtThr: number } {
  if (!enabled) return { steer: rawSteer, throttle: rawThrottle, filtSteer: rawSteer, filtThr: rawThrottle };
  const dead = FPV_FEET_STICK_DEAD;
  const dz = (v: number) => (Math.abs(v) < dead ? 0 : (v - Math.sign(v) * dead) / (1 - dead));
  const st = dz(rawSteer), th = dz(rawThrottle);
  const k = 1 - Math.exp(-Math.max(0, dt) * FPV_FEET_STICK_SMOOTH);
  let filtSteer = prevSteer + (st - prevSteer) * k;
  let filtThr = prevThr + (th - prevThr) * k;
  if (st === 0 && Math.abs(filtSteer) < 0.02) filtSteer = 0;
  if (th === 0 && Math.abs(filtThr) < 0.02) filtThr = 0;
  return { steer: filtSteer, throttle: filtThr, filtSteer, filtThr };
}
