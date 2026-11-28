/**
 * Home road traffic (David, Nov 21 2026 8:14-8:15 PM: "Have a sports car, limo, and regular car randomly drive down the
 * road on the home page. Make sure they follow the path and get smaller the further away they get until they disappear"
 * + "it has to go behind the trees or the comfortable level house. Make it that part realistic").
 *
 * Pure geometry + scheduling (unit-tested). Everything is in painted-map units (assets/neon/map-bg.webp at 720x1280).
 * The painted road is traced from the art: the near road enters at the bottom, hairpins BEHIND the Starter cabin roof,
 * runs right and turns up into the trees on the right; the road is then hidden behind those trees and the Comfortable
 * house, comes out from behind the pine tree on the house's left, loops, passes BEHIND the Comfortable house roof ridge,
 * S-curves up the hill (on the loop the car keeps to the asphalt outside the painted neon edge) and ends at the mansion's driveway behind its hedge, where the car is gone.
 * Cars only drive away from the viewer, so they shrink with the road (perspective) until they vanish at the horizon.
 */
export type CarKind = 'car' | 'limo' | 'sports';
export type Pt = [number, number];
export type Rng = () => number;

/** Road path (map units), bottom (near) -> top (far). `h` marks points where the road itself is out of sight. */
export const ROAD_PATH: { p: Pt; h?: 1 }[] = [
  // near road: off the bottom edge, up the right lane, around the hairpin behind the cabin roof
  { p: [424, 1330] }, { p: [430, 1250] }, { p: [448, 1200] }, { p: [478, 1160] }, { p: [510, 1124] }, { p: [524, 1094] },
  { p: [512, 1064] }, { p: [482, 1046] }, { p: [438, 1030] }, { p: [384, 1011] }, { p: [342, 996] }, { p: [312, 986] },
  { p: [296, 975] }, { p: [302, 962] }, { p: [330, 951] }, { p: [400, 933] }, { p: [470, 916] }, { p: [540, 900] },
  { p: [592, 888] }, { p: [616, 878] }, { p: [618, 866] }, { p: [606, 858] }, { p: [588, 857] },
  // hidden: behind the trees on the right and the Comfortable house
  { p: [566, 856], h: 1 }, { p: [470, 856], h: 1 }, { p: [380, 860], h: 1 }, { p: [300, 872], h: 1 },
  // out from behind the pine tree, the loop, behind the roof ridge, up the hill
  { p: [276, 884] }, { p: [250, 888] }, { p: [224, 878] }, { p: [198, 866] }, { p: [179, 853] }, { p: [168, 838] },
  { p: [167, 820] }, { p: [176, 805] }, { p: [192, 792] }, { p: [216, 780] }, { p: [246, 770] }, { p: [282, 762] },
  { p: [323, 754] }, { p: [356, 748] }, { p: [392, 741] }, { p: [430, 734] }, { p: [470, 725] }, { p: [507, 714] },
  { p: [532, 704] }, { p: [548, 695] }, { p: [551, 684] }, { p: [541, 669] }, { p: [516, 655] }, { p: [486, 645] },
  { p: [450, 640] }, { p: [416, 628] }, { p: [392, 617] }, { p: [382, 607] }, { p: [384, 597] }, { p: [394, 589] },
  { p: [414, 580] }, { p: [448, 570] }, { p: [488, 560] }, { p: [524, 550] }, { p: [552, 540] }, { p: [569, 530] },
  { p: [574, 520] }, { p: [568, 510] }, { p: [554, 501] }, { p: [530, 491] }, { p: [494, 481] }, { p: [448, 471] },
  { p: [406, 461] }, { p: [385, 451] }, { p: [388, 440] }, { p: [410, 431] }, { p: [436, 425] }, { p: [462, 421] },
];

/**
 * Foreground cut-outs drawn OVER the cars (polygons in map units around the painted objects the road passes behind).
 * Order: Starter cabin roof (hairpin), right-hand pine (road turns into the trees), Comfortable house pine (road comes
 * out), Comfortable house roof ridge + chimney (the road skims behind it), mansion hedge (end of the road).
 */
export const OCCLUDERS: { id: string; poly: Pt[] }[] = [
  { id: 'cabin-roof', poly: [[226, 977], [318, 977], [323, 984], [366, 1036], [370, 1056], [226, 1056]] },
  { id: 'right-pine', poly: [[579, 780], [586, 792], [594, 815], [600, 836], [608, 855], [594, 862], [591, 878], [583, 878], [582, 866], [563, 867], [561, 856], [567, 830], [572, 806]] },
  { id: 'house-pine', poly: [[276, 802], [283, 815], [291, 834], [297, 852], [306, 862], [322, 866], [332, 880], [334, 898], [254, 898], [257, 884], [262, 864], [266, 842], [270, 820]] },
  { id: 'comfortable-roof', poly: [[292, 802], [330, 770], [345, 757], [349, 751], [362, 750], [363, 742], [369, 742], [370, 752], [393, 756], [484, 802]] },
  { id: 'mansion-hedge', poly: [[376, 396], [480, 396], [480, 417], [376, 417]] },
];

/** Car width (map units) where the road is at height y: from the painted road's own width (strong perspective). */
const WIDTH_AT: [number, number][] = [[1330, 98], [1200, 84], [1100, 64], [1000, 46], [950, 38], [880, 30], [760, 23], [640, 18], [520, 14], [430, 11], [400, 10]];
export const KIND_SCALE: Record<CarKind, number> = { car: 1, limo: 1.3, sports: 1.02 };
export function carWidth(y: number, kind: CarKind = 'car'): number {
  let w = WIDTH_AT[WIDTH_AT.length - 1][1];
  for (let i = 0; i < WIDTH_AT.length - 1; i++) {
    const [y0, w0] = WIDTH_AT[i], [y1, w1] = WIDTH_AT[i + 1];
    if (y <= y0 && y >= y1) { w = w0 + (w1 - w0) * ((y0 - y) / (y0 - y1)); break; }
    if (y > y0 && i === 0) { w = w0; break; }
  }
  return w * KIND_SCALE[kind];
}

export interface Sample { x: number; y: number; hidden: boolean; t: number } // t = 0..1 of travel time
/** Smooth (Catmull-Rom) the path and time it: screen speed is proportional to the car's size (constant real speed). */
export function buildRoute(steps = 10): Sample[] {
  const P = ROAD_PATH;
  const pts: { x: number; y: number; hidden: boolean }[] = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)].p, p1 = P[i].p, p2 = P[i + 1].p, p3 = P[Math.min(P.length - 1, i + 2)].p;
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      pts.push({ x: f(p0[0], p1[0], p2[0], p3[0]), y: f(p0[1], p1[1], p2[1], p3[1]), hidden: !!(P[i].h && P[i + 1].h) || (!!P[i + 1].h && t > 0.5) || (!!P[i].h && t <= 0.5) });
    }
  }
  const last = P[P.length - 1].p; pts.push({ x: last[0], y: last[1], hidden: false });
  const ref = carWidth(1000);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    const v = carWidth((pts[i].y + pts[i - 1].y) / 2) / ref; // farther = smaller = slower on screen
    cum.push(cum[i - 1] + d / v);
  }
  const total = cum[cum.length - 1];
  return pts.map((q, i) => ({ ...q, t: cum[i] / total }));
}

export interface Pose { x: number; y: number; w: number; flip: boolean; tilt: number; opacity: number; hidden: boolean }
/** Where a car is at travel fraction u (0..1): position, size, facing, tilt and opacity (fade in / vanish at the end). */
export function poseAt(route: Sample[], u: number, kind: CarKind): Pose {
  const uu = Math.max(0, Math.min(1, u));
  let lo = 0, hi = route.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (route[m].t <= uu) lo = m; else hi = m; }
  const a = route[lo], b = route[hi];
  const f = b.t > a.t ? (uu - a.t) / (b.t - a.t) : 0;
  const x = a.x + (b.x - a.x) * f, y = a.y + (b.y - a.y) * f;
  // heading from a short look-ahead window (smooth turns)
  const i0 = Math.max(0, lo - 3), i1 = Math.min(route.length - 1, hi + 3);
  const dx = route[i1].x - route[i0].x, dy = route[i1].y - route[i0].y;
  const flip = dx < 0; // sprites are drawn heading up-right (rear three-quarter view)
  const up = Math.atan2(-dy, Math.abs(dx) || 1e-6) * 180 / Math.PI; // 90 = straight away from the viewer
  const tilt = Math.max(-9, Math.min(9, (up - 25) * -0.12)) * (flip ? -1 : 1);
  const hidden = a.hidden && (f < 0.5 || b.hidden);
  const fadeIn = Math.min(1, uu / 0.012);
  const fadeOut = uu > 0.975 ? Math.max(0, (1 - uu) / 0.025) : 1; // gone at the end of the road
  return { x, y, w: carWidth(y, kind), flip, tilt, opacity: hidden ? 0 : fadeIn * fadeOut, hidden };
}

/** Travel time for the whole road (ms). The limo cruises, the sports car is quicker. */
export const DRIVE_MS: Record<CarKind, [number, number]> = { car: [20_000, 24_000], limo: [24_000, 28_000], sports: [15_000, 18_000] };
export const ROAD_FIRST_MS: [number, number] = [1_500, 5_000];
export const ROAD_GAP_MS: [number, number] = [5_000, 16_000];
export const ROAD_FAST_GAP_MS: [number, number] = [600, 1_500];
export const MAX_CARS = 2;
const between = (rng: Rng, [a, b]: [number, number]) => a + (b - a) * rng();

export interface Trip { kind: CarKind; start: number; ms: number }
/** Random car, never the same kind three times running. */
export function nextCarKind(rng: Rng, history: CarKind[]): CarKind {
  const all: CarKind[] = ['car', 'limo', 'sports'];
  const n = history.length;
  const pool = n >= 2 && history[n - 1] === history[n - 2] ? all.filter((k) => k !== history[n - 1]) : all;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
}
/**
 * Plan the next trip at time `now` given the trips still on the road: at most MAX_CARS at once and a car never catches
 * the one ahead (it must reach every point at least 6% of the road later), so cars never overlap. null = wait.
 */
export function planTrip(rng: Rng, now: number, onRoad: Trip[], kind: CarKind): Trip | null {
  const live = onRoad.filter((t) => now < t.start + t.ms);
  if (live.length >= MAX_CARS) return null;
  const ms = Math.round(between(rng, DRIVE_MS[kind]));
  for (const t of live) {
    // fraction of road the car ahead has covered when we start, and at our finish it must be done before us
    const ahead = (now - t.start) / t.ms;
    if (ahead < 0.12) return null; // too close behind at the start
    if (t.start + t.ms + 0.06 * ms > now + ms) return null; // we'd catch it before the end
  }
  return { kind, start: now, ms };
}
export function nextRoadDelay(rng: Rng, first: boolean, fast = false): number {
  return Math.round(between(rng, fast ? ROAD_FAST_GAP_MS : first ? ROAD_FIRST_MS : ROAD_GAP_MS));
}
