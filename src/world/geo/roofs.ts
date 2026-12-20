/**
 * t1041u: building roofs = walkable decks + building colliders, for EVERY building (procedural lots, GLB lots, landmarks, stations).
 * A flat roof registers cheap oriented box decks at its true mesh height (aircraft touch down, you walk it and fall off its edge);
 * the wall collider spans exactly up to the roof (`air`: it also blocks aircraft below that height), a tower standing on a podium gets its own wall block.
 * Sloped / spired / curved roofs have no deck: the collider spans the whole mesh height, so an aircraft is pushed off it instead of sinking in.
 * GLB roof data (src/world/geo/roofData.json) comes from qa/world-roofs/glbtops.ts: a top-down heightfield of the real mesh. No THREE here (node-safe).
 */
import type { Collider } from '../physics';
import type { OBB2 } from './math';
import ROOF_DATA from './roofData.json';

export interface Deck { minX: number; maxX: number; minZ: number; maxZ: number; top: number; obb?: OBB2; topAt?: (x: number, z: number) => number }
export interface PlaceLike { x: number; z: number; rotY: number; scale: number; y?: number }
type Rect = [number, number, number, number];
export interface RoofRec { top: number; deck?: { tiers: { y: number; rect: Rect }[]; up?: { rect: Rect; top: number } } }
export const GLB_ROOFS = ROOF_DATA as unknown as Record<string, RoofRec>;
export const obbBounds = (o: OBB2) => { const c = Math.abs(Math.cos(o.h)), s = Math.abs(Math.sin(o.h)); const ex = o.hx * c + o.hz * s, ez = o.hx * s + o.hz * c; return { minX: o.x - ex, maxX: o.x + ex, minZ: o.z - ez, maxZ: o.z + ez }; };
/** local rect (cx, cz, w, d) of a placed model -> world OBB */
export function lotObb(h: PlaceLike, cx: number, cz: number, w: number, d: number): OBB2 { const c = Math.cos(h.rotY), sn = Math.sin(h.rotY); return { x: h.x + (cx * c + cz * sn) * h.scale, z: h.z + (-cx * sn + cz * c) * h.scale, hx: (w * h.scale) / 2, hz: (d * h.scale) / 2, h: h.rotY }; }
export const deckOf = (o: OBB2, top: number): Deck => ({ ...obbBounds(o), top, obb: o });
export const obbCol = (o: OBB2, id: string, extra: Partial<Collider> = {}): Collider => ({ kind: 'obb', x: o.x, z: o.z, hx: o.hx, hz: o.hz, h: o.h, id, ...extra }) as Collider;
/** the wall colliders stand 5 cm under the roof so whoever stands on / above the deck is never inside them */
export const ROOF_GAP = 0.05;

/** world pieces of a GLB building placed at `p`: `foot` = its base footprint collider (the lot / landmark box) */
export function glbRoofPieces(slug: string, p: PlaceLike, foot: OBB2, id: string, dimsH: number): { decks: Deck[]; cols: Collider[] } {
  const y = p.y ?? 0, sc = p.scale; const rec = GLB_ROOFS[slug]; const top = (rec?.top ?? dimsH) * sc; const dk = rec?.deck; const decks: Deck[] = []; const cols: Collider[] = [];
  if (!dk) { cols.push(obbCol(foot, id, { maxY: y + top, air: true })); return { decks, cols }; }
  const t0 = dk.tiers[0]; cols.push(obbCol(foot, id, { maxY: y + t0.y * sc - ROOF_GAP, air: true }));
  for (const t of dk.tiers) decks.push(deckOf(lotObb(p, t.rect[0], t.rect[1], t.rect[2], t.rect[3]), y + t.y * sc));
  if (dk.up) cols.push(obbCol(lotObb(p, dk.up.rect[0], dk.up.rect[1], dk.up.rect[2], dk.up.rect[3]), id + ':upper', { minY: y + t0.y * sc - 0.4, maxY: y + dk.up.top * sc - (dk.tiers[1] ? ROOF_GAP : 0), air: true }));
  return { decks, cols }; }

/** emergency stations (stations.ts draws these boxes): tiers in station-local metres, origin = footprint centre on the pad, front face at +z = d / 2. Tops: y above the pad. */
export interface StationTier { rect: Rect; top: number; /** a wall block standing on the lower roof (collides above `from`) */ from?: number; walk?: boolean }
export function stationRoofs(kind: 'fire' | 'police' | 'hospital', W: number, D: number): StationTier[] {
  const F = D / 2;
  if (kind === 'fire') return [{ rect: [0, 0, W + 0.4, D + 0.4], top: 9.8 }, { rect: [-W / 2 + 2.25, -F + 2.25, 4.5, 4.5], top: 15, from: 9.8 }];
  if (kind === 'police') return [{ rect: [0, 0, W + 0.3, D + 0.3], top: 10.6 }];
  return [{ rect: [0, 0, W, D], top: 15 }, { rect: [W * 0.22, 0, W * 0.45, D + 0.2], top: 21, from: 15 }];
}
/** EMERGENCY ambulance-bay canopy slab of the hospital (on two posts): an aircraft can land on it */
export function hospitalCanopy(W: number, D: number): Rect & { 4?: never } { return [W / 2 - 5, D / 2 + 3.2, 9, 6]; }
export const HOSPITAL_CANOPY_TOP = 4.6;
/** decks + colliders of a station at `st` (x, z, rotY), pad level `y0` */
export function stationPieces(st: { kind: 'fire' | 'police' | 'hospital'; x: number; z: number; rotY: number; w: number; d: number }, y0: number, id = 'station'): { decks: Deck[]; cols: Collider[] } {
  const p: PlaceLike = { x: st.x, z: st.z, rotY: st.rotY, scale: 1 }; const tiers = stationRoofs(st.kind, st.w, st.d); const decks: Deck[] = []; const cols: Collider[] = [];
  const base = tiers[0]; const baseTop = y0 + base.top;
  cols.push(obbCol(lotObb(p, 0, 0, st.w + 0.1, st.d + 0.1), id, { minY: y0 - 3, maxY: baseTop - ROOF_GAP, air: true }));
  for (const t of tiers) { decks.push(deckOf(lotObb(p, t.rect[0], t.rect[1], t.rect[2], t.rect[3]), y0 + t.top)); if (t.from !== undefined) cols.push(obbCol(lotObb(p, t.rect[0], t.rect[1], t.rect[2], t.rect[3]), id + ':upper', { minY: y0 + t.from - 0.4, maxY: y0 + t.top - ROOF_GAP, air: true })); }
  if (st.kind === 'hospital') { const c = hospitalCanopy(st.w, st.d); decks.push(deckOf(lotObb(p, c[0], c[1], c[2], c[3]), y0 + HOSPITAL_CANOPY_TOP)); }
  return { decks, cols }; }
