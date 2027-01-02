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

/** Visual terrain only: restore the hillside over the bore and clear short approach cuttings. Physics and road grades are unchanged. */
export function tunnelVisualY(x: number, z: number, y: number, h: TunnelHit | null = tunnelHit(x, z), insideSide?: boolean): number {
  if (!h) return y;
  const al = Math.abs(h.lat), W = h.t.W;
  const inside = insideSide ?? h.inside >= 0;
  if (inside) {
    if (al >= 44) return y;
    if (al > W + 3 && onGroundRoad(x, z, 1)) return y;
    const natural = natY(x, z);
    const depth = Math.max(0, h.inside);
    const cover = h.floor + 9.2 + Math.min(depth, 18) * 0.12 - Math.max(0, al - (W + 4)) * 0.65;
    const restore = 1 - sm(W + 15, W + 27, al);
    let target = Math.max(y, y + (Math.max(y, natural) - y) * restore);
    const mound = 1 - sm(W + 16, 44, al);
    if (cover > target) target += (cover - target) * mound;
    return target;
  }
  const out = Math.max(0, -h.inside);
  if (out < 22) {
    const across = 1 - sm(W + 0.2, W + 2.2, al);
    const along = 1 - sm(12, 22, out);
    const k = across * along;
    const low = h.floor - 0.35;
    if (y > low) return y + (low - y) * k;
  }
  return y;
}

/** Split terrain triangles exactly on each portal plane so the restored hillside ends behind the facade. */
export function splitTerrainAtPortals(g: THREE.BufferGeometry): THREE.BufferGeometry {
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
  const lerpV = (a: number, b: number, f: number, inside: boolean) => {
    for (let k = 0; k < data.length; k++) {
      const n = sizes[k];
      for (let j = 0; j < n; j++) data[k].push(data[k][a * n + j] * (1 - f) + data[k][b * n + j] * f);
    }
    const id = count++;
    const x = data[0][id * 3], z = data[0][id * 3 + 2];
    const h = tunnelHit(x, z);
    if (h) {
      data[0][id * 3 + 1] = tunnelVisualY(x, z, terrainY(x, z), h, inside);
      C[id * 4] = h.lat; C[id * 4 + 1] = h.floor; C[id * 4 + 2] = inside ? 0.01 : -0.01; C[id * 4 + 3] = h.t.W;
    }
    return id;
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
    for (const side of [true, false]) {
      const poly: number[] = [];
      for (let e = 0; e < 3; e++) {
        const a = tri[e], b = tri[(e + 1) % 3];
        const va = C[a * 4 + 2], vb = C[b * 4 + 2];
        const ia = side ? va >= 0 : va < 0, ib = side ? vb >= 0 : vb < 0;
        if (ia) poly.push(a);
        if (ia !== ib) poly.push(lerpV(a, b, va / (va - vb), side));
      }
      for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1]);
    }
  }
  if (!changed) return g;
  for (let k = 0; k < names.length; k++) g.setAttribute(names[k], new THREE.Float32BufferAttribute(data[k], sizes[k]));
  g.setIndex(out);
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
