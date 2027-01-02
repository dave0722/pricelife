/**
 * WORLD REBUILD — the geographic definition of the PriceLife metro region (spec PART 3 / PART 7). Pure data + math.
 * One coordinate system for everything (3D world, physics, GPS, minimap, full map, district detection, missions):
 * metres, X east, Z south (north = -Z), Y up. Sea level = WATER_Y.
 *
 *            Billionaire Island (offshore, NW, over Crown Strait; reached only by the Crown Bridge)
 *   Luxury Hills (W mountains + N plateau with the Private Airport)        Elite International (NE headland)
 *        Downtown City (centre, river + East Bay waterfront)
 *   Starter Neighborhood (SW, old west port)   |river|   Suburban Heights (SE rolling hills)
 *
 * Mainland + island are smoothed, noise-displaced coast polygons turned into a signed-distance raster (EDT), so the shore,
 * beaches and sea depth are continuous. Districts are a planar partition built from SHARED border edges (identical
 * wiggle on both sides), the Starter / Suburban border IS Meadow River. Terrain = coast ramp + named landforms + fbm.
 */
import { chaikin, resample, pointInPoly, polyBounds, fbm, sm, clamp, rng, Grid, type P } from './math';
import type { DistrictId } from '../districts';

export const WATER_Y = -1.2;
/** playable world extent (sea beyond the coast; edge walls at these lines) */
import { WORLD_EXTENT } from '../bounds';
import { mountainRelief } from '../mountainData';
export { WORLD_EXTENT };

// ---------------------------------------------------------------- coastlines
const MAINLAND_CTRL: [number, number][] = [
  [-1250, 1080], [-1330, 960], [-1480, 900], [-1640, 850], [-1660, 780], [-1500, 740], [-1360, 680], [-1420, 520], // Lighthouse Point
  [-1270, 470], [-1185, 420], [-1195, 335], [-1300, 300], [-1440, 260], // Old Port inlet (Starter)
  [-1460, 50], [-1560, -120], [-1520, -300], [-1600, -420], [-1500, -560], [-1440, -720], [-1330, -880], [-1220, -930], [-1140, -1040], // Hills cliffs + Smugglers Cove
  [-950, -1050], [-830, -1035], [-700, -1050], [-560, -1120], [-430, -1170], [-300, -1100], [-150, -1150], [80, -1110], [300, -1170],
  [520, -1240], [760, -1270], [1000, -1220], [1180, -1180], [1420, -1060], [1760, -1020], [2200, -1040], [2680, -960], [2980, -680], // North Mountain Headland
  [3040, -220], [3020, 280], [2900, 720], [2540, 940], [2020, 960], [1560, 900], [1280, 840], [1150, 860], [1050, 900], [900, 1020], // Mount Price Ridge & Marsh Point
  [650, 1100], [480, 1040], [300, 960], [140, 1040], [-20, 1110], [-150, 1080], [-450, 1120], [-600, 1230], [-720, 1220], [-780, 1100], [-1000, 1140], // Sunset Bay + Gull Head
];
export const ISLAND_C = { x: -760, z: -1650 };
const ISLAND_R = [1.0, 0.9, 1.12, 0.8, 1.05, 0.92, 1.15, 0.85, 1.0, 1.1, 0.78, 1.02, 0.95, 1.08, 0.88, 1.0];
const ISLAND_RX = 520, ISLAND_RZ = 330;
/** quiet zones: no coast noise near the bridge abutments and the marina quay */
const QUIET: [number, number, number][] = [[-760, -1035, 90], [-760, -1340, 90]];
function displaceCoast(poly: P[], seed: number, amp: number): P[] {
  const p = resample([...poly, poly[0]], 10); p.pop(); const n = p.length; const out: P[] = [];
  for (let i = 0; i < n; i++) { const a = p[(i - 1 + n) % n], b = p[(i + 1) % n]; let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L;
    const q = p[i]; let k = 1; for (const [qx, qz, r] of QUIET) k = Math.min(k, sm(r * 0.6, r, Math.hypot(q.x - qx, q.z - qz)));
    const d = amp * k * (0.6 * fbm(q.x, q.z, 260, 3, seed) + 0.4 * fbm(q.x, q.z, 70, 2, seed + 9)); out.push({ x: q.x - tz * d, z: q.z + tx * d }); }
  return out;
}
export const MAINLAND: P[] = displaceCoast(chaikin(MAINLAND_CTRL.map(([x, z]) => ({ x, z })), 2, true), 11, 80);
export const ISLAND: P[] = displaceCoast(chaikin(ISLAND_R.map((m, i) => { const a = (i / ISLAND_R.length) * Math.PI * 2; return { x: ISLAND_C.x + Math.cos(a) * ISLAND_RX * m, z: ISLAND_C.z + Math.sin(a) * ISLAND_RZ * m }; }), 2, true), 23, 48);
/** Fort Price Military Base peninsula/island (north-northeast of PriceLife International Airport, separated by Military Channel) */
export const MILITARY_BASE = { x0: 155, x1: 725, z0: -1405, z1: -1975, level: 9.5 };
export const MILITARY_AIRSPACE = { x0: 105, x1: 775, z0: -1355, z1: -2025, warnPad: 135 };
export const MILITARY_RUNWAY = { x: 610, z0: -1440, z1: -1940, w: 36, name: '09M/27M' };
export const MILITARY_LAND: P[] = chaikin([
  { x: 120, z: -1385 }, { x: 240, z: -1385 }, { x: 640, z: -1385 }, { x: 760, z: -1385 },
  { x: 770, z: -1465 }, { x: 770, z: -1915 }, { x: 760, z: -2005 },
  { x: 640, z: -2010 }, { x: 240, z: -2010 }, { x: 120, z: -2005 },
  { x: 110, z: -1915 }, { x: 110, z: -1465 },
], 2, true);

// ---------------------------------------------------------------- coast signed distance raster (+ inland, - offshore)
export const SDF = { x0: WORLD_EXTENT.minX - 700, z0: WORLD_EXTENT.minZ - 700, cell: 8, nx: 0, nz: 0 };
SDF.nx = Math.ceil((WORLD_EXTENT.maxX + 700 - SDF.x0) / SDF.cell) + 1; SDF.nz = Math.ceil((WORLD_EXTENT.maxZ + 700 - SDF.z0) / SDF.cell) + 1;
let _sdf: Float32Array | null = null;
function edt1(f: Float64Array, n: number, d: Float64Array, v: Int32Array, zz: Float64Array) { // Felzenszwalb 1D squared EDT
  let k = 0; v[0] = 0; zz[0] = -Infinity; zz[1] = Infinity;
  for (let q = 1; q < n; q++) { let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); while (s <= zz[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); } k++; v[k] = q; zz[k] = s; zz[k + 1] = Infinity; }
  k = 0; for (let q = 0; q < n; q++) { while (zz[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
}
function edt(mask: Uint8Array, nx: number, nz: number): Float32Array { // distance (cells) from each cell to the nearest cell with mask=1
  const INF = 1e20; const g = new Float64Array(nx * nz); for (let i = 0; i < nx * nz; i++) g[i] = mask[i] ? 0 : INF; const m = Math.max(nx, nz);
  const f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), zz = new Float64Array(m + 1);
  for (let i = 0; i < nx; i++) { for (let j = 0; j < nz; j++) f[j] = g[j * nx + i]; edt1(f, nz, d, v, zz); for (let j = 0; j < nz; j++) g[j * nx + i] = d[j]; }
  const out = new Float32Array(nx * nz); for (let j = 0; j < nz; j++) { for (let i = 0; i < nx; i++) f[i] = g[j * nx + i]; edt1(f, nx, d, v, zz); for (let i = 0; i < nx; i++) out[j * nx + i] = Math.sqrt(d[i]); }
  return out;
}
function rasterInside(polys: P[][], nx: number, nz: number): Uint8Array {
  const m = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) { const z = SDF.z0 + j * SDF.cell; const xs: number[] = [];
    for (const poly of polys) for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) { const a = poly[i], b = poly[k]; if ((a.z > z) !== (b.z > z)) xs.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)); }
    xs.sort((p, q) => p - q); for (let t = 0; t + 1 < xs.length; t += 2) { const i0 = Math.max(0, Math.ceil((xs[t] - SDF.x0) / SDF.cell)), i1 = Math.min(nx - 1, Math.floor((xs[t + 1] - SDF.x0) / SDF.cell)); for (let i = i0; i <= i1; i++) m[j * nx + i] = 1; } }
  return m;
}
function sdfGrid(): Float32Array {
  if (_sdf) return _sdf; const { nx, nz, cell } = SDF; const inside = rasterInside([MAINLAND, ISLAND, MILITARY_LAND], nx, nz); const outside = new Uint8Array(nx * nz); for (let i = 0; i < nx * nz; i++) outside[i] = inside[i] ? 0 : 1;
  const dOut = edt(outside, nx, nz), dIn = edt(inside, nx, nz); const s = new Float32Array(nx * nz);
  for (let i = 0; i < nx * nz; i++) s[i] = inside[i] ? (dOut[i] - 0.5) * cell : -(dIn[i] - 0.5) * cell;
  return (_sdf = s);
}
/** signed distance to the coast (m): + on land, - at sea (bilinear on an 8 m EDT raster) */
export function coastDist(x: number, z: number): number {
  const s = sdfGrid(); const fx = (x - SDF.x0) / SDF.cell, fz = (z - SDF.z0) / SDF.cell; const i = clamp(Math.floor(fx), 0, SDF.nx - 2), j = clamp(Math.floor(fz), 0, SDF.nz - 2); const u = clamp(fx - i, 0, 1), v = clamp(fz - j, 0, 1);
  const k = j * SDF.nx + i; return (s[k] * (1 - u) + s[k + 1] * u) * (1 - v) + (s[k + SDF.nx] * (1 - u) + s[k + SDF.nx + 1] * u) * v;
}
export const onIsland = (x: number, z: number) => pointInPoly(x, z, ISLAND);

// ---------------------------------------------------------------- Meadow River (Crown Strait north mouth -> Luxury Hills -> Downtown -> Starter | Suburban border -> south coast)
const RIVER_CTRL: P[] = [
  { x: -1050, z: -1240 }, // North mouth into Crown Strait (west of Crown Bridge)
  { x: -1025, z: -1040 }, // North Coast Highway crossing
  { x: -975,  z: -830  }, // Luxury Hills north valley (east edge of Pinecrest Forest)
  { x: -945,  z: -620  }, // Upper hills meander
  { x: -935,  z: -420  }, // Mid hills meander
  { x: -820,  z: -200  }, // Ridge Tunnel valley crossing
  { x: -600,  z: 20    }, // Foothills -> Downtown
  { x: -420,  z: 170   }, // Downtown / Bay Blvd crossing
  { x: -330,  z: 260   }, // Starter | Downtown | Suburban junction
  { x: -270,  z: 470   }, // Starter | Suburban meander
  { x: -320,  z: 720   }, // Lower meander
  { x: -250,  z: 960   }, // South Coast Highway approach
  { x: -300,  z: 1260  }, // South mouth into open ocean
];
export const RIVER_PTS: P[] = resample(chaikin(RIVER_CTRL, 3, false), 6);
/** 3x widened navigable Meadow River: 54-96m wide (27-48m half-width), with natural estuarine flare at both ocean mouths */
export const RIVER = { name: 'Meadow River', half: (s: number) => 27 + 21 * sm(0.35, 1, s) + 11 * (1 - sm(0, 0.14, s)) };
let _riverLen: number[] | null = null;
const riverCum = () => { if (_riverLen) return _riverLen; const a = [0]; for (let i = 1; i < RIVER_PTS.length; i++) a.push(a[i - 1] + Math.hypot(RIVER_PTS[i].x - RIVER_PTS[i - 1].x, RIVER_PTS[i].z - RIVER_PTS[i - 1].z)); return (_riverLen = a); };
const RGRID = new Grid<number>(96); let _rg = false;
/** distance to the river centre line and the 0..1 position along it */
export function riverNear(x: number, z: number): { d: number; s: number } {
  const c = riverCum(); const L = c[c.length - 1]; if (!_rg) { _rg = true; for (let i = 1; i < RIVER_PTS.length; i++) { const a = RIVER_PTS[i - 1], b = RIVER_PTS[i]; RGRID.add(i, Math.min(a.x, b.x) - 125, Math.min(a.z, b.z) - 125, Math.max(a.x, b.x) + 125, Math.max(a.z, b.z) + 125); } }
  let best = 1e9, bs = 0;
  for (const i of RGRID.at(x, z)) { const a = RIVER_PTS[i - 1], b = RIVER_PTS[i];
    const vx = b.x - a.x, vz = b.z - a.z, L2 = vx * vx + vz * vz || 1; const t = clamp(((x - a.x) * vx + (z - a.z) * vz) / L2, 0, 1); const d = Math.hypot(a.x + vx * t - x, a.z + vz * t - z); if (d < best) { best = d; bs = (c[i - 1] + t * Math.sqrt(L2)) / L; } }
  return { d: best, s: bs };
}
export const riverK = (x: number, z: number) => { const r = riverNear(x, z); if (r.d > 110) return 0; const h = RIVER.half(r.s); return 1 - sm(h - 4, h + 18, r.d); };

// ---------------------------------------------------------------- named areas (all in world coordinates)
/** Private Airport (Luxury Hills north plateau): two N-S runways, apron, terminal, hangars, cargo; $20B security gate on the east side */
export const AIRPORT = { x0: -400, x1: 20, z0: -440, z1: -1070, level: 0 };
export const RUNWAYS = [{ x: -320, z0: -470, z1: -1040, w: 38, name: '18L/36R' }, { x: -215, z0: -520, z1: -990, w: 28, name: '18R/36L' }];
export const APRON = { x: -95, z: -760, w: 110, d: 300 };
export const CROWN_BRIDGE = { x: -760, z0: -1000, z1: -1395, towers: [-1105, -1290], towerH: 78, deck: 14 };
export interface Area { id: string; name: string; kind: 'park' | 'golf' | 'forest' | 'beach' | 'industrial' | 'plaza' | 'marina' | 'port' | 'reserved'; poly: P[] }
const ell = (cx: number, cz: number, rx: number, rz: number, seed: number, n = 14): P[] => { const r = rng(seed); return chaikin(Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, m = 0.82 + r() * 0.3; return { x: cx + Math.cos(a) * rx * m, z: cz + Math.sin(a) * rz * m }; }), 2, true); };
/** WORLD REBUILD: the reserved Starter racetrack parcel (world metres, X east / Z south; axis-aligned) */
export const RACE_PARCEL = { x0: -820, x1: -500, z0: 845, z1: 1045 } as const;
export const AREAS: Area[] = [
  { id: 'old-port', name: 'Old Port', kind: 'port', poly: [{ x: -1330, z: 470 }, { x: -1140, z: 470 }, { x: -1080, z: 330 }, { x: -1150, z: 230 }, { x: -1360, z: 230 }] },
  { id: 'rust-yards', name: 'Rust Yards', kind: 'industrial', poly: ell(-1010, 560, 150, 110, 3) },
  { id: 'patch-park', name: 'Patchwork Park', kind: 'park', poly: ell(-720, 760, 95, 70, 5) },
  { id: 'meadow-park', name: 'Golden Meadow Park', kind: 'park', poly: ell(250, 560, 150, 110, 7) },
  { id: 'heights-school', name: 'Heights School Fields', kind: 'park', poly: ell(720, 420, 70, 55, 8) },
  { id: 'civic-plaza', name: 'Civic Plaza', kind: 'plaza', poly: ell(-60, -120, 70, 55, 9) },
  { id: 'harbor-front', name: 'East Bay Promenade', kind: 'plaza', poly: ell(420, 30, 40, 120, 10) },
  { id: 'ridge-golf', name: 'Ridge Golf Club', kind: 'golf', poly: ell(-1130, -10, 140, 120, 12) },
  { id: 'pine-forest', name: 'Pinecrest Forest', kind: 'forest', poly: ell(-1180, -600, 220, 260, 13) },
  { id: 'crown-beach', name: 'Crown Beach', kind: 'beach', poly: ell(-760, -1940, 260, 60, 14) },
  { id: 'island-marina', name: 'Island Marina', kind: 'marina', poly: ell(-1230, -1650, 70, 110, 15) },
  { id: 'elite-plaza', name: 'Meridian Plaza', kind: 'plaza', poly: ell(820, -760, 80, 80, 16, 18) },
  // Open parcel left for the Starter racetrack module (built by a separate worker from its own placement config; nothing is built
  // here by the world generator: no streets, lots, trees or props). See docs-world/RACETRACK-PARCEL.md.
  { id: 'race-parcel', name: 'Speedway site', kind: 'reserved', poly: [{ x: RACE_PARCEL.x0, z: RACE_PARCEL.z0 }, { x: RACE_PARCEL.x1, z: RACE_PARCEL.z0 }, { x: RACE_PARCEL.x1, z: RACE_PARCEL.z1 }, { x: RACE_PARCEL.x0, z: RACE_PARCEL.z1 }] },
  { id: 'sunset-beach', name: 'Sunset Beach', kind: 'beach', poly: ell(400, 1050, 260, 50, 17) },
];
const AREA_BB = AREAS.map((a) => polyBounds(a.poly));
export const areaAt = (x: number, z: number): Area | null => { for (let i = 0; i < AREAS.length; i++) { const b = AREA_BB[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; if (pointInPoly(x, z, AREAS[i].poly)) return AREAS[i]; } return null; };

// ---------------------------------------------------------------- terrain (natural ground before roads are cut in)
type Bump = [x: number, z: number, h: number, sigma: number];
const BUMPS: Bump[] = [
  // Luxury Hills: the western range + Pinecrest ridge + foothills toward Downtown
  [-1060, -480, 56, 300], [-1200, -90, 34, 240], [-880, -820, 34, 260], [-1230, -830, 24, 220], [-760, -560, 20, 240], [-1000, 60, 14, 220],
  // Suburban Heights: rolling hills
  [300, 700, 20, 280], [800, 520, 16, 240], [80, 930, 9, 200], [620, 860, 12, 200],
  // Elite headland, Billionaire Island crown, Starter low rise
  [900, -820, 20, 300], [-760, -1690, 30, 210], [-1000, 1150, 4, 300], [-850, 640, 6, 260],
];
const AMPS: Bump[] = [[-1100, -400, 5, 500], [450, 650, 6, 420], [900, -850, 4, 300], [-760, -1650, 4, 300], [-900, 700, 2.4, 450]];
const gauss = (x: number, z: number, b: Bump) => { const dx = x - b[0], dz = z - b[1]; const q = (dx * dx + dz * dz) / (2 * b[3] * b[3]); return q > 9 ? 0 : b[2] * Math.exp(-q); };
/** inland relief at (x, z) (no coast ramp) */
function relief(x: number, z: number): number {
  let y = 3.2 + 2.2 * fbm(x, z, 700, 2, 31); for (const b of BUMPS) y += gauss(x, z, b);
  let a = 1.2; for (const b of AMPS) a += gauss(x, z, b); y += a * fbm(x, z, 240, 3, 41);
  return y;
}
export const inAirportRect = (x: number, z: number, pad = 0) => x > AIRPORT.x0 - pad && x < AIRPORT.x1 + pad && z < AIRPORT.z0 + pad && z > AIRPORT.z1 - pad;
export const inMilitaryBase = (x: number, z: number, pad = 0) => x > MILITARY_BASE.x0 - pad && x < MILITARY_BASE.x1 + pad && z < MILITARY_BASE.z0 + pad && z > MILITARY_BASE.z1 - pad;
export const inMilitaryAirspace = (x: number, z: number, pad = 0) => x > MILITARY_AIRSPACE.x0 - pad && x < MILITARY_AIRSPACE.x1 + pad && z < MILITARY_AIRSPACE.z0 + pad && z > MILITARY_AIRSPACE.z1 - pad;
AIRPORT.level = Math.round(relief((AIRPORT.x0 + AIRPORT.x1) / 2, (AIRPORT.z0 + AIRPORT.z1) / 2) * 10) / 10;
/** natural ground height */
export function natY(x: number, z: number): number {
  const s = coastDist(x, z);
  let y: number;
  if (s < 0) y = -1.9 - Math.min(42, -s * 0.07);
  else { y = -1.9 + 3.9 * sm(0, 40, s) + Math.max(0, relief(x, z) - 1.5) * sm(14, 230, s) + mountainRelief(x, z); }
  // airport plateau (graded level) and the downtown flats
  { const dx = Math.max(AIRPORT.x0 - x, 0, x - AIRPORT.x1), dz = Math.max(AIRPORT.z1 - z, 0, z - AIRPORT.z0); const w = 1 - sm(0, 140, Math.hypot(dx, dz)); if (w > 0 && s > 0) y = y * (1 - w) + AIRPORT.level * w; }
  // Fort Price Military Base plateau (graded level)
  { const dx = Math.max(MILITARY_BASE.x0 - x, 0, x - MILITARY_BASE.x1), dz = Math.max(MILITARY_BASE.z1 - z, 0, z - MILITARY_BASE.z0); const w = 1 - sm(0, 75, Math.hypot(dx, dz)); if (w > 0 && s > 0) y = y * (1 - w) + MILITARY_BASE.level * w; }
  // Meadow River channel + sloped valley banks (continuous ocean-to-ocean at sea level WATER_Y)
  if (s > -70) {
    const rv = riverNear(x, z);
    if (rv.d < 120) {
      const h = RIVER.half(rv.s);
      // Gently slope high hillside terrain into a natural river valley (no sheer walls)
      if (y > WATER_Y + 6) {
        const vk = 1 - sm(h + 8, h + 62, rv.d);
        if (vk > 0) y = y * (1 - vk * 0.68) + (WATER_Y + 4.5) * (vk * 0.68);
      }
      const k = 1 - sm(h - 4, h + 18, rv.d);
      if (k > 0) {
        const bedY = WATER_Y - 4.2; // 4.2m deep navigable channel for all boats & swimmers
        y = Math.min(y, y * (1 - k) + bedY * k);
      }
    }
  }
  return y;
}

// ---------------------------------------------------------------- districts: planar partition from shared border edges
const J = {
  w: { x: -1900, z: 120 }, sw: { x: -1900, z: 1500 }, s: { x: -300, z: 1500 }, se: { x: 3150, z: 1500 }, e: { x: 3150, z: 300 }, ne: { x: 3150, z: -430 }, nE: { x: 3150, z: -2250 }, n: { x: 300, z: -2250 }, nw: { x: -1900, z: -2250 },
  sh: { x: -700, z: 150 },  // Starter | Hills | Downtown
  sd: RIVER_PTS[RIVER_PTS.findIndex((p) => p.z > 250)], // Starter | Downtown | Suburban (on the river)
  ds: { x: 500, z: 330 }, // Downtown | Suburban (East Bay south shore)
  hd: { x: -660, z: -380 }, // Hills | Downtown west
  he: { x: 300, z: -420 }, // Hills | Downtown | Elite
};
/** a border through hand-placed control points (follows foothills, river, greenbelts), smoothed + a little noise */
function border(ctrl: [number, number][], seed: number, amp = 14): P[] {
  const c = resample(chaikin(ctrl.map(([x, z]) => ({ x, z })), 3, false), 12); const n = c.length;
  return c.map((q, i) => { if (i === 0 || i === n - 1) return q; const a = c[i - 1], b = c[i + 1]; const L = Math.hypot(b.x - a.x, b.z - a.z) || 1; const d = amp * Math.min(1, i / 6, (n - 1 - i) / 6) * fbm(q.x, q.z, 120, 2, seed); return { x: q.x - ((b.z - a.z) / L) * d, z: q.z + ((b.x - a.x) / L) * d }; });
}
const xz = (p: P): [number, number] => [p.x, p.z];
const riverIdx = RIVER_PTS.indexOf(J.sd);
/** shared borders (each listed once; polygons below reference them forwards or reversed) */
export const BORDERS: Record<string, { pts: P[]; a: DistrictId | 'sea'; b: DistrictId | 'sea' }> = {
  'starter|hills': { pts: border([xz(J.w), [-1560, 120], [-1380, 210], [-1200, 170], [-1000, 240], [-850, 180], xz(J.sh)], 1), a: 'starter', b: 'hills' },
  'starter|downtown': { pts: border([xz(J.sh), [-600, 235], [-480, 205], xz(J.sd)], 2), a: 'starter', b: 'downtown' },
  'starter|suburban': { pts: [...RIVER_PTS.slice(riverIdx), J.s], a: 'starter', b: 'suburban' }, // Meadow River
  'downtown|suburban': { pts: border([xz(J.sd), [-150, 390], [50, 300], [250, 410], [420, 320], xz(J.ds), [700, 280], [1000, 320], [1300, 260], xz(J.e)], 3), a: 'downtown', b: 'suburban' },
  'hills|downtown': { pts: border([xz(J.sh), [-760, 10], [-690, -170], [-720, -300], xz(J.hd), [-560, -410], [-350, -380], [-150, -405], [60, -380], xz(J.he)], 5), a: 'hills', b: 'downtown' },
  'downtown|elite': { pts: border([xz(J.he), [520, -470], [760, -440], [1000, -500], [1300, -470], xz(J.ne)], 7), a: 'downtown', b: 'elite' },
  'hills|elite': { pts: border([xz(J.he), [240, -620], [330, -820], [250, -1000], [330, -1200], [320, -1500], xz(J.n)], 8, 22), a: 'hills', b: 'elite' },
};
const rev = (p: P[]) => p.slice().reverse();
const B = (k: string) => BORDERS[k].pts;
const cat = (...parts: P[][]) => { const o: P[] = []; for (const p of parts) for (const q of p) { const l = o[o.length - 1]; if (!l || Math.hypot(l.x - q.x, l.z - q.z) > 0.01) o.push(q); } return o; };
/** island district = the island coast pushed 14 m out to sea (the wall / gate line sits just off the beach) */
function offsetOut(poly: P[], d: number): P[] { const n = poly.length; return poly.map((q, i) => { const a = poly[(i - 1 + n) % n], b = poly[(i + 1) % n]; let tx = b.x - a.x, tz = b.z - a.z; const L = Math.hypot(tx, tz) || 1; tx /= L; tz /= L; const cx = ISLAND_C.x - q.x, cz = ISLAND_C.z - q.z; let nx = -tz, nz = tx; if (nx * cx + nz * cz > 0) { nx = -nx; nz = -nz; } return { x: q.x + nx * d, z: q.z + nz * d }; }); }
export const DISTRICT_POLY: Record<DistrictId, P[]> = {
  starter: cat([J.sw, J.w], B('starter|hills'), B('starter|downtown'), B('starter|suburban')),
  suburban: cat(B('downtown|suburban'), [J.e, J.se, J.s], rev(B('starter|suburban'))),
  downtown: cat(rev(B('starter|downtown')), B('hills|downtown'), B('downtown|elite'), [J.ne, J.e], rev(B('downtown|suburban'))),
  hills: cat([J.w, J.nw, J.n], rev(B('hills|elite')), rev(B('hills|downtown')), rev(B('starter|hills'))),
  elite: cat(B('hills|elite'), [J.n, J.nE, J.ne], rev(B('downtown|elite'))),
  island: offsetOut(resample([...ISLAND, ISLAND[0]], 16).slice(0, -1), 14),
};
export const DISTRICT_BOUNDS = Object.fromEntries(Object.entries(DISTRICT_POLY).map(([k, v]) => [k, polyBounds(v)])) as Record<DistrictId, ReturnType<typeof polyBounds>>;
const ORDER: DistrictId[] = ['island', 'starter', 'suburban', 'downtown', 'elite', 'hills'];
function districtExact(x: number, z: number): DistrictId {
  for (const id of ORDER) { const b = DISTRICT_BOUNDS[id]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue; if (pointInPoly(x, z, DISTRICT_POLY[id])) return id; }
  return 'hills';
}
/** 8 m district raster (scanline-filled from the polygons, island last), exact polygon test only on border cells */
const DGRID = { cell: 8, x0: WORLD_EXTENT.minX - 40, z0: WORLD_EXTENT.minZ - 40, nx: 0, nz: 0 };
DGRID.nx = Math.ceil((WORLD_EXTENT.maxX + 40 - DGRID.x0) / DGRID.cell) + 1; DGRID.nz = Math.ceil((WORLD_EXTENT.maxZ + 40 - DGRID.z0) / DGRID.cell) + 1;
const DIDS: DistrictId[] = ['starter', 'suburban', 'downtown', 'hills', 'island', 'elite'];
let _dg: Uint8Array | null = null;
function dgrid(): Uint8Array {
  if (_dg) return _dg; const { nx, nz, cell, x0, z0 } = DGRID; const g = new Uint8Array(nx * nz).fill(DIDS.indexOf('hills'));
  for (const id of ['hills', 'elite', 'downtown', 'suburban', 'starter', 'island'] as DistrictId[]) { const poly = DISTRICT_POLY[id]; const v = DIDS.indexOf(id);
    for (let j = 0; j < nz; j++) { const z = z0 + (j + 0.5) * cell; const xs: number[] = []; for (let i = 0, k = poly.length - 1; i < poly.length; k = i++) { const a = poly[i], b = poly[k]; if ((a.z > z) !== (b.z > z)) xs.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x)); }
      xs.sort((p, q) => p - q); for (let t = 0; t + 1 < xs.length; t += 2) { const i0 = Math.max(0, Math.ceil((xs[t] - x0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[t + 1] - x0) / cell - 0.5)); for (let i = i0; i <= i1; i++) g[j * nx + i] = v; } } }
  return (_dg = g);
}
/** the district at (x, z): the island polygon first, then the mainland partition */
export function districtOf(x: number, z: number): DistrictId {
  const g = dgrid(); const { nx, nz, cell, x0, z0 } = DGRID; const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); if (i < 1 || j < 1 || i >= nx - 1 || j >= nz - 1) return districtExact(x, z);
  const k = j * nx + i, v = g[k]; if (g[k - 1] === v && g[k + 1] === v && g[k - nx] === v && g[k + nx] === v && g[k - nx - 1] === v && g[k + nx + 1] === v && g[k - nx + 1] === v && g[k + nx - 1] === v) return DIDS[v];
  return districtExact(x, z);
}
/** where each district's name sits on the map (on land, clear of the main roads) */
export const DISTRICT_LABEL: Record<DistrictId, [number, number]> = { starter: [-860, 420], suburban: [520, 760], downtown: [-120, -260], hills: [-1120, -300], island: [-760, -1560], elite: [880, -980] };
