/**
 * PRICELIFE WORLD speedway geometry (David t1025u): the circuit, pit lane, starting grid, gate checkpoints and every
 * facility position, as pure data (no three.js, no React) so the race engine, the AI, the 3D scene and the tests all share
 * ONE truth. Authored in LOCAL metres (trackSite.ts maps them into the world, so the whole facility can be relocated).
 *
 * Each site (trackSite.ts) has its own LAYOUT fitted to its ground, 14 m wide everywhere:
 *  - eastside  (~940 m): start / finish straight north up the west lane past the pits and grandstands, hairpin + esses in the
 *               north infield, long east straight south, south hairpin, technical south infield, back onto the main straight.
 *  - parcel    (~640 m): start / finish straight west past the grandstand, west hairpin, north straight with a climb into a
 *               right-hand hairpin at the north tip, east hairpin; pits in the infield, kiosk + parking + gate off Wharf Street. Houses are kept off the site (layout.ts); the track follows the real terrain (the ribbon is
 * draped on terrainY, so it is never floating or sunk).
 */
import { toWorld, toLocal, headingToWorld, TRACK_PLACEMENT, type TrackSiteId } from './trackSite';

export const TRACK_W = 14;                    // paved width (m)
export const HALF_W = TRACK_W / 2;
export const KERB_W = 1.4;                    // red / white kerb strip outside each edge
export const RUNOFF = 3.2;                    // grass between the kerb and the barrier
export const WALL_OFF = HALF_W + KERB_W + RUNOFF; // lateral distance of the barrier from the centre line
export const DS = 2;                          // sample spacing along the centre line (m)

type XZ = [number, number];
/** one circuit + facility, all in LOCAL metres / LOCAL headings (0 = facing -z, E = facing +x) */
interface Layout {
  ctrl: XZ[]; start: XZ;
  pitLane: XZ[]; pitEntry: XZ[]; pitBoxes: [number, number, number][];
  gate: [number, number, number]; gateHalf: number; kiosk: [number, number, number]; parking: [number, number, number, number, number]; board: [number, number, number];
  grandstands: [number, number, number, number, number, number][]; lightsAhead: number;
  /** flat paved rects [x0, z0, x1, z1] (pit apron / grid access) */
  aprons: [number, number, number, number][];
  /** low pit-wall segments [x0, z0, x1, z1] */
  pitWall: [number, number, number, number][];
  /** wall gaps: no barrier on `side` (-1 left / +1 right of travel) for centre samples inside the rect */
  gaps: { side: -1 | 1; r: [number, number, number, number] }[];
  /** catch fence + flags only along centre samples inside these rects */
  showcase: [number, number, number, number][];
  /** roadside "SPEEDWAY" arrow signs [x, z, faceHeading, arrow] */
  signs: [number, number, number, 'left' | 'right'][];
}
const E = -Math.PI / 2, N = 0, S_ = Math.PI;
export const LAYOUTS: Record<TrackSiteId, Layout> = {
  eastside: {
    ctrl: [
      [-4, 44], [-4, 16], [-4, -30], [-4, -68],                                                  // main straight, north on the west lane (start / finish at z 0)
      [-12, -82], [-30, -87], [-48, -82], [-60, -87], [-67, -98], [-60, -109],                   // braking zone, left into the north infield, right-hand hairpin
      [-46, -116], [-30, -126], [-14, -118], [0, -128], [10, -131], [20, -126], [24, -112], [24, -90], // esses back east, sweeping right onto the east straight
      [24, -60], [26, -30], [28, 0], [28, 40], [28, 80], [28, 120], [28, 160], [27, 190],         // east straight, south
      [22, 208], [8, 218], [-6, 208], [-4, 192],                                                 // south hairpin
      [-4, 176], [-14, 160], [-34, 155], [-52, 157], [-63, 152], [-70, 141], [-62, 130], [-48, 126], [-30, 133], [-14, 128], [-5, 120], [-4, 100], [-4, 72], // south infield
    ],
    start: [-4, 0],
    pitLane: [[-20, 52], [-20, 46], [-20, 20], [-20, 0], [-20, -30], [-20, -46], [-16, -54], [-8, -62]],
    pitEntry: [[-22, 62], [-22, 56], [-20, 50]],                      // from the front gate (2nd Street's dead end)
    pitBoxes: [-36, -24, -12, 0, 12, 24, 34].map((z) => [-31, z, E] as [number, number, number]), // garages face east onto the pit lane
    gate: [-22, 60, E], gateHalf: 9.4,                                // the entrance arch over the road at 2nd Street's dead end
    kiosk: [-46, 71, N],                                               // registration kiosk, south of 2nd Street, facing north
    parking: [-58, 90, N, 44, 36],                                     // player parking behind the kiosk
    board: [-39, -56, E],                                              // timing board + big leaderboard at the north end of the pits
    grandstands: [[-46, -12, E, 50, 11, 7], [-46, 33, E, 28, 11, 5]], lightsAhead: 3,
    aprons: [[-24.2, 2, -8, 68]],
    pitWall: [[-13.4, -44, -13.4, 4]],
    gaps: [{ side: -1, r: [-9, -70, 1, 68] }],
    showcase: [[-200, -64, 8, 64]],
    signs: [],                                                          // eastside signs are placed in world coords below (they predate the layouts)
  },
  parcel: (() => { const X = 1.2; const sx = (q: XZ[]) => q.map(([x, z]) => [x * X, z] as XZ); return {
    ctrl: sx([
      [66, 24], [40, 20], [-20, 18], [-80, 15], [-112, 14],             // start / finish straight, west past the grandstand
      [-128, 0], [-124, -20], [-104, -30],                               // west hairpin (right)
      [-62, -28], [-40, -36], [-28, -52], [-24, -72], [-12, -86], [4, -84], [12, -70], [12, -54], // north straight, climb into the tip hairpin (right)
      [28, -38], [54, -28], [74, -16], [88, -1], [91, 14], [82, 25],     // back east, east hairpin (right) onto the main straight
    ]),
    start: [0, 18] as XZ,
    pitLane: sx([[58, 12], [48, 2], [36, -2], [0, -2], [-40, -3], [-78, -3], [-90, 3], [-98, 9]]), // infield pit lane, flows west with the race
    pitEntry: [[-27, 92], [-27, 70], [-16, 58], [12, 56], [38, 53], [46, 44], [46, 30]] as XZ[], // Wharf Street -> gate -> parking -> grid access (behind the grid)
    pitBoxes: [-84, -70, -55, -41, -26, -12].map((x) => [x, -11, S_] as [number, number, number]), // garages face south onto the pit lane
    gate: [-27, 78, N] as [number, number, number], gateHalf: 9.4,     // arch over the drive in from the Wharf Street dead end
    kiosk: [-64, 60, E] as [number, number, number],                   // registration kiosk facing the parking
    parking: [-27, 62, N, 38, 22] as [number, number, number, number, number],
    board: [26, -12, S_] as [number, number, number],                  // timing board in the infield, facing the main straight
    grandstands: [[-92, 41, N, 52, 11, 6], [16, 41, N, 26, 11, 5]] as [number, number, number, number, number, number][], lightsAhead: 3,
    aprons: [[38, 26, 54, 48]] as [number, number, number, number][],
    pitWall: [] as [number, number, number, number][],
    gaps: [{ side: -1 as const, r: [36, 10, 56, 30] as [number, number, number, number] }, { side: 1 as const, r: [48, 0, 77, 30] as [number, number, number, number] }, { side: 1 as const, r: [-125, 0, -101, 30] as [number, number, number, number] }],
    showcase: [[-72, 0, 48, 30]] as [number, number, number, number][],
    signs: [[-40, 86, 0, 'right'], [-14, 86, 0, 'left']] as [number, number, number, 'left' | 'right'][],
  }; })(),
};
let L: Layout = LAYOUTS[TRACK_PLACEMENT.id];
export const layout = () => { track(); return L; };
export const inRect = (r: [number, number, number, number], x: number, z: number) => x >= r[0] && x <= r[2] && z >= r[1] && z <= r[3];

export interface TPt { x: number; z: number; h: number; s: number; k: number; lx: number; lz: number }
const rot = (i: number, n: number) => ((i % n) + n) % n;
function catmull(P: [number, number][], per: number): [number, number][] { // closed centripetal-ish Catmull-Rom (uniform is enough at this density)
  const out: [number, number][] = []; const n = P.length;
  for (let i = 0; i < n; i++) { const p0 = P[rot(i - 1, n)], p1 = P[i], p2 = P[rot(i + 1, n)], p3 = P[rot(i + 2, n)];
    for (let j = 0; j < per; j++) { const t = j / per, t2 = t * t, t3 = t2 * t;
      out.push([0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)]); } }
  return out;
}
/** resample a closed polyline at an even DS */
function resample(P: [number, number][], ds: number): [number, number][] {
  const n = P.length; const seg: number[] = []; let tot = 0; for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); seg.push(l); tot += l; }
  const N = Math.round(tot / ds); const step = tot / N; const out: [number, number][] = []; let i = 0, acc = 0;
  for (let k = 0; k < N; k++) { const want = k * step; while (acc + seg[i] < want && i < n - 1) { acc += seg[i]; i++; } const t = (want - acc) / (seg[i] || 1); const a = P[i], b = P[(i + 1) % n]; out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  return out;
}

export interface Slot { x: number; z: number; h: number; row: number; col: number }
export interface Gate { i: number; s: number; x: number; z: number; h: number }
export interface TrackData {
  pts: TPt[]; length: number; n: number; ds: number;
  startIndex: number; gates: Gate[]; grid: Slot[]; pitLane: { x: number; z: number }[]; pitBoxes: { x: number; z: number; h: number }[]; pitEntry: { x: number; z: number }[];
  gate: { x: number; z: number; h: number }; kiosk: { x: number; z: number; h: number }; parking: { x: number; z: number; h: number; w: number; d: number }; board: { x: number; z: number; h: number };
  grandstands: { x: number; z: number; h: number; w: number; d: number; rows: number }[]; signs: { x: number; z: number; h: number; text: string }[];
  lights: { x: number; z: number; h: number }; bbox: { minX: number; maxX: number; minZ: number; maxZ: number };
}
let T: TrackData | null = null; let Tv = -1;
const W = (lx: number, lz: number) => toWorld(lx, lz);
export function track(): TrackData {
  if (T && Tv === TRACK_PLACEMENT.version) return T;
  L = LAYOUTS[TRACK_PLACEMENT.id]; Tv = TRACK_PLACEMENT.version;
  const dense = resample(catmull(L.ctrl, 16), DS); const n = dense.length;
  // start / finish at the layout's start point
  let si = 0, bd = 1e9; dense.forEach((p, i) => { const d = Math.hypot(p[0] - L.start[0], p[1] - L.start[1]); if (d < bd) { bd = d; si = i; } });
  const Ld = Array.from({ length: n }, (_, i) => dense[(si + i) % n]);
  const pts: TPt[] = Ld.map((p, i) => { const a = Ld[rot(i - 1, n)], b = Ld[rot(i + 1, n)]; const dx = b[0] - a[0], dz = b[1] - a[1]; const w = W(p[0], p[1]); return { x: w.x, z: w.z, h: headingToWorld(Math.atan2(-dx, -dz)), s: 0, k: 0, lx: p[0], lz: p[1] }; });
  const ds = (() => { let t = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; t += Math.hypot(b.x - a.x, b.z - a.z); } return t / n; })();
  const length = ds * n; pts.forEach((p, i) => { p.s = i * ds; });
  // signed curvature (+ = left turn), smoothed over ~12 m
  const raw = pts.map((p, i) => { const q = pts[rot(i + 1, n)]; let dh = q.h - p.h; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; return dh / ds; });
  const R = 3; pts.forEach((p, i) => { let a = 0; for (let j = -R; j <= R; j++) a += raw[rot(i + j, n)]; p.k = a / (2 * R + 1); });
  // gate checkpoints: every ~110 m (at least 8), gate 0 on the start line
  const ng = Math.max(8, Math.round(length / 110)); const gates: Gate[] = []; for (let g = 0; g < ng; g++) { const i = Math.round((g * n) / ng) % n; gates.push({ i, s: pts[i].s, x: pts[i].x, z: pts[i].z, h: pts[i].h }); }
  // starting grid: 2 columns x 3 rows BEHIND the line, staggered, pole = front left
  const grid: Slot[] = []; const back = (m: number) => { const i = rot(-Math.round(m / ds), n); return pts[i]; };
  for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) { const base = back(10 + r * 9 + c * 4.5); const nx = Math.cos(base.h), nz = -Math.sin(base.h); // right-hand normal
    const off = (c === 0 ? -1 : 1) * 3.0; grid.push({ x: base.x + nx * off, z: base.z + nz * off, h: base.h, row: r, col: c }); }
  const P3 = (q: [number, number, number]) => ({ ...W(q[0], q[1]), h: headingToWorld(q[2]) });
  const pitLane = L.pitLane.map(([x, z]) => W(x, z)), pitEntry = L.pitEntry.map(([x, z]) => W(x, z));
  const pitBoxes = L.pitBoxes.map(P3), gate = P3(L.gate), kiosk = P3(L.kiosk), board = P3(L.board);
  const parking = { ...P3([L.parking[0], L.parking[1], L.parking[2]]), w: L.parking[3], d: L.parking[4] };
  const grandstands = L.grandstands.map(([x, z, h, w, d, rows]) => ({ ...P3([x, z, h]), w, d, rows }));
  const signs: TrackData['signs'] = L.signs.map(([x, z, h, a]) => ({ ...P3([x, z, h]), text: a }));
  const S0 = pts[0]; const lights = { x: S0.x - Math.sin(S0.h) * L.lightsAhead, z: S0.z - Math.cos(S0.h) * L.lightsAhead, h: S0.h };
  const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
  T = { pts, length, n, ds, startIndex: 0, gates, grid, pitLane, pitBoxes, pitEntry, gate, kiosk, parking, board, grandstands, signs, lights,
    bbox: { minX: Math.min(...xs) - 30, maxX: Math.max(...xs) + 30, minZ: Math.min(...zs) - 30, maxZ: Math.max(...zs) + 30 } };
  void toLocal;
  return T;
}
/** the graded ground (one flat pad) a site needs, for geo/world.ts addPad on the rebuilt world; null = the track drapes on the terrain */
export function trackPad(): { x: number; z: number; hx: number; hz: number; h: number; level: number; blend: number } | null {
  if (TRACK_PLACEMENT.id !== 'parcel') return null;
  return { x: -660, z: 945, hx: 157, hz: 97, h: 0, level: 6.5, blend: 12 }; // RACE_PARCEL minus 3 m; ground 2.5..11.4 -> 6.5 (Wharf Street end is 4.9)
}
/** footprint rectangles (world OBBs: x, z, hx, hz, h) that buildings must keep off: the circuit ribbon to the walls + the facility */
export function trackReserve(): { x: number; z: number; hx: number; hz: number; h: number }[] {
  const t = track(); const out: { x: number; z: number; hx: number; hz: number; h: number }[] = [];
  for (let i = 0; i < t.n; i += 3) { const p = t.pts[(i + 1) % t.n]; out.push({ x: p.x, z: p.z, hx: WALL_OFF + 1.5, hz: 3.4, h: p.h }); }
  const rect = (x0: number, z0: number, x1: number, z1: number) => { const c = W((x0 + x1) / 2, (z0 + z1) / 2); out.push({ x: c.x, z: c.z, hx: Math.abs(x1 - x0) / 2, hz: Math.abs(z1 - z0) / 2, h: headingToWorld(0) }); };
  for (const r of L.aprons) rect(r[0], r[1], r[2], r[3]);
  for (const b of t.pitBoxes) out.push({ x: b.x, z: b.z, hx: 6, hz: 5.5, h: b.h });
  for (const s of t.grandstands) out.push({ x: s.x, z: s.z, hx: s.w / 2 + 1.5, hz: s.d / 2 + 1.5, h: s.h });
  out.push({ x: t.kiosk.x, z: t.kiosk.z, hx: 7, hz: 6, h: t.kiosk.h }, { x: t.parking.x, z: t.parking.z, hx: t.parking.w / 2, hz: t.parking.d / 2, h: t.parking.h }, { x: t.board.x, z: t.board.z, hx: 7.5, hz: 2, h: t.board.h });
  for (let i = 1; i < t.pitLane.length; i++) { const a = t.pitLane[i - 1], b = t.pitLane[i]; out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: 5, hz: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 1, h: Math.atan2(-(b.x - a.x), -(b.z - a.z)) }); }
  for (let i = 1; i < t.pitEntry.length; i++) { const a = t.pitEntry[i - 1], b = t.pitEntry[i]; out.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: 5.5, hz: Math.hypot(b.x - a.x, b.z - a.z) / 2 + 1, h: Math.atan2(-(b.x - a.x), -(b.z - a.z)) }); }
  return out;
}

// ------------------------------------------------------------------ projection
export interface Proj { i: number; s: number; lat: number; d: number; tang: number }
/** nearest centre-line sample to (x, z), searching a window around `hint` (index) when given, else everywhere. lat > 0 = right of travel. */
export function project(x: number, z: number, hint = -1, win = 40): Proj {
  const t = track(); const n = t.n; let bi = -1, bd = Infinity;
  const test = (i: number) => { const p = t.pts[i]; const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd) { bd = d; bi = i; } };
  if (hint >= 0) for (let j = -win; j <= win; j++) test(rot(hint + j, n)); else for (let i = 0; i < n; i++) test(i);
  if (hint >= 0 && bd > (HALF_W * 3) ** 2) { bd = Infinity; for (let i = 0; i < n; i++) test(i); }
  const p = t.pts[bi]; const rx = Math.cos(p.h), rz = -Math.sin(p.h); // right-hand normal (forward = (-sin h, -cos h))
  const lat = (x - p.x) * rx + (z - p.z) * rz; const fwd = (x - p.x) * -Math.sin(p.h) + (z - p.z) * -Math.cos(p.h);
  return { i: bi, s: p.s + fwd, lat, d: Math.sqrt(bd), tang: p.h };
}
export const onTrack = (x: number, z: number, margin = 0, hint = -1) => Math.abs(project(x, z, hint).lat) <= HALF_W + margin;
/** signed forward distance a -> b along the lap, in (-L/2, L/2] */
export function sDelta(a: number, b: number): number { const L = track().length; let d = (b - a) % L; if (d > L / 2) d -= L; if (d <= -L / 2) d += L; return d; }
/** the point `ahead` metres past sample i, offset `lat` m to the right of the centre line */
export function pointAt(i: number, ahead: number, lat = 0): { x: number; z: number; h: number; k: number; i: number } {
  const t = track(); const j = rot(i + Math.round(ahead / t.ds), t.n); const p = t.pts[j]; return { x: p.x + Math.cos(p.h) * lat, z: p.z - Math.sin(p.h) * lat, h: p.h, k: p.k, i: j };
}
