/** RR runner route (t1076u, decisions 2026-12-12): real World roads, fixed district order, no re-entry except the labelled transit leg. */
import { buildRunnerRoute, districtMetres, MIX_MPS, targetMetres, sampleRoute, projectOnRoute } from '../../src/runner/route';
import { SPAWN } from '../../src/world/layout';
const r = buildRunnerRoute(1076, undefined, SPAWN);

test('district order is Starter > Suburban > Downtown > Hills > Island > Elite', () => {
  expect(r.order).toEqual(['starter', 'suburban', 'downtown', 'hills', 'island', 'elite']);
});
test('continuous: no gap over 4 m (no teleports)', () => {
  for (let i = 1; i < r.pts.length; i++) expect(Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z)).toBeLessThanOrEqual(4.01);
});
test('a district is never re-entered outside the transit leg', () => {
  const seen: string[] = []; for (const sp of r.spans) { if (sp.leg === 'transit' || sp.s1 - sp.s0 < 30) continue; if (seen[seen.length - 1] !== sp.d) { expect(seen).not.toContain(sp.d); seen.push(sp.d); } }
});
test('each district is within 25% of its target length at the expected speed mix; whole run 21-30 min', () => {
  const dm = districtMetres(r);
  for (const d of r.order) expect(Math.abs(dm[d] - targetMetres(d)) / targetMetres(d)).toBeLessThan(0.25);
  const min = r.length / MIX_MPS / 60; expect(min).toBeGreaterThan(21); expect(min).toBeLessThan(30);
  expect(r.reuse).toBeLessThan(0.15);
});
test('projection follows the route without jumping', () => {
  const p = sampleRoute(r, 5000); const q = projectOnRoute(r, p.x + -p.tz * 2, p.z + p.tx * 2, 4990);
  expect(Math.abs(q.s - 5000)).toBeLessThan(5); expect(q.off).toBeCloseTo(2, 0);
});
