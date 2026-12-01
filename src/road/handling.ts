/**
 * Ride handling feel (3D upgrade, Nov 30): visual body dynamics on top of the path-following motion. Gameplay never
 * reads any of this: the steer position, coin pickup, gates, drive clock and speeds are untouched; only how the body
 * sits on its wheels changes. Each ride has a sprung body (natural frequency, damping) that squats under acceleration,
 * dives when the speed drops, rolls out of a lane change or curve with a little overshoot, settles with weight, and
 * (sporty rides) lets the tail step out a touch in a quick lane change (drift look).
 */
import type { RideId } from './road';

export interface Handling {
  /** suspension natural frequency (Hz): low = soft and heavy, high = stiff and light */
  hz: number; /** damping ratio (1 = no overshoot) */ zeta: number;
  /** body roll (rad) per unit of lateral load, pitch (rad) per g of longitudinal load */
  roll: number; pitch: number;
  /** tail step-out (rad) per unit of lateral speed: the drift look */ drift: number;
  /** heave (m) per g, the body settling down / up on its springs */ heave: number;
}
const H = (hz: number, zeta: number, roll: number, pitch: number, drift: number, heave: number): Handling => ({ hz, zeta, roll, pitch, drift, heave });
export const HANDLING: Partial<Record<RideId, Handling>> = {
  suv: H(1.35, 0.5, 0.055, 0.04, 0.03, 0.05),
  sports: H(2.4, 0.72, 0.022, 0.018, 0.1, 0.02),
  limo: H(1.05, 0.55, 0.06, 0.03, 0.015, 0.06),
  muscle: H(1.7, 0.42, 0.045, 0.055, 0.14, 0.04),
  egt: H(2.2, 0.75, 0.028, 0.022, 0.06, 0.025),
  gwagon: H(1.25, 0.45, 0.07, 0.045, 0.035, 0.06),
  // two-wheelers already lean into turns: they get pitch (fork dive / squat) and a little heave only
  bike: H(2.0, 0.6, 0, 0.012, 0, 0.012), roadbike: H(2.2, 0.65, 0, 0.01, 0, 0.01),
  moped: H(1.8, 0.55, 0, 0.02, 0, 0.02), sportbike: H(2.3, 0.6, 0, 0.03, 0.02, 0.02),
  kick: H(2.6, 0.7, 0, 0.008, 0, 0.008), skate: H(3, 0.8, 0.01, 0.005, 0.03, 0.006), longboard: H(2.6, 0.75, 0.012, 0.005, 0.05, 0.006),
};

/**
 * Flying rides (David Nov 30 10:48 PM, flying first): the same sprung body read as flight attitude. roll = bank INTO a
 * sideways move (applied with the opposite sign to a car's roll), pitch = the helicopter's nose dipping to accelerate,
 * heave = lift lagging a speed change; `wind` (rad) is the gust sway amplitude. Visual only, as above.
 */
export const AIR_HANDLING: Partial<Record<RideId, Handling & { wind: number }>> = {
  heli: { ...H(0.9, 0.55, 0.16, 0.09, 0.05, 0.25), wind: 0.018 },
  propplane: { ...H(1.1, 0.6, 0.2, 0.03, 0.04, 0.2), wind: 0.022 },
  jet: { ...H(0.8, 0.7, 0.14, 0.02, 0.02, 0.15), wind: 0.008 },
  fighter: { ...H(1.4, 0.65, 0.24, 0.025, 0.03, 0.12), wind: 0.006 },
  spaceplane: { ...H(1.2, 0.7, 0.18, 0.02, 0.02, 0.1), wind: 0.004 },
  rocket: { ...H(1.0, 0.8, 0.08, 0.01, 0.01, 0.05), wind: 0.003 },
};
/** smooth gusts: a few incommensurate sines (no allocation, same in every frame rate) */
export function gust(t: number, seed = 0): number { return 0.55 * Math.sin(t * 0.83 + seed) + 0.3 * Math.sin(t * 1.91 + seed * 2.1) + 0.15 * Math.sin(t * 3.7 + seed * 0.7); }

/** one damped spring per axis; step() is frame-rate independent (sub-stepped at <= 1/120 s) */
export function createBody(h: Handling) {
  const w = 2 * Math.PI * h.hz; const k = w * w, c = 2 * h.zeta * w;
  const s = { roll: 0, rollV: 0, pitch: 0, pitchV: 0, heave: 0, heaveV: 0, slip: 0, slipV: 0 };
  let lastV = NaN, lastX = NaN, aLong = 0, vLat = 0;
  return {
    h, s,
    reset() { s.roll = s.rollV = s.pitch = s.pitchV = s.heave = s.heaveV = s.slip = s.slipV = 0; lastV = NaN; lastX = NaN; aLong = 0; vLat = 0; },
    /** speed: forward m/s; x: lateral position (m); turn: the road's yaw rate (rad/s); returns nothing, read `s` */
    step(dt: number, speed: number, x: number, turn: number) {
      if (!(dt > 0)) return;
      const a = Number.isNaN(lastV) ? 0 : (speed - lastV) / dt; lastV = speed;
      const vx = Number.isNaN(lastX) ? 0 : (x - lastX) / dt; lastX = x;
      const ka = 1 - Math.exp(-dt * 8); aLong += (Math.max(-30, Math.min(30, a)) - aLong) * ka; vLat += (Math.max(-30, Math.min(30, vx)) - vLat) * ka;
      const g = 9.81; const sp = Math.min(1, speed / 12);
      const latLoad = (vLat * 0.35 + turn * speed * 0.08) * sp; // m/s sideways + the curve's centripetal load
      const tRoll = Math.max(-1.5, Math.min(1.5, latLoad)) * h.roll; // positive: rolls toward +z (out of a left move)
      const tPitch = Math.max(-1, Math.min(1, aLong / g)) * h.pitch; // squat (nose up) under acceleration
      const tHeave = -Math.abs(tPitch / Math.max(1e-3, h.pitch)) * h.heave * 0.5;
      const tSlip = Math.max(-1, Math.min(1, vLat * 0.25)) * h.drift * sp;
      let left = Math.min(dt, 0.1);
      while (left > 1e-6) { const d = Math.min(left, 1 / 120); left -= d;
        s.rollV += (k * (tRoll - s.roll) - c * s.rollV) * d; s.roll += s.rollV * d;
        s.pitchV += (k * (tPitch - s.pitch) - c * s.pitchV) * d; s.pitch += s.pitchV * d;
        s.heaveV += (k * (tHeave - s.heave) - c * s.heaveV) * d; s.heave += s.heaveV * d;
        s.slipV += (k * 0.6 * (tSlip - s.slip) - c * 0.8 * s.slipV) * d; s.slip += s.slipV * d; }
    },
  };
}
export type Body = ReturnType<typeof createBody>;
