import * as THREE from 'three';
import { ROADS, DECK_TUNNEL, terrainY, natY, onGroundRoad, type Road } from './layout';
import { sm } from './geo/math';

export const TUNNEL_H = 6.4;
export interface TunnelSpan { r: Road; a: number; b: number; s0: number; s1: number; W: number; minX: number; maxX: number; minZ: number; maxZ: number }
export interface TunnelHit { t: TunnelSpan; s: number; lat: number; floor: number; inside: number }

export const TUNNEL_SPANS: TunnelSpan[] = [];
for (const r of ROADS) {
  let i = 0;
  while (i < r.deck.length) {
    if (r.deck[i] !== DECK_TUNNEL) { i++; continue; }
    const a = i; while (i + 1 < r.deck.length && r.deck[i + 1] === DECK_TUNNEL) i++;
    const b = i; i++;
    if (b <= a) continue;
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (let k = a; k <= b; k++) { const p = r.pts[k]; minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
    TUNNEL_SPANS.push({ r, a, b, s0: r.cum[a], s1: r.cum[b], W: r.w / 2 + r.walk + 0.4, minX: minX - 64, maxX: maxX + 64, minZ: minZ - 64, maxZ: maxZ + 64 });
  }
}

const CELL = 32;
type Seg = { t: TunnelSpan; i: number };
const grid = new Map<number, Seg[]>();
const key = (x: number, z: number) => (x + 2000) * 8192 + (z + 2000);
for (const t of TUNNEL_SPANS) for (let i = t.a; i < t.b; i++) {
  const p = t.r.pts[i], q = t.r.pts[i + 1];
  const pad = i === t.a || i === t.b - 1 ? 64 : 48;
  for (let gx = Math.floor((Math.min(p.x, q.x) - pad) / CELL); gx <= Math.floor((Math.max(p.x, q.x) + pad) / CELL); gx++)
    for (let gz = Math.floor((Math.min(p.z, q.z) - pad) / CELL); gz <= Math.floor((Math.max(p.z, q.z) + pad) / CELL); gz++) {
      const k = key(gx, gz); let l = grid.get(k); if (!l) { l = []; grid.set(k, l); } l.push({ t, i });
    }
}

export function tunnelChunk(x0: number, z0: number, size: number) {
  return TUNNEL_SPANS.some((t) => x0 <= t.maxX && x0 + size >= t.minX && z0 <= t.maxZ && z0 + size >= t.minZ);
}

/** signed lateral offset, floor height and distance inside the bore (negative outside the portals) */
export function tunnelHit(x: number, z: number): TunnelHit | null {
  const l = grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))); if (!l) return null;
  let best: TunnelHit | null = null, bd = 1e9;
  for (const { t, i } of l) {
    const r = t.r, p = r.pts[i], q = r.pts[i + 1];
    const dx = q.x - p.x, dz = q.z - p.z, L2 = dx * dx + dz * dz; if (L2 < 1e-6) continue;
    let u = ((x - p.x) * dx + (z - p.z) * dz) / L2;
    if (u < 0 && i !== t.a) u = 0;
    if (u > 1 && i !== t.b - 1) u = 1;
    const px = p.x + dx * u, pz = p.z + dz * u;
    const d = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (d >= bd) continue;
    bd = d;
    const L = Math.sqrt(L2), len = r.cum[i + 1] - r.cum[i];
    const s = r.cum[i] + len * u;
    const lat = ((x - p.x) * -dz + (z - p.z) * dx) / L;
    best = { t, s, lat, floor: r.ys[i] + (r.ys[i + 1] - r.ys[i]) * u, inside: Math.min(s - t.s0, t.s1 - s) };
  }
  return best;
}

function hillsideY(x: number, z: number, y: number, h: TunnelHit): number {
  const al = Math.abs(h.lat), W = h.t.W;
  if (al >= 44) return y;
  if (al > W + 3 && onGroundRoad(x, z, 1)) return y;
  const natural = natY(x, z);
  const depth = Math.max(0, h.inside);
  const cover = h.floor + 9.2 + Math.min(depth, 18) * 0.12 - Math.max(0, al - (W + 4)) * 0.65;
  const restore = 1 - sm(W + 15, W + 27, al);
  let target = Math.max(y, y + (Math.max(y, natural) - y) * restore);
  const mound = 1 - sm(W + 16, 44, al);
  if (cover > target) target += (cover - target) * mound;

  // Bring the grass down to the top of the facade at the mouth, then let the hill rise behind it.
  // Where the existing ground is already high (the cross slope at the east portal), keep that ground.
  const mouth = 1 - sm(0, 16, depth);
  const central = 1 - sm(W + 4, W + 18, al);
  const cap = Math.max(y, h.floor + 9.25 - Math.max(0, al - W - 2) * 0.55);
  const safeCap = al < W + 2 ? Math.max(cap, h.floor + 8.8) : cap;
  if (target > safeCap) target += (safeCap - target) * mouth * central;
  return target;
}

/** Visual terrain only: restore the hillside over the bore and clear short approach cuttings. Physics and road grades are unchanged. */
export function tunnelVisualY(x: number, z: number, y: number, h: TunnelHit | null = tunnelHit(x, z), insideSide?: boolean): number {
  if (!h) return y;
  const al = Math.abs(h.lat), W = h.t.W;
  const inside = insideSide ?? h.inside >= 0;
  if (inside) return hillsideY(x, z, y, h);
  const out = Math.max(0, -h.inside);
  let result = y;
  if (out < 22) {
    const across = 1 - sm(W + 0.2, W + 2.2, al);
    const along = 1 - sm(12, 22, out);
    const low = h.floor - 0.35;
    if (result > low) result += (low - result) * across * along;
  }
  // Embankments behind the splayed wing walls join the hillside to both sides of the portal.
  if (out < 20 && al > W && al < 44 && !onGroundRoad(x, z, 2)) {
    const wing = W + Math.min(out, 12) * 0.46 + Math.max(0, out - 12) * 0.3;
    const side = sm(wing + 0.2, wing + 1.8, al);
    const along = 1 - sm(0, 20, out);
    const far = 1 - sm(32, 44, al);
    const atPortal = { ...h, inside: 0 };
    const hill = hillsideY(x, z, y, atPortal);
    if (hill > result) result += (hill - result) * side * along * far;
  }
  return result;
}

/** Split terrain triangles exactly on each portal plane so the restored hillside ends behind the facade. */
export function splitTerrainAtPortals(g: THREE.BufferGeometry, surfaceCount = Infinity): THREE.BufferGeometry {
  const cut = g.getAttribute('tunnelCut') as THREE.BufferAttribute | undefined;
  if (!cut || !g.index) return g;
  const names = ['position', 'uv', 'color', 'tunnelCut'];
  const attrs = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const data = attrs.map((a) => Array.from(a.array as ArrayLike<number>));
  const sizes = attrs.map((a) => a.itemSize);
  const src = g.index.array;
  const out: number[] = [];
  let count = attrs[0].count;
  const C = data[3];
  const drops: number[] = Array.from({ length: count }, (_, i) => i >= surfaceCount ? 4 : 0);
  const closure = { p: [] as number[], n: [] as number[], u: [] as number[] };
  const lerpV = (a: number, b: number, f: number, inside: boolean) => {
    for (let k = 0; k < data.length; k++) {
      const n = sizes[k];
      for (let j = 0; j < n; j++) data[k].push(data[k][a * n + j] * (1 - f) + data[k][b * n + j] * f);
    }
    const id = count++;
    const drop = drops[a] * (1 - f) + drops[b] * f; drops.push(drop);
    const x = data[0][id * 3], z = data[0][id * 3 + 2];
    const h = tunnelHit(x, z);
    if (h) {
      data[0][id * 3 + 1] = tunnelVisualY(x, z, terrainY(x, z), h, inside) - drop;
      C[id * 4] = h.lat; C[id * 4 + 1] = h.floor; C[id * 4 + 2] = inside ? 0.01 : -0.01; C[id * 4 + 3] = h.t.W;
    }
    return id;
  };
  const cache = new Map<string, [number, number]>();
  const addClosure = (pairs: [number, number][]) => {
    if (pairs.length !== 2) return;
    const P = data[0];
    const pos = (i: number) => new THREE.Vector3(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const ai = pos(pairs[0][0]), ao = pos(pairs[0][1]), bi = pos(pairs[1][0]), bo = pos(pairs[1][1]);
    if (Math.abs(ai.y - ao.y) < 0.05 && Math.abs(bi.y - bo.y) < 0.05) return;
    const h = tunnelHit((ai.x + bi.x) / 2, (ai.z + bi.z) / 2); if (!h) return;
    const t = h.t, end = h.s - t.s0 > t.s1 - h.s;
    const i = end ? t.b - 1 : t.a, p = t.r.pts[i], q = t.r.pts[i + 1];
    const dir = end ? 1 : -1, L = Math.hypot(q.x - p.x, q.z - p.z) || 1;
    const normal = new THREE.Vector3((q.x - p.x) / L * dir, 0, (q.z - p.z) / L * dir);
    const width = Math.hypot(ai.x - bi.x, ai.z - bi.z);
    const pts = [ao, ai, bi, bo];
    const uvs = [[0, ao.y / 3], [0, ai.y / 3], [width / 3, bi.y / 3], [width / 3, bo.y / 3]];
    // both windings cover the cut even where the two terrain surfaces cross
    for (const tri of [[0, 1, 2], [0, 2, 3]]) {
      const e1 = pts[tri[1]].clone().sub(pts[tri[0]]), e2 = pts[tri[2]].clone().sub(pts[tri[0]]);
      const cr = e1.cross(e2);
      const order = cr.dot(normal) < 0 ? [tri[0], tri[2], tri[1]] : tri;
      for (const k of order) {
        closure.p.push(pts[k].x, pts[k].y, pts[k].z);
        closure.n.push(normal.x, normal.y, normal.z);
        closure.u.push(uvs[k][0], uvs[k][1]);
      }
    }
  };
  let changed = false;
  for (let q = 0; q < src.length; q += 3) {
    const tri = [src[q], src[q + 1], src[q + 2]];
    const ins = tri.map((v) => C[v * 4 + 2]);
    const valid = tri.every((v) => C[v * 4 + 3] > 0);
    const near = tri.some((v) => Math.abs(C[v * 4]) < 46);
    const crosses = valid && near && ins.some((v) => v >= 0) && ins.some((v) => v < 0);
    if (!crosses) { out.push(tri[0], tri[1], tri[2]); continue; }
    changed = true;
    const edges = new Map<number, [number, number]>();
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      const va = C[a * 4 + 2], vb = C[b * 4 + 2];
      if ((va >= 0) === (vb >= 0)) continue;
      // canonical edge order gives neighbouring triangles identical positions
      const lo = Math.min(a, b), hi = Math.max(a, b);
      const key = lo + ':' + hi;
      let pair = cache.get(key);
      if (!pair) {
        const f = C[lo * 4 + 2] / (C[lo * 4 + 2] - C[hi * 4 + 2]);
        pair = [lerpV(lo, hi, f, true), lerpV(lo, hi, f, false)];
        cache.set(key, pair);
      }
      edges.set(e, pair);
    }
    for (const side of [true, false]) {
      const poly: number[] = [];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], va = C[a * 4 + 2];
        if (side ? va >= 0 : va < 0) poly.push(a);
        const pair = edges.get(e);
        if (pair) poly.push(pair[side ? 0 : 1]);
      }
      for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
    }
    if (tri.every((v) => v < surfaceCount)) addClosure([...edges.values()]);
  }
  if (!changed) return g;
  for (let k = 0; k < names.length; k++) g.setAttribute(names[k], new THREE.Float32BufferAttribute(data[k], sizes[k]));
  g.setIndex(out);
  if (closure.p.length) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(closure.p, 3));
    cg.setAttribute('normal', new THREE.Float32BufferAttribute(closure.n, 3));
    cg.setAttribute('uv', new THREE.Float32BufferAttribute(closure.u, 2));
    const cc = new Float32Array(closure.p.length / 3 * 4);
    for (let i = 0; i < closure.p.length / 3; i++) {
      const h = tunnelHit(closure.p[i * 3], closure.p[i * 3 + 2]);
      if (h) { cc[i * 4] = h.lat; cc[i * 4 + 1] = h.floor; cc[i * 4 + 2] = 0.01; cc[i * 4 + 3] = h.t.W; }
    }
    cg.setAttribute('tunnelCut', new THREE.Float32BufferAttribute(cc, 4));
    cg.computeBoundingSphere();
    g.userData.tunnelClosure = cg;
  }
  return g;
}

/** Remove terrain fragments from the full bore clearance, keeping the hillside above the roof. */
export function carveTunnelMaterial<T extends THREE.Material>(m: T): T {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 tunnelCut;\nvarying vec4 vTunnelCut;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTunnelCut = vec4(tunnelCut.x, position.y - tunnelCut.y, tunnelCut.z, tunnelCut.w);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vTunnelCut;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vTunnelCut.w > 0.0 && vTunnelCut.z > -3.0 && abs(vTunnelCut.x) < vTunnelCut.w + 0.25 && vTunnelCut.y > -6.0 && vTunnelCut.y < 7.1) discard;');
  };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : '') + '|tunnel-carve-1';
  m.needsUpdate = true;
  return m;
}
