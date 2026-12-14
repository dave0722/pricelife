/**
 * Fixed, deterministic sidewalk spots per district for World activities (t926u): Price Hunt discovery points, the
 * delivery job board, and cargo pickup / drop-off addresses. Mid-block along the streets (never on a junction),
 * on the sidewalk, never in water. Same list on every device, so the server can name contracts and hunts by id.
 */
import { ROADS, JUNCTIONS, DECK_NONE, roadPoint, isWater, surfaceY, districtAt, DISTRICT_ORDER, onRoad, DEALERS } from './layout';
import type { DistrictId } from './districts';

export interface Spot { id: string; district: DistrictId; x: number; z: number; y: number; street: string }
/** WORLD REBUILD: mid-block sidewalk points along every street / avenue / lane (every ~150 m), never near a junction or on a deck */
function build(): Record<DistrictId, Spot[]> {
  const out = Object.fromEntries(DISTRICT_ORDER.map((d) => [d, [] as Spot[]])) as Record<DistrictId, Spot[]>;
  for (const r of ROADS) {
    if (r.kind === 'highway' || r.length < 60) continue; let k = 0;
    for (let s = 40; s < r.length - 30; s += 150, k++) { const p = roadPoint(r, s); if (p.deck !== DECK_NONE) continue; if (JUNCTIONS.some((j) => Math.abs(j.x - p.x) < 30 && Math.abs(j.z - p.z) < 30 && Math.hypot(j.x - p.x, j.z - p.z) < 24)) continue;
      for (const side of [1, -1]) { const lat = r.w / 2 + (r.walk > 0 ? r.walk * 0.55 : 1.2); const x = p.x - p.tz * side * lat, z = p.z + p.tx * side * lat; const d = districtAt(z, x);
        if (isWater(x, z) || isWater(x - p.tz * side * 3, z + p.tx * side * 3)) continue; const y = surfaceY(x, z); if (Math.abs(surfaceY(x - p.tz * side * 3, z + p.tx * side * 3) - y) > 1.2) continue;
        if (onRoad(x, z, -0.5)) continue;
        out[d].push({ id: `${d}:${r.id}:${k}:${side > 0 ? 'l' : 'r'}`, district: d, x, z, y, street: r.name }); } }
  }
  // interleave so consecutive picks are spread over different streets
  for (const d of DISTRICT_ORDER) { const a = out[d]; const by = new Map<string, Spot[]>(); for (const p of a) { const k = p.id.split(':')[1]; if (!by.has(k)) by.set(k, []); by.get(k)!.push(p); }
    const lists = [...by.values()]; const r: Spot[] = []; for (let i = 0; r.length < a.length; i++) for (const l of lists) { const q = l[(i * 5) % l.length] && l.splice((i * 5) % l.length, 1)[0]; if (q) r.push(q); else if (l.length) r.push(l.shift()!); }
    // the job board goes first: the spot nearest the district's first dealership (easy to find)
    const dl = DEALERS.find((q) => q.district === d); if (dl && r.length) { let bi = 0, bd = Infinity; r.forEach((p, i) => { const dd = Math.hypot(p.x - dl.x, p.z - dl.z); if (dd < bd) { bd = dd; bi = i; } }); r.unshift(r.splice(bi, 1)[0]); }
    out[d] = r; }
  return out;
}
export const SPOTS: Record<DistrictId, Spot[]> = build();
/** spot roles: [0] = job board, [1..8] = Price Hunts, the rest = cargo addresses */
export const BOARD_SPOT = (d: DistrictId) => SPOTS[d][0];
export const HUNT_SPOTS = (d: DistrictId) => SPOTS[d].slice(1, 9);
export const ADDRESS_SPOTS = (d: DistrictId) => SPOTS[d].slice(9);
