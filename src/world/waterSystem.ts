/**
 * Unified Water, Swimming Pool, Marina Dock & Sunken Treasure System (Phase B / AYE-135).
 * Single authoritative query: sampleWaterAt(x, z, hintY?, t?) covering oceans, beaches,
 * Meadow River, marinas/docks, and every luxury mansion / Billionaire Island / resort pool.
 */
import { WATER_Y, coastDist, riverNear, RIVER, RIVER_PTS } from './geo/region';
import { terrainY } from './geo/world';
import { MARINA_SLIPS } from './geo/places';

export type WaterKind = 'ocean' | 'river' | 'lake' | 'pool' | 'marina';

export interface WaterSample {
  inWater: boolean;
  surfaceY: number;
  floorY: number;
  depth: number;
  kind: WaterKind;
  poolId?: string;
  deckY?: number;
  /** Unit vector pointing toward nearest dry bank / pool edge / dock ladder for climb-out */
  exitDirX?: number;
  exitDirZ?: number;
  /** Distance (m) to nearest climbable pool edge or dock */
  edgeDist?: number;
  /** True when standing/walking on a pier/dock deck above water */
  onDock?: boolean;
}

export interface PoolLocalSpec {
  /** Local center relative to building origin */
  x: number;
  z: number;
  /** Width (X) and depth (Z) of water opening */
  w: number;
  d: number;
  /** Water surface elevation relative to building base Y */
  surfaceLocalY: number;
  /** Surrounding deck elevation relative to building base Y (for clean climb-out) */
  deckLocalY: number;
  /** Shallow end and deep end water depths (m) */
  shallowDepth?: number;
  deepDepth?: number;
  /** Optional circular pool (e.g. resort plunge/spa) */
  circleRadius?: number;
}

export interface WorldPool {
  id: string;
  x: number;
  z: number;
  hx: number;
  hz: number;
  rotY: number;
  cosR: number;
  sinR: number;
  surfaceY: number;
  deckY: number;
  shallowDepth: number;
  deepDepth: number;
  circleRadius: number;
  /** World AABB for fast rejection */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** Exact local pool coordinates matching archGen.ts luxury & Billionaire Island buildings */
export const PROC_POOLS: Record<string, PoolLocalSpec[]> = {
  'proc-lx-modern': [
    { x: -4, z: 6, w: 14, d: 4.2, surfaceLocalY: 0.28, deckLocalY: 0.34, shallowDepth: 1.0, deepDepth: 2.2 },
  ],
  'proc-lx-medit': [
    // z0 = -ld/2 + 8 where ld = 36 -> z0 = -10, pool at z0 + 11 = 1
    { x: 0, z: 1, w: 10, d: 4.5, surfaceLocalY: 0.28, deckLocalY: 0.34, shallowDepth: 1.0, deepDepth: 2.1 },
  ],
  'proc-lx-estate': [
    { x: 0, z: -18.5, w: 16, d: 3.2, surfaceLocalY: 0.28, deckLocalY: 0.34, shallowDepth: 1.0, deepDepth: 2.2 },
  ],
  'proc-lx-hillside': [
    { x: 2, z: 0.5, w: 15, d: 3.4, surfaceLocalY: 0.28, deckLocalY: 0.34, shallowDepth: 1.0, deepDepth: 2.1 },
  ],
  'proc-is-compound': [
    // Grand Billionaire Island infinity pool
    { x: -2, z: 6, w: 26, d: 7, surfaceLocalY: 0.54, deckLocalY: 0.56, shallowDepth: 1.05, deepDepth: 2.45 },
  ],
  'proc-is-resort': [
    // Resort main pool + circular plunge pool
    { x: -2, z: 12, w: 26, d: 7, surfaceLocalY: 0.45, deckLocalY: 0.46, shallowDepth: 1.0, deepDepth: 2.4 },
    { x: 13, z: 12, w: 6, d: 6, surfaceLocalY: 0.45, deckLocalY: 0.46, shallowDepth: 1.2, deepDepth: 1.5, circleRadius: 3.0 },
  ],
  'proc-is-cubic': [
    { x: -4, z: 8, w: 16, d: 4.5, surfaceLocalY: 0.28, deckLocalY: 0.34, shallowDepth: 1.0, deepDepth: 2.25 },
  ],
};

const POOLS: WorldPool[] = [];

export function clearWaterPools(): void {
  POOLS.length = 0;
}

export function getWaterPools(): readonly WorldPool[] {
  return POOLS;
}

export function registerLotPools(slug: string, x: number, y: number, z: number, rotY: number, scale = 1): void {
  const specs = PROC_POOLS[slug];
  if (!specs) return;
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  for (let i = 0; i < specs.length; i++) {
    const sp = specs[i];
    const lx = sp.x * scale;
    const lz = sp.z * scale;
    // Three.js rotation.y: worldX = x + lx*cos + lz*sin, worldZ = z - lx*sin + lz*cos
    const wx = x + lx * c + lz * s;
    const wz = z - lx * s + lz * c;
    const hx = (sp.w * 0.5) * scale;
    const hz = (sp.d * 0.5) * scale;
    const rad = Math.hypot(hx, hz) + 1.5;
    POOLS.push({
      id: `${slug}-${POOLS.length}`,
      x: wx,
      z: wz,
      hx,
      hz,
      rotY,
      cosR: c,
      sinR: s,
      surfaceY: y + sp.surfaceLocalY * scale,
      deckY: y + sp.deckLocalY * scale,
      shallowDepth: sp.shallowDepth ?? 1.0,
      deepDepth: sp.deepDepth ?? 2.3,
      circleRadius: (sp.circleRadius ?? 0) * scale,
      minX: wx - rad,
      maxX: wx + rad,
      minZ: wz - rad,
      maxZ: wz + rad,
    });
  }
}

// ---------------------------------------------------------------- Marinas & Walkable Docks
export type BoatTypeId = 'jet-ski' | 'fishing-boat' | 'speedboat' | 'police-boat' | 'luxury-yacht';

export interface DockSlipBoat {
  id: string;
  boatType: BoatTypeId;
  x: number;
  z: number;
  heading: number;
  marinaName: string;
}

export interface MarinaDock {
  id: string;
  name: string;
  /** Center of walkable pier deck */
  x: number;
  z: number;
  /** Half-width (perpendicular to pier) and half-length (along pier) */
  hw: number;
  hl: number;
  /** Direction pointing seaward along pier (heading in radians, forward = (-sin h, -cos h) or unit dir) */
  dirX: number;
  dirZ: number;
  rotY: number;
  deckY: number;
  /** Connecting street point where the dock access road/walkway meets the street network */
  roadX: number;
  roadZ: number;
  roadName: string;
  /** Landward start point for spawning/teleporting onto the dock */
  landX: number;
  landZ: number;
  /** Seaward tip point */
  seaX: number;
  seaZ: number;
  /** Climb-out ladder positions along pier */
  ladders: { x: number; z: number; nx: number; nz: number }[];
  boats: DockSlipBoat[];
}

/** Find a clean coastline crossing near (x0, z0) moving along (dx, dz) until coastDist === 0 */
function findCoastEdge(x0: number, z0: number, dx: number, dz: number): { x: number; z: number; seaX: number; seaZ: number } {
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  // Walk to find land -> sea transition
  let lo = -180, hi = 180;
  // Scan coarse steps to bracket sign change
  let prevS = coastDist(x0 + ux * lo, z0 + uz * lo);
  for (let t = lo + 8; t <= hi; t += 8) {
    const curS = coastDist(x0 + ux * t, z0 + uz * t);
    if (prevS >= 0 && curS < 0) {
      lo = t - 8;
      hi = t;
      break;
    }
    prevS = curS;
  }
  for (let k = 0; k < 10; k++) {
    const mid = (lo + hi) * 0.5;
    if (coastDist(x0 + ux * mid, z0 + uz * mid) >= 0) lo = mid;
    else hi = mid;
  }
  const t0 = (lo + hi) * 0.5;
  const cx = x0 + ux * t0, cz = z0 + uz * t0;
  // Refine outward sea normal using coastDist gradient (negative gradient points seaward)
  const gx = coastDist(cx + 4, cz) - coastDist(cx - 4, cz);
  const gz = coastDist(cx, cz + 4) - coastDist(cx, cz - 4);
  const gl = Math.hypot(gx, gz) || 1;
  return { x: cx, z: cz, seaX: -gx / gl, seaZ: -gz / gl };
}

function makeConnectedDock(
  id: string,
  name: string,
  roadX: number,
  roadZ: number,
  roadName: string,
  pierLength: number,
  pierWidth: number,
  boatTypes: BoatTypeId[],
): MarinaDock {
  // Compute outward sea direction from road point using coastDist gradient
  const gx0 = coastDist(roadX + 5, roadZ) - coastDist(roadX - 5, roadZ);
  const gz0 = coastDist(roadX, roadZ + 5) - coastDist(roadX, roadZ - 5);
  const gl0 = Math.hypot(gx0, gz0) || 1;
  const searchDx = -gx0 / gl0;
  const searchDz = -gz0 / gl0;

  // Walk seaward from the road to find the exact coastline crossing (coastDist === 0)
  let edgeDist = 30;
  for (let d = 4; d <= 140; d += 2) {
    if (coastDist(roadX + searchDx * d, roadZ + searchDz * d) <= 0) {
      edgeDist = d;
      break;
    }
  }
  const ex = roadX + searchDx * edgeDist;
  const ez = roadZ + searchDz * edgeDist;
  const edge = findCoastEdge(ex, ez, searchDx, searchDz);

  // Walk inland from coast edge to dry ground (terrainY >= WATER_Y + 0.35) so parking pad sits cleanly on shore
  let dryIn = 5;
  for (let d = 2; d <= 22; d += 1) {
    if (terrainY(edge.x - edge.seaX * d, edge.z - edge.seaZ * d) >= WATER_Y + 0.35) { dryIn = d; break; }
  }
  const landX = edge.x - edge.seaX * dryIn;
  const landZ = edge.z - edge.seaZ * dryIn;
  const seaX = edge.x + edge.seaX * Math.max(30, pierLength - dryIn);
  const seaZ = edge.z + edge.seaZ * Math.max(30, pierLength - dryIn);
  const cx = (landX + seaX) * 0.5;
  const cz = (landZ + seaZ) * 0.5;
  const rotY = Math.atan2(edge.seaX, edge.seaZ);
  const rx = -edge.seaZ;
  const rz = edge.seaX;
  const deckY = WATER_Y + 0.92;

  const ladders = [
    { x: edge.x + edge.seaX * 14 + rx * (pierWidth * 0.5 + 0.35), z: edge.z + edge.seaZ * 14 + rz * (pierWidth * 0.5 + 0.35), nx: -rx, nz: -rz },
    { x: edge.x + edge.seaX * (pierLength - 14) - rx * (pierWidth * 0.5 + 0.35), z: edge.z + edge.seaZ * (pierLength - 14) - rz * (pierWidth * 0.5 + 0.35), nx: rx, nz: rz },
  ];

  // Moored boats neatly lined on alternating sides of the pier in deep water (never clipping into the deck)
  const boats: DockSlipBoat[] = boatTypes.map((bt, idx) => {
    const side = idx % 2 === 0 ? 1 : -1;
    const along = 16 + Math.floor(idx / 2) * 14 + (bt === 'luxury-yacht' ? 4 : 0);
    const latOff = pierWidth * 0.5 + (bt === 'luxury-yacht' ? 5.8 : bt === 'jet-ski' ? 3.2 : 4.3);
    const bx = edge.x + edge.seaX * Math.min(pierLength - 12, along) + rx * side * latOff;
    const bz = edge.z + edge.seaZ * Math.min(pierLength - 12, along) + rz * side * latOff;
    const heading = Math.atan2(-edge.seaX, -edge.seaZ);
    return { id: `${id}-boat-${idx}`, boatType: bt, x: bx, z: bz, heading, marinaName: name };
  });

  return {
    id,
    name,
    x: cx,
    z: cz,
    hw: pierWidth * 0.5,
    hl: pierLength * 0.5,
    dirX: edge.seaX,
    dirZ: edge.seaZ,
    rotY,
    deckY,
    roadX,
    roadZ,
    roadName,
    landX,
    landZ,
    seaX,
    seaZ,
    ladders,
    boats,
  };
}


function makeRiverDock(
  id: string,
  name: string,
  roadX: number,
  roadZ: number,
  roadName: string,
  pierLength: number,
  pierWidth: number,
  boatTypes: BoatTypeId[],
): MarinaDock {
  // Find nearest point on Meadow River centreline to point the pier straight into the channel
  let bestP = RIVER_PTS[0], bestD = 1e9;
  for (let i = 0; i < RIVER_PTS.length; i++) {
    const p = RIVER_PTS[i];
    const d = Math.hypot(p.x - roadX, p.z - roadZ);
    if (d < bestD) { bestD = d; bestP = p; }
  }
  const toLen = Math.hypot(bestP.x - roadX, bestP.z - roadZ) || 1;
  const dirX = (bestP.x - roadX) / toLen;
  const dirZ = (bestP.z - roadZ) / toLen;

  // Walk from road toward river centreline to find exact waterline crossing (terrainY === WATER_Y)
  let edgeDist = 20;
  for (let d = 2; d <= bestD; d += 1) {
    if (terrainY(roadX + dirX * d, roadZ + dirZ * d) <= WATER_Y) {
      edgeDist = d;
      break;
    }
  }
  let lo = Math.max(0, edgeDist - 2), hi = edgeDist + 1;
  for (let k = 0; k < 10; k++) {
    const mid = (lo + hi) * 0.5;
    if (terrainY(roadX + dirX * mid, roadZ + dirZ * mid) > WATER_Y) lo = mid;
    else hi = mid;
  }
  const tEdge = (lo + hi) * 0.5;
  const ex = roadX + dirX * tEdge;
  const ez = roadZ + dirZ * tEdge;

  // Walk back inland from waterline to dry bank (terrainY >= WATER_Y + 0.45) for the parking pad
  let dryIn = 4;
  for (let d = 1; d <= 16; d += 1) {
    if (terrainY(ex - dirX * d, ez - dirZ * d) >= WATER_Y + 0.45) { dryIn = d; break; }
  }
  const landX = ex - dirX * dryIn;
  const landZ = ez - dirZ * dryIn;
  const waterReach = Math.max(15, pierLength - dryIn);
  const seaX = ex + dirX * waterReach;
  const seaZ = ez + dirZ * waterReach;
  const cx = (landX + seaX) * 0.5;
  const cz = (landZ + seaZ) * 0.5;
  const rotY = Math.atan2(dirX, dirZ);
  const rx = -dirZ;
  const rz = dirX;
  const deckY = WATER_Y + 0.92;

  const ladders = [
    { x: ex + dirX * 6 + rx * (pierWidth * 0.5 + 0.35), z: ez + dirZ * 6 + rz * (pierWidth * 0.5 + 0.35), nx: -rx, nz: -rz },
    { x: ex + dirX * Math.max(10, waterReach - 4) - rx * (pierWidth * 0.5 + 0.35), z: ez + dirZ * Math.max(10, waterReach - 4) - rz * (pierWidth * 0.5 + 0.35), nx: rx, nz: rz },
  ];

  // Moored boats neatly lined in deep river water alongside the pier
  const boats: DockSlipBoat[] = boatTypes.map((bt, idx) => {
    const side = idx % 2 === 0 ? 1 : -1;
    const along = Math.min(waterReach - 3, 8 + Math.floor(idx / 2) * 8 + (bt === 'luxury-yacht' ? 2 : 0));
    const latOff = pierWidth * 0.5 + (bt === 'luxury-yacht' ? 5.2 : bt === 'jet-ski' ? 3.0 : 4.0);
    const bx = ex + dirX * along + rx * side * latOff;
    const bz = ez + dirZ * along + rz * side * latOff;
    const heading = Math.atan2(-dirX, -dirZ);
    return { id: `${id}-boat-${idx}`, boatType: bt, x: bx, z: bz, heading, marinaName: name };
  });

  return {
    id,
    name,
    x: cx,
    z: cz,
    hw: pierWidth * 0.5,
    hl: pierLength * 0.5,
    dirX,
    dirZ,
    rotY,
    deckY,
    roadX,
    roadZ,
    roadName,
    landX,
    landZ,
    seaX,
    seaZ,
    ladders,
    boats,
  };
}

let _marinas: MarinaDock[] | null = null;
export function getMarinaDocks(): readonly MarinaDock[] {
  if (_marinas) return _marinas;
  void MARINA_SLIPS;
  _marinas = [
    // 1. Starter Neighborhood — South Harbor Dock (connected to Tanner Street 3)
    makeConnectedDock('starter-south-dock', 'Starter Harbor Dock', -378, 1062, 'Tanner Street 3', 44, 4.4, ['fishing-boat', 'jet-ski', 'speedboat']),
    // 2. Starter / Old Port — Harbor Patrol Police Dock (connected to Union Lane)
    makeConnectedDock('police-dock', 'Harbor Patrol Police Dock', -1363, 617, 'Union Lane', 44, 4.6, ['police-boat', 'fishing-boat', 'jet-ski']),
    // 3. Suburban Heights — Sunset Beach Marina (connected to Alder 6 Circle)
    makeConnectedDock('sunset-marina', 'Sunset Beach Marina', -33, 1086, 'Alder 6 Circle', 46, 4.4, ['speedboat', 'fishing-boat', 'jet-ski']),
    // 4. Suburban Heights East — Bayside Yacht Pier (connected to Poplar 5 Close)
    makeConnectedDock('bayside-pier', 'Bayside Yacht Pier', 1199, 784, 'Poplar 5 Close', 46, 4.6, ['speedboat', 'luxury-yacht', 'jet-ski']),
    // 5. Luxury Hills / Downtown North Bay — North Cove Marina (connected to Coast Highway)
    makeConnectedDock('hills-north-marina', 'North Cove Marina', -78, -1095, 'Coast Highway', 48, 4.6, ['luxury-yacht', 'speedboat', 'jet-ski']),
    // 6. Luxury Hills West — Cliffside Cove Pier (connected to Coast Highway)
    makeConnectedDock('hills-west-pier', 'Cliffside Cove Pier', -1231, -864, 'Coast Highway', 44, 4.4, ['luxury-yacht', 'fishing-boat', 'jet-ski']),
    // 7. Fort Price Causeway Area — Fort Price Bay Marina (connected to Coast Highway)
    makeConnectedDock('causeway-marina', 'Fort Price Bay Marina', 375, -1090, 'Coast Highway', 46, 4.6, ['police-boat', 'speedboat', 'jet-ski']),
    // 8. Elite District — Sovereign Bay Yacht Club (connected to Coast Highway)
    makeConnectedDock('elite-marina', 'Sovereign Bay Yacht Club', 1104, -1126, 'Coast Highway', 48, 4.6, ['luxury-yacht', 'speedboat', 'jet-ski']),
    // 9. Billionaire Island — Pearl Marina (connected to Pearl Lane)
    makeConnectedDock('island-marina', 'Billionaire Island Pearl Marina', -1047, -1791, 'Pearl Lane', 48, 4.6, ['luxury-yacht', 'speedboat', 'jet-ski']),
    // 10. Billionaire Island South — Island Loop Pier (connected to Island Loop)
    makeConnectedDock('island-south-pier', 'Billionaire Island South Pier', -486, -1451, 'Island Loop', 46, 4.6, ['luxury-yacht', 'jet-ski', 'speedboat']),
    // 11. Meadow River South (Starter Neighborhood West Bank) — Starter Riverfront Dock (connected to Tin Street 2)
    makeRiverDock('river-starter-dock', 'Starter Riverfront Dock', -358, 895, 'Tin Street 2', 24, 4.2, ['fishing-boat', 'speedboat', 'jet-ski']),
    // 12. Meadow River Mid (Downtown / Suburban East Bank) — Downtown Riverwalk Marina (connected to 10th 2 Street)
    makeRiverDock('river-downtown-marina', 'Downtown Riverwalk Marina', -263, 273, '10th 2 Street', 24, 4.4, ['speedboat', 'luxury-yacht', 'jet-ski']),
    // 13. Meadow River Upper-Mid (Downtown / Foothills East Bank) — Foothills River Pier (connected to 3rd 2 Street)
    makeRiverDock('river-foothills-pier', 'Foothills River Pier', -510, 32, '3rd 2 Street', 22, 4.2, ['speedboat', 'fishing-boat', 'jet-ski']),
    // 14. Meadow River North Valley (Luxury Hills / Crown Strait Mouth) — Crown Strait River Dock (connected to Skyline Way)
    makeRiverDock('river-north-dock', 'Crown Strait River Dock', -953, -938, 'Skyline Way', 24, 4.4, ['luxury-yacht', 'speedboat', 'jet-ski']),
  ];
  return _marinas;
}

/** Check if (x, z) is on a walkable marina pier deck */
export function dockDeckAt(x: number, z: number): { deckY: number; dock: MarinaDock } | null {
  const docks = getMarinaDocks();
  for (let i = 0; i < docks.length; i++) {
    const d = docks[i];
    const dx = x - d.x;
    const dz = z - d.z;
    const along = dx * d.dirX + dz * d.dirZ;
    const perp = -dx * d.dirZ + dz * d.dirX;
    if (Math.abs(along) <= d.hl + 0.3 && Math.abs(perp) <= d.hw + 0.3) {
      return { deckY: d.deckY, dock: d };
    }
  }
  return null;
}

// ---------------------------------------------------------------- Waves
/** Gentle ocean wave height offset at (x, z, t) in meters. Zero in pools and calm near shore/river. */
export function waveHeightAt(x: number, z: number, t: number): number {
  const cd = coastDist(x, z);
  if (cd > 6) return 0; // inland / river / pools
  const amp = Math.min(1, Math.max(0.15, (-cd + 6) / 36)) * 0.14;
  return (Math.sin(x * 0.085 + t * 1.65) * 0.6 + Math.cos(z * 0.072 - t * 1.32) * 0.4) * amp;
}

// ---------------------------------------------------------------- Authoritative Water Query
export function sampleWaterAt(x: number, z: number, hintY?: number, t = 0): WaterSample {
  // 1. Check registered swimming pools (mansion, Billionaire Island, resort, villa)
  for (let i = 0; i < POOLS.length; i++) {
    const p = POOLS[i];
    if (x < p.minX || x > p.maxX || z < p.minZ || z > p.maxZ) continue;
    const dx = x - p.x;
    const dz = z - p.z;
    // Transform world delta into pool local space (inverse of rotY)
    const lx = dx * p.cosR - dz * p.sinR;
    const lz = dx * p.sinR + dz * p.cosR;

    let inside = false;
    let edgeDist = 99;
    let elx = 0;
    let elz = 0;
    let frac = 0.5;

    if (p.circleRadius > 0) {
      const r = Math.hypot(lx, lz);
      if (r <= p.circleRadius) {
        inside = true;
        edgeDist = p.circleRadius - r;
        const inv = r > 0.001 ? 1 / r : 1;
        elx = lx * inv;
        elz = lz * inv;
        frac = 0.5;
      }
    } else if (Math.abs(lx) <= p.hx && Math.abs(lz) <= p.hz) {
      inside = true;
      const dxEdge = p.hx - Math.abs(lx);
      const dzEdge = p.hz - Math.abs(lz);
      if (dxEdge < dzEdge) {
        edgeDist = dxEdge;
        elx = lx >= 0 ? 1 : -1;
        elz = 0;
      } else {
        edgeDist = dzEdge;
        elx = 0;
        elz = lz >= 0 ? 1 : -1;
      }
      // Slope depth smoothly along the long axis of the pool (shallow -> deep)
      frac = p.hx >= p.hz ? (lx + p.hx) / (2 * p.hx) : (lz + p.hz) / (2 * p.hz);
    }

    if (inside) {
      // Only enter pool water if character isn't high above it (e.g. flying helicopter over a mansion)
      if (hintY !== undefined && hintY > p.deckY + 5.0) continue;
      const depth = p.shallowDepth + (p.deepDepth - p.shallowDepth) * Math.max(0, Math.min(1, frac));
      // Rotate local exit direction back to world
      const exitDirX = elx * p.cosR + elz * p.sinR;
      const exitDirZ = -elx * p.sinR + elz * p.cosR;
      return {
        inWater: true,
        surfaceY: p.surfaceY,
        floorY: p.surfaceY - depth,
        depth,
        kind: 'pool',
        poolId: p.id,
        deckY: p.deckY,
        exitDirX,
        exitDirZ,
        edgeDist,
      };
    }
  }

  // 2. Check if standing on a walkable marina pier deck (above water)
  const dockHit = dockDeckAt(x, z);
  if (dockHit && (hintY === undefined || hintY >= dockHit.deckY - 0.55)) {
    return {
      inWater: false,
      surfaceY: WATER_Y,
      floorY: dockHit.deckY,
      depth: 0,
      kind: 'marina',
      deckY: dockHit.deckY,
      onDock: true,
    };
  }

  // 3. Natural water bodies: Ocean, Beaches, Meadow River, Marinas
  const floorY = terrainY(x, z);
  const wave = t ? waveHeightAt(x, z, t) : 0;
  const surfaceY = WATER_Y + wave;
  const depth = surfaceY - floorY;

  if (depth <= 0.04) {
    return { inWater: false, surfaceY, floorY, depth: 0, kind: 'ocean' };
  }

  // Determine water kind
  const cd = coastDist(x, z);
  let kind: WaterKind = 'ocean';
  if (cd > 12) {
    const rv = riverNear(x, z);
    kind = rv.d < RIVER.half(rv.s) + 22 ? 'river' : 'lake';
  }

  // Check proximity to nearest marina dock for climb-out
  let nearestEdgeDist = 99;
  let exitDirX = 0;
  let exitDirZ = 0;
  let climbDeckY: number | undefined;

  const docks = getMarinaDocks();
  for (let i = 0; i < docks.length; i++) {
    const d = docks[i];
    const dx = x - d.x;
    const dz = z - d.z;
    const along = dx * d.dirX + dz * d.dirZ;
    const perp = -dx * d.dirZ + dz * d.dirX;
    const clampedA = Math.max(-d.hl, Math.min(d.hl, along));
    const clampedP = Math.max(-d.hw, Math.min(d.hw, perp));
    const dist = Math.hypot(along - clampedA, perp - clampedP);
    if (dist < 18) kind = 'marina';
    if (dist < nearestEdgeDist) {
      nearestEdgeDist = dist;
      if (dist < 3.2) {
        const tx = d.x + d.dirX * clampedA - d.dirZ * clampedP;
        const tz = d.z + d.dirZ * clampedA + d.dirX * clampedP;
        const dl = Math.hypot(tx - x, tz - z) || 1;
        exitDirX = (tx - x) / dl;
        exitDirZ = (tz - z) / dl;
        climbDeckY = d.deckY;
      }
    }
  }

  if (climbDeckY === undefined) {
    const gx = terrainY(x + 2.5, z) - terrainY(x - 2.5, z);
    const gz = terrainY(x, z + 2.5) - terrainY(x, z - 2.5);
    const gl = Math.hypot(gx, gz) || 1;
    exitDirX = gx / gl;
    exitDirZ = gz / gl;
  }

  return {
    inWater: true,
    surfaceY,
    floorY,
    depth,
    kind,
    deckY: climbDeckY,
    exitDirX,
    exitDirZ,
    edgeDist: nearestEdgeDist,
  };
}

// ---------------------------------------------------------------- Sunken Underwater Treasures
export interface SunkenTreasure {
  id: string;
  name: string;
  x: number;
  z: number;
  y: number;
  reward: number;
  collected: boolean;
}

let _treasures: SunkenTreasure[] | null = null;
export function getSunkenTreasures(): SunkenTreasure[] {
  if (_treasures) return _treasures;
  const docks = getMarinaDocks();
  const candidates: { id: string; name: string; x: number; z: number; reward: number }[] = [
    { id: 'tr-sunset-1', name: 'Sunset Reef Pearl Chest', x: docks[1].seaX + docks[1].dirX * 18 + 14, z: docks[1].seaZ + docks[1].dirZ * 18, reward: 5000 },
    { id: 'tr-sunset-2', name: 'Sunken Gold Bullion', x: docks[1].seaX + docks[1].dirX * 35 - 24, z: docks[1].seaZ + docks[1].dirZ * 35, reward: 8500 },
    { id: 'tr-island-1', name: 'Billionaire Reef Treasure', x: docks[0].seaX + docks[0].dirX * 22, z: docks[0].seaZ + docks[0].dirZ * 22 + 16, reward: 15000 },
    { id: 'tr-island-2', name: 'Crown Cove Emerald Chest', x: -760, z: -2035, reward: 12000 },
    { id: 'tr-port-1', name: 'Old Port Contraband Safe', x: docks[2].seaX + docks[2].dirX * 20, z: docks[2].seaZ + docks[2].dirZ * 20 - 15, reward: 6500 },
    { id: 'tr-east-1', name: 'East Bay Sunken Vault', x: docks[3].seaX + docks[3].dirX * 20, z: docks[3].seaZ + docks[3].dirZ * 20 + 18, reward: 10000 },
  ];
  _treasures = candidates.map((c) => {
    const fy = terrainY(c.x, c.z);
    const y = Math.max(WATER_Y - 6.2, Math.min(WATER_Y - 2.4, fy + 0.35));
    return { ...c, y, collected: false };
  });
  return _treasures;
}

/** Find a guaranteed walkable dry shoreline point near Sunset Beach for quick testing/navigation */
export function getBeachAccessPoint(): { x: number; z: number; seaX: number; seaZ: number } {
  const d = getMarinaDocks()[1]; // Sunset Beach Marina
  return { x: d.landX - 18, z: d.landZ, seaX: d.dirX, seaZ: d.dirZ };
}
