/**
 * t947u: the VISUAL side of vehicle damage, on the player's car only (traffic / parked cars are instanced and stay pristine).
 *  - Localized vertex deformation: each dent pushes body vertices inward with a smooth falloff (1 - (d/r)^2)^2 around the
 *    impact point, plus a small seeded crumple; capped so panels never pass through each other. Wheels, tyres, calipers,
 *    steering, chassis / underbody and the interior are excluded. Runs ONLY on impact (and once when a damaged car is
 *    spawned, replaying the saved dents); the deformed geometry is a per-car clone that the renderer just keeps drawing.
 *  - Paint scuffs: a vertex-colour fade toward dull primer grey inside each dent (subtle, never dark scribbles).
 *  - Lamps: smashed head / tail lamp materials go dark (and the brake-light module stays off).
 *  - Glass: cracked = frosted / lighter, shattered = the pane is gone.
 *  - Parts (only where the model has the node): mirrors snap off, doors spring open then tear off, bonnet / tailgate buckle.
 */
import * as THREE from 'three';
import type { DamageState, Hit } from './damage';

// only running gear is excluded: the cabin / inner shell deforms WITH the outer panels (a dent that moved the outer skin behind an
// untouched inner skin showed that dark inner surface: the 'black patch' look David rejected)
const EXCLUDE = /wheel|tire|tyre|\brim|caliper|brake_disc|disc_|steer|chassis|underbody|axle|driver|character/i;
const GLASS = /glass|window|windscreen|windshield/i;
const HEAD = /light_front|headlamp|headlight|lamp_amber/i, TAIL = /lamp_red|tail_lamp|lens_red|light_rear|^red$/i;
interface DMesh { m: THREE.Mesh; orig: Float32Array; pos: THREE.BufferAttribute; col: THREE.BufferAttribute; rel: THREE.Matrix4; inv: THREE.Matrix4; scale: number }
const T = { p: new THREE.Vector3(), d: new THREE.Vector3(), v: new THREE.Vector3(), n3: new THREE.Matrix3() };
const hash = (i: number, s: number) => { const x = Math.sin(i * 12.9898 + s * 78.233) * 43758.5453; return x - Math.floor(x); };

/** edge-consistent subdivision: every edge longer than sqrt(L2) is split at its midpoint (shared through an edge map, so no
 * cracks / T-junctions); a triangle with 1, 2 or 3 split edges becomes 2, 3 or 4 triangles. Repeats up to 4 rounds. */
function subdivide(tri: number[], P: number[], N: number[], U: number[], L2: number): number[] {
  for (let round = 0; round < 4; round++) { const mid = new Map<number, number>(); let any = false; const out: number[] = [];
    const len2 = (a: number, b: number) => { const dx = P[a * 3] - P[b * 3], dy = P[a * 3 + 1] - P[b * 3 + 1], dz = P[a * 3 + 2] - P[b * 3 + 2]; return dx * dx + dy * dy + dz * dz; };
    const m = (a: number, b: number): number => { if (len2(a, b) <= L2) return -1; const k = a < b ? a * 1048576 + b : b * 1048576 + a; let v = mid.get(k); if (v !== undefined) return v; v = P.length / 3;
      P.push((P[a * 3] + P[b * 3]) / 2, (P[a * 3 + 1] + P[b * 3 + 1]) / 2, (P[a * 3 + 2] + P[b * 3 + 2]) / 2); if (N.length) N.push((N[a * 3] + N[b * 3]) / 2, (N[a * 3 + 1] + N[b * 3 + 1]) / 2, (N[a * 3 + 2] + N[b * 3 + 2]) / 2); if (U.length) U.push((U[a * 2] + U[b * 2]) / 2, (U[a * 2 + 1] + U[b * 2 + 1]) / 2); mid.set(k, v); any = true; return v; };
    for (let t = 0; t + 2 < tri.length; t += 3) { const a = tri[t], b = tri[t + 1], c = tri[t + 2]; const ab = m(a, b), bc = m(b, c), ca = m(c, a); const k = (ab >= 0 ? 1 : 0) + (bc >= 0 ? 1 : 0) + (ca >= 0 ? 1 : 0);
      if (k === 0) out.push(a, b, c);
      else if (k === 3) out.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (k === 1) { if (ab >= 0) out.push(a, ab, c, ab, b, c); else if (bc >= 0) out.push(a, b, bc, a, bc, c); else out.push(a, b, ca, ca, b, c); }
      else { if (ab < 0) out.push(a, b, bc, a, bc, ca, ca, bc, c); else if (bc < 0) out.push(a, ab, ca, ab, b, c, ab, c, ca); else out.push(a, ab, bc, a, bc, c, ab, b, bc); } }
    tri = out; if (!any || P.length / 3 > 60000) break; }
  return tri;
}
export interface DamageVisual { apply(s: DamageState): void; addHit(h: Hit): void; reset(): void; stats(): { meshes: number; verts: number; lastMs: number }; debug(): unknown }
/** `holder` = the car model group; `frame` = the car-frame object (x right, y up, z rear) the hits are expressed in */
export function createDamageVisual(holder: THREE.Object3D, frame: THREE.Object3D): DamageVisual {
  const meshes: DMesh[] = []; let lastMs = 0; let applied = 0; // hits already baked into the geometry
  const glassMats = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>(); const partRest = new Map<THREE.Object3D, { p: THREE.Vector3; q: THREE.Quaternion; vis: boolean }>();
  let prepared = false;
  function prep() { if (prepared) return; prepared = true; frame.updateMatrixWorld(true); const finv = frame.matrixWorld.clone().invert();
    holder.traverse((o: any) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.geometry) return; const chain = nameChain(o); if (EXCLUDE.test(chain)) return;
      // own, float copies of the geometry (the source may be meshopt-quantized and shared with the model cache), SUBDIVIDED so no
      // triangle edge is longer than ~0.2 m: the low-poly panels (a door can be 2 big triangles) otherwise tilt as a whole while the
      // denser dark seam / inner layers behind them follow the smooth dent, and the dark layer pokes through (the 'black patch')
      const rel = new THREE.Matrix4().multiplyMatrices(finv, o.matrixWorld); const inv = rel.clone().invert(); const sc = new THREE.Vector3(); rel.decompose(new THREE.Vector3(), new THREE.Quaternion(), sc); const scale = Math.max(1e-4, Math.max(sc.x, sc.y, sc.z));
      const g0 = o.geometry as THREE.BufferGeometry; const pa = g0.getAttribute('position'); const n0 = pa.count;
      const P: number[] = []; for (let i = 0; i < n0; i++) P.push(pa.getX(i), pa.getY(i), pa.getZ(i));
      const na = g0.getAttribute('normal'), ua = g0.getAttribute('uv'); const N: number[] = [], U: number[] = [];
      if (na) for (let i = 0; i < n0; i++) N.push(na.getX(i), na.getY(i), na.getZ(i)); if (ua) for (let i = 0; i < n0; i++) U.push(ua.getX(i), ua.getY(i));
      const idx0: number[] = g0.index ? Array.from(g0.index.array as ArrayLike<number>) : Array.from({ length: n0 }, (_, i) => i);
      const groups = g0.groups.length ? g0.groups.map((gr) => ({ start: gr.start, count: Math.min(gr.count, idx0.length - gr.start), mi: gr.materialIndex ?? 0 })) : [{ start: 0, count: idx0.length, mi: 0 }];
      const g = new THREE.BufferGeometry(); const outIdx: number[] = []; const L2 = (0.2 / scale) ** 2;
      for (const gr of groups) { const tris = subdivide(idx0.slice(gr.start, gr.start + gr.count), P, N, U, L2); const st = outIdx.length; for (const t of tris) outIdx.push(t); if (g0.groups.length) g.addGroup(st, tris.length, gr.mi); }
      const n = P.length / 3; const pos = new Float32Array(P); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      if (na) { const nn = new Float32Array(N); for (let i = 0; i < n; i++) { const l = Math.hypot(nn[i * 3], nn[i * 3 + 1], nn[i * 3 + 2]) || 1; nn[i * 3] /= l; nn[i * 3 + 1] /= l; nn[i * 3 + 2] /= l; } g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); }
      if (ua) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2)); g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(outIdx, 1) : new THREE.Uint16BufferAttribute(outIdx, 1));
      { const nb = g.getAttribute('normal'); (o as any).__n0 = nb ? (nb.array as Float32Array).slice() : undefined; }
      const col = new Float32Array(n * 3).fill(1); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeBoundingSphere(); o.geometry = g;
      const mats = (Array.isArray(o.material) ? o.material : [o.material]).map((mt: THREE.Material) => { const c = mt.clone() as any; c.vertexColors = true; return c; }); o.material = Array.isArray(o.material) ? mats : mats[0];
      meshes.push({ ...({ n0: (o as any).__n0 } as any), m: o, orig: pos.slice(), pos: g.getAttribute('position') as THREE.BufferAttribute, col: g.getAttribute('color') as THREE.BufferAttribute, rel, inv, scale }); });
  }
  function nameChain(o: THREE.Object3D) { let s = ''; let x: THREE.Object3D | null = o; for (let i = 0; x && i < 4; i++, x = x.parent) s += ' ' + (x.name || ''); const mt: any = (o as any).material; return s + ' ' + (Array.isArray(mt) ? mt.map((m: any) => m.name).join(' ') : mt?.name ?? ''); }
  /**
   * The dent is a smooth push along the impact direction whose falloff depends on the LATERAL distance from the impact axis
   * ((1 - l^2/r^2)^2 with a gentle ripple), and which fades out with depth INTO the car. Every layer of the body (outer skin,
   * inner shell, trim) at the same lateral spot therefore moves by the same amount, so panels never pass through each other.
   */
  function dent(h: Hit) { const t0 = performance.now();
    for (const dm of meshes) {
      T.p.set(h.x, h.y, h.z).applyMatrix4(dm.inv); T.n3.setFromMatrix4(dm.inv); T.d.set(h.dx, h.dy, h.dz).applyMatrix3(T.n3).normalize();
      const sc = dm.scale; const r = h.r / sc, r2 = r * r, depth = h.d / sc, cap = (0.3 / sc) ** 2, a0 = -0.6 / sc, a1 = 0.35 / sc, a2 = 0.95 / sc; const a = dm.pos.array as Float32Array, o = dm.orig, c = dm.col.array as Float32Array; let touched = false;
      const sph = dm.m.geometry.boundingSphere; if (sph && sph.center.distanceTo(T.p) > sph.radius + r + a2) continue;
      const dx0 = T.d.x, dy0 = T.d.y, dz0 = T.d.z; const ph = (h.seed % 97) * 0.13;
      for (let i = 0, n = dm.pos.count; i < n; i++) { const ix = i * 3; const vx = o[ix] - T.p.x, vy = o[ix + 1] - T.p.y, vz = o[ix + 2] - T.p.z;
        const along = vx * dx0 + vy * dy0 + vz * dz0; if (along < a0 || along > a2) continue; const lat2 = vx * vx + vy * vy + vz * vz - along * along; if (lat2 >= r2) continue;
        const q = 1 - lat2 / r2; const wa = along <= a1 ? 1 : 1 - (along - a1) / (a2 - a1); const lr = Math.sqrt(lat2) / r;
        const push = depth * q * q * wa * (1 + 0.12 * Math.sin(lr * 9 + ph));
        let nx = a[ix] + dx0 * push, ny = a[ix + 1] + dy0 * push * 0.6, nz = a[ix + 2] + dz0 * push;
        const ox = nx - o[ix], oy = ny - o[ix + 1], oz = nz - o[ix + 2]; const m2 = ox * ox + oy * oy + oz * oz; if (m2 > cap) { const k = Math.sqrt(cap / m2); nx = o[ix] + ox * k; ny = o[ix + 1] + oy * k; nz = o[ix + 2] + oz * k; }
        a[ix] = nx; a[ix + 1] = ny; a[ix + 2] = nz; // paint scuff: a light fade toward dull primer grey in the middle of the dent (never dark)
        const s2 = (h.sev === 'severe' ? 0.3 : h.sev === 'heavy' ? 0.2 : 0.1) * q * q * wa; c[ix] += (0.8 - c[ix]) * s2; c[ix + 1] += (0.79 - c[ix + 1]) * s2; c[ix + 2] += (0.77 - c[ix + 2]) * s2; touched = true; }
      if (touched) { dm.pos.needsUpdate = true; dm.col.needsUpdate = true; dm.m.geometry.computeVertexNormals(); dm.m.geometry.computeBoundingSphere(); } }
    lastMs = performance.now() - t0; }
  function resetGeo() { for (const dm of meshes) { (dm.pos.array as Float32Array).set(dm.orig); (dm.col.array as Float32Array).fill(1); dm.pos.needsUpdate = true; dm.col.needsUpdate = true; dm.m.geometry.computeVertexNormals(); } applied = 0; }
  const nodes = (re: RegExp) => { const out: THREE.Object3D[] = []; holder.traverse((o) => { if (re.test(o.name) && !out.some((p) => isAncestor(p, o))) out.push(o); }); return out; };
  const isAncestor = (a: THREE.Object3D, b: THREE.Object3D) => { let x = b.parent; while (x) { if (x === a) return true; x = x.parent; } return false; };
  const rest = (o: THREE.Object3D) => { if (!partRest.has(o)) partRest.set(o, { p: o.position.clone(), q: o.quaternion.clone(), vis: o.visible }); return partRest.get(o)!; };
  function parts(s: DamageState) {
    for (const [o, r] of partRest) { o.position.copy(r.p); o.quaternion.copy(r.q); o.visible = r.vis; }
    for (const side of ['L', 'R'] as const) { if (s.mirrors[side]) for (const o of nodes(new RegExp(`mirror_${side}$`))) { rest(o); o.visible = false; }
      const dl = s.doors[side]; if (dl) for (const o of nodes(new RegExp(`^(door_F?${side}(_body|_panel)?|door_F${side}_panel|sliding_door_${side}_panel)$`))) { const r = rest(o); if (dl === 2) o.visible = false; else { o.position.copy(r.p); o.position.x += (side === 'L' ? 1 : -1) * 0.05; o.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (side === 'L' ? 1 : -1) * 0.1)); } } }
    if (s.hood) for (const o of nodes(/^(bonnet_panel|bonnet_body|hood)$/)) { const r = rest(o); if (s.hood === 2) o.visible = false; else { o.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.08)); o.position.copy(r.p); o.position.y += 0.04; } }
    if (s.trunk) for (const o of nodes(/^(tailgate_panel|tailgate_body|tailgate|boot_body|spoiler|tailgate_spoiler)$/)) { const r = rest(o); if (s.trunk === 2 && /spoiler/.test(o.name)) o.visible = false; else { o.quaternion.copy(r.q).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.06)); o.position.copy(r.p); o.position.y += 0.03; } }
  }
  function glass(s: DamageState) {
    holder.traverse((o: any) => { if (!o.isMesh) return; const nm = nameChain(o); if (!GLASS.test(nm) || /mirror/.test(nm)) return;
      const which = /rear|tailgate|back/i.test(o.name) ? 'R' : /_L\b|_L$|side_[a-z]*_?L|_L_/i.test(o.name) ? 'L' : /_R\b|_R$|side_[a-z]*_?R|_R_/i.test(o.name) ? 'Rt' : 'F';
      const lvl = s.glass[which as keyof DamageState['glass']]; if (!glassMats.has(o)) glassMats.set(o, o.material);
      o.visible = lvl < 2; const base = glassMats.get(o)!; if (lvl === 1) { const m = (Array.isArray(base) ? base[0] : base).clone() as THREE.MeshStandardMaterial; m.color = new THREE.Color(0xd8dde2); m.roughness = 0.85; m.transparent = true; m.opacity = 0.78; (m as any).transmission = 0; o.material = m; } else o.material = base; });
  }
  function lamps(s: DamageState) {
    holder.traverse((o: any) => { if (!o.isMesh) return; const list = Array.isArray(o.material) ? o.material : [o.material];
      list.forEach((mt: any, i: number) => { if (!mt?.isMeshStandardMaterial) return; const front = HEAD.test(mt.name), rear = TAIL.test(mt.name); if (!front && !rear) return;
        const broke = front ? s.lights.FL || s.lights.FR : s.lights.RL || s.lights.RR; if (!mt.userData.dmgBase) { const c = mt.clone(); c.userData.dmgBase = { color: mt.color.clone(), emissive: mt.emissive.clone(), ei: mt.emissiveIntensity }; if (Array.isArray(o.material)) o.material[i] = c; else o.material = c; mt = c; }
        const b = mt.userData.dmgBase; if (broke) { mt.color.setRGB(0.12, 0.1, 0.1); mt.emissive.setRGB(0, 0, 0); mt.roughness = 0.9; } else { mt.color.copy(b.color); mt.emissive.copy(b.emissive); } }); });
  }
  return {
    apply(s) { prep(); if (s.hits.length < applied) resetGeo(); for (let i = applied; i < s.hits.length; i++) dent(s.hits[i]); applied = s.hits.length; parts(s); glass(s); lamps(s); },
    addHit(h) { prep(); dent(h); applied++; },
    reset() { prep(); resetGeo(); },
    stats() { return { meshes: meshes.length, verts: meshes.reduce((a, d) => a + d.pos.count, 0), lastMs }; },
    debug() { return meshes.map((dm) => { const a = dm.pos.array as Float32Array, o = dm.orig; const nA = dm.m.geometry.getAttribute('normal') as THREE.BufferAttribute; let moved = 0, dotS = 0; const n0 = (dm as any).n0 as Float32Array | undefined;
      for (let i = 0; i < dm.pos.count; i++) { const ix = i * 3; if (Math.abs(a[ix] - o[ix]) + Math.abs(a[ix + 1] - o[ix + 1]) + Math.abs(a[ix + 2] - o[ix + 2]) > 1e-4) { moved++; if (n0 && nA) dotS += nA.getX(i) * n0[ix] + nA.getY(i) * n0[ix + 1] + nA.getZ(i) * n0[ix + 2]; } }
      const mt: any = dm.m.material; return { name: dm.m.name, mats: (Array.isArray(mt) ? mt : [mt]).map((m: any) => m.name + (m.side === 2 ? ':DS' : '') + (m.map ? ':tex' : '')).join(','), verts: dm.pos.count, idx: !!dm.m.geometry.index, moved, dot: moved ? +(dotS / moved).toFixed(2) : null, det: +dm.rel.determinant().toFixed(3), scale: +dm.scale.toFixed(3) }; }).filter((d) => d.moved > 0); },
  };
}
