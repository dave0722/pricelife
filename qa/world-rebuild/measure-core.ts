/**
 * Playable-land measurement (world rebuild, spec PART 2 / TEST A). Same method for the old and the new world:
 *  1. Raster the world on a CELL x CELL m grid over the playable extent.
 *  2. A cell is PASSABLE when: it is land (not water, using the world's own isWater), it is not inside a static
 *     ground-level solid (building bodies, walls, fences, landmark footprints; district gates are treated as OPEN),
 *     and (strict metric) the ground slope there is <= MAX_SLOPE (30 deg) so cliffs / mountain faces count as scenery.
 *  3. Flood-fill (4-neighbour, also requiring the height step between neighbours <= 1.2 m) from the player spawn. Only
 *     cells reached from spawn count: islands of land you cannot get to, ocean, and unreachable lots are excluded.
 *  4. Each reached cell is credited to the district the game itself reports at that point (districtAt), with the
 *     airport rectangle reported separately (it is inside a district).
 * Reports m^2 per district: reachable (strict), reachable (no slope cap), and road-served (strict and <= 60 m from a road).
 */
export interface Probe {
  extent: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawn: { x: number; z: number };
  isWater(x: number, z: number): boolean;
  surfaceY(x: number, z: number): number;
  solid(x: number, z: number): boolean;
  district(x: number, z: number): string;
  inAirport(x: number, z: number): boolean;
  roadDist(x: number, z: number): number;
}
export const CELL = 2, MAX_SLOPE = Math.tan((30 * Math.PI) / 180), MAX_STEP = 1.2, ROAD_SERVED = 60;
export function measure(p: Probe) {
  const { minX, maxX, minZ, maxZ } = p.extent; const nx = Math.floor((maxX - minX) / CELL), nz = Math.floor((maxZ - minZ) / CELL);
  const N = nx * nz; const y = new Float32Array(N); const land = new Uint8Array(N); const steep = new Uint8Array(N);
  const cx = (i: number) => minX + (i + 0.5) * CELL, cz = (j: number) => minZ + (j + 0.5) * CELL;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, x = cx(i), z = cz(j); y[k] = p.surfaceY(x, z); land[k] = !p.isWater(x, z) && !p.solid(x, z) ? 1 : 0; }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; const a = y[j * nx + Math.max(0, i - 1)], b = y[j * nx + Math.min(nx - 1, i + 1)], c = y[Math.max(0, j - 1) * nx + i], d = y[Math.min(nz - 1, j + 1) * nx + i];
    steep[k] = Math.hypot((b - a) / (2 * CELL), (d - c) / (2 * CELL)) > MAX_SLOPE ? 1 : 0; }
  const fill = (strict: boolean) => { const seen = new Uint8Array(N); const si = Math.floor((p.spawn.x - minX) / CELL), sj = Math.floor((p.spawn.z - minZ) / CELL); const q = new Int32Array(N); let h = 0, t = 0; const s0 = sj * nx + si; seen[s0] = 1; q[t++] = s0;
    while (h < t) { const k = q[h++]; const i = k % nx, j = (k - i) / nx; const nb = [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, j > 0 ? k - nx : -1, j < nz - 1 ? k + nx : -1];
      for (const m of nb) { if (m < 0 || seen[m] || !land[m] || (strict && steep[m]) || Math.abs(y[m] - y[k]) > MAX_STEP) continue; seen[m] = 1; q[t++] = m; } }
    return seen; };
  const strict = fill(true), loose = fill(false); const A = CELL * CELL;
  const out: Record<string, { strict: number; loose: number; roadServed: number; landInDistrict: number }> = {};
  const add = (d: string) => (out[d] ??= { strict: 0, loose: 0, roadServed: 0, landInDistrict: 0 });
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i, x = cx(i), z = cz(j); const d = p.inAirport(x, z) ? 'airport' : p.district(x, z); const o = add(d);
    if (!p.isWater(x, z)) o.landInDistrict += A; if (loose[k]) o.loose += A; if (strict[k]) { o.strict += A; if (p.roadDist(x, z) <= ROAD_SERVED) o.roadServed += A; } }
  const tot = { strict: 0, loose: 0, roadServed: 0, landInDistrict: 0 }; for (const v of Object.values(out)) for (const k of Object.keys(tot) as (keyof typeof tot)[]) tot[k] += v[k];
  return { cell: CELL, maxSlopeDeg: 30, maxStep: MAX_STEP, roadServedM: ROAD_SERVED, byDistrict: out, total: tot };
}
