/**
 * t966u: when the player's tail lamps show BRAKE brightness. Pure (unit-tested in qa/world/_brake966.ts).
 * Lit only for a real pull-back against the motion (past a 0.35 stick deadzone, held 0.12 s) or a hard deceleration
 * (> 3.2 m/s2, e.g. a hit) with no throttle. Joystick wobble, coasting, cruising and slopes never light them.
 */
export interface BrakeState { lastV: number; decelF: number; pullT: number }
export const newBrakeState = (): BrakeState => ({ lastV: 0, decelF: 0, pullT: 0 });
export function brakeStep(st: BrakeState, thr: number, v: number, dt: number, driving: boolean): boolean {
  const dec = dt > 0 ? (Math.abs(st.lastV) - Math.abs(v)) / dt : 0; st.lastV = v; st.decelF += (dec - st.decelF) * Math.min(1, dt * 8);
  const pullNow = (thr < -0.35 && v > 0.8) || (thr > 0.35 && v < -0.8); st.pullT = pullNow ? st.pullT + dt : 0;
  return driving && Math.abs(v) > 0.3 && (st.pullT > 0.12 || (st.decelF > 3.2 && Math.abs(thr) < 0.35));
}
