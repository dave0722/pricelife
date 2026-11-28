import { solveTwoBone, pushFoot, len, Vec } from '../../src/road/ik';
const d = (a: Vec, b: Vec) => len([a[0] - b[0], a[1] - b[1], a[2] - b[2]]);
test('two-bone IK keeps bone lengths and reaches a reachable target, bending toward the pole', () => {
  const A: Vec = [0, 1, 0], B: Vec = [0, 0.55, 0], C: Vec = [0, 0.1, 0];
  const T: Vec = [0, 0.35, 0.4], P: Vec = [0, 0.6, 2];
  const r = solveTwoBone(A, B, C, T, P);
  expect(d(r.joint, A)).toBeCloseTo(0.45, 4); expect(d(r.end, r.joint)).toBeCloseTo(0.45, 4);
  expect(d(r.end, T)).toBeLessThan(1e-3);
  expect(r.joint[2]).toBeGreaterThan(0.2); // the knee points forward (pole side)
});
test('out of reach: straight toward the target, never stretched', () => {
  const r = solveTwoBone([0, 0, 0], [0, 0.3, 0], [0, 0.6, 0], [0, 0, 5], [0, 1, 0]);
  expect(d(r.end, [0, 0, 0])).toBeCloseTo(0.6, 3); expect(r.end[2]).toBeGreaterThan(0.59);
});
test('board push: foot leaves the deck, plants on the road beside it, sweeps back, returns to the deck', () => {
  const deck: Vec = [0, 0.13, -0.2];
  expect(pushFoot(0.9, deck, 1).onDeck).toBe(true);
  const planted = pushFoot(0.4, deck, 1).pos; expect(planted[1]).toBeLessThan(0.1); expect(planted[0]).toBeGreaterThan(0.15);
  expect(pushFoot(0.25, deck, 1).pos[2]).toBeGreaterThan(pushFoot(0.55, deck, 1).pos[2]); // sweeps backward while planted
  const back = pushFoot(0.7999, deck, 1).pos; expect(d(back, deck)).toBeLessThan(0.01);
});
