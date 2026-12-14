import fs from 'fs';
import { CONTRACTS, CONTRACT_DEFS, loadJob, saveJob, JOB_KEY, type ActiveJob } from '../../src/world/deliveries';
import { ROUTE_RULES as R, ROUTES_VERSION } from '../../src/world/deliveryRules';
import { BOARD_SPOT } from '../../src/world/spots';
import { routeInDistrict } from '../../src/world/route';
import { WORLD_VEHICLES } from '../../src/world/vehicles';
import frozen from '../../src/world/geo/frozenContracts.json';
import routes from '../../src/world/geo/deliveryRoutes.json';

const FZ = frozen as Record<string, { points: number; stopPoints: number[]; timeLimit: number | null; minSeconds: number; distance: number }>;
const h = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

describe('rebuilt-map delivery routes (t1040u)', () => {
  it('every contract uses the generated route (no fallback), with the right number of stops', () => {
    const R2 = (routes as any).contracts;
    for (const c of CONTRACTS) { const r = R2[c.id]; expect(r).toBeTruthy(); expect(c.pickup.id).toBe(r.pickup); expect(c.stops.map((s) => s.id)).toEqual(r.stops);
      const def = CONTRACT_DEFS[c.district][Number(c.id.split('-')[2])]; expect(c.stops.length).toBe(def[4]); expect(c.distance).toBe(r.distance); }
  });
  it('stops are spread: no clusters, every leg far enough apart, all inside the contract district and reachable by its roads', () => {
    for (const c of CONTRACTS) { const p = [BOARD_SPOT(c.district), c.pickup, ...c.stops];
      for (const s of p.slice(1)) expect(s.district).toBe(c.district);
      for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) expect(h(p[i], p[j])).toBeGreaterThanOrEqual(R.minApartInRoute * 0.75 - 1);
      for (let i = 2; i < p.length; i++) { const r = routeInDistrict(c.district, p[i - 1].x, p[i - 1].z, p[i].x, p[i].z); expect(r).not.toBeNull(); expect(r!.length).toBeGreaterThanOrEqual(R.minLeg); expect(r!.length / h(p[i - 1], p[i])).toBeLessThanOrEqual(2.5); }
    }
  });
  it('pay follows distance at the old pay per metre; anti-cheat floor and urgent timer keep their formulas; server bound holds', () => {
    const fastest = Math.max(...WORLD_VEHICLES.map((v) => v.top));
    for (const c of CONTRACTS) { const f = FZ[c.id]; const sum = c.stopPoints.reduce((a, b) => a + b, 0); expect(sum).toBe(c.points); expect(c.points).toBeLessThanOrEqual(R.maxPoints);
      const want = f.points * c.distance / f.distance; if (want <= R.maxPoints) expect(Math.abs(c.points - want)).toBeLessThanOrEqual(c.stopPoints.length + 1); else expect(c.points).toBeGreaterThan(R.maxPoints - 3);
      expect(c.distance).toBeGreaterThan(f.distance); // longer than the old-map routes
      expect(c.minSeconds).toBeGreaterThanOrEqual(R.minSecondsFloor); expect(c.minSeconds).toBeLessThanOrEqual(c.distance / fastest); // the fastest vehicle on the road is never refused
      if (f.timeLimit == null) expect(c.timeLimit).toBeNull(); else expect(c.timeLimit).toBe(Math.round(c.distance / R.urgentMps + R.urgentBase)); }
  });
  it('the pending migration carries exactly these contracts', () => {
    const sql = fs.readFileSync(__dirname + '/../../supabase/pending/20261205200000_world_contracts_rebuild.sql', 'utf8');
    for (const c of CONTRACTS) expect(sql).toContain(`('${c.id}', '${c.district}', '${c.type}', ${c.points}, ${c.timeLimit ?? 'null'}, ${c.minSeconds})`);
  });
  describe('saved jobs from the old routes', () => {
    const store: Record<string, string> = {}; const g = globalThis as any; const prev = g.localStorage;
    beforeAll(() => { g.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; }, removeItem: (k: string) => { delete store[k]; } }; });
    afterAll(() => { g.localStorage = prev; });
    const job: ActiveJob = { id: 'job-starter-0', day: '2026-12-05', stage: 'drop', stop: 0, startedAt: 1, loadedAt: 2, condition: 100, paidStops: 0, bonus: 0 };
    it('a job saved before this update is cancelled (and cleared), a fresh one survives a reload', () => {
      store[JOB_KEY] = JSON.stringify(job); expect(loadJob()).toBeNull(); expect(store[JOB_KEY]).toBeUndefined();
      saveJob(job); expect(JSON.parse(store[JOB_KEY]).rv).toBe(ROUTES_VERSION); expect(loadJob()?.id).toBe('job-starter-0');
    });
  });
});
