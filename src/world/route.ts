/**
 * PRICELIFE WORLD route guidance on the rebuilt road network: the graph is geo/roads.ts NODES / EDGES (a node at every
 * junction, road end and loop seam; edges follow each road between them). A* (straight-line heuristic, binary heap) from the
 * node nearest the player to the node nearest the destination; the drawn route follows every curve of the roads it uses.
 * Locked districts are still routable (you see the way); the gate stops you on the drive.
 */
import { NODES, EDGES, ROADS, roadPoint, districtAt } from './layout';
import type { DistrictId } from './districts';
export interface Node { x: number; z: number; adj: { to: number; w: number }[] }
/** nodes expanded by the last A* search (QA) */
export let expanded = 0;
export function graph(): Node[] { return NODES; }
const CELL = 120; let NG: Map<number, number[]> | null = null;
const key = (cx: number, cz: number) => cx * 100003 + cz;
export function nearestNode(x: number, z: number): number {
  if (!NG) { NG = new Map(); NODES.forEach((n, i) => { const k = key(Math.floor(n.x / CELL), Math.floor(n.z / CELL)); const a = NG!.get(k); if (a) a.push(i); else NG!.set(k, [i]); }); }
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let b = 0, bd = 1e18;
  for (let ring = 0; ring < 40; ring++) { for (let i = cx - ring; i <= cx + ring; i++) for (let j = cz - ring; j <= cz + ring; j++) { if (Math.max(Math.abs(i - cx), Math.abs(j - cz)) !== ring) continue; for (const n of NG.get(key(i, j)) ?? []) { const d = (NODES[n].x - x) ** 2 + (NODES[n].z - z) ** 2; if (d < bd) { bd = d; b = n; } } }
    if (bd < ((ring) * CELL) ** 2) break; }
  return b;
}
/** road edges that stay inside one district (sampled every 25 m); delivery routes use them so a locked district is never on the way */
const EDGE_IN = new Map<string, Uint8Array>();
function edgesIn(d: DistrictId): Uint8Array {
  let a = EDGE_IN.get(d); if (a) return a; a = new Uint8Array(EDGES.length);
  EDGES.forEach((e, i) => { const r = ROADS[e.road]; const n = Math.max(1, Math.ceil(Math.abs(e.s1 - e.s0) / 25)); let ok = 1;
    for (let k = 0; k <= n && ok; k++) { const p = roadPoint(r, e.s0 + ((e.s1 - e.s0) * k) / n); if (districtAt(p.z, p.x) !== d) ok = 0; } a![i] = ok; });
  EDGE_IN.set(d, a); return a;
}
/** polyline [x,z][] from (ax,az) to (bx,bz) along roads, including the off-road first/last legs. `inDistrict`: only roads that
 * stay inside that district; when that finds no way it falls back to the plain shortest route. */
export function route(ax: number, az: number, bx: number, bz: number, inDistrict?: DistrictId): { pts: [number, number][]; length: number } {
  if (inDistrict) { const r = routeCore(ax, az, bx, bz, edgesIn(inDistrict)); if (r) return r; }
  return routeCore(ax, az, bx, bz, null)!;
}
/** strictly inside the district, or null when the two points are not connected by roads that stay in it */
export function routeInDistrict(d: DistrictId, ax: number, az: number, bx: number, bz: number) { return routeCore(ax, az, bx, bz, edgesIn(d)); }
function routeCore(ax: number, az: number, bx: number, bz: number, only: Uint8Array | null): { pts: [number, number][]; length: number } | null {
  const g = NODES; const s = nearestNode(ax, az), t = nearestNode(bx, bz);
  const dist = new Float64Array(g.length).fill(Infinity), prev = new Int32Array(g.length).fill(-1), prevE = new Int32Array(g.length).fill(-1), done = new Uint8Array(g.length); dist[s] = 0;
  const hh = (i: number) => Math.hypot(g[i].x - g[t].x, g[i].z - g[t].z); const heap: [number, number][] = [[hh(s), s]];
  const push = (f: number, i: number) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = (): [number, number] => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  expanded = 0;
  while (heap.length) { const [, u] = pop(); if (done[u]) continue; done[u] = 1; expanded++; if (u === t) break;
    for (const e of g[u].adj) { if (only && !only[e.edge]) continue; const nd = dist[u] + e.w; if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = u; prevE[e.to] = e.edge; push(nd + hh(e.to), e.to); } } }
  if (only && !done[t]) return null;
  const chain: number[] = []; for (let v = t; v >= 0 && v !== s; v = prev[v]) chain.push(v); chain.reverse();
  const pts: [number, number][] = [[ax, az], [g[s].x, g[s].z]]; let cur = s;
  for (const v of chain) { const e = EDGES[prevE[v]]; const r = ROADS[e.road]; const fwd = e.a === cur; const s0 = fwd ? e.s0 : e.s1, s1 = fwd ? e.s1 : e.s0; const n = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 10));
    for (let k = 1; k <= n; k++) { const p = roadPoint(r, s0 + ((s1 - s0) * k) / n); pts.push([p.x, p.z]); } cur = v; }
  pts.push([bx, bz]); let length = 0; for (let i = 1; i < pts.length; i++) length += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return { pts, length };
}
