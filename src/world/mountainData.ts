/**
 * PRICELIFE — MASSIVE OPEN WORLD MOUNTAIN & OFF-ROAD EXPANSION (Mount Price Ridge)
 * Pure math + geographic data (zero Three.js imports) shared across terrain, physics, map/minimap, HUD & 3D scene.
 *
 * Coordinate system: X east, Z south (north = -Z), Y up (metres).
 * Mount Price Ridge connects seamlessly to the eastern mainland (Suburban Heights / East Bay / Elite International)
 * spanning X = 1280..3020, Z = -1050..920, peaking at Mount Price Summit (2560, -120) at 220 m elevation
 * with a 78 m red-and-white Summit Radio Tower (top at 298 m, clearly visible from Downtown).
 */
import { chaikin, resample, segDist, fbm, sm, clamp, type P } from './geo/math';

export type SurfaceType = 'asphalt' | 'dirt' | 'gravel' | 'mud' | 'rock' | 'grass' | 'snow';

export interface MountainPoint {
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  s: number;
}

export interface MountainTrail {
  id: string;
  name: string;
  difficulty: 'Easy (SUV)' | 'Medium' | 'Hard (Off-Road)' | 'Stunt';
  surface: SurfaceType;
  width: number;
  pts: MountainPoint[];
  length: number;
}

export interface MountainDiscovery {
  id: string;
  name: string;
  zone: 'Foothills' | 'Lower Mountain' | 'Mid-Mountain' | 'Upper Mountain' | 'Summit';
  x: number;
  z: number;
  radius: number;
  reward: number;
  glyph: string;
  color: string;
  description: string;
  isSummit?: boolean;
}

export interface MountainActivity {
  id: string;
  name: string;
  kind: 'hillclimb' | 'offroad' | 'downhill' | 'summit';
  difficulty: 'Medium' | 'Hard' | 'Expert';
  timeLimitSec: number;
  reward: number;
  color: string;
  start: { x: number; z: number };
  checkpoints: { x: number; z: number; r: number }[];
  description: string;
}

export interface StuntRamp {
  id: string;
  name: string;
  x: number;
  z: number;
  heading: number; // direction of travel up the ramp (forward = (-sin h, -cos h))
  width: number;
  length: number;
  height: number;
}

export interface MountainCollectible {
  id: string;
  name: string;
  x: number;
  z: number;
  reward: number;
}

export const MOUNTAIN_BOUNDS = { minX: 1260, maxX: 3040, minZ: -1080, maxZ: 960 };
export const MOUNTAIN_SUMMIT = { x: 2560, z: -120, y: 220, towerHeight: 78, deckRadius: 46 };
export const MOUNTAIN_LAKE = { x: 1760, z: 220, rx: 92, rz: 66, waterY: 34 };
export const MOUNTAIN_GATE = { x: 1365, z: 228, heading: -Math.PI / 2, name: 'Mount Price Ridge' };

export function inMountainRegion(x: number, z: number): boolean {
  return x >= MOUNTAIN_BOUNDS.minX && x <= MOUNTAIN_BOUNDS.maxX && z >= MOUNTAIN_BOUNDS.minZ && z <= MOUNTAIN_BOUNDS.maxZ;
}

/** Multi-ridge sculpted alpine relief (zero cone artifacts; seamlessly fades to 0 west of x = 1280) */
export function mountainRelief(x: number, z: number): number {
  if (x < 1220 || x > 3120 || z < -1180 || z > 1060) return 0;
  // Smooth east-west envelope so existing city terrain west of x=1260 is 100% untouched
  const envX = sm(1240, 1520, x) * (1 - sm(2820, 3080, x));
  const envZ = sm(-1140, -760, z) * (1 - sm(680, 1020, z));
  const env = envX * envZ;
  if (env <= 0.0001) return 0;

  const g = (cx: number, cz: number, h: number, sx: number, sz: number) => {
    const dx = (x - cx) / sx;
    const dz = (z - cz) / sz;
    const q = 0.5 * (dx * dx + dz * dz);
    return q > 10 ? 0 : h * Math.exp(-q);
  };

  // Smooth-max blend across multi-ridge peaks so Mount Price Summit (2560, -120, 220m) is the true highest crest with zero crater
  const smax = (a: number, b: number, k = 26) => {
    const t = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + t * t * k * 0.25;
  };
  let h = g(2560, -120, 218, 390, 360);             // Main Mount Price massif (commanding 220m peak)
  h = smax(h, g(2410, -560, 152, 250, 230), 28);    // North Crag ridge
  h = smax(h, g(2480, 410, 146, 260, 250), 28);     // South Peak ridge
  h = smax(h, g(2080, -60, 118, 310, 350), 30);     // Mid-mountain shoulder
  h = smax(h, g(1720, -240, 62, 240, 250), 24);     // Northwest timber ridge
  h = smax(h, g(1780, 520, 58, 240, 220), 24);      // Southern foothill ridge
  h = smax(h, g(2780, 80, 138, 210, 290), 26);      // Eastern alpine spur

  // Ridged FBM for craggy alpine slopes & natural ravines (tapered near summit plateau so peak stays cleanly crowning)
  const sdPeak = Math.hypot(x - MOUNTAIN_SUMMIT.x, z - MOUNTAIN_SUMMIT.z);
  const n1 = fbm(x, z, 360, 3, 701);
  const n2 = fbm(x, z, 110, 2, 733);
  const ridge = (1 - Math.abs(n1)) * 18 + n2 * 7;
  h += ridge * sm(1420, 1950, x) * sm(55, 190, sdPeak);

  // Carve Crystal Lake alpine basin at (1760, 220) around y = 34 m
  const ldx = (x - MOUNTAIN_LAKE.x) / MOUNTAIN_LAKE.rx;
  const ldz = (z - MOUNTAIN_LAKE.z) / MOUNTAIN_LAKE.rz;
  const lr = Math.hypot(ldx, ldz);
  if (lr < 1.55) {
    const lakeW = 1 - sm(0.75, 1.55, lr);
    const basinY = lr < 0.85 ? MOUNTAIN_LAKE.waterY - 5.5 * (1 - lr / 0.85) : MOUNTAIN_LAKE.waterY + 2.5;
    h = h * (1 - lakeW) + basinY * lakeW;
  }

  // Flat-graded Summit Observation Platform & Parking Deck at (2560, -120), y = 220 m
  const sd = Math.hypot(x - MOUNTAIN_SUMMIT.x, z - MOUNTAIN_SUMMIT.z);
  if (sd < 95) {
    const deckW = 1 - sm(MOUNTAIN_SUMMIT.deckRadius, 95, sd);
    h = h * (1 - deckW) + MOUNTAIN_SUMMIT.y * deckW;
  }

  return Math.max(0, h * env);
}

// ---------------------------------------------------------------- Paved Winding Mountain Road (Base -> Summit)
const ROAD_CTRL: [number, number][] = [
  [1180, 240], // Connects seamlessly to east Suburban / East Bay road edge
  [1300, 232],
  [1430, 218], // Mount Price Ridge Welcome Gate & Foothills
  [1560, 195], // Ranger Station Pull-off
  [1710, 325], // South of Crystal Lake
  [1865, 365], // Hairpin 1 outer turn
  [1945, 225], // Mountain Bridge over Waterfall Ravine
  [1985, 40],  // Mid-Mountain Forest climb
  [2085, -185],// Switchback 2 (North)
  [2185, -35], // Mid-Mountain Scenic Overlook
  [2265, 175], // Switchback 3 (South)
  [2360, 40],  // Upper Rock Slope
  [2415, -240],// Upper Cliffside Run
  [2545, -365],// Hairpin 4 (Snowline)
  [2685, -255],// Summit Approach
  [2645, -135],// Summit Parking Entry
  [2565, -120],// Summit Observation Deck
];

function buildRibbon(ctrl: [number, number][], stepM: number, smoothElevPasses = 12): { pts: MountainPoint[]; length: number } {
  const smoothed = resample(chaikin(ctrl.map(([x, z]) => ({ x, z })), 3, false), stepM);
  const rawY = smoothed.map((p) => {
    const base = mountainRelief(p.x, p.z);
    // Keep base connection flush with ~8 m suburban foothill grade
    return p.x < 1320 ? Math.max(4.5, base + 4.5 * (1 - sm(1180, 1320, p.x))) : base;
  });
  // Smooth elevation profile so gradients stay comfortable & realistic (no sudden kinks)
  const ys = rawY.slice();
  for (let pass = 0; pass < smoothElevPasses; pass++) {
    for (let i = 1; i < ys.length - 1; i++) {
      ys[i] = ys[i - 1] * 0.25 + ys[i] * 0.5 + ys[i + 1] * 0.25;
    }
  }
  // Pin summit endpoint cleanly to summit deck height if near summit
  const last = smoothed[smoothed.length - 1];
  if (Math.hypot(last.x - MOUNTAIN_SUMMIT.x, last.z - MOUNTAIN_SUMMIT.z) < 60) {
    for (let i = Math.max(0, ys.length - 8); i < ys.length; i++) {
      const k = (i - Math.max(0, ys.length - 8)) / Math.max(1, ys.length - 1 - Math.max(0, ys.length - 8));
      ys[i] = ys[i] * (1 - k) + MOUNTAIN_SUMMIT.y * k;
    }
  }

  let s = 0;
  const pts: MountainPoint[] = [];
  for (let i = 0; i < smoothed.length; i++) {
    const prev = smoothed[Math.max(0, i - 1)];
    const next = smoothed[Math.min(smoothed.length - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const L = Math.hypot(tx, tz) || 1;
    tx /= L; tz /= L;
    if (i > 0) s += Math.hypot(smoothed[i].x - smoothed[i - 1].x, smoothed[i].z - smoothed[i - 1].z);
    pts.push({ x: smoothed[i].x, z: smoothed[i].z, y: ys[i], tx, tz, s });
  }
  return { pts, length: s };
}

const mainRoad = buildRibbon(ROAD_CTRL, 14, 18);
export const MOUNTAIN_ROAD = {
  name: 'Mount Price Highway',
  width: 10.5,
  pts: mainRoad.pts,
  length: mainRoad.length,
};

// ---------------------------------------------------------------- Separate Off-Road Trail Network
const TRAIL_DEFS: { id: string; name: string; difficulty: MountainTrail['difficulty']; surface: SurfaceType; width: number; ctrl: [number, number][] }[] = [
  {
    id: 'pine-creek',
    name: 'Pine Creek Dirt Trail',
    difficulty: 'Easy (SUV)',
    surface: 'dirt',
    width: 6.4,
    ctrl: [[1480, 205], [1580, 320], [1680, 390], [1765, 315], [1835, 165], [1935, 80], [2020, -20]],
  },
  {
    id: 'muddy-ravine',
    name: 'Muddy Ravine Track',
    difficulty: 'Medium',
    surface: 'mud',
    width: 5.8,
    ctrl: [[1540, 170], [1640, 20], [1755, -145], [1875, -260], [1980, -320], [2110, -230], [2170, -110]],
  },
  {
    id: 'boulder-ridge',
    name: 'Boulder Ridge Scramble',
    difficulty: 'Hard (Off-Road)',
    surface: 'rock',
    width: 5.6,
    ctrl: [[2170, -110], [2240, -310], [2340, -480], [2445, -520], [2550, -385], [2560, -230], [2560, -155]],
  },
  {
    id: 'timberline-stunts',
    name: 'Timberline Stunt Trail',
    difficulty: 'Stunt',
    surface: 'gravel',
    width: 6.2,
    ctrl: [[1870, 355], [2030, 395], [2190, 360], [2340, 420], [2470, 360], [2510, 190], [2450, 35]],
  },
];

export const MOUNTAIN_TRAILS: MountainTrail[] = TRAIL_DEFS.map((t) => {
  const r = buildRibbon(t.ctrl, 16, 10);
  return { id: t.id, name: t.name, difficulty: t.difficulty, surface: t.surface, width: t.width, pts: r.pts, length: r.length };
});

// Fast nearest-point helper for mountain road & trails
export function mountainRoadNear(x: number, z: number, maxD = 26): { d: number; y: number; s: number; tx: number; tz: number; idx: number } | null {
  if (x < 1140 || x > 2800 || z < -500 || z > 520) return null;
  const pts = MOUNTAIN_ROAD.pts;
  let bestD = maxD, bestY = 0, bestS = 0, bestTx = 1, bestTz = 0, bestI = -1;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (Math.min(a.x, b.x) - maxD > x || Math.max(a.x, b.x) + maxD < x || Math.min(a.z, b.z) - maxD > z || Math.max(a.z, b.z) + maxD < z) continue;
    const sd = segDist(x, z, a.x, a.z, b.x, b.z);
    if (sd.d < bestD) {
      bestD = sd.d;
      bestY = a.y + (b.y - a.y) * sd.t;
      bestS = a.s + (b.s - a.s) * sd.t;
      bestTx = a.tx + (b.tx - a.tx) * sd.t;
      bestTz = a.tz + (b.tz - a.tz) * sd.t;
      bestI = i;
    }
  }
  return bestI >= 0 ? { d: bestD, y: bestY, s: bestS, tx: bestTx, tz: bestTz, idx: bestI } : null;
}

export function mountainTrailNear(x: number, z: number, maxD = 18): { trail: MountainTrail; d: number; y: number } | null {
  if (!inMountainRegion(x, z)) return null;
  let best: { trail: MountainTrail; d: number; y: number } | null = null;
  for (const trail of MOUNTAIN_TRAILS) {
    const pts = trail.pts;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (Math.min(a.x, b.x) - maxD > x || Math.max(a.x, b.x) + maxD < x || Math.min(a.z, b.z) - maxD > z || Math.max(a.z, b.z) + maxD < z) continue;
      const sd = segDist(x, z, a.x, a.z, b.x, b.z);
      if (sd.d < (best ? best.d : maxD)) {
        best = { trail, d: sd.d, y: a.y + (b.y - a.y) * sd.t };
      }
    }
  }
  return best;
}

/** Carves the paved mountain highway and off-road trails cleanly into the natural terrain height */
export function carveMountainY(x: number, z: number, baseY: number): number {
  if (x < 1150 || x > 3060) return baseY;
  let y = baseY;
  const rd = mountainRoadNear(x, z, 22);
  if (rd) {
    const half = MOUNTAIN_ROAD.width * 0.5;
    const w = 1 - sm(half + 1.5, half + 16, rd.d);
    if (w > 0) y = y * (1 - w) + rd.y * w;
  }
  const tr = mountainTrailNear(x, z, 14);
  if (tr && (!rd || rd.d > MOUNTAIN_ROAD.width * 0.5 + 3)) {
    const half = tr.trail.width * 0.5;
    const w = 1 - sm(half + 1.0, half + 10, tr.d);
    if (w > 0) y = y * (1 - w) + tr.y * w;
  }
  return y;
}

/** Determine the driving surface under (x, z, y) for terrain-dependent vehicle physics */
export function surfaceTypeAt(x: number, z: number, y: number, onCityRoad = false): SurfaceType {
  if (onCityRoad) return 'asphalt';
  if (x >= 1150) {
    const rd = mountainRoadNear(x, z, MOUNTAIN_ROAD.width * 0.5 + 1.2);
    if (rd) return 'asphalt';
    // Summit concrete observation deck
    if (Math.hypot(x - MOUNTAIN_SUMMIT.x, z - MOUNTAIN_SUMMIT.z) <= MOUNTAIN_SUMMIT.deckRadius) return 'asphalt';
    const tr = mountainTrailNear(x, z, 6);
    if (tr && tr.d <= tr.trail.width * 0.5 + 1.0) return tr.trail.surface;
    if (y >= 168) return 'snow';
    if (y >= 118) return 'rock';
    // Lake shore mud/gravel
    const lr = Math.hypot((x - MOUNTAIN_LAKE.x) / MOUNTAIN_LAKE.rx, (z - MOUNTAIN_LAKE.z) / MOUNTAIN_LAKE.rz);
    if (lr < 1.25) return 'mud';
    return 'grass';
  }
  return 'grass';
}

export function mountainZoneName(y: number): string {
  if (y >= 205) return 'Mount Price Summit';
  if (y >= 152) return 'Upper Mountain';
  if (y >= 92) return 'Mid-Mountain';
  if (y >= 42) return 'Lower Mountain';
  return 'Mountain Foothills';
}

// ---------------------------------------------------------------- Hidden Discoveries (hidden on map until discovered)
export const MOUNTAIN_DISCOVERIES: MountainDiscovery[] = [
  { id: 'ranger-station', name: 'Pine Ridge Ranger Station', zone: 'Foothills', x: 1560, z: 190, radius: 34, reward: 15_000, glyph: '🏕', color: '#4CD07D', description: 'Mountain patrol headquarters & trailhead.' },
  { id: 'campsite', name: 'Pine Creek Campsite', zone: 'Lower Mountain', x: 1680, z: 390, radius: 32, reward: 15_000, glyph: '⛺', color: '#FF9F1C', description: 'Cozy pine-grove camp along the dirt trail.' },
  { id: 'crystal-lake', name: 'Crystal Lake & Waterfall', zone: 'Lower Mountain', x: 1780, z: 220, radius: 48, reward: 25_000, glyph: '💧', color: '#22E6FF', description: 'Alpine lake fed by the ravine waterfall.' },
  { id: 'abandoned-cabin', name: 'Abandoned Timber Cabin', zone: 'Mid-Mountain', x: 1980, z: -320, radius: 34, reward: 20_000, glyph: '🏚', color: '#C8A97E', description: 'Weathered logger cabin off the Muddy Ravine.' },
  { id: 'old-mine', name: 'Old Silver Mine Entrance', zone: 'Mid-Mountain', x: 2190, z: 360, radius: 34, reward: 30_000, glyph: '⛏', color: '#FFD23F', description: 'Timber-framed mine tunnel in the south cliff.' },
  { id: 'hidden-cave', name: 'Hidden Alpine Cave', zone: 'Upper Mountain', x: 2340, z: -480, radius: 36, reward: 35_000, glyph: '🪨', color: '#B07BFF', description: 'Secret rock cavern on the Boulder Ridge scramble.' },
  { id: 'summit-overlook', name: 'Mount Price Summit', zone: 'Summit', x: 2560, z: -120, radius: 48, reward: 250_000, glyph: '🏔', color: '#FFD23F', description: '220 m Peak • Radio Tower & Panoramic City Overlook!', isSummit: true },
];

// ---------------------------------------------------------------- New Mountain Activities
export const MOUNTAIN_ACTIVITIES: MountainActivity[] = [
  {
    id: 'hillclimb-foothills',
    name: 'Foothills Hill-Climb',
    kind: 'hillclimb',
    difficulty: 'Medium',
    timeLimitSec: 95,
    reward: 40_000,
    color: '#4CD07D',
    start: { x: 1555, z: 195 },
    checkpoints: [
      { x: 1710, z: 325, r: 16 },
      { x: 1945, z: 225, r: 16 },
      { x: 2085, z: -185, r: 16 },
      { x: 2185, z: -35, r: 18 },
    ],
    description: 'Climb from the Ranger Station across the Mountain Bridge to the Mid-Overlook.',
  },
  {
    id: 'offroad-boulder',
    name: 'Boulder Ridge Off-Road Trial',
    kind: 'offroad',
    difficulty: 'Hard',
    timeLimitSec: 115,
    reward: 55_000,
    color: '#FF9F1C',
    start: { x: 1645, z: 20 },
    checkpoints: [
      { x: 1875, z: -260, r: 18 },
      { x: 2170, z: -110, r: 18 },
      { x: 2340, z: -480, r: 18 },
      { x: 2560, z: -155, r: 22 },
    ],
    description: 'Tackle mud, rock, and snow trails up the North Crag to the Summit back gate.',
  },
  {
    id: 'downhill-switchback',
    name: 'Switchback Downhill Run',
    kind: 'downhill',
    difficulty: 'Hard',
    timeLimitSec: 85,
    reward: 50_000,
    color: '#22E6FF',
    start: { x: 2590, z: -130 },
    checkpoints: [
      { x: 2415, z: -240, r: 16 },
      { x: 2265, z: 175, r: 16 },
      { x: 1945, z: 225, r: 16 },
      { x: 1430, z: 218, r: 20 },
    ],
    description: 'Carve the hairpins down from Mount Price Summit to the Foothills Gate.',
  },
  {
    id: 'summit-time-trial',
    name: 'Summit Time Trial',
    kind: 'summit',
    difficulty: 'Expert',
    timeLimitSec: 135,
    reward: 100_000,
    color: '#FF3FD0',
    start: { x: 1410, z: 222 },
    checkpoints: [
      { x: 1865, z: 365, r: 16 },
      { x: 2085, z: -185, r: 16 },
      { x: 2265, z: 175, r: 16 },
      { x: 2545, z: -365, r: 16 },
      { x: 2560, z: -120, r: 24 },
    ],
    description: 'Full base-to-summit climb up Mount Price Highway to the 220 m Radio Tower.',
  },
];

// ---------------------------------------------------------------- Stunt Jumps & Collectibles
export const MOUNTAIN_STUNT_RAMPS: StuntRamp[] = [
  { id: 'ramp-creek', name: 'Pine Creek Jump', x: 2030, z: 395, heading: -1.45, width: 6.2, length: 9.5, height: 2.2 },
  { id: 'ramp-ridge', name: 'Timberline Leap', x: 2340, z: 420, heading: -1.10, width: 6.2, length: 10.5, height: 2.6 },
  { id: 'ramp-summit', name: 'Summit Crest Launch', x: 2510, z: 190, heading: 0.25, width: 6.4, length: 10.0, height: 2.4 },
];

export const MOUNTAIN_COLLECTIBLES: MountainCollectible[] = [
  { id: 'mc-1', name: 'Foothills Gold Coin', x: 1500, z: 270, reward: 12_500 },
  { id: 'mc-2', name: 'Waterfall Gem', x: 1855, z: 220, reward: 12_500 },
  { id: 'mc-3', name: 'Campsite Relic', x: 1695, z: 405, reward: 12_500 },
  { id: 'mc-4', name: 'Ravine Nugget', x: 1965, z: -305, reward: 12_500 },
  { id: 'mc-5', name: 'Silver Mine Trove', x: 2180, z: 350, reward: 12_500 },
  { id: 'mc-6', name: 'Alpine Cave Crystal', x: 2350, z: -470, reward: 12_500 },
  { id: 'mc-7', name: 'South Peak Star', x: 2475, z: 380, reward: 12_500 },
  { id: 'mc-8', name: 'Summit Crown', x: 2545, z: -102, reward: 25_000 },
];

// ---------------------------------------------------------------- Local persistence for discoveries & collectibles
const DISC_KEY = 'pricelife.world.mountain.disc.v1';
const COLL_KEY = 'pricelife.world.mountain.coll.v1';

export function loadMountainSet(kind: 'disc' | 'coll'): Set<string> {
  const key = kind === 'disc' ? DISC_KEY : COLL_KEY;
  try {
    const raw = JSON.parse((globalThis as any).localStorage?.getItem(key) ?? '[]');
    return new Set(Array.isArray(raw) ? raw.filter((s) => typeof s === 'string') : []);
  } catch {
    return new Set();
  }
}

export function saveMountainSet(kind: 'disc' | 'coll', set: ReadonlySet<string>): void {
  const key = kind === 'disc' ? DISC_KEY : COLL_KEY;
  try {
    (globalThis as any).localStorage?.setItem(key, JSON.stringify([...set]));
  } catch { /* ignore */ }
}

void clamp;
