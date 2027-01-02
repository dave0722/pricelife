/**
 * WORLD REBUILD — world queries on top of region + roads: the carved terrain, the drivable surface (bridges, elevated
 * expressway, tunnel), road proximity, district gates where roads cross district borders, and the border walls.
 * Everything here is in the one world coordinate system (see region.ts).
 */
import { segDist, segX, clamp, sm, Grid, type P, type OBB2 } from './math';
import { natY, WATER_Y, districtOf, BORDERS, DISTRICT_POLY } from './region';
import { ROADS, KIND, DECK_NONE, DECK_ELEVATED, DECK_TUNNEL, DECK_BRIDGE, roadPoint, type Road } from './roads';
import type { DistrictId } from '../districts';
import { junctionAt, fanYAt, fanEdgeNear, junctionNear } from './junctionGeo';
import { carveMountainY, mountainRoadNear, MOUNTAIN_ROAD } from '../mountainData';
export * from './region';
export * from './roads';

export const CURB = 0.15;
// ---------------------------------------------------------------- carve grid: every road segment, padded by its carve radius
const CARVE_IN = 1.5, CARVE_OUT = 15;
const carveR = (r: Road) => r.w / 2 + r.walk + CARVE_OUT;
interface SegRef { r: Road; i: number; rank: number }
const CG = new Grid<SegRef>(16);
for (const r of ROADS) { const pad = carveR(r); const rank = KIND[r.kind].rank; for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1]; CG.add({ r, i, rank }, Math.min(a.x, b.x) - pad, Math.min(a.z, b.z) - pad, Math.max(a.x, b.x) + pad, Math.max(a.z, b.z) + pad); } }
// sort each cell's list by rank so higher-class roads are applied last (they win where roads meet)
{ const seen = new Set<SegRef[]>(); for (const r of ROADS) for (const p of r.pts) { const l = CG.at(p.x, p.z); if (!seen.has(l)) { seen.add(l); l.sort((a, b) => a.rank - b.rank); } } }

// ---------------------------------------------------------------- graded pads (station / dealer / garage forecourts), applied before the roads
export interface Pad extends OBB2 { level: number; blend: number }
const PADS = new Grid<Pad>(32); export const PAD_LIST: Pad[] = [];
export function addPad(p: Pad) { const r = Math.hypot(p.hx, p.hz) + p.blend; PADS.add(p, p.x - r, p.z - r, p.x + r, p.z + r); PAD_LIST.push(p); }
function padY(x: number, z: number, y: number): number {
  for (const p of PADS.at(x, z)) { const dx = x - p.x, dz = z - p.z; const c = Math.cos(p.h), s = Math.sin(p.h); const lx = Math.abs(dx * c - dz * s) - p.hx, lz = Math.abs(dx * s + dz * c) - p.hz; const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
    if (d >= p.blend) continue; const w = 1 - sm(0, p.blend, d); y = y * (1 - w) + p.level * w; }
  return y;
}
// ---------------------------------------------------------------- WORLD POLISH: graded building lots (applied after the road carve)
/** a lot's level pad: inside the (slightly grown) lot rectangle the ground is exactly `level`; outside it eases back to the
 * carved terrain over `blend` m, but never moves the ground right beside a pavement (the kerb-side strip stays flush) */
export interface LotGrade extends OBB2 { level: number; blend: number }
const LOTG = new Grid<LotGrade>(32); let lotGradeOn = false;
export function setLotGrades(list: LotGrade[]) { LOTG.clear(); for (const p of list) { const r = Math.hypot(p.hx, p.hz) + p.blend; LOTG.add(p, p.x - r, p.z - r, p.x + r, p.z + r); } lotGradeOn = list.length > 0; }
function lotGradeY(x: number, z: number, y: number, k: number): number {
  let W = 0, L = 0, wmax = 0;
  for (const p of LOTG.at(x, z)) { const dx = x - p.x, dz = z - p.z; const c = Math.cos(p.h), s = Math.sin(p.h); const lx = Math.abs(dx * c - dz * s) - p.hx, lz = Math.abs(dx * s + dz * c) - p.hz; const d = Math.hypot(Math.max(lx, 0), Math.max(lz, 0));
    if (d <= 0) return y + (p.level - y) * k; if (d >= p.blend) continue; const w = 1 - sm(0, p.blend, d); W += w; L += w * p.level; if (w > wmax) wmax = w; }
  if (W <= 0) return y; const lv = L / W; return y + (lv - y) * wmax * k;
}
const TY_R: (Road | null)[] = [], TY_I: number[] = [], TY_D: number[] = [], TY_T: number[] = [], TY_K: number[] = [];
/** terrain height with every ground-level road cut in (the visible ground) */
export function terrainY(x: number, z: number): number {
  let y = padY(x, z, natY(x, z)); let clear = 99;
  // WORLD POLISH: inside a junction's surface there is no kerb step (the curb returns are drawn by the corner pavements)
  const jg = lotGradeOn ? junctionAt(x, z) : null; const kerb = jg ? 0 : 1; // (only once the lots are laid out, so the lot layout is unchanged)
  /* WORLD POLISH (fix): each road contributes through its NEAREST segment only. The old loop blended every segment inside the carve
   * radius in list order, so on a sloped road the last-listed segment (up to ~15 m away along the road) set the height: the ground ended up
   * up to ~0.3 m above the asphalt in places and buried road, kerbs and parked cars ("missing road", cars on the lawn). */
  let nb = 0; const bi = TY_I, bd = TY_D, bt = TY_T;
  if (!lotGradeOn) { for (const q of CG.at(x, z)) { const r = q.r, i = q.i; if (r.deck[i] !== DECK_NONE && r.deck[i + 1] !== DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; const sd = segDist(x, z, a.x, a.z, b.x, b.z); // legacy blend while the lots / places are laid out (keeps their layout identical to world-rebuild)
      const half = r.w / 2 + r.walk; if (sd.d - half < clear) clear = sd.d - half; if (sd.d >= half + CARVE_OUT) continue; const w = 1 - sm(half + CARVE_IN, half + CARVE_OUT, sd.d); if (w <= 0) continue;
      const ry = r.ys[i] + (r.ys[i + 1] - r.ys[i]) * sd.t + (sd.d > r.w / 2 ? CURB * sm(r.w / 2, r.w / 2 + 0.3, sd.d) * (r.walk > 0 ? kerb : 0) : 0); y = y * (1 - w) + ry * w; } return y; }
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; if (r.deck[i] !== DECK_NONE && r.deck[i + 1] !== DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; const sd = segDist(x, z, a.x, a.z, b.x, b.z);
    const half = r.w / 2 + r.walk; if (sd.d - half < clear) clear = sd.d - half; if (sd.d >= half + CARVE_OUT) continue;
    let k = -1; for (let m = 0; m < nb; m++) if (TY_R[m] === r) { k = m; break; }
    if (k < 0) { k = nb++; TY_R[k] = r; bd[k] = 1e9; } else if (sd.d >= bd[k]) continue; // (a loop road may revisit: keep the closest)
    TY_R[k] = r; bi[k] = i; bd[k] = sd.d; bt[k] = sd.t; TY_K[k] = k; }
  for (let m = 0; m < nb; m++) { const r = TY_R[m]!, i = bi[m], d = bd[m], t = bt[m]; const half = r.w / 2 + r.walk; const w = 1 - sm(half + CARVE_IN, half + CARVE_OUT, d); if (w <= 0) continue;
    const ry = r.ys[i] + (r.ys[i + 1] - r.ys[i]) * t + (d > r.w / 2 ? CURB * sm(r.w / 2, r.w / 2 + 0.3, d) * (r.walk > 0 ? kerb : 0) : 0);
    y = y * (1 - w) + ry * w; }
  // WORLD POLISH: corner pavements (kerb returns) sit a kerb above the junction: lift the ground under / behind them to match
  if (jg) for (const c of jg.corners) { if (!c.fillet) continue; const d = Math.hypot(x - c.cx, z - c.cz); if (d >= c.rf) continue; const w = 1 - sm(c.rf - 0.35, c.rf, d); y = y + (jg.j.y + CURB - y) * w; }
  /* WORLD POLISH t1031u: inside a junction's surface the ground IS the surface fan (centre + road ends), so hubs on slopes / acute crossings never have terrain humps through the asphalt */
  if (lotGradeOn) { const fy = fanYAt(x, z); if (fy !== null) return fy; }
  /* ...and just outside it the ground eases from the fan edge into the natural height like beside any road */
  if (lotGradeOn) { const jn = jg ?? junctionNear(x, z); if (jn) { const fe = fanEdgeNear(jn, x, z, CARVE_OUT); if (fe) { const w = 1 - sm(CARVE_IN, CARVE_OUT, fe.d); if (w > 0) y = y * (1 - w) + fe.y * w; } } }
  if (lotGradeOn && clear > 0.2) y = lotGradeY(x, z, y, sm(0.2, 1.4, clear));
  y = carveMountainY(x, z, y);
  return y;
}
export interface RoadHit { r: Road; i: number; t: number; d: number; s: number; y: number; deck: number; x: number; z: number }
/** nearest road centre line within maxD (default 40 m) */
export function roadNear(x: number, z: number, maxD = 40): RoadHit | null {
  let best: RoadHit | null = null;
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; const a = r.pts[i], b = r.pts[i + 1]; const sd = segDist(x, z, a.x, a.z, b.x, b.z); if (sd.d > maxD || (best && sd.d >= best.d)) continue;
    best = { r, i, t: sd.t, d: sd.d, s: r.cum[i] + sd.t * (r.cum[i + 1] - r.cum[i]), y: r.ys[i] + (r.ys[i + 1] - r.ys[i]) * sd.t, deck: Math.max(r.deck[i], r.deck[i + 1]), x: a.x + (b.x - a.x) * sd.t, z: a.z + (b.z - a.z) * sd.t }; }
  return best;
}
/** within `pad` m of a GROUND-level road's carriageway (bridges / elevated / tunnel spans excluded) */
export function onGroundRoad(x: number, z: number, pad = 0): boolean {
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; if (r.deck[i] !== DECK_NONE && r.deck[i + 1] !== DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; if (segDist(x, z, a.x, a.z, b.x, b.z).d <= r.w / 2 + pad) return true; }
  if (x >= 1150) { const mr = mountainRoadNear(x, z, MOUNTAIN_ROAD.width * 0.5 + pad); if (mr) return true; }
  return false;
}
/** within pad m of any OTHER ground-level road's carriageway (prevents sidewalks/curbs intruding into crossing streets) */
export function onOtherGroundRoad(x: number, z: number, excludeRoadId: number, pad = 0): boolean {
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; if (r.id === excludeRoadId) continue; if (r.deck[i] !== DECK_NONE && r.deck[i + 1] !== DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; if (segDist(x, z, a.x, a.z, b.x, b.z).d <= r.w / 2 + pad) return true; }
  return false;
}
/** within `pad` m of a road's carriageway (pad 0 = on the asphalt) */
export function onRoad(x: number, z: number, pad = 0): boolean {
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; const a = r.pts[i], b = r.pts[i + 1]; if (segDist(x, z, a.x, a.z, b.x, b.z).d <= r.w / 2 + pad) return true; } return false;
}
/** clearance from the nearest road edge incl. its pavement (m; 99 when none within the carve radius) */
export function roadClear(x: number, z: number): number { let m = 99; for (const q of CG.at(x, z)) { const r = q.r, i = q.i; const a = r.pts[i], b = r.pts[i + 1]; const d = segDist(x, z, a.x, a.z, b.x, b.z).d - r.w / 2 - r.walk; if (d < m) m = d; } return m; }
/** the street name at a point (when on / beside a road) */
export function streetNameAt(x: number, z: number): string | null { const h = roadNear(x, z, 14); return h ? h.r.name : null; }

/**
 * The surface a wheel rolls on: terrain, or a road deck (bridge, elevated expressway, tunnel floor). For the elevated
 * expressway over streets a `hint` y at/above the deck midpoint selects the deck, else the street below.
 */
/** a ground-level road passes over this point, well above the tunnel floor */
function overTunnelRoad(x: number, z: number, floor: number) {
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; if (Math.max(r.deck[i], r.deck[i + 1]) !== DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; const sd = segDist(x, z, a.x, a.z, b.x, b.z); if (sd.d > r.w / 2 + r.walk + 0.6) continue; const y = r.ys[i] + (r.ys[i + 1] - r.ys[i]) * sd.t; if (y > floor + 4.5) return true; }
  return false;
}
export function surfaceY(x: number, z: number, hint?: number): number {
  let ground = terrainY(x, z); let deckY = -1e9;
  for (const q of CG.at(x, z)) { const r = q.r, i = q.i; const dk = Math.max(r.deck[i], r.deck[i + 1]); if (dk === DECK_NONE) continue; const a = r.pts[i], b = r.pts[i + 1]; const sd = segDist(x, z, a.x, a.z, b.x, b.z); if (sd.d > r.w / 2 + r.walk + 0.6) continue;
    const y = r.ys[i] + (r.ys[i + 1] - r.ys[i]) * sd.t;
    if (dk === DECK_TUNNEL) {
      // AYE-157: a ground road crossing above the bore (hillside lane over the tunnel) keeps its own surface
      if (ground > y + 4.5 && hint !== undefined && hint > y + 4.5 && overTunnelRoad(x, z, y)) continue;
      return y; // inside the tunnel the floor is the road
    }
    if (dk === DECK_ELEVATED) { if (hint === undefined || hint < (ground + y) / 2) continue; }
    if (dk === DECK_BRIDGE && hint !== undefined && hint < y - 1.2 && (ground < WATER_Y + 0.25 || (y - ground > 5 && hint < (ground + y) / 2))) continue; // under a bridge on water or viaduct on land
    if (y > deckY) deckY = y; }
  return Math.max(ground, deckY);
}
/** extra height (CURB) when standing on a raised pavement strip beside a road (not on any carriageway or junction fan) */
export function sidewalkLift(x: number, z: number): number {
  let onWalk = false;
  for (const q of CG.at(x, z)) {
    const r = q.r, i = q.i;
    const a = r.pts[i], b = r.pts[i + 1];
    const sd = segDist(x, z, a.x, a.z, b.x, b.z);
    if (sd.d <= r.w / 2 + 0.05) return 0; // on a carriageway
    if (r.walk > 0 && sd.d <= r.w / 2 + r.walk + 0.05) onWalk = true;
  }
  if (!onWalk || junctionAt(x, z)) return 0;
  return CURB;
}
export const isWater = (x: number, z: number) => surfaceY(x, z) < WATER_Y - 0.35;
export const inTunnel = (x: number, z: number) => { const h = roadNear(x, z, 9); return !!h && h.deck === DECK_TUNNEL && h.d <= h.r.w / 2 + h.r.walk + 0.5; };
export const onDeck = (x: number, z: number, pad = 0.5) => { const h = roadNear(x, z, 12 + pad); return !!h && h.deck !== DECK_NONE && h.d <= h.r.w / 2 + h.r.walk + pad; };

// ---------------------------------------------------------------- district gates (every road that crosses into a district)
export interface Gate { id: string; district: DistrictId; x: number; z: number; y: number; heading: number; road: Road; s: number; half: number }
export const GATES: Gate[] = [];
const BORDER_SEGS: { a: P; b: P; key: string }[] = []; for (const [k, v] of Object.entries(BORDERS)) for (let i = 0; i < v.pts.length - 1; i++) BORDER_SEGS.push({ a: v.pts[i], b: v.pts[i + 1], key: k });
{ const isl = DISTRICT_POLY.island; for (let i = 0; i < isl.length; i++) BORDER_SEGS.push({ a: isl[i], b: isl[(i + 1) % isl.length], key: 'island' }); }
{ const BG = new Grid<number>(64); BORDER_SEGS.forEach((s, i) => BG.add(i, Math.min(s.a.x, s.b.x), Math.min(s.a.z, s.b.z), Math.max(s.a.x, s.b.x), Math.max(s.a.z, s.b.z)));
  for (const r of ROADS) for (let i = 0; i < r.pts.length - 1; i++) { const a = r.pts[i], b = r.pts[i + 1];
    for (const k of BG.query(Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))) { const bs = BORDER_SEGS[k]; const x = segX(a, b, bs.a, bs.b); if (!x) continue;
      const s = r.cum[i] + x.t * (r.cum[i + 1] - r.cum[i]);
      for (const dir of [-1, 1]) { const p = roadPoint(r, s + dir * 9); const d = districtOf(p.x, p.z); if (d === 'starter') continue; const g = roadPoint(r, s + dir * 7);
        const id = `${d}:${r.id}:${Math.round(s)}`; if (GATES.some((q) => q.id === id || (q.district === d && Math.hypot(q.x - g.x, q.z - g.z) < 12))) continue;
        GATES.push({ id, district: d, x: g.x, z: g.z, y: g.y, heading: Math.atan2(-g.tx, -g.tz), road: r, s: s + dir * 7, half: r.w / 2 + r.walk + 0.4 }); } } } }
/** the collider that shuts one gate (an oriented bar across the road, ground + air) */
export const gateBar = (g: Gate) => ({ kind: 'obb' as const, x: g.x, z: g.z, hx: g.half, hz: 1.2, h: g.heading, id: `gate:${g.district}`, layer: 'all' as const });
/** border walls of one district: 16 m oriented slabs along every border it shares (land and sea), with the road openings left to the gate bars */
export function wallSegments(d: DistrictId): { a: P; b: P }[] {
  const out: { a: P; b: P }[] = []; const gates = GATES.filter((g) => g.district === d);
  for (const bs of BORDER_SEGS) { const bd = BORDERS[bs.key]; if (bs.key === 'island' ? d !== 'island' : bd.a !== d && bd.b !== d) continue;
    const L = Math.hypot(bs.b.x - bs.a.x, bs.b.z - bs.a.z); const n = Math.max(1, Math.ceil(L / 16));
    for (let k = 0; k < n; k++) { const a = { x: bs.a.x + (bs.b.x - bs.a.x) * (k / n), z: bs.a.z + (bs.b.z - bs.a.z) * (k / n) }, b = { x: bs.a.x + (bs.b.x - bs.a.x) * ((k + 1) / n), z: bs.a.z + (bs.b.z - bs.a.z) * ((k + 1) / n) };
      const m = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }; if (gates.some((g) => Math.hypot(g.x - m.x, g.z - m.z) < g.half + 12) || onRoad(m.x, m.z, 3)) continue; out.push({ a, b }); } }
  return out;
}
export function wallColliders(d: DistrictId) { return wallSegments(d).map(({ a, b }) => { const L = Math.hypot(b.x - a.x, b.z - a.z); return { kind: 'obb' as const, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: 1, hz: L / 2 + 0.6, h: Math.atan2(b.x - a.x, b.z - a.z), id: `gate:${d}`, layer: 'all' as const }; }); }
export function gateColliders(d: DistrictId) { return GATES.filter((g) => g.district === d).map(gateBar); }
/** the locked district gate nearest the player on the outside, for the HUD panel */
export const GATE_PANEL_R = 34;
export function nearestGate(x: number, z: number, locked: (d: DistrictId) => boolean): { district: DistrictId; dist: number } | null {
  let best: { district: DistrictId; dist: number } | null = null; const here = districtOf(x, z);
  for (const g of GATES) { if (!locked(g.district) || here === g.district) continue; const d = Math.hypot(x - g.x, z - g.z); if (d < GATE_PANEL_R && (!best || d < best.dist)) best = { district: g.district, dist: d }; }
  return best;
}
void clamp; void DECK_BRIDGE;
