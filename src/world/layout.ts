/**
 * PRICELIFE WORLD map (WORLD REBUILD, Dec 2026): one continuous mainland + Billionaire Island, generated in src/world/geo/:
 *   region.ts  coastline (signed-distance field), Meadow River, island, polygon districts, natural terrain, airport plateau
 *   roads.ts   the road network: arterials (Coast Highway loop, Bay Boulevard, Heights Parkway, Elite Expressway (elevated),
 *              Ridge Tunnel Road, Crown Bridge to the island, Airport Road), per-district street patterns (old irregular
 *              Starter blocks, Suburban collectors + curving pods + cul-de-sacs, rotated Downtown grid, contour-following
 *              Luxury Hills lanes + estate courts, Elite ring boulevards, Island loop + marina), junctions, graph
 *   world.ts   carved terrain, drivable surface (bridges, elevated, tunnel), gates where roads cross district borders, walls
 *   places.ts  spawn garage, dealerships, stations, landmarks, marina, summit;  lots.ts  oriented lots along every road
 * This module is the stable API the scene, map, traffic, HUD and tests import. Metres; X east, Z south (north = -Z), Y up.
 */
import type { Collider } from './physics';
import { DISTRICTS, type DistrictId } from './districts';
import { WORLD_EXTENT } from './bounds';
import {
  ROADS, JUNCTIONS, NODES, EDGES, GATES, DECK_NONE, DECK_BRIDGE, DECK_ELEVATED, DECK_TUNNEL, districtOf, wallColliders as geoWalls, gateColliders as geoGates, nearestGate as geoNearestGate,
  terrainY, surfaceY, sidewalkLift, natY, isWater, onRoad, onGroundRoad, onOtherGroundRoad, inTunnel, onDeck, streetNameAt, roadNear, AIRPORT, RUNWAYS, APRON, CROWN_BRIDGE, AREAS, WATER_Y, GATE_PANEL_R, areaAt,
} from './geo/world';
import { SPAWN, LANDMARKS, DEALERS, STATIONS, STATION_APRON, stationLevel, MARINA, MARINA_SLIPS, SUMMIT, SUMMIT_Y, PARK, FOOT, BRIDGE_POI, TUNNEL_POI, RUNWAY_POI, GARAGE, GARAGE_APRON, type Place, type Dealer, type Station } from './geo/places';
import { buildLots, type Lot, type Deck } from './geo/lots';
import { glbRoofPieces } from './geo/roofs';
import { DIMS } from './footprints';
import { rng, sm, clamp } from './geo/math';
export { WORLD_EXTENT, WORLD_CEILING, FLY_CLEAR, GATE_Z } from './bounds';
export { ROADS, JUNCTIONS, NODES, EDGES, GATES, DECK_NONE, DECK_BRIDGE, DECK_ELEVATED, DECK_TUNNEL, terrainY, surfaceY, sidewalkLift, natY, isWater, onRoad, onGroundRoad, onOtherGroundRoad, inTunnel, onDeck, roadNear, AIRPORT, RUNWAYS, APRON, CROWN_BRIDGE, AREAS, WATER_Y, GATE_PANEL_R, areaAt, districtOf };
export { SPAWN, LANDMARKS, DEALERS, STATIONS, STATION_APRON, stationLevel, MARINA, MARINA_SLIPS, SUMMIT, SUMMIT_Y, PARK, FOOT, BRIDGE_POI, TUNNEL_POI, RUNWAY_POI, GARAGE, GARAGE_APRON, buildLots, rng, sm, clamp };
export type { Place, Dealer, Station, Lot, Deck };
export { KIND, roadPoint, nearestOn, type Road, type Junction } from './geo/roads';
export { DISTRICT_POLY, DISTRICT_LABEL, BORDERS, MAINLAND, ISLAND, MILITARY_LAND, MILITARY_BASE, MILITARY_AIRSPACE, MILITARY_RUNWAY, RIVER_PTS, RIVER, riverK, riverNear, coastDist, inAirportRect, inMilitaryBase, inMilitaryAirspace } from './geo/region';
export { wallSegments, PAD_LIST, roadClear } from './geo/world';

/** geography version: bump when world coordinates change meaning (saved poses from an older geography are reset to the garage) */
export const GEO_VERSION = 2;
export const CURB = 0.15, WALK = 2.5;
export const DISTRICT_ORDER: DistrictId[] = ['starter', 'suburban', 'downtown', 'hills', 'island', 'elite'];
export const DISTRICT_NAME: Record<string, string> = Object.fromEntries(DISTRICTS.map((d) => [d.id, d.name]));
/** district at a point. Legacy argument order (z first) kept for every caller; x is required for a correct answer. */
export function districtAt(z: number, x = 0): DistrictId { return districtOf(x, z); }
export const curveNameAt = (x: number, z: number): string | null => streetNameAt(x, z);
export { streetNameAt };

// ---------------------------------------------------------------- private airport ($20B gate on the east fence, on Airport Road)
export const AIRPORT_GATE_ON = process.env.EXPO_PUBLIC_NO_AIRPORT !== '1';
export const AIRPORT_GATE = { x: AIRPORT.x1, z: -760, half: 9, required: 0 };
export const MILITARY_GATE = { x: 240, z: -1405, half: 9 };
export const MILITARY_CARD_SPOT = { x: 86, z: -1028 };
export const RUNWAY = { ...RUNWAYS[0] };
export const inAirport = (x: number, z: number, pad = 0) => x > AIRPORT.x0 - pad && x < AIRPORT.x1 + pad && z < AIRPORT.z0 + pad && z > AIRPORT.z1 - pad;
export const onRunway = (x: number, z: number, pad = 0) => RUNWAYS.some((r) => Math.abs(x - r.x) < r.w / 2 + pad && z < r.z0 + pad && z > r.z1 - pad);
export const inPark = (x: number, z: number, pad = 0) => { const a = areaAt(x, z); return !!a && (a.kind === 'park' || a.kind === 'golf') || (pad > 0 && x > PARK.x0 - pad && x < PARK.x1 + pad && z > PARK.z0 - pad && z < PARK.z1 + pad && !!areaAt((PARK.x0 + PARK.x1) / 2, (PARK.z0 + PARK.z1) / 2)); };

// ---------------------------------------------------------------- colliders
const box = (minX: number, maxX: number, minZ: number, maxZ: number, id: string, layer: 'ground' | 'all' = 'ground', extra: Partial<Collider> = {}): Collider => ({ kind: 'box', minX, maxX, minZ, maxZ, id, layer, ...extra }) as Collider;
/** the shut doors of one district: a bar across every road where it crosses into the district (removed on unlock) */
export function gateColliders(id: DistrictId): Collider[] { return geoGates(id) as Collider[]; }
/** the rest of that district's border (land and sea), between the road openings (removed on unlock) */
export function wallColliders(id: DistrictId): Collider[] { return geoWalls(id) as Collider[]; }
export function nearestGate(x: number, z: number, locked: (d: DistrictId) => boolean) { return geoNearestGate(x, z, locked); }
/** placed-model footprint as an oriented box */
export function footBox(p: Place, id: string): Collider { const [fw, fd] = FOOT[p.model] ?? [4, 4]; return { kind: 'obb', x: p.x, z: p.z, hx: (fw * p.scale) / 2, hz: (fd * p.scale) / 2, h: p.rotY, id }; }
/** t1041u: landmark buildings (garage, shops, diner, church, towers, hangars, lighthouse, ...) = wall colliders up to the roof + walkable roof decks; parked jets stay plain footprints */
let _lmp: { decks: Deck[]; cols: Collider[] } | null = null;
export function landmarkPieces(): { decks: Deck[]; cols: Collider[] } {
  if (_lmp) return _lmp; const decks: Deck[] = [], cols: Collider[] = [];
  for (const l of LANDMARKS) { const [fw, fd] = FOOT[l.model] ?? [4, 4]; const id = `landmark:${l.model}`; if (l.model === 'business-jet') { const gy = l.y ?? terrainY(l.x, l.z); cols.push({ ...footBox(l, id), minY: gy - 1, maxY: gy + 5.5 }); continue; }
    const foot = { x: l.x, z: l.z, hx: (fw * l.scale) / 2, hz: (fd * l.scale) / 2, h: l.rotY }; const pc = glbRoofPieces(l.model, { ...l, y: l.y ?? terrainY(l.x, l.z) }, foot, id, DIMS[l.model]?.[2] ?? 10); decks.push(...pc.decks); cols.push(...pc.cols); }
  return (_lmp = { decks, cols }); }
/** rails along bridge / elevated decks, tunnel walls, expressway pillars */
export function deckRails(): Collider[] {
  const c: Collider[] = [];
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) { const dk = Math.max(r.deck[i], r.deck[i + 1]); if (dk === DECK_NONE) continue;
    const a = r.pts[i], b = r.pts[i + 1]; const L = Math.hypot(b.x - a.x, b.z - a.z); if (L < 0.5) continue; const tx = (b.x - a.x) / L, tz = (b.z - a.z) / L; const y = (r.ys[i] + r.ys[i + 1]) / 2;
    const lat = r.w / 2 + r.walk + 0.4; const h = Math.atan2(tx, tz);
    for (const sd of [-1, 1]) { const x = (a.x + b.x) / 2 - tz * sd * lat, z = (a.z + b.z) / 2 + tx * sd * lat;
      if (dk === DECK_TUNNEL) c.push({ kind: 'obb', x, z, hx: 0.4, hz: L / 2 + 0.3, h, id: 'tunnel-wall', maxY: y + 6.5 });
      else if (y - terrainY(x, z) > 1.2 || dk === DECK_BRIDGE) c.push({ kind: 'obb', x, z, hx: 0.4, hz: L / 2 + 0.3, h, id: 'rail', minY: y - 3 }); } }
  for (const p of expresswayPillars()) c.push({ kind: 'circle', x: p.x, z: p.z, r: 1.1, id: 'pillar', layer: 'ground', maxY: terrainY(p.x, p.z) + p.lift - 3 }); // t1203u: top = deck - 3 (p.ground is clamped at WATER_Y-6, which pushed deep-water pier colliders up through the deck and pinned cars on Fort Price Causeway)
  return c;
}
/** pillars under the elevated expressway and long viaducts (every ~20 m, never on a street below) */
export function expresswayPillars(): { x: number; z: number; lift: number; ground: number; heading: number }[] {
  const out: { x: number; z: number; lift: number; ground: number; heading: number }[] = [];
  for (const r of ROADS) { let acc = 0; for (let i = 1; i < r.pts.length; i++) { acc += Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z); if (acc < 20) continue;
    const dk = r.deck[i]; if (dk !== DECK_ELEVATED && dk !== DECK_BRIDGE) continue; const p = r.pts[i]; const g = terrainY(p.x, p.z); const lift = r.ys[i] - g; if (lift < 2.5) continue;
    if (onGroundRoad(p.x, p.z, 2.5)) continue; acc = 0; const q = r.pts[i - 1]; out.push({ x: p.x, z: p.z, lift, ground: Math.max(g, WATER_Y - 6), heading: Math.atan2(p.x - q.x, p.z - q.z) }); } }
  return out;
}
export function staticColliders(lots: Lot[]): Collider[] {
  const c: Collider[] = lots.flatMap((l) => [l.collider, ...(l.solids ?? [])]);
  const e = 12;
  c.push(box(WORLD_EXTENT.minX - e, WORLD_EXTENT.minX, WORLD_EXTENT.minZ - e, WORLD_EXTENT.maxZ + e, 'edge', 'all'));
  c.push(box(WORLD_EXTENT.maxX, WORLD_EXTENT.maxX + e, WORLD_EXTENT.minZ - e, WORLD_EXTENT.maxZ + e, 'edge', 'all'));
  c.push(box(WORLD_EXTENT.minX - e, WORLD_EXTENT.maxX + e, WORLD_EXTENT.maxZ, WORLD_EXTENT.maxZ + e, 'edge', 'all'));
  c.push(box(WORLD_EXTENT.minX - e, WORLD_EXTENT.maxX + e, WORLD_EXTENT.minZ - e, WORLD_EXTENT.minZ, 'edge', 'all'));
  c.push(...landmarkPieces().cols);
  c.push(...deckRails());
  return c;
}
void JUNCTIONS; void roadNear; void CROWN_BRIDGE; void APRON; void AREAS; void STATIONS; void MARINA; void SUMMIT; void sm; void clamp;
