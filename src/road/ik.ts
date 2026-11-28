/**
 * Two-bone IK (David, Nov 25 7:43 PM: "accurate rider poses ... hands gripping the bars, pedalling, feet on the deck,
 * hands on the wheel"). Pure vector math (no three.js) so it unit-tests; scene.ts turns the solved joint positions into
 * bone rotations on the Quaternius UBC rig (upperarm / lowerarm / hand, thigh / calf / foot).
 */
export type Vec = [number, number, number];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = (a: Vec) => Math.sqrt(dot(a, a));
const norm = (a: Vec): Vec => { const l = len(a) || 1; return mul(a, 1 / l); };

/**
 * Root A, joint B, end C (current positions: only the bone lengths are used), target T, pole P (which way the joint
 * bends: knee forward, elbow out / down). Returns where the joint and the end go. Out-of-reach targets are reached as
 * far as the limb allows (straight, pointing at the target); the limb never stretches.
 */
export function solveTwoBone(A: Vec, B: Vec, C: Vec, T: Vec, P: Vec): { joint: Vec; end: Vec; reach: number } {
  const l1 = len(sub(B, A)), l2 = len(sub(C, B));
  const toT = sub(T, A); const dRaw = len(toT);
  const d = Math.max(Math.abs(l1 - l2) + 1e-5, Math.min(l1 + l2 - 1e-5, dRaw));
  const dir = norm(dRaw > 1e-6 ? toT : sub(C, A));
  let pole = sub(P, A); pole = sub(pole, mul(dir, dot(pole, dir)));
  if (len(pole) < 1e-6) { const alt: Vec = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; pole = sub(alt, mul(dir, dot(alt, dir))); }
  pole = norm(pole);
  const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  const joint = add(A, add(mul(dir, l1 * cosA), mul(pole, l1 * sinA)));
  const end = add(A, mul(dir, d));
  return { joint, end, reach: dRaw };
}

/** board push (skate / longboard / kick): where the pushing foot is over one cycle (board space, +z forward, y up). */
export function pushFoot(phase: number, deck: Vec, side: number): { pos: Vec; onDeck: boolean } {
  const p = ((phase % 1) + 1) % 1;
  const ground: Vec = [deck[0] + side * 0.2, 0.09, 0];
  if (p < 0.2) { const u = p / 0.2; return { pos: [deck[0] + (ground[0] - deck[0]) * u, deck[1] + 0.12 * Math.sin(Math.PI * u) + (ground[1] - deck[1]) * u, deck[2] + (0.28 - deck[2]) * u], onDeck: false }; } // step off, reach forward
  if (p < 0.6) { const u = (p - 0.2) / 0.4; return { pos: [ground[0], ground[1], 0.28 - 0.75 * u], onDeck: false }; } // planted: the board rolls past it
  if (p < 0.8) { const u = (p - 0.6) / 0.2; return { pos: [ground[0] + (deck[0] - ground[0]) * u, ground[1] + 0.18 * Math.sin(Math.PI * u) + (deck[1] - ground[1]) * u, -0.47 + (deck[2] + 0.47) * u], onDeck: false }; } // swing back up
  return { pos: deck, onDeck: true }; // ride
}
