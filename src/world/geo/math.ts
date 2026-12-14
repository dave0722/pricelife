/** World rebuild: small geometry toolkit shared by geography, roads, lots, the map and QA (no THREE, safe in node/bun). */
export interface P { x: number; z: number }
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** smoothstep that also works when a > b (falling edge) */
export const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- value noise (deterministic, smooth, cheap)
const hash2 = (i: number, j: number, s: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** smooth value noise in [-1, 1] at wavelength `w` metres */
export function vnoise(x: number, z: number, w: number, seed = 1): number {
  const fx = x / w, fz = z / w; const i = Math.floor(fx), j = Math.floor(fz); const u = fx - i, v = fz - j; const su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  const a = hash2(i, j, seed), b = hash2(i + 1, j, seed), c = hash2(i, j + 1, seed), d = hash2(i + 1, j + 1, seed);
  return (a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv) * 2 - 1;
}
/** fractal value noise, ~[-1, 1] */
export function fbm(x: number, z: number, w: number, oct = 4, seed = 1): number { let s = 0, a = 1, n = 0; for (let o = 0; o < oct; o++) { s += a * vnoise(x, z, w, seed + o * 17); n += a; a *= 0.5; w *= 0.5; } return s / n; }

// ---------------------------------------------------------------- polylines + polygons
export const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);
export function polyLength(p: P[]): number { let L = 0; for (let i = 1; i < p.length; i++) L += dist(p[i - 1], p[i]); return L; }
/** Chaikin corner cutting (closed or open) */
export function chaikin(p: P[], iters: number, closed: boolean): P[] {
  let a = p; for (let k = 0; k < iters; k++) { const o: P[] = []; const n = a.length; if (!closed) o.push(a[0]);
    for (let i = 0; i < (closed ? n : n - 1); i++) { const p0 = a[i], p1 = a[(i + 1) % n]; o.push({ x: p0.x * 0.75 + p1.x * 0.25, z: p0.z * 0.75 + p1.z * 0.25 }, { x: p0.x * 0.25 + p1.x * 0.75, z: p0.z * 0.25 + p1.z * 0.75 }); }
    if (!closed) o.push(a[n - 1]); a = o; }
  return a;
}
/** centripetal-ish Catmull-Rom through control points, resampled every `step` m (open curve) */
export function spline(ctrl: P[], step: number): P[] {
  if (ctrl.length < 2) return ctrl.slice(); const c = [ctrl[0], ...ctrl, ctrl[ctrl.length - 1]]; const dense: P[] = [];
  for (let i = 1; i < c.length - 2; i++) { const p0 = c[i - 1], p1 = c[i], p2 = c[i + 1], p3 = c[i + 2]; const n = Math.max(2, Math.ceil(dist(p1, p2) / 2));
    for (let k = 0; k < n; k++) { const t = k / n, t2 = t * t, t3 = t2 * t;
      dense.push({ x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        z: 0.5 * (2 * p1.z + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3) }); } }
  dense.push(ctrl[ctrl.length - 1]); return resample(dense, step);
}
/** resample a polyline at (about) even spacing, keeping both ends */
export function resample(p: P[], step: number): P[] {
  const L = polyLength(p); if (L < 1e-6) return [p[0], p[p.length - 1]]; const n = Math.max(1, Math.round(L / step)); const d = L / n; const o: P[] = [p[0]];
  let seg = 1, acc = 0, segL = dist(p[0], p[1]); for (let k = 1; k < n; k++) { const want = k * d; while (acc + segL < want && seg < p.length - 1) { acc += segL; seg++; segL = dist(p[seg - 1], p[seg]); }
    const t = segL > 0 ? (want - acc) / segL : 0; o.push({ x: lerp(p[seg - 1].x, p[seg].x, t), z: lerp(p[seg - 1].z, p[seg].z, t) }); }
  o.push(p[p.length - 1]); return o;
}
export function pointInPoly(x: number, z: number, poly: P[]): boolean { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) c = !c; } return c; }
export function polyArea(poly: P[]): number { let s = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) s += (poly[j].x + poly[i].x) * (poly[j].z - poly[i].z); return Math.abs(s / 2); }
export function polyBounds(poly: P[]) { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of poly) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; } return { x0, x1, z0, z1 }; }
/** distance from (x,z) to segment ab, plus the parameter t along it */
export function segDist(x: number, z: number, ax: number, az: number, bx: number, bz: number): { d: number; t: number } {
  const vx = bx - ax, vz = bz - az, L2 = vx * vx + vz * vz || 1e-9; const t = clamp(((x - ax) * vx + (z - az) * vz) / L2, 0, 1); return { d: Math.hypot(ax + vx * t - x, az + vz * t - z), t };
}
/** proper intersection of segments ab and cd: parameters (t on ab, u on cd) or null */
export function segX(a: P, b: P, c: P, d: P): { t: number; u: number } | null {
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z; const den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) return null;
  const qx = c.x - a.x, qz = c.z - a.z; const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}
/** 2D oriented boxes overlap (SAT). box: centre, half sizes along its local x/z, yaw (local +z = (sin h, cos h)) */
export interface OBB2 { x: number; z: number; hx: number; hz: number; h: number }
export function obbOverlap(a: OBB2, b: OBB2, pad = 0): boolean {
  const ax = [Math.cos(a.h), -Math.sin(a.h)], az = [Math.sin(a.h), Math.cos(a.h)], bx = [Math.cos(b.h), -Math.sin(b.h)], bz = [Math.sin(b.h), Math.cos(b.h)];
  const dx = b.x - a.x, dz = b.z - a.z;
  for (const n of [ax, az, bx, bz]) { const ra = (a.hx + pad) * Math.abs(ax[0] * n[0] + ax[1] * n[1]) + (a.hz + pad) * Math.abs(az[0] * n[0] + az[1] * n[1]);
    const rb = b.hx * Math.abs(bx[0] * n[0] + bx[1] * n[1]) + b.hz * Math.abs(bz[0] * n[0] + bz[1] * n[1]); if (Math.abs(dx * n[0] + dz * n[1]) > ra + rb) return false; }
  return true;
}
/** world point of a local (lx, lz) offset in a frame at (x, z) rotated by yaw h (local +z = (sin h, cos h)) */
export const local = (x: number, z: number, h: number, lx: number, lz: number): P => ({ x: x + lx * Math.cos(h) + lz * Math.sin(h), z: z - lx * Math.sin(h) + lz * Math.cos(h) });
export function obbContains(o: OBB2, x: number, z: number, pad = 0): boolean { const dx = x - o.x, dz = z - o.z; const c = Math.cos(o.h), s = Math.sin(o.h); const lx = dx * c - dz * s, lz = dx * s + dz * c; return Math.abs(lx) <= o.hx + pad && Math.abs(lz) <= o.hz + pad; }

/** generic uniform-grid spatial hash over axis-aligned bounds */
export class Grid<T> {
  private m = new Map<number, T[]>(); constructor(public cell: number) {}
  clear() { this.m.clear(); }
  private k(i: number, j: number) { return (i + 4096) * 8192 + (j + 4096); }
  add(item: T, x0: number, z0: number, x1: number, z1: number) { const c = this.cell; for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) { const k = this.k(i, j); const a = this.m.get(k); if (a) a.push(item); else this.m.set(k, [item]); } }
  at(x: number, z: number): T[] { return this.m.get(this.k(Math.floor(x / this.cell), Math.floor(z / this.cell))) ?? EMPTY as T[]; }
  /** unique items in cells overlapping the box */
  query(x0: number, z0: number, x1: number, z1: number, out: Set<T> = new Set()): Set<T> { const c = this.cell; for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) for (const it of this.m.get(this.k(i, j)) ?? EMPTY as T[]) out.add(it); return out; }
}
const EMPTY: unknown[] = [];
