/**
 * WORLD REBUILD — named places on the new geography: the starter garage (spawn), the 12 dealerships (same ids, names and
 * tiers as before), the three emergency stations, landmarks, marina slips, summit overlook, park and airport buildings.
 * Every place sits on a real road frontage found by searching the road network (no fixed grid offsets).
 */
import { obbOverlap, Grid, type OBB2, type P } from './math';
import { ROADS, JUNCTIONS, KIND, DECK_NONE, roadPoint, terrainY, natY, surfaceY, roadClear, districtOf, coastDist, riverK, inAirportRect, AREAS, APRON, AIRPORT, RUNWAYS, CROWN_BRIDGE, DISTRICT_LABEL, addPad, WATER_Y, type Road } from './world';
import { pointInPoly } from './math';
import { DIMS } from '../footprints';
import { PROC_DIMS } from '../archSpec';
import type { DistrictId } from '../districts';

export interface Place { model: string; x: number; z: number; rotY: number; scale: number; y?: number }
export const FOOT: Record<string, [number, number]> = Object.fromEntries(Object.entries({ ...DIMS, ...PROC_DIMS }).map(([k, v]) => [k, [v[0], v[1]]]));
/** reserved footprints (places first, then lots must avoid them) */
export const RESERVED: OBB2[] = []; export const RES_GRID = new Grid<OBB2>(48);
export function reserve(o: OBB2) { const r = Math.hypot(o.hx, o.hz); RESERVED.push(o); RES_GRID.add(o, o.x - r, o.z - r, o.x + r, o.z + r); }
export function reservedHit(o: OBB2, pad = 2): boolean { const r = Math.hypot(o.hx, o.hz) + pad; for (const q of RES_GRID.query(o.x - r, o.z - r, o.x + r, o.z + r)) if (obbOverlap(q, o, pad)) return true; return false; }
const inAreas = (x: number, z: number, kinds: string[]) => AREAS.some((a) => kinds.includes(a.kind) && pointInPoly(x, z, a.poly));

export interface Front { road: Road; s: number; side: number; x: number; z: number; rotY: number; y: number; kx: number; kz: number; tx: number; tz: number; nx: number; nz: number; obb: OBB2 }
/** the lot rectangle (w along the road, d deep) on `side` of road r at arc length s, `extra` m behind the pavement */
export function frontAt(r: Road, s: number, side: number, w: number, d: number, extra: number): Front {
  const p = roadPoint(r, s); const nx = -p.tz * side, nz = p.tx * side; const off = r.w / 2 + r.walk + extra + d / 2;
  const x = p.x + nx * off, z = p.z + nz * off; const rotY = Math.atan2(-nx, -nz);
  return { road: r, s, side, x, z, rotY, y: terrainY(x, z), kx: p.x + nx * (r.w / 2 + r.walk), kz: p.z + nz * (r.w / 2 + r.walk), tx: p.tx, tz: p.tz, nx, nz, obb: { x, z, hx: w / 2, hz: d / 2, h: rotY } };
}
export const corners = (o: OBB2, k = 1): P[] => { const c = Math.cos(o.h), sn = Math.sin(o.h); return [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([a, b]) => ({ x: o.x + (a * o.hx * k) * c + (b * o.hz * k) * sn, z: o.z - (a * o.hx * k) * sn + (b * o.hz * k) * c })); };
/** Dense grid of sample points covering an OBB (edges + interior every <= step m) so roads cannot slip between corners. */
export const obbSamples = (o: OBB2, step = 3): P[] => {
  const c = Math.cos(o.h), sn = Math.sin(o.h);
  const nx = Math.max(2, Math.ceil((o.hx * 2) / step));
  const nz = Math.max(2, Math.ceil((o.hz * 2) / step));
  const out: P[] = [];
  for (let ix = 0; ix <= nx; ix++) {
    const lx = -o.hx + (2 * o.hx * ix) / nx;
    for (let iz = 0; iz <= nz; iz++) {
      const lz = -o.hz + (2 * o.hz * iz) / nz;
      out.push({ x: o.x + lx * c + lz * sn, z: o.z - lx * sn + lz * c });
    }
  }
  return out;
};
export interface SiteOpts { district?: DistrictId | null; near: P; w: number; d: number; extra?: number; maxSlope?: number; kinds?: string[]; maxDist?: number; allowAreas?: string[]; airport?: boolean; minRoadLen?: number }
/** the valid frontage nearest `near` (or null) */
const BBS = new Map<Road, number[]>(); const BB = (r: Road) => { let b = BBS.get(r); if (!b) { b = [1e9, 1e9, -1e9, -1e9]; for (const p of r.pts) { b[0] = Math.min(b[0], p.x); b[1] = Math.min(b[1], p.z); b[2] = Math.max(b[2], p.x); b[3] = Math.max(b[3], p.z); } BBS.set(r, b); } return b; };
export const SITE_DBG: Record<string, number> = {};
const why = (k: string) => { SITE_DBG[k] = (SITE_DBG[k] ?? 0) + 1; };
export function findSite(o: SiteOpts): Front | null {
  const extra = o.extra ?? 4, maxD = o.maxDist ?? 900; let best: Front | null = null, bd = 1e18;
  const order = ROADS.map((r) => { const b = BB(r); return { r, d: Math.hypot(Math.max(b[0] - o.near.x, 0, o.near.x - b[2]), Math.max(b[1] - o.near.z, 0, o.near.z - b[3])) }; }).sort((a, b) => a.d - b.d);
  for (const { r, d: rd } of order) { if (rd > maxD || rd > bd + 40) break; if (o.kinds && !o.kinds.includes(r.kind)) continue; if ((o.minRoadLen ?? 0) > r.length) continue;
    for (let s = 14; s < r.length - 14; s += 9) { const p = roadPoint(r, s); const dd = Math.hypot(p.x - o.near.x, p.z - o.near.z); if (dd > maxD || dd > bd + 40) continue; if (p.deck !== DECK_NONE) continue;
      if (JUNCTIONS.some((j) => Math.abs(j.x - p.x) < 40 && Math.abs(j.z - p.z) < 40 && Math.hypot(j.x - p.x, j.z - p.z) < o.w / 2 + 16)) continue;
      for (const side of [-1, 1]) { const f = frontAt(r, s, side, o.w, o.d, extra); const dc = Math.hypot(f.x - o.near.x, f.z - o.near.z); if (dc >= bd) continue;
        if (o.district && districtOf(f.x, f.z) !== o.district) { why('d'); continue; } if (!o.airport && inAirportRect(f.x, f.z, 30)) continue;
        const cs = corners({ ...f.obb, hx: f.obb.hx - 1, hz: f.obb.hz - 1 }); const pts = obbSamples({ ...f.obb, hx: Math.max(0.5, f.obb.hx - 1), hz: Math.max(0.5, f.obb.hz - 1) }, 3); const bad = pts.map((c) => coastDist(c.x, c.z) < 8 ? 'cw' : riverK(c.x, c.z) > 0.01 ? 'cr' : roadClear(c.x, c.z) < 0.2 ? 'cc' : inAreas(c.x, c.z, ['park', 'golf', 'forest', 'beach', 'plaza', 'marina', 'port', 'industrial', 'reserved'].filter((k) => !(o.allowAreas ?? []).includes(k))) ? 'ca' : '').find((q) => q); if (bad) { why(bad); continue; }
        const ys = cs.map((c) => natY(c.x, c.z)); if (Math.max(...ys) - Math.min(...ys) > (o.maxSlope ?? 6) || Math.min(...ys) < WATER_Y + 1.5) { why('s'); continue; }
        if (reservedHit(f.obb, 4)) { why('r'); continue; } best = f; bd = dc; } } }
  return best;
}
/** claim a site: reserve its footprint and grade a level pad level with the kerb */
function claim(f: Front, padExtra = 0): Front { reserve(f.obb); const level = roadPoint(f.road, f.s).y + 0.15; addPad({ x: f.x, z: f.z, hx: f.obb.hx + 2, hz: f.obb.hz + 2 + padExtra, h: f.obb.h, level, blend: 10 }); f.y = level; return f; }
const placeAt = (model: string, f: Front, scale = 1, dx = 0, dz = 0): Place => { const c = Math.cos(f.rotY), sn = Math.sin(f.rotY); const x = f.x + dx * c + dz * sn, z = f.z - dx * sn + dz * c; return { model, x, z, rotY: f.rotY, scale, y: terrainY(x, z) }; };
const fail = (what: string): never => { throw new Error(`world places: no site for ${what} ${JSON.stringify(SITE_DBG)}`); };

// ---------------------------------------------------------------- spawn: the starter garage
const garageF = claim(findSite({ district: 'starter', near: { x: -860, z: 600 }, w: 26, d: 22, extra: 3, maxSlope: 3, kinds: ['street'] }) ?? fail('garage'));
/** car spawn: on the road in front of the garage, facing along it */
export const SPAWN = { x: garageF.kx - garageF.nx * (garageF.road.w / 2 + garageF.road.walk - garageF.road.w / 4), z: garageF.kz - garageF.nz * (garageF.road.w / 2 + garageF.road.walk - garageF.road.w / 4), heading: Math.atan2(-garageF.tx, -garageF.tz) };
export const GARAGE = { x: garageF.x, z: garageF.z, rotY: garageF.rotY };

/** clean paved service apron in front of the multi-bay Auto Mechanic & Customs Shop (t1191u) */
export const GARAGE_APRON = { x: garageF.x + 7.5 * Math.sin(garageF.rotY), z: garageF.z + 7.5 * Math.cos(garageF.rotY), heading: garageF.rotY };
export const LANDMARKS: Place[] = [];
const land = (model: string, scale: number, o: Omit<SiteOpts, 'w' | 'd'>, wMul = 1) => { const [fw, fd] = FOOT[model] ?? [10, 10]; const f = findSite({ ...o, w: fw * scale * wMul + 2, d: fd * scale + 2 }); if (!f) { console.warn('world places: skipped', model); return null; } claim(f); const p = placeAt(model, f, scale); LANDMARKS.push(p); return p; };
// Starter: the corner shop + diner near the garage; Old Port containers
land('corner-shop-block', 0.9, { district: 'starter', near: { x: garageF.x + 60, z: garageF.z } }); land('roadside-diner', 0.95, { district: 'starter', near: { x: garageF.x - 70, z: garageF.z + 40 } });
land('corner-shop-block', 0.9, { district: 'starter', near: { x: -600, z: 820 } });
// Suburban Heights: church on the hill, the Heights Plaza strip
land('village-church', 1, { district: 'suburban', near: { x: 380, z: 700 } }); land('corner-shop-block', 1, { district: 'suburban', near: { x: 150, z: 380 } }); land('roadside-diner', 1.1, { district: 'suburban', near: { x: 200, z: 360 } });
// Downtown: Market Street shopping row + billboard tower by Civic Plaza
for (let i = 0; i < 6; i++) land('corner-shop-block', 1.05, { district: 'downtown', near: { x: -60 + (i - 2.5) * 40, z: -200 }, kinds: ['avenue', 'street'] });
land('billboard-tower', 1.2, { district: 'downtown', near: { x: 40, z: -60 } });
// Luxury Hills: water tower + chapel; lighthouse at the end of Lighthouse Road (Starter's west cape)
land('water-tower', 1.4, { district: 'hills', near: { x: -980, z: -250 }, maxSlope: 9 }); land('village-church', 0.9, { district: 'hills', near: { x: -860, z: -120 }, maxSlope: 9 });
{ const lr = ROADS.find((r) => r.name === 'Lighthouse Road'); if (lr) { const cand = [[0, 12], [lr.length, lr.length - 12]].map(([a, b]) => { const p = roadPoint(lr, a), q = roadPoint(lr, b); return { x: p.x + (p.x - q.x) * 2.1, z: p.z + (p.z - q.z) * 2.1 }; }); const { x, z } = cand.map((c) => ({ ...c, k: roadClear(c.x, c.z) })).sort((a, b) => b.k - a.k)[0]; /* the dead end (the cape), not the junction end */ const lh = { model: 'lighthouse', x, z, rotY: 0, scale: 1, y: terrainY(x, z) }; LANDMARKS.push(lh); reserve({ x, z, hx: 6, hz: 6, h: 0 }); } }

// ---------------------------------------------------------------- dealerships (2 per district, same ids / names / tiers)
export interface Dealer { id: string; district: DistrictId; name: string; x: number; z: number; rotY: number; tiers: number[]; scale: number }
const DEALER_DEF: [string, DistrictId, string, number[], P][] = [
  ['d-starter-1', 'starter', 'Penny Motors', [0, 1], { x: garageF.x + 160, z: garageF.z - 60 }], ['d-starter-2', 'starter', 'Corner Cars', [0, 1], { x: -560, z: 620 }],
  ['d-suburban-1', 'suburban', 'Heights Auto', [2], { x: 140, z: 260 }], ['d-suburban-2', 'suburban', 'Family Fleet', [2], { x: 760, z: 620 }],
  ['d-downtown-1', 'downtown', 'Skyline Showroom', [3, 4], { x: -260, z: -140 }], ['d-downtown-2', 'downtown', 'Market Street Motors', [3, 4], { x: 260, z: -330 }],
  ['d-hills-1', 'hills', 'Summit Exotics', [5, 6], { x: -820, z: -160 }], ['d-hills-2', 'hills', 'Ridge Road Rally', [5, 6], { x: -1250, z: 60 }],
  ['d-island-1', 'island', 'Marina Marques', [7, 8], { x: -1050, z: -1620 }], ['d-island-2', 'island', 'Causeway Collection', [7, 8], { x: -760, z: -1420 }],
  ['d-elite-1', 'elite', 'Runway Rarities', [9], { x: 640, z: -760 }], ['d-elite-2', 'elite', 'Orbit Motors', [9], { x: 980, z: -900 }],
];
const DEALER_SCALE = 1.35, DEALER_EXTRA = 15;
export const DEALERS: Dealer[] = (globalThis as any).__noDealers ? [] : DEALER_DEF.map(([id, district, name, tiers, near]) => { for (const k in SITE_DBG) delete SITE_DBG[k]; const [fw, fd] = FOOT['corner-shop-block'] ?? [20, 14]; const sc = DEALER_SCALE;
  const f = findSite({ district, near, w: fw * sc + 6, d: fd * sc + DEALER_EXTRA, extra: 0, maxSlope: 7, kinds: ['avenue', 'street', 'highway', 'lane'], maxDist: 1500 }) ?? fail(id);
  claim(f); const back = DEALER_EXTRA / 2; const c = Math.cos(f.rotY), sn = Math.sin(f.rotY); const x = f.x - back * sn, z = f.z - back * c; void c;
  if (id !== 'd-downtown-1') LANDMARKS.push({ model: 'corner-shop-block', x, z, rotY: f.rotY, scale: sc, y: f.y }); return { id, district, name, x, z, rotY: f.rotY, tiers, scale: sc }; });

// ---------------------------------------------------------------- emergency stations (Starter): building + 14 m apron toward the street
export interface Station { id: string; kind: 'fire' | 'police' | 'hospital'; name: string; x: number; z: number; rotY: number; w: number; d: number }
export const STATION_APRON = 14;
const STATION_LEVEL = new Map<string, number>();
export const STATIONS: Station[] = (globalThis as any).__noDealers ? [] : ([['st-fire', 'fire', 'Fire Station 1', 26, { x: garageF.x - 200, z: garageF.z - 120 }], ['st-police', 'police', 'Police HQ', 28, { x: garageF.x + 220, z: garageF.z + 80 }], ['st-hospital', 'hospital', 'City Hospital', 32, { x: garageF.x + 40, z: garageF.z - 260 }]] as const).map(([id, kind, name, w, near]) => {
  const d = 16; const f = findSite({ district: 'starter', near, w: w + 5, d: d + STATION_APRON + 3, extra: 0, maxSlope: 4, kinds: ['street', 'avenue'] }) ?? fail(id); claim(f);
  const back = (STATION_APRON + 3) / 2; const x = f.x - back * Math.sin(f.rotY), z = f.z - back * Math.cos(f.rotY); STATION_LEVEL.set(id, f.y); return { id, kind, name, x, z, rotY: f.rotY, w, d }; });
export const stationLevel = (st: Station): number => STATION_LEVEL.get(st.id) ?? natY(st.x, st.z);

// ---------------------------------------------------------------- Billionaire Island marina (west shore) + boathouses
const marinaArea = AREAS.find((a) => a.id === 'island-marina')!;
export const MARINA_SLIPS: { x: number; z: number; coast: number; dir: P }[] = (() => { const out: { x: number; z: number; coast: number; dir: P }[] = []; const cz = -1650;
  for (const z of [cz - 60, cz - 25, cz + 10, cz + 45]) { let x = -1100; while (x > -1500 && natY(x, z) > WATER_Y) x -= 1; out.push({ x, z, coast: x, dir: { x: -1, z: 0 } }); } return out; })();
export const MARINA = { x: MARINA_SLIPS[1].coast, z: MARINA_SLIPS[1].z };
for (const m of MARINA_SLIPS) { const x = m.coast + 10, z = m.z; LANDMARKS.push({ model: 'boathouse', x, z, rotY: Math.PI / 2, scale: 1.4, y: terrainY(x, z) }); reserve({ x, z, hx: 9, hz: 9, h: 0 }); }
void marinaArea;
// Old Port: container stacks on the quay
{ const op = AREAS.find((a) => a.id === 'old-port')!; let n = 0; for (let z = 290; z < 450 && n < 8; z += 16) for (let x = -1300; x < -1160 && n < 8; x += 30) { if (!pointInPoly(x, z, op.poly) || roadClear(x, z) < 6 || coastDist(x, z) < 10) continue; LANDMARKS.push({ model: 'container-stack-40-ft-two-high', x, z, rotY: 0, scale: 1, y: terrainY(x, z) }); reserve({ x, z, hx: 7, hz: 3, h: 0 }); n++; } }

// ---------------------------------------------------------------- summit overlook: the highest point beside a hills road
export const SUMMIT = (() => { let best = { x: 0, z: 0, y: -1e9, r: ROADS[0], s: 0 }; for (const r of ROADS) { if (r.district !== 'hills') continue; for (let s = 0; s < r.length; s += 10) { const p = roadPoint(r, s); if (p.y > best.y && p.deck === DECK_NONE && !inAirportRect(p.x, p.z, 50)) best = { x: p.x, z: p.z, y: p.y, r, s }; } }
  for (const side of [1, -1]) { const f = frontAt(best.r, best.s, side, 30, 30, 2); if (!reservedHit(f.obb, 1) && corners(f.obb).every((c) => roadClear(c.x, c.z) > 0.5)) { claim(f); return { x: f.x, z: f.z, road: best.r.name }; } }
  return { x: best.x + 25, z: best.z, road: best.r.name }; })();
export const SUMMIT_Y = () => terrainY(SUMMIT.x, SUMMIT.z);

// ---------------------------------------------------------------- airport (two runways on the north plateau) buildings
export const AIRPORT_PLACES: Place[] = [
  // International Airport enterable terminal, ATC tower, animated hangars, cargo & parked fleet are built in airport.ts
  ...[-135, 135].map((dz) => ({ model: 'business-jet', x: APRON.x - 34, z: APRON.z + dz, rotY: Math.PI / 2, scale: 1 })),
].map((p) => ({ ...p, y: terrainY(p.x, p.z) }));
for (const p of AIRPORT_PLACES) LANDMARKS.push(p);
export const PARK = (() => { const a = AREAS.find((q) => q.id === 'meadow-park')!; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of a.poly) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); } return { x0, x1, z0, z1, name: a.name }; })();
export const BRIDGE_POI = { x: CROWN_BRIDGE.x, z: (CROWN_BRIDGE.z0 + CROWN_BRIDGE.z1) / 2 };
export const TUNNEL_POI = (() => { const r = ROADS.find((q) => q.deck.includes(3)); if (!r) return { x: 0, z: 0, name: '' }; const i = r.deck.indexOf(3), j = r.deck.lastIndexOf(3); const k = (i + j) >> 1; return { x: r.pts[k].x, z: r.pts[k].z, name: r.name }; })();
export const RUNWAY_POI = { x: RUNWAYS[0].x, z: (RUNWAYS[0].z0 + RUNWAYS[0].z1) / 2 };
void KIND; void surfaceY; void DISTRICT_LABEL; void AIRPORT;

import { trackPad, trackReserve } from '../track';
{ const pad = trackPad(); if (pad) addPad(pad); for (const o of trackReserve()) reserve(o); }
// t1042u: the graded flat pad under the Meridian Fountain (Elite plaza centre)
import { fountainPad } from '../fountainSpec';
addPad(fountainPad());
