/** t1041u: every building's flat roof is a walkable deck at its true height; walls stop at the roof and block aircraft below it */
import { buildLots, LANDMARKS, STATIONS, stationLevel, landmarkPieces } from '../../src/world/layout';
import { stationPieces, stationRoofs, hospitalCanopy, HOSPITAL_CANOPY_TOP, GLB_ROOFS } from '../../src/world/geo/roofs';
import { PROC } from '../../src/world/archSpec';
import { collide, newCar } from '../../src/world/physics';

describe('building roofs (world-rebuild)', () => {
  const lots = buildLots();
  test('every flat-roofed lot has a deck at roof height, and its wall is capped at the roof and blocks aircraft below it', () => {
    let flat = 0;
    for (const l of lots) { const m = l.house.model, y = l.house.y ?? 0, sc = l.house.scale; const ps = PROC[m]; const roofs = ps ? (ps.roof !== undefined ? [ps.roof] : []) : (GLB_ROOFS[m]?.deck?.tiers.map((t) => t.y) ?? []);
      const col: any = l.collider; expect(col.air).toBe(true); expect(Number.isFinite(col.maxY)).toBe(true);
      for (const r of roofs) { flat++; expect((l.decks ?? []).some((d) => Math.abs(d.top - (y + r * sc)) < 0.15)).toBe(true); }
      if (roofs.length && !ps) expect(col.maxY).toBeLessThanOrEqual(y + roofs[0] * sc); }
    expect(flat).toBeGreaterThan(400);
  });
  test('procedural roof heights equal the mesh roofs that were measured (walk-up / brick row were 0.4-0.6 m low)', () => { expect(PROC['proc-st-walkup'].roof).toBeCloseTo(10.1, 2); expect(PROC['proc-st-brickrow'].roof).toBeCloseTo(7.1, 2); expect(PROC['proc-el-hq'].roof).toBeDefined(); expect(PROC['proc-is-resort'].roof).toBeDefined(); });
  test('landmark buildings (shops, hangars, control tower) register roof decks at their true height', () => {
    const lp = landmarkPieces(); const tower = LANDMARKS.find((l) => l.model === 'control-tower')!; const want = (tower.y ?? 0) + GLB_ROOFS['control-tower'].deck!.tiers[0].y * tower.scale;
    expect(lp.decks.some((d) => Math.abs(d.top - want) < 0.15)).toBe(true); expect(LANDMARKS.filter((l) => l.model === 'corner-shop-block').length).toBeGreaterThan(0);
    expect(lp.decks.length).toBeGreaterThanOrEqual(LANDMARKS.filter((l) => GLB_ROOFS[l.model]?.deck).length);
  });
  test('the hospital: two roof tiers (15 m, 21 m) + the EMERGENCY canopy are decks; an aircraft is pushed off the wall below the roof and free above it', () => {
    const st = STATIONS.find((s) => s.kind === 'hospital')!; const y0 = stationLevel(st); const pc = stationPieces(st, y0);
    expect(pc.decks.map((d) => +(d.top - y0).toFixed(2)).sort((a, b) => a - b)).toEqual([HOSPITAL_CANOPY_TOP, 15, 21]); expect(stationRoofs('hospital', st.w, st.d)).toHaveLength(2); expect(hospitalCanopy(st.w, st.d)).toHaveLength(4);
    const heli = (y: number) => { const c = newCar(st.x, st.z, 0); c.y = y; return c; };
    const low = heli(y0 + 10); expect(collide(low, 3, pc.cols, true)).not.toBeNull(); // inside the wall below the roof: blocked (air = true)
    const over = heli(y0 + 15.7); expect(collide(over, 3, pc.cols.filter((c) => !(c.id ?? '').endsWith(':upper')), true)).toBeNull(); // landed on the roof: free
  });
});
