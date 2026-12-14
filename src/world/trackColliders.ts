/** Speedway collision geometry as pure data (no three.js): the barriers, tyre walls, pit wall and facility buildings.
 *  trackScene.ts draws them; the player's physics AND the AI use these same walls (and the unit tests drive them headless). */
import type { Collider } from './physics';
import { track, layout, inRect, HALF_W, WALL_OFF } from './track';
import { toWorld, TRACK_PLACEMENT } from './trackSite';

/** no barrier here (the layout's gaps: pit apron, pit entry / exit, grid access) */
export const gapped = (i: number, side: number): boolean => { const p = track().pts[i]; return layout().gaps.some((g) => g.side === side && inRect(g.r, p.lx, p.lz)); };
/** the layout's low pit-wall pieces, ~6 m each (world x, z, heading, half length) */
export function pitWallPieces(): { x: number; z: number; h: number; hl: number }[] {
  const out: { x: number; z: number; h: number; hl: number }[] = [];
  for (const [x0, z0, x1, z1] of layout().pitWall) { const len = Math.hypot(x1 - x0, z1 - z0); const k = Math.max(1, Math.round(len / 6)); const a = toWorld(x0, z0), b = toWorld(x1, z1); const h = Math.atan2(-(b.x - a.x), -(b.z - a.z));
    for (let j = 0; j < k; j++) { const t = (j + 0.5) / k; out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, h, hl: len / k / 2 + 0.05 }); } }
  return out;
}

/** spacing of wall pieces along the OUTSIDE of a bend grows with the radius ratio: stretch them so tight hairpins have no gaps */
export const wallStretch = (k: number, side: number) => (Math.sign(k) === side ? 1 + Math.abs(k) * WALL_OFF : 1);
let cache: Collider[] | null = null; let cv = -1;
export function trackColliders(): Collider[] {
  if (cache && cv === TRACK_PLACEMENT.version) return cache; cv = TRACK_PLACEMENT.version;
  const T = track(), P = T.pts, n = P.length, out: Collider[] = [];
  const L = 7.4, thick = 0.9;
  for (const side of [-1, 1]) for (let i = 0; i < n; i += 3) { if (gapped(i, side)) continue; const p = P[(i + 1) % n];
    const x = p.x + Math.cos(p.h) * side * WALL_OFF, z = p.z - Math.sin(p.h) * side * WALL_OFF; out.push({ kind: 'obb', x, z, hx: thick / 2, hz: (L * wallStretch(p.k, side) + 0.6 * (wallStretch(p.k, side) - 1)) / 2, h: p.h, id: 'barrier' });
    if (Math.abs(p.k) > 0.02 && Math.sign(p.k) === side) out.push({ kind: 'obb', x: p.x + Math.cos(p.h) * side * (WALL_OFF - 0.95), z: p.z - Math.sin(p.h) * side * (WALL_OFF - 0.95), hx: 0.5, hz: L / 2, h: p.h, id: 'tyres' }); }
  for (const w of pitWallPieces()) out.push({ kind: 'obb', x: w.x, z: w.z, hx: 0.3, hz: w.hl, h: w.h, id: 'pitwall' });
  for (const b of T.pitBoxes) out.push({ kind: 'obb', x: b.x, z: b.z, hx: 5.2, hz: 4.5, h: b.h, id: 'garage' });
  for (const s of T.grandstands) out.push({ kind: 'obb', x: s.x, z: s.z, hx: s.w / 2, hz: s.d / 2, h: s.h, id: 'stand' });
  out.push({ kind: 'obb', x: T.kiosk.x, z: T.kiosk.z, hx: 5.6, hz: 3.4, h: T.kiosk.h, id: 'kiosk' });
  const gh = layout().gateHalf; for (const o of [-1, 1]) out.push({ kind: 'circle', x: T.gate.x + Math.cos(T.gate.h) * o * gh, z: T.gate.z - Math.sin(T.gate.h) * o * gh, r: 1.1, id: 'gatepost' });
  out.push({ kind: 'obb', x: T.board.x, z: T.board.z, hx: 6.4, hz: 0.7, h: T.board.h, id: 'board' });
  const S0 = P[0]; for (const o of [-1, 1]) out.push({ kind: 'circle', x: S0.x + Math.cos(S0.h) * o * (HALF_W + 2.2), z: S0.z - Math.sin(S0.h) * o * (HALF_W + 2.2), r: 0.8, id: 'gantry' });
  return (cache = out);
}
