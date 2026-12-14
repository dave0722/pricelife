/**
 * ROAD TO RICHES RUNNER (t1076u) - Stage 3: one long continuous journey along the REAL PriceLife World road network
 * (src/world/geo/roads.ts via the existing A* in src/world/route.ts). No teleports, no miniature districts: the route is a
 * single polyline that only follows existing roads, bridges, tunnels and the elevated expressway, in the order
 * Starter -> Suburban -> Downtown -> Luxury Hills -> (Crown Bridge) -> Billionaire Island -> Elite International.
 * Inside each district it tours several streets (fresh legs preferred, re-used road kept low) until the district's target
 * length at normal on-foot runner speed is reached. Pure + deterministic (seeded).
 */
import { NODES, districtAt, surfaceY, DISTRICT_ORDER } from '../world/layout';
import { route, routeInDistrict } from '../world/route';
import type { DistrictId } from '../world/districts';

/** normal on-foot runner speed (m/s) = the World's WALK_SPEED jog; difficulty ramps from here */
export const RUN_BASE_MPS = 9.2;
/**
 * Expected travel-speed mix used to size each district (decision 2026-12-12): runs spend roughly 55% of active time on foot
 * (9.2 -> ~12 m/s with the ramp, avg ~10.5), 35% in ground vehicles (~20 m/s in traffic with obstacles) and 10% flying (~30 m/s).
 * Tune here; the measured per-district times (tests/unit/runnerRoute.test.ts, qa/rr-runner/route.json) use the same numbers.
 */
export const SPEED_MIX = [{ mode: 'foot', share: 0.55, mps: 10.5 }, { mode: 'ground', share: 0.35, mps: 20 }, { mode: 'air', share: 0.1, mps: 30 }] as const;
export const MIX_MPS = SPEED_MIX.reduce((a, m) => a + m.share * m.mps, 0);
/** David's duration targets (minutes) */
export const DISTRICT_TARGET_MIN: Record<DistrictId, [number, number]> = {
  starter: [3, 4], suburban: [3, 4], downtown: [4, 5], hills: [3, 4], island: [4, 5], elite: [4, 5],
};
/** the minutes each district is sized for: midpoint, except the island which uses the LOW end (small: 6.1 km of road) */
export const sizeMinutes = (d: DistrictId) => (d === 'island' ? DISTRICT_TARGET_MIN[d][0] : (DISTRICT_TARGET_MIN[d][0] + DISTRICT_TARGET_MIN[d][1]) / 2);
export const targetMetres = (d: DistrictId, mps = MIX_MPS) => sizeMinutes(d) * 60 * mps;

export type LegKind = 'tour' | 'cross' | 'transit';
export interface RoutePt { x: number; z: number; y: number; s: number; d: DistrictId; leg: LegKind }
export interface RunnerRoute { pts: RoutePt[]; length: number; spans: { d: DistrictId; s0: number; s1: number; leg: LegKind }[]; /** share of touring legs that re-run road already used */ reuse: number; order: DistrictId[] }

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const CELL = 15; const ck = (x: number, z: number) => Math.floor(x / CELL) * 100003 + Math.floor(z / CELL);

/** resample a polyline to about step-metre spacing */
export function resample(p: [number, number][], step = 4): [number, number][] {
  const out: [number, number][] = [p[0]]; let carry = 0;
  for (let i = 1; i < p.length; i++) { const [ax, az] = p[i - 1], [bx, bz] = p[i]; const L = Math.hypot(bx - ax, bz - az); if (L < 1e-6) continue;
    let t = step - carry; while (t <= L) { out.push([ax + ((bx - ax) * t) / L, az + ((bz - az) * t) / L]); t += step; } carry = L - (t - step); }
  return out;
}
export const polyLength = (p: [number, number][]) => { let L = 0; for (let i = 1; i < p.length; i++) L += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L; };
/** districts a polyline passes through (sampled every 10 m) */
const visits = (p: [number, number][]) => { const s = new Set<string>(); for (const [x, z] of resample(p, 10)) s.add(districtAt(z, x)); return s; };

/** a border crossing from district a into b: the shortest road link whose path only touches a and b */
function crossing(a: DistrictId, b: DistrictId, byD: Record<string, number[]>): { from: number; to: number; pts: [number, number][] } | null {
  const A = byD[a] ?? [], B = byD[b] ?? []; const pairs: [number, number, number][] = [];
  for (const i of A) for (const j of B) pairs.push([(NODES[i].x - NODES[j].x) ** 2 + (NODES[i].z - NODES[j].z) ** 2, i, j]);
  pairs.sort((p, q) => p[0] - q[0]);
  for (const [, i, j] of pairs.slice(0, 60)) { const r = route(NODES[i].x, NODES[i].z, NODES[j].x, NODES[j].z); const v = visits(r.pts); v.delete(a); v.delete(b); if (!v.size) return { from: i, to: j, pts: r.pts }; }
  return null;
}

/**
 * The journey: Starter (from the garage) -> Suburban -> Downtown -> Luxury Hills -> Crown Bridge -> Billionaire Island -> Elite.
 * Each district: touring loops that stay INSIDE it (routeInDistrict), ending at the node where the road crosses into the next
 * district; crossings only touch the two districts involved. Island -> Elite has no direct road, so it runs back over the Crown
 * Bridge and one short Luxury Hills connector, marked leg = 'transit'. No district is re-entered except by that transit leg.
 */
export function buildRunnerRoute(seed = 1076, order: DistrictId[] = DISTRICT_ORDER as DistrictId[], start?: { x: number; z: number }): RunnerRoute {
  const R = rng(seed); let reused = 0, toured = 0; const used = new Set<number>();
  const poly: { x: number; z: number; leg: LegKind }[] = [];
  const byD: Record<string, number[]> = {}; NODES.forEach((n, i) => { const d = districtAt(n.z, n.x); (byD[d] ??= []).push(i); });
  const add = (pts: [number, number][], leg: LegKind) => { for (const q of pts) { const l = poly[poly.length - 1]; if (l && Math.hypot(q[0] - l.x, q[1] - l.z) < 0.5) continue; poly.push({ x: q[0], z: q[1], leg }); } };
  const overlap = (pts: [number, number][]) => { const r = resample(pts, 10); let k = 0; for (const [x, z] of r) if (used.has(ck(x, z))) k++; return r.length ? k / r.length : 1; };
  const mark = (pts: [number, number][]) => { for (const [x, z] of resample(pts, 5)) used.add(ck(x, z)); };
  const nearest = (ns: number[], x: number, z: number) => { let best = ns[0], bd = Infinity; for (const i of ns) { const dd = (NODES[i].x - x) ** 2 + (NODES[i].z - z) ** 2; if (dd < bd) { bd = dd; best = i; } } return best; };
  let cur = start ? (() => { const n = NODES[nearest(byD[order[0]], start.x, start.z)]; return { x: n.x, z: n.z }; })() : { x: NODES[byD[order[0]][0]].x, z: NODES[byD[order[0]][0]].z };
  add([[cur.x, cur.z]], 'tour');
  for (let di = 0; di < order.length; di++) {
    const d = order[di], nx = order[di + 1]; const ns = byD[d] ?? []; const want = targetMetres(d);
    let exit: number | null = null, cross: ReturnType<typeof crossing> = null, transit: [number, number][] | null = null;
    if (nx) { cross = crossing(d, nx, byD); if (cross) exit = cross.from;
      else { // no direct link (island -> elite): leave the island at the node nearest the bridge, then transit to the nearest elite node
        exit = nearest(ns, -760, -1000); const tgt = nearest(byD[nx], NODES[exit].x, NODES[exit].z); transit = route(NODES[exit].x, NODES[exit].z, NODES[tgt].x, NODES[tgt].z).pts; } }
    const ex = exit == null ? null : NODES[exit]; let got = 0, tries = 0;
    const exitLen = (x: number, z: number) => (ex ? (routeInDistrict(d, x, z, ex.x, ex.z)?.length ?? Math.hypot(ex.x - x, ex.z - z) * 1.4) : 0);
    let left = exitLen(cur.x, cur.z); const toExit = () => left;
    while (got + toExit() < want && tries < 2000) {
      tries++; const n = NODES[ns[Math.floor(R() * ns.length)]]; const dist = Math.hypot(n.x - cur.x, n.z - cur.z); const need = want - got - toExit();
      if (dist < 120 || dist > Math.max(220, Math.min(700, need * 0.8))) continue;
      const r = routeInDistrict(d, cur.x, cur.z, n.x, n.z); if (!r || r.length < 80) continue;
      const back = exitLen(n.x, n.z); if (got + r.length + back > want * 1.08 && need > 250) continue;
      const ov = overlap(r.pts); if (ov > (tries < 1000 ? 0.15 : tries < 1600 ? 0.35 : 0.55)) continue;
      reused += ov * r.length; toured += r.length; add(r.pts.slice(1), 'tour'); mark(r.pts); got += r.length; cur = { x: n.x, z: n.z }; left = back;
    }
    if (ex) { const r = routeInDistrict(d, cur.x, cur.z, ex.x, ex.z) ?? route(cur.x, cur.z, ex.x, ex.z); add(r.pts.slice(1), 'tour'); mark(r.pts); toured += r.length; cur = { x: ex.x, z: ex.z }; }
    if (cross) { add(cross.pts.slice(1), 'cross'); mark(cross.pts); const t = NODES[cross.to]; cur = { x: t.x, z: t.z }; }
    else if (transit) { add(transit.slice(1), 'transit'); const t = transit[transit.length - 1]; cur = { x: t[0], z: t[1] }; }
  }
  // resample per point (legs carried by nearest source vertex)
  const src: [number, number][] = poly.map((p) => [p.x, p.z]); const rs = resample(src, 4); const pts: RoutePt[] = []; let s = 0, j = 0;
  const cum: number[] = [0]; for (let i = 1; i < src.length; i++) cum.push(cum[i - 1] + Math.hypot(src[i][0] - src[i - 1][0], src[i][1] - src[i - 1][1]));
  for (let i = 0; i < rs.length; i++) { if (i) s += Math.hypot(rs[i][0] - rs[i - 1][0], rs[i][1] - rs[i - 1][1]); while (j < cum.length - 1 && cum[j + 1] <= s) j++;
    const [x, z] = rs[i]; pts.push({ x, z, y: surfaceY(x, z), s, d: districtAt(z, x), leg: poly[Math.min(poly.length - 1, j + 1)].leg }); }
  const spans: RunnerRoute['spans'] = []; for (const p of pts) { const l = spans[spans.length - 1]; if (l && l.d === p.d && l.leg === p.leg) l.s1 = p.s; else spans.push({ d: p.d, s0: p.s, s1: p.s, leg: p.leg }); }
  const ord: DistrictId[] = []; for (const sp of spans) if (sp.leg !== 'transit' && sp.s1 - sp.s0 > 30 && ord[ord.length - 1] !== sp.d) ord.push(sp.d);
  return { pts, length: s, spans, reuse: reused / Math.max(1, toured), order: ord };
}

/** metres per district, transit excluded (transit is reported separately) */
export function districtMetres(r: RunnerRoute): Record<string, number> { const o: Record<string, number> = {}; const last = r.order[r.order.length - 1]; for (const sp of r.spans) { const k = sp.leg === 'transit' && sp.d !== last ? 'transit' : sp.d; o[k] = (o[k] ?? 0) + sp.s1 - sp.s0; } return o; }

/** route sample at arc length s (clamped), with unit tangent */
export function sampleRoute(r: RunnerRoute, s: number): { x: number; z: number; y: number; tx: number; tz: number; d: DistrictId; i: number } {
  const p = r.pts; const ss = Math.max(0, Math.min(r.length, s)); let lo = 0, hi = p.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m].s <= ss) lo = m; else hi = m; }
  const a = p[lo], b = p[hi]; const L = Math.max(1e-6, b.s - a.s); const t = Math.max(0, Math.min(1, (ss - a.s) / L)); const h = Math.max(1e-6, Math.hypot(b.x - a.x, b.z - a.z));
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, tx: (b.x - a.x) / h, tz: (b.z - a.z) / h, d: t < 0.5 ? a.d : b.d, i: lo };
}
/** nearest route arc length to a world point, searched in a window around a hint (progress never jumps to a far part of the route) */
export function projectOnRoute(r: RunnerRoute, x: number, z: number, hintS: number, win = 160): { s: number; off: number } {
  const p = r.pts; const i0 = sampleRoute(r, hintS - win).i, i1 = sampleRoute(r, hintS + win).i + 1; let best = i0, bd = Infinity;
  for (let i = i0; i <= Math.min(p.length - 1, i1); i++) { const d = (p[i].x - x) ** 2 + (p[i].z - z) ** 2; if (d < bd) { bd = d; best = i; } }
  const q = sampleRoute(r, p[best].s); const off = (x - q.x) * -q.tz + (z - q.z) * q.tx; return { s: p[best].s, off };
}
