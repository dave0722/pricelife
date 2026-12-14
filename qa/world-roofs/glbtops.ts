// Roof analysis of the building GLBs (bun, build-time helper; output is committed as src/world/geo/roofData.json).
// Method: rasterise every OPAQUE triangle top-down on a 0.5 m grid (max height per cell = what you would stand on), find the highest
// flat plateau (cells within 0.12 m of one height, connected) and take its largest axis-aligned rectangle (>= 3 x 3 m, >= 20 m2), so a
// deck never overhangs air. Sloped / spired / gabled roofs have no such plateau and get no deck.
// Usage: bun qa/world-roofs/glbtops.ts [--write] [slug...]
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import fs from 'node:fs';
const root = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const CELL = 0.5;
export interface RoofRec { top: number; deck?: { tiers: { y: number; rect: [number, number, number, number] }[]; up?: { rect: [number, number, number, number]; top: number } } }
export async function loadScene(slug: string): Promise<THREE.Object3D> {
  const buf = fs.readFileSync(`${root}/public/world/models/${slug}.glb`); const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const ld = new GLTFLoader(); ld.setMeshoptDecoder(MeshoptDecoder as any); ld.setKTX2Loader({ load: (_u: string, ok: (t: THREE.Texture) => void) => ok(new THREE.Texture()), detectSupport() { return this; }, dispose() {} } as any);
  const g: any = await new Promise((res, rej) => ld.parse(ab, '', res, rej)); g.scene.updateMatrixWorld(true); return g.scene; }
const isGlass = (o: any) => { const ms = Array.isArray(o.material) ? o.material : [o.material]; return ms.every((m: any) => m?.transmission > 0 || (m?.transparent && (m.opacity ?? 1) < 0.9)); };
export function heightfield(sc: THREE.Object3D): { x0: number; z0: number; nx: number; nz: number; h: Float32Array; top: number } {
  const bb = new THREE.Box3(); const tris: number[][] = []; const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  sc.traverse((o: any) => { if (!o.isMesh || isGlass(o)) return; const ge = o.geometry; const p = ge.getAttribute('position'); const ix = ge.index; const n = ix ? ix.count : p.count;
    for (let i = 0; i < n; i += 3) { for (let k = 0; k < 3; k++) { const j = ix ? ix.getX(i + k) : i + k; v[k].fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld); bb.expandByPoint(v[k]); } tris.push([v[0].x, v[0].y, v[0].z, v[1].x, v[1].y, v[1].z, v[2].x, v[2].y, v[2].z]); } });
  const x0 = bb.min.x, z0 = bb.min.z; const nx = Math.ceil((bb.max.x - x0) / CELL) + 1, nz = Math.ceil((bb.max.z - z0) / CELL) + 1; const h = new Float32Array(nx * nz).fill(-1e9);
  for (const t of tris) { const [ax, ay, az, bx, by, bz, cx, cy, cz] = t; const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-9) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / CELL)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / CELL)), k0 = Math.max(0, Math.floor((Math.min(az, bz, cz) - z0) / CELL)), k1 = Math.min(nz - 1, Math.ceil((Math.max(az, bz, cz) - z0) / CELL));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const px = x0 + (i + 0.5) * CELL, pz = z0 + (k + 0.5) * CELL; const l1 = ((bz - cz) * (px - cx) + (cx - bx) * (pz - cz)) / den, l2 = ((cz - az) * (px - cx) + (ax - cx) * (pz - cz)) / den, l3 = 1 - l1 - l2; if (l1 < -1e-6 || l2 < -1e-6 || l3 < -1e-6) continue; const y = l1 * ay + l2 * by + l3 * cy; if (y > h[k * nx + i]) h[k * nx + i] = y; } }
  // close seams / 1-cell slits between plates (a rasteriser hole is not a gap you could fall through)
  for (let pass = 0; pass < 2; pass++) { const c = h.slice(); for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) { const q = k * nx + i; if (h[q] > -1e8) continue; const a = h[q - 1], b = h[q + 1], u = h[q - nx], d = h[q + nx]; if (a > -1e8 && b > -1e8 && Math.abs(a - b) < 0.3) c[q] = (a + b) / 2; else if (u > -1e8 && d > -1e8 && Math.abs(u - d) < 0.3) c[q] = (u + d) / 2; } h.set(c); }
  return { x0, z0, nx, nz, h, top: bb.max.y }; }
type Rect = [number, number, number, number];
export interface Tier { y: number; rect: Rect }
/** flat roofs of a building: `tiers` ascending, each the largest axis-aligned rectangle (>= 3 x 3 m, >= 20 m2) of a plateau that holds >= 12 % of the top-down
 * surface (the dominant one + the highest one when it is >= 0.8 m above), never in the bottom 45 % of the model (floors); `up` = bounding rect of everything above the
 * lowest tier (a tower on a podium) and its top, when it does not sit on the walkable rect. null = no flat roof (gabled, spired, curved). */
export function roofOf(F: ReturnType<typeof heightfield>): { tiers: Tier[]; up?: { rect: Rect; top: number } } | null {
  const { x0, z0, nx, nz, h } = F; let tot = 0; const bins = new Map<number, number>(); for (let i = 0; i < h.length; i++) if (h[i] > -1e8) { tot++; const k = Math.round(h[i] / 0.25); bins.set(k, (bins.get(k) ?? 0) + 1); }
  const R = (i0: number, k0: number, w: number, d: number): Rect => [+(x0 + i0 * CELL + (w * CELL) / 2).toFixed(2), +(z0 + k0 * CELL + (d * CELL) / 2).toFixed(2), +(w * CELL).toFixed(2), +(d * CELL).toFixed(2)];
  const plateau = (k: number): { y: number; n: number; rect: Rect } | null => { const mem: number[] = []; for (let i = 0; i < h.length; i++) if (h[i] > -1e8 && Math.abs(h[i] / 0.25 - k) <= 1) mem.push(h[i]); mem.sort((a, b) => a - b); const y = mem[mem.length >> 1];
    const m = new Uint8Array(nx * nz); let n = 0; for (let i = 0; i < h.length; i++) if (Math.abs(h[i] - y) <= 0.2) { m[i] = 1; n++; }
    const ht = new Int32Array(nx); let best = { a: 0, i0: 0, k0: 0, w: 0, d: 0 };
    for (let kk = 0; kk < nz; kk++) { for (let i = 0; i < nx; i++) ht[i] = m[kk * nx + i] ? ht[i] + 1 : 0; const st: number[] = [];
      for (let i = 0; i <= nx; i++) { const cur = i === nx ? 0 : ht[i]; while (st.length && ht[st[st.length - 1]] >= cur) { const hh = ht[st.pop()!]; const left = st.length ? st[st.length - 1] + 1 : 0; const w = i - left; const a = w * hh; if (w * CELL >= 3 && hh * CELL >= 3 && a > best.a) best = { a, i0: left, k0: kk - hh + 1, w, d: hh }; } st.push(i); } }
    return best.a * CELL * CELL >= 20 ? { y, n, rect: R(best.i0, best.k0, best.w, best.d) } : null; };
  const cands: { y: number; n: number; rect: Rect }[] = []; for (const [k, n] of bins) { const mm = n + (bins.get(k - 1) ?? 0) + (bins.get(k + 1) ?? 0); if (mm < tot * 0.12 || n < (bins.get(k - 1) ?? 0) || n < (bins.get(k + 1) ?? 0)) continue; if (k * 0.25 < Math.max(2, F.top * 0.45)) continue; const p = plateau(k); if (p && (cands.length === 0 || !cands.some((c) => Math.abs(c.y - p.y) < 0.5))) cands.push(p); }
  if (!cands.length) return null; const main = cands.reduce((a, c) => (c.n > a.n ? c : a)); const hi = cands.reduce((a, c) => (c.y > a.y ? c : a));
  const tiers: Tier[] = [{ y: +main.y.toFixed(2), rect: main.rect }]; if (hi.y > main.y + 0.8) tiers.push({ y: +hi.y.toFixed(2), rect: hi.rect });
  const y0 = tiers[0].y; let u0 = 1e9, u1 = -1, v0 = 1e9, v1 = -1, un = 0, ut = 0; for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const q = h[k * nx + i]; if (q > y0 + 0.8) { un++; u0 = Math.min(u0, i); u1 = Math.max(u1, i); v0 = Math.min(v0, k); v1 = Math.max(v1, k); ut = Math.max(ut, q); } }
  const out: any = { tiers };
  if (un >= 12) { const ur = R(u0, v0, u1 - u0 + 1, v1 - v0 + 1); const [rcx, rcz, rw, rd] = tiers[0].rect; const ox = Math.min(ur[0] + ur[2] / 2, rcx + rw / 2) - Math.max(ur[0] - ur[2] / 2, rcx - rw / 2), oz = Math.min(ur[1] + ur[3] / 2, rcz + rd / 2) - Math.max(ur[1] - ur[3] / 2, rcz - rd / 2);
    if (!(ox > 0.5 && oz > 0.5)) out.up = { rect: ur, top: +(tiers[1] ? tiers[1].y : ut).toFixed(2) }; }
  return out; }
export async function analyse(slug: string): Promise<RoofRec> { const F = heightfield(await loadScene(slug)); const deck = roofOf(F); return deck ? { top: +F.top.toFixed(2), deck } : { top: +F.top.toFixed(2) }; }
if (import.meta.main) { const args = process.argv.slice(2); const write = args.includes('--write'); let slugs = args.filter((a) => a !== '--write');
  if (!slugs.length) { const L = await import('../world-rebuild/domstub'); void L; const lay = await import(`${root}/src/world/layout.ts`); const s = new Set<string>(); for (const l of lay.buildLots()) if (!l.house.model.startsWith('proc-')) s.add(l.house.model); for (const l of lay.LANDMARKS) s.add(l.model); slugs = [...s].sort(); }
  const out: Record<string, RoofRec> = {};
  for (const s of slugs) { if (!fs.existsSync(`${root}/public/world/models/${s}.glb`)) { console.log(s, 'MISSING'); continue; } try { const r = await analyse(s); out[s] = r; console.log(s.padEnd(34), 'top', r.top, r.deck ? `tiers ${r.deck.tiers.map((t) => t.y + ' @ ' + t.rect.join(',')).join(' | ')}${r.deck.up ? ' up ' + r.deck.up.rect.join(',') + ' top ' + r.deck.up.top : ''}` : 'no flat roof'); } catch (e: any) { console.log(s, 'ERR', e.message); } }
  if (write) { fs.writeFileSync(`${root}/src/world/geo/roofData.json`, JSON.stringify(out, null, 1) + '\n'); console.log('wrote roofData.json'); } }
