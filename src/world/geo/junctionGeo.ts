/**
 * WORLD POLISH (Dec 2026): real intersection geometry for every junction. Each road leaving a junction is an *approach*
 * (direction, carriageway half-width, pavement width). Between neighbouring approaches the kerb turns the corner on a
 * fillet (curb return) whose tangent points set where each road's ribbon stops ("cut"); the junction surface is the polygon
 * road ends + curb returns, and the corner pavements follow the same curb line. Replaces the old oversized round asphalt
 * discs. Pure maths on ROADS / JUNCTIONS (no THREE), shared by the terrain (world.ts), the mesh (cityScene.ts) and the
 * signal / sign placement (scene.ts).
 */
import { ROADS, JUNCTIONS, DECK_NONE, roadPoint, type Junction } from './roads';
import { Grid } from './math';

export interface Approach { road: number; s: number; dir: 1 | -1; ux: number; uz: number; ang: number; h: number; walk: number; cut: number; primary: boolean }
export interface Corner { a: number; b: number; fillet: boolean; cx: number; cz: number; rf: number; ta: number; tb: number }
export interface JGeo { j: Junction; app: Approach[]; prim: Approach[]; corners: Corner[]; reach: number; ok: boolean; cy: number; ring: { x: number; z: number; y: number; mo?: boolean }[] }

/** short overshoots past a junction (see build) */
export const STUBS: { road: number; s: number; dir: 1 | -1; len: number }[] = [];
const TAU = Math.PI * 2; const ACUTE_MAX = 110;
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
function build(j: Junction): JGeo {
  const all: Approach[] = []; let ok = true;
  for (const e of j.roads) { const r = ROADS[e.road]; if (!r) continue; if (roadPoint(r, e.s).deck !== DECK_NONE) ok = false;
    for (const dir of [1, -1] as const) { const avail = r.loop ? r.length / 2 : dir > 0 ? r.length - e.s : e.s; if (avail < 2.5) continue;
      /* WORLD POLISH t1031u: a road that overshoots a junction by only a few metres is a stub, not an approach: as an approach it made a fake acute mouth beside the real road
       * (Ash Street 4 / Spring Street 4: a 5 m stub at 18 degrees -> 40 m cuts, stacked slabs and a grass wedge). Its ribbon is removed (the junction surface covers it). */
      if (!r.loop && avail < 2 * (r.w / 2 + r.walk) + 3 && roadPoint(r, e.s + dir * avail).deck === DECK_NONE) { STUBS.push({ road: e.road, s: e.s, dir, len: avail }); continue; }
      const p = roadPoint(r, e.s + dir * Math.min(10, avail)); let ux = p.x - j.x, uz = p.z - j.z; const L = Math.hypot(ux, uz); if (L < 0.5) continue; ux /= L; uz /= L;
      all.push({ road: e.road, s: e.s, dir, ux, uz, ang: wrap(Math.atan2(uz, ux)), h: r.w / 2, walk: r.walk, cut: 0, primary: true }); } }
  // approaches within ~11 degrees of each other are one mouth (duplicate entries / a road and its own loop end): keep the widest
  all.sort((a, b) => b.h - a.h); const prim: Approach[] = [];
  for (const a of all) { const m = prim.find((p) => { const d = Math.abs(wrap(a.ang - p.ang + Math.PI) - Math.PI); return d < 0.2; }); if (m) { a.primary = false; (a as any).of = m; } else prim.push(a); }
  prim.sort((a, b) => a.ang - b.ang);
  const need = new Map<Approach, number>(); for (const a of prim) need.set(a, 0.5);
  const corners: Corner[] = [];
  if (prim.length >= 2) for (let k = 0; k < prim.length; k++) { const A = prim[k], B = prim[(k + 1) % prim.length]; let th = wrap(B.ang - A.ang); if (prim.length === 2 && k === 1) th = wrap(B.ang - A.ang);
    const nAx = -A.uz, nAz = A.ux, nBx = B.uz, nBz = -B.ux; // A's side facing B, B's side facing A
    const c: Corner = { a: prim.indexOf(A), b: prim.indexOf(B), fillet: false, cx: 0, cz: 0, rf: 0, ta: 0, tb: 0 };
    const solve = (dA: number, dB: number) => { const det = nAx * nBz - nAz * nBx; if (Math.abs(det) < 1e-4) return null; return { x: (dA * nBz - nAz * dB) / det, z: (nAx * dB - dA * nBx) / det }; };
    if (th > 0.12 && th < Math.PI - 0.3) {
      const rf = Math.min(9, Math.max(4, Math.max(A.walk, B.walk) + (Math.max(A.h, B.h) >= 6 ? 4.5 : 3.2))) * Math.min(1, Math.max(0.45, th / (Math.PI / 2))); // tighter return on acute corners
      const C = solve(A.h + rf, B.h + rf);
      if (C) { const tAx = C.x - nAx * rf, tAz = C.z - nAz * rf, tBx = C.x - nBx * rf, tBz = C.z - nBz * rf; const sA = tAx * A.ux + tAz * A.uz, sB = tBx * B.ux + tBz * B.uz;
        if (sA > 0 && sB > 0 && sA < 42 && sB < 42) { c.fillet = true; c.cx = j.x + C.x; c.cz = j.z + C.z; c.rf = rf; c.ta = Math.atan2(tAz - C.z, tAx - C.x); c.tb = Math.atan2(tBz - C.z, tBx - C.x);
          need.set(A, Math.max(need.get(A)!, sA)); need.set(B, Math.max(need.get(B)!, sB)); } } }
    if (!c.fillet && th < Math.PI - 0.05) { // sharp or wide corner without a fillet: stop the roads where their kerbs stop overlapping
      const X = solve(A.h + A.walk, B.h + B.walk); if (X) { const sA = X.x * A.ux + X.z * A.uz, sB = X.x * B.ux + X.z * B.uz; if (sA > 0 && sA < ACUTE_MAX) need.set(A, Math.max(need.get(A)!, sA + 0.5)); if (sB > 0 && sB < ACUTE_MAX) need.set(B, Math.max(need.get(B)!, sB + 0.5)); } } /* WORLD POLISH t1031u: acute (Y) corners need a long cut (kerbs only part ~ (h+walk)/sin(th/2) from the centre); the old 42 m limit left both carriageways stacked on each other with a grass wedge between */
    corners.push(c); }
  for (const a of prim) a.cut = need.get(a)!;
  for (const a of all) if (!a.primary) a.cut = (a as any).of.cut;
  let reach = 0; for (const a of prim) reach = Math.max(reach, Math.hypot(a.cut, a.h + a.walk)); for (const c of corners) if (c.fillet) reach = Math.max(reach, Math.hypot(c.cx - j.x, c.cz - j.z));
  /* WORLD POLISH t1031u: outline of the junction surface (road mouths + curb-return arcs, same construction as cityScene's fan): the terrain mesh sinks under it */
  const ring: { x: number; z: number; y: number; mo?: boolean }[] = [];
  if (ok && prim.length >= 2) { const n = prim.length; const ends = prim.map((a) => { const r = ROADS[a.road]; const sq = Math.max(0, Math.min(r.length, a.s + a.dir * a.cut)); const q = roadPoint(r, sq); const P = r.pts, m = P.length; let lo = 0, hi = m - 1; while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (r.cum[mid] <= sq) lo = mid; else hi = mid; }
      const nrm = (i: number): [number, number] => { const a0 = P[Math.max(0, i - 1)], b0 = P[Math.min(m - 1, i + 1)]; const L = Math.hypot(b0.x - a0.x, b0.z - a0.z) || 1; return [-(b0.z - a0.z) / L, (b0.x - a0.x) / L]; };
      const t = Math.max(0, Math.min(1, (sq - r.cum[lo]) / ((r.cum[hi] - r.cum[lo]) || 1))); const n0 = nrm(lo), n1 = nrm(hi); let nx = n0[0] + (n1[0] - n0[0]) * t, nz = n0[1] + (n1[1] - n0[1]) * t; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const sig = Math.sign((-a.uz) * nx + a.ux * nz) || 1; return { x: q.x, z: q.z, y: q.y, nx, nz, sig, h: r.w / 2 }; });
    for (let k = 0; k < n; k++) { const E = ends[k], F = ends[(k + 1) % n], c = corners[k];
      const yA = E.y, yB = F.y; ring.push({ x: E.x - E.nx * E.sig * E.h, z: E.z - E.nz * E.sig * E.h, y: yA, mo: true }); ring.push({ x: E.x + E.nx * E.sig * E.h, z: E.z + E.nz * E.sig * E.h, y: yA });
      if (c && c.fillet) { let d = c.tb - c.ta; while (d > Math.PI) d -= TAU; while (d < -Math.PI) d += TAU; const S = Math.max(3, Math.ceil(Math.abs(d) / 0.26)); for (let q = 0; q <= S; q++) { const ang = c.ta + d * (q / S); ring.push({ x: c.cx + Math.cos(ang) * c.rf, z: c.cz + Math.sin(ang) * c.rf, y: yA + (yB - yA) * (q / S) }); } }
      ring.push({ x: F.x + F.nx * -F.sig * F.h, z: F.z + F.nz * -F.sig * F.h, y: yB }); } }
  const cy = ring.length ? ring.reduce((t, q) => t + q.y, 0) / ring.length : j.y;
  return { j, app: all, prim, corners, reach: reach + 1, ok: ok && prim.length >= 2, cy, ring };
}
export const JGEO: JGeo[] = JUNCTIONS.map(build);
const JG = new Grid<JGeo>(32); for (const g of JGEO) JG.add(g, g.j.x - g.reach - 16, g.j.z - g.reach - 16, g.j.x + g.reach + 16, g.j.z + g.reach + 16);
/** the junction (if any) whose surface reaches (x, z) */
/** inside the junction surface outline (the terrain mesh is sunk there) */
export function inJunctionFan(x: number, z: number, except?: JGeo): boolean { for (const g of JG.at(x, z)) if (g !== except && g.ok && Math.hypot(x - g.j.x, z - g.j.z) < g.reach && fanY(g, x, z) !== null) return true; return false; }
/** ground height on the junction surface fan (centre + road ends + curb-return arcs); null outside the outline */
export function fanY(g: JGeo, x: number, z: number): number | null {
  const R = g.ring, n = R.length; if (n < 3) return null; const cx = g.j.x, cz = g.j.z, cy = g.cy; const px = x - cx, pz = z - cz;
  for (let k = 0; k < n; k++) { const a = R[k], b = R[(k + 1) % n]; const d = (a.x - cx) * (b.z - cz) - (a.z - cz) * (b.x - cx); if (Math.abs(d) < 1e-6) continue;
    const u = (px * (b.z - cz) - pz * (b.x - cx)) / d, v = ((a.x - cx) * pz - (a.z - cz) * px) / d; if (u < -1e-4 || v < -1e-4 || u + v > 1 + 1e-4) continue; return cy + (a.y - cy) * u + (b.y - cy) * v; }
  return null;
}
/** ground height of whichever fan contains (x, z) (first match), else null */
export function fanYAt(x: number, z: number): number | null { for (const g of JG.at(x, z)) { if (!g.ok || Math.hypot(x - g.j.x, z - g.j.z) >= g.reach) continue; const y = fanY(g, x, z); if (y !== null) return y; } return null; }
/** outside the outline: the fan's height at the nearest kerb-side edge point and the distance (road-mouth edges skipped) */
export function fanEdgeNear(g: JGeo, x: number, z: number, max: number): { d: number; y: number } | null {
  const R = g.ring, n = R.length; if (n < 3) return null; let best = max, by = 0, hit = false;
  for (let k = 0; k < n; k++) { const a = R[k]; if (a.mo) continue; const b = R[(k + 1) % n]; const ex = b.x - a.x, ez = b.z - a.z; const l2 = ex * ex + ez * ez; if (l2 < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / l2)); const d = Math.hypot(x - (a.x + ex * t), z - (a.z + ez * t)); if (d < best) { best = d; by = a.y + (b.y - a.y) * t; hit = true; } }
  return hit ? { d: best, y: by } : null;
}
export function junctionNear(x: number, z: number): JGeo | null { for (const g of JG.at(x, z)) if (g.ok && Math.hypot(x - g.j.x, z - g.j.z) < g.reach + 16) return g; return null; }
export function junctionAt(x: number, z: number): JGeo | null { for (const g of JG.at(x, z)) if (g.ok && Math.hypot(x - g.j.x, z - g.j.z) < g.reach) return g; return null; }
/** per road: [s0, s1] spans of the ribbon replaced by junction surfaces */
export const ROAD_CUTS = new Map<number, [number, number][]>();
for (const q of STUBS) { const l = ROAD_CUTS.get(q.road) ?? []; l.push(q.dir > 0 ? [q.s, q.s + q.len + 1] : [q.s - q.len - 1, q.s]); ROAD_CUTS.set(q.road, l); }
for (const g of JGEO) for (const a of g.app) { const r = ROADS[a.road]; if (!r) continue;
  /* AYE-157: a grade-separated end join (hillside lane passing over the tunnel) must not cut the lower road: the cut removed the tunnel floor and left a hole. */
  { const ys = g.j.roads.map((m) => { const q = ROADS[m.road]; return q ? roadPoint(q, m.s).y : 0; });
    const hi = Math.max(...ys), lo = Math.min(...ys);
    const mine = roadPoint(r, a.s).y;
    if (hi - lo > 4.5 && mine < hi - 4.5) continue; }
  const c = g.ok ? a.cut : (() => { let R = 0; for (const e of g.j.roads) { const q = ROADS[e.road]; if (q) R = Math.max(R, q.w / 2 + q.walk); } return R * 1.2 + 0.5; })();
  const span: [number, number] = a.dir > 0 ? [a.s, a.s + c] : [a.s - c, a.s]; const l = ROAD_CUTS.get(a.road) ?? []; l.push(span); ROAD_CUTS.set(a.road, l); }

/* WORLD POLISH t1031u: a road that is NOT an approach of a junction but runs through its surface (clustered junctions 10-40 m apart) is cut there: the fan replaces its
 * asphalt / pavement / kerb / marks (they used to stack on the fan = slabs at different heights, stray pavement pieces inside the road) */
export let FOREIGN_CUTS = 0;
for (const r of ROADS) { if (!r || r.loop) continue; const appOf = (g: JGeo) => g.app.some((a) => a.road === r.id); let s0 = -1;
  const flush = (s1: number) => { if (s0 < 0) return; const l = ROAD_CUTS.get(r.id) ?? []; l.push([Math.max(0, s0 - 0.6), Math.min(r.length, s1 + 0.6)]); ROAD_CUTS.set(r.id, l); FOREIGN_CUTS++; s0 = -1; };
  for (let sq = 0; sq <= r.length; sq += 1) { const q = roadPoint(r, sq); let hit = false; if (q.deck === DECK_NONE) for (const g of JG.at(q.x, q.z)) { if (!g.ok || Math.hypot(q.x - g.j.x, q.z - g.j.z) >= g.reach || appOf(g)) continue; if (fanY(g, q.x, q.z) !== null) { hit = true; break; } } if (hit) { if (s0 < 0) s0 = sq; } else flush(sq); }
  flush(r.length); }
