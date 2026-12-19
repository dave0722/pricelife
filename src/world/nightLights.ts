/**
 * PRICELIFE WORLD night dressing (t918u #2), all cheap: ONE instanced quad mesh for every lit building window (randomised
 * per window: which ones are on, warm / cool / TV-blue tint, brightness), a star field (one Points), and a moon sprite.
 * Everything fades with the clock's `night` factor; nothing here is a real light.
 */
import * as THREE from 'three';
import { DIMS } from './footprints';
import { rng, type Place } from './layout';

const TOWERS = /proc-dt-|proc-el-|proc-is-resort|mixed-tenant|office-tower|apartment-block|pencil-building|skyscraper|korean-apartment|corner-shop-block|control-tower|lighthouse/;
const HOUSES = /proc-sb-|proc-is-(?:compound|cubic)|proc-st-|proc-lx-(?:modern|medit|estate|hillside)|village-house|timber-frame|adobe-house|red-cottage|ski-lodge|roadside-diner|village-church/;
export function buildWindows(places: Map<string, Place[]>, density: number): { mesh: THREE.InstancedMesh; setNight(k: number): void; dispose(): void } {
  const r = rng(918); const mats: THREE.Matrix4[] = []; const cols: THREE.Color[] = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  // t961u: realistic interior colours: mostly warm tungsten / 3000-3500 K LED, some neutral, rare cool office / TV flicker; no pink
  const tint = () => { const u = r(); return u < 0.45 ? new THREE.Color(1.0, 0.7, 0.4) : u < 0.78 ? new THREE.Color(1.0, 0.8, 0.56) : u < 0.92 ? new THREE.Color(0.95, 0.9, 0.8) : u < 0.97 ? new THREE.Color(0.7, 0.8, 1.0) : new THREE.Color(0.5, 0.62, 1.0); };
  for (const [slug, ps] of places) {
    const tower = TOWERS.test(slug), house = HOUSES.test(slug); if (!tower && !house) continue; const d = DIMS[slug]; if (!d) continue;
    for (const p of ps) {
      const sc = p.scale; const W = d[0] * sc, D = d[1] * sc, H = d[2] * sc; const y0 = p.y ?? 0;
      Q.setFromAxisAngle(UP, p.rotY); const cs = Math.cos(p.rotY), sn = Math.sin(p.rotY);
      // 4 faces: local normal (nx, nz), face width, half-depth to the face
      for (const [nx, nz, fw, hd] of [[0, 1, W, D / 2], [0, -1, W, D / 2], [1, 0, D, W / 2], [-1, 0, D, W / 2]] as const) {
        const floors = tower ? Math.max(1, Math.floor((H - 3) / 3.4)) : (H > 6 ? 2 : 1); const colsN = tower ? Math.max(1, Math.floor(fw / 3.4)) : Math.max(1, Math.min(3, Math.floor(fw / 4.5)));
        const onP = (tower ? 0.3 : 0.26) * density; // t961u: most windows dark, a believable scatter lit
        for (let f = 0; f < floors; f++) for (let c = 0; c < colsN; c++) {
          if (r() > onP) continue;
          const lx0 = (c + 0.5) / colsN - 0.5; const along = lx0 * fw * 0.86; const yy = tower ? 3.2 + f * 3.4 + 1.2 : 1.4 + f * 2.8;
          if (yy > H * 0.86) continue;
          // local point on the face, then rotate by rotY
          const lx = nx !== 0 ? nx * (hd + 0.03) : along, lz = nz !== 0 ? nz * (hd + 0.03) : along;
          const wx = p.x + lx * cs + lz * sn, wz = p.z - lx * sn + lz * cs;
          const faceYaw = p.rotY + Math.atan2(nx, nz);
          M.compose(P.set(wx, y0 + yy, wz), new THREE.Quaternion().setFromAxisAngle(UP, faceYaw), S.set(tower ? 1.05 : 0.7, tower ? 1.3 : 0.9, 1)); mats.push(M.clone()); // t961u: window-sized, not glowing squares
          const k = 0.3 + r() * r() * 0.6; cols.push(tint().multiplyScalar(k));
        }
      }
    }
  }
  const g = new THREE.PlaneGeometry(1, 1); const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 1.05, 1.05), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const mesh = new THREE.InstancedMesh(g, m, Math.max(1, mats.length)); mats.forEach((x, i) => { mesh.setMatrixAt(i, x); mesh.setColorAt(i, cols[i]); }); mesh.count = mats.length; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1;
  return { mesh, setNight(k) { m.opacity = Math.min(0.92, k); mesh.visible = k > 0.02; }, dispose() { g.dispose(); m.dispose(); mesh.dispose(); } };
}

export function buildSkyNight(): { group: THREE.Group; update(night: number, sunDir: THREE.Vector3, cam: THREE.Vector3): void; dispose(): void } {
  const group = new THREE.Group(); const r = rng(42); const N = 2600; const pos = new Float32Array(N * 3); const col = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const u = r(), v = r() * 0.95; const th = u * Math.PI * 2, ph = Math.acos(1 - v); const R = 4000; pos[i * 3] = R * Math.sin(ph) * Math.cos(th); pos[i * 3 + 1] = R * Math.cos(ph); pos[i * 3 + 2] = R * Math.sin(ph) * Math.sin(th); const q = r(); const b = 0.18 + 0.95 * q * q * q; const tt = r(); col[i * 3] = b * (tt < 0.2 ? 0.85 : tt > 0.9 ? 1 : 0.95); col[i * 3 + 1] = b * 0.95; col[i * 3 + 2] = b * (tt < 0.2 ? 1.1 : tt > 0.9 ? 0.82 : 1); } // t961u: magnitude spread (few bright, many faint), slight colour temperature
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size: 1.35, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false });
  const stars = new THREE.Points(g, m); stars.frustumCulled = false; stars.renderOrder = -1; group.add(stars);
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d')!; const gr = x.createRadialGradient(64, 64, 20, 64, 64, 64); gr.addColorStop(0, 'rgba(236,236,228,1)'); gr.addColorStop(0.16, 'rgba(222,222,214,1)'); gr.addColorStop(0.19, 'rgba(170,180,210,0.22)'); gr.addColorStop(0.5, 'rgba(120,135,190,0.06)'); gr.addColorStop(1, 'rgba(110,125,180,0)'); // t961u: small disc + faint halo x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const mt = new THREE.CanvasTexture(c); const mm = new THREE.SpriteMaterial({ map: mt, transparent: true, opacity: 0, depthWrite: false, fog: false, toneMapped: false }); const moon = new THREE.Sprite(mm); moon.scale.setScalar(300); // disc = 0.16 * 300 = 48 m at 3600 m (~0.8 deg) group.add(moon);
  return { group, update(night, sunDir, cam) { group.position.copy(cam); m.opacity = night * night; mm.opacity = night; moon.position.set(-sunDir.x * 3600, Math.max(400, -sunDir.y * 3600), -sunDir.z * 3600); group.visible = night > 0.01; },
    dispose() { g.dispose(); m.dispose(); mt.dispose(); mm.dispose(); } };
}

/** t961u: street-light pools: fake (no real light) warm-white light on the asphalt and pavement under every lamp: one
 * instanced horizontal quad per lamp with a soft falloff texture, additive, faded with the night factor. Plus a tiny pool of
 * real point lights the scene moves to the lamps nearest the camera, so the closest buildings and cars catch lamp light. */
export function buildLightPools(pts: number[], qaK?: () => number | undefined, cullMul = 1): { mesh: THREE.InstancedMesh; setNight(k: number): void; setCullMul(k: number): void; dispose(): void } {
  // falloff baked into the geometry (radial disc, vertex colours bright centre -> black rim) instead of a texture: additive black adds nothing
  const SEG = 24, RINGS: [number, number][] = [[0, 0.55], [0.25, 0.32], [0.55, 0.10], [0.8, 0.03], [1, 0]]; const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (let r = 0; r < RINGS.length; r++) for (let k = 0; k < SEG; k++) { const a = (k / SEG) * Math.PI * 2, rr = RINGS[r][0] * 0.5; pos.push(Math.cos(a) * rr, 0, Math.sin(a) * rr); const v = RINGS[r][1]; col.push(v, v, v); }
  for (let r = 0; r < RINGS.length - 1; r++) for (let k = 0; k < SEG; k++) { const a = r * SEG + k, b = r * SEG + ((k + 1) % SEG), c = a + SEG, d = b + SEG; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, q) => (q % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
  const t = { dispose() {} };
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0, 0, 0), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const n = pts.length / 3; setCullMul(g, Array.from({ length: Math.max(1, n) }, () => cullMul), true); distCull(m, true); const mesh = new THREE.InstancedMesh(g, m, Math.max(1, n)); const M = new THREE.Matrix4(); const r = rng(961);
  for (let i = 0; i < n; i++) { const s = 5.8 + r() * 1.4; /* t1159u: crisp subtle lamp pools, never blown-out street puddles */ M.makeScale(s, 1, s).setPosition(pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]); mesh.setMatrixAt(i, M); }
  const warm = new THREE.Color(1.0, 0.8, 0.55); for (let i = 0; i < n; i++) mesh.setColorAt(i, warm); // per-instance warm tint (same path as the traffic beam cards)
  mesh.count = n; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2; mesh.name = 'light-pools';
  return { mesh, setNight(k) { m.color.setScalar((qaK?.() ?? 0.24) * k * 0.48); mesh.visible = k > 0.02; }, setCullMul(k: number) { const a = g.getAttribute('aCullMul') as THREE.BufferAttribute; (a.array as Float32Array).fill(k); a.needsUpdate = true; }, dispose() { g.dispose(); m.dispose(); t.dispose(); mesh.dispose(); } };
}

/** t969u: lights may only show where their host model is drawn. Host props are culled per 260 m cell when the cell's nearest
 * edge is farther than `base * mul` from the camera, so cutting each light instance at that same distance guarantees no
 * orphan glow (a floating window / lamp / pool where the building or pole is not drawn). `aCullMul` (per instance or per
 * vertex) carries the host's multiplier; the shared uniforms carry the camera and the quality's base cull distance. */
export const CULL_U = { uCullCam: { value: new THREE.Vector3() }, uCullBase: { value: 450 } };
export function distCull(mat: THREE.Material, instanced: boolean): void {
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => { prev?.call(mat, sh, r); sh.uniforms.uCullCam = CULL_U.uCullCam; sh.uniforms.uCullBase = CULL_U.uCullBase;
    sh.vertexShader = 'uniform vec3 uCullCam; uniform float uCullBase; attribute float aCullMul;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 cw = modelMatrix * ${instanced ? 'instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)' : 'vec4(transformed, 1.0)'}; if (distance(cw.xz, uCullCam.xz) > uCullBase * aCullMul) gl_Position = vec4(0.0, 0.0, 2.0, 1.0); }`); };
  mat.customProgramCacheKey = () => `distcull${instanced ? 1 : 0}`; mat.needsUpdate = true;
}
export function setCullMul(geo: THREE.BufferGeometry, muls: ArrayLike<number>, instanced: boolean): void {
  const a = Float32Array.from(muls as ArrayLike<number>); geo.setAttribute('aCullMul', instanced ? new THREE.InstancedBufferAttribute(a, 1) : new THREE.BufferAttribute(a, 1));
}

/** t969u: windows fitted to the REAL facade: rays from outside each building model hit its walls, so a window sits on a wall
 * (never in the air beside a porch, roof overhang or an L-shaped plan, never inside), facing out, and is culled with its building. */
export interface WindowTpl { x: number; y: number; z: number; yaw: number; tower: boolean }
export function fitWindows(slug: string, root: THREE.Object3D): WindowTpl[] {
  const tower = TOWERS.test(slug), house = HOUSES.test(slug); if (!tower && !house) return [];
  root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(root); const sz = bb.getSize(new THREE.Vector3()); const out: WindowTpl[] = [];
  const proc = slug.startsWith('proc-'); // t973u: procedural lots light their REAL modelled glass panes (never boarded/plywood ones) + rays only on glass walls
  if (proc) root.traverse((o: any) => { const pn = o.userData?.pane as [number, number] | undefined; if (!o.isMesh || !pn) return; const b3 = new THREE.Box3().setFromObject(o); const c = b3.getCenter(new THREE.Vector3());
    const half = pn[0] !== 0 ? (b3.max.x - b3.min.x) / 2 : (b3.max.z - b3.min.z) / 2; out.push({ x: c.x + pn[0] * (half + 0.02), y: c.y, z: c.z + pn[1] * (half + 0.02), yaw: Math.atan2(pn[0], pn[1]), tower: false }); });
  const ray = new THREE.Raycaster(); const o = new THREE.Vector3(), dir = new THREE.Vector3(), nW = new THREE.Vector3(); const nm = new THREE.Matrix3();
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const fw = nx !== 0 ? sz.z : sz.x; const half = nx !== 0 ? sz.x / 2 : sz.z / 2; const H = sz.y;
    const floors = tower ? Math.max(1, Math.floor((H - 3) / 3.4)) : (H > 6 ? 2 : 1); const colsN = tower ? Math.max(1, Math.floor(fw / 3.4)) : Math.max(1, Math.min(4, Math.floor(fw / 4)));
    for (let f = 0; f < floors; f++) for (let c = 0; c < colsN; c++) {
      const yy = bb.min.y + (tower ? 3.2 + f * 3.4 + 1.2 : 1.4 + f * 2.8); if (yy > bb.max.y - 0.8) continue;
      const along = ((c + 0.5) / colsN - 0.5) * fw * 0.86; const cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2;
      o.set(nx !== 0 ? cx + nx * (half + 1) : cx + along, yy, nz !== 0 ? cz + nz * (half + 1) : cz + along); dir.set(-nx, 0, -nz); ray.set(o, dir); ray.far = 1 + half * 2;
      const hit = ray.intersectObject(root, true).find((h) => !h.object.userData.noWin); if (proc && hit && !String(((hit.object as THREE.Mesh).material as THREE.Material).name).includes('glass')) continue; if (!hit || !hit.face) continue;
      nm.getNormalMatrix(hit.object.matrixWorld); nW.copy(hit.face.normal).applyMatrix3(nm).normalize(); if (Math.abs(nW.y) > 0.35 || nW.x * nx + nW.z * nz < 0.6) continue; // a wall facing out, not a roof
      out.push({ x: hit.point.x + nx * 0.06, y: hit.point.y, z: hit.point.z + nz * 0.06, yaw: Math.atan2(nx, nz), tower }); } }
  return out;
}
export function buildFittedWindows(places: Map<string, Place[]>, tpls: Map<string, WindowTpl[]>, cullMul: Map<string, number>, density: number): { mesh: THREE.InstancedMesh; setNight(k: number): void; dispose(): void } {
  const r = rng(918); const mats: THREE.Matrix4[] = []; const cols: THREE.Color[] = []; const muls: number[] = [];
  const tint = () => { const u = r(); return u < 0.45 ? new THREE.Color(1.0, 0.7, 0.4) : u < 0.78 ? new THREE.Color(1.0, 0.8, 0.56) : u < 0.92 ? new THREE.Color(0.95, 0.9, 0.8) : u < 0.97 ? new THREE.Color(0.7, 0.8, 1.0) : new THREE.Color(0.5, 0.62, 1.0); };
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), L = new THREE.Vector3();
  for (const [slug, ps] of places) { const tp = tpls.get(slug); if (!tp || !tp.length) continue; const mul = cullMul.get(slug) ?? 1;
    for (const p of ps) { const cs = Math.cos(p.rotY), sn = Math.sin(p.rotY); const sc = p.scale;
      for (const w of tp) { if (r() > (w.tower ? 0.3 : 0.26) * density) continue;
        L.set(w.x * sc, w.y * sc, w.z * sc); const wx = p.x + L.x * cs + L.z * sn, wz = p.z - L.x * sn + L.z * cs;
        M.compose(P.set(wx, (p.y ?? 0) + L.y, wz), Q.setFromAxisAngle(UP, p.rotY + w.yaw), S.set(w.tower ? 1.05 : 0.7, w.tower ? 1.3 : 0.9, 1)); mats.push(M.clone());
        cols.push(tint().multiplyScalar(0.3 + r() * r() * 0.6)); muls.push(mul); } } }
  const g = new THREE.PlaneGeometry(1, 1); const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.05, 1.05, 1.05), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.FrontSide, fog: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  setCullMul(g, muls.length ? muls : [1], true); distCull(m, true);
  const mesh = new THREE.InstancedMesh(g, m, Math.max(1, mats.length)); mats.forEach((x, i) => { mesh.setMatrixAt(i, x); mesh.setColorAt(i, cols[i]); }); mesh.count = mats.length; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 1; mesh.name = 'windows';
  return { mesh, setNight(k) { m.opacity = Math.min(0.92, k); mesh.visible = k > 0.02; }, dispose() { g.dispose(); m.dispose(); mesh.dispose(); } };
}
