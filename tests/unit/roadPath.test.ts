import { fillPath, pathPoint, PATH_N } from '../../src/road/path';

test('road path: the ride sits at the origin heading -Z, and the shape is fixed per distance (no wobble)', () => {
  const S = { L: 400, head: 0.38, grade: 0.07, fly: false };
  const tab = new Float32Array(PATH_N * 4); const p = { x: 0, y: 0, z: 0 };
  const d = fillPath(tab, 3.1, S);
  pathPoint(tab, d, 0, 0, 0, p); expect(Math.abs(p.x) + Math.abs(p.y) + Math.abs(p.z)).toBeLessThan(1e-6);
  pathPoint(tab, d, 10, 0, 0, p); expect(p.z).toBeLessThan(-9.5);
  // a point 300 m ahead, then the ride advances 100 m: the same road point is now 200 m ahead, the same distance
  // from the ride along the road, and the road between them has the same shape (chord length unchanged)
  const chord = (u0: number, a0: number, a1: number) => { const t = new Float32Array(PATH_N * 4); const dd = fillPath(t, u0, S); const q0 = { ...pathPoint(t, dd, a0, 0, 0, { x: 0, y: 0, z: 0 }) }; const q1 = pathPoint(t, dd, a1, 0, 0, { x: 0, y: 0, z: 0 }); return Math.hypot(q1.x - q0.x, q1.y - q0.y, q1.z - q0.z); };
  expect(chord(3.1, 100, 300)).toBeCloseTo(chord(3.1 + 100 / 400, 0, 200), 0);
  // a real turn inside one drive: the heading 1 L ahead differs noticeably somewhere along the path
  let maxTurn = 0; for (let u = 0; u < 4; u += 0.25) { const t = new Float32Array(PATH_N * 4); fillPath(t, u, S); maxTurn = Math.max(maxTurn, Math.abs(t[(24 + Math.round(400 / d)) * 4 + 3])); }
  expect(maxTurn).toBeGreaterThan(0.3);
});

test('every ride, however slow, keeps a highway radius (>= 150 m) and a gentle hill (<= 6%)', () => {
  const { headingRate, gradeAt, PATH_MIN_L } = require('../../src/road/path');
  for (const [A, G] of [[0.38, 0.055], [0.3, 0.04]] as const) for (const v of [4, 6.4, 20, 50, 400]) {
    const L = Math.max(PATH_MIN_L, v * 8); let kMax = 0, gMax = 0;
    for (let u = 0; u < 6; u += 0.005) { kMax = Math.max(kMax, Math.abs(headingRate(u, A)) / L); gMax = Math.max(gMax, Math.abs(gradeAt(u, G))); }
    expect(1 / kMax).toBeGreaterThanOrEqual(150); expect(gMax).toBeLessThanOrEqual(0.06);
  }
});
