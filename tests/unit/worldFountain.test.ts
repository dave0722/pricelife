/** t1042u Meridian Fountain: it stands inside Meridian Plaza, clear of roads and lots, on flat graded ground; the rim decks / colliders and every jet landing are consistent */
import { areaAt, roadClear, onRoad, terrainY } from '../../src/world/geo/world';
import { buildLots } from '../../src/world/geo/lots';
import { FOUNTAIN, PROFILE, fountainColliders, fountainDecks, jetList, POOLS } from '../../src/world/fountainSpec';
import { obbContains } from '../../src/world/geo/math';
import { collide, newCar } from '../../src/world/physics';

const ring = (r: number, n = 36) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return { x: FOUNTAIN.x + Math.cos(a) * r, z: FOUNTAIN.z + Math.sin(a) * r }; });

describe('Meridian Fountain', () => {
  test('is placed inside Meridian Plaza and clear of roads and lots', () => {
    expect(areaAt(FOUNTAIN.x, FOUNTAIN.z)?.name).toBe('Meridian Plaza');
    expect(FOUNTAIN.R * 2).toBeGreaterThanOrEqual(25); expect(FOUNTAIN.R * 2).toBeLessThanOrEqual(40);
    for (const r of [FOUNTAIN.R, FOUNTAIN.apron, FOUNTAIN.padHalf + FOUNTAIN.padBlend]) for (const p of ring(r)) { expect(areaAt(p.x, p.z)?.name).toBe('Meridian Plaza'); expect(onRoad(p.x, p.z, 4)).toBe(false); expect(roadClear(p.x, p.z)).toBeGreaterThan(8); }
    for (const l of buildLots()) expect(Math.hypot(l.house.x - FOUNTAIN.x, l.house.z - FOUNTAIN.z)).toBeGreaterThan(FOUNTAIN.apron + 5);
  });
  test('stands on flat graded ground', () => {
    for (const r of [0, 10, 19.6, 30, 33]) for (const p of ring(r, 12)) expect(Math.abs(terrainY(p.x, p.z) - FOUNTAIN.level)).toBeLessThan(0.01);
  });
  test('profile is a closed-on-the-axis revolve inside the footprint', () => {
    expect(PROFILE[0][0]).toBeLessThanOrEqual(FOUNTAIN.R + 0.1); expect(Math.max(...PROFILE.map((p) => p[0]))).toBeLessThanOrEqual(FOUNTAIN.R + 0.1); expect(PROFILE[PROFILE.length - 1][0]).toBe(0);
  });
  test('rim decks cover the rim ring only; solid colliders cover the basin', () => {
    const decks = fountainDecks(); const at = (x: number, z: number) => decks.some((d) => x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && obbContains(d.obb, x, z));
    const rm = (FOUNTAIN.R + FOUNTAIN.rimIn) / 2; for (const p of ring(rm, 97)) expect(at(p.x, p.z)).toBe(true);
    for (const p of ring(FOUNTAIN.rimIn - 0.6, 37)) expect(at(p.x, p.z)).toBe(false); for (const p of ring(FOUNTAIN.R + 0.7, 37)) expect(at(p.x, p.z)).toBe(false);
    const c = fountainColliders()[0]; expect(c.r).toBeGreaterThanOrEqual(FOUNTAIN.R); expect(c.maxY).toBeLessThan(FOUNTAIN.level + FOUNTAIN.rimH); expect(c.maxY).toBeGreaterThan(FOUNTAIN.level + FOUNTAIN.rimH - 0.2);
  });
  test('every jet lands inside the pool under it', () => {
    for (const q of ['low', 'medium', 'high'] as const) { const jets = jetList(q); expect(jets.length).toBeGreaterThan(20); if (q === 'high') expect(jets.length).toBeLessThan(120);
      for (const j of jets) { if (j.group === 0) continue; const rEnd = Math.abs(j.r0 + j.range); const yEnd = j.y0 + j.dy; const pool = POOLS.find((p) => Math.abs(p[2] - yEnd) < 0.2)!; expect(pool).toBeTruthy(); expect(rEnd).toBeGreaterThan(pool[0] + 0.3); expect(rEnd).toBeLessThan(pool[1] - 0.3); } }
  });
  test('cars and walkers are pushed out of the basin; standing on the rim is not blocked', () => {
    const cols = fountainColliders(); const c = newCar(FOUNTAIN.x + 12, FOUNTAIN.z, 0); c.y = FOUNTAIN.level + 0.07; collide(c, 1, cols);
    expect(Math.hypot(c.x - FOUNTAIN.x, c.z - FOUNTAIN.z)).toBeGreaterThanOrEqual(FOUNTAIN.R);
    const w = newCar(FOUNTAIN.x + 18.5, FOUNTAIN.z, 0); w.y = FOUNTAIN.level + FOUNTAIN.rimH + 0.07; const x0 = w.x; expect(collide(w, 0.35, cols)).toBeNull(); expect(w.x).toBe(x0);
  });
});
