/**
 * Static-part merge for the ride models (3D upgrade perf, Nov 30). The CC0 car files are authored as many small parts
 * (limo 134 meshes / 65 materials, supercar 106): each is a draw call, twice with the shadow pass. After a ride is set
 * up (paint, lamps, glass, rider fit: everything that looks parts up by name), the parts that never move on their own
 * are baked into one mesh per look-alike material. Anything that animates (wheels, rotors, steering, pedals, landing
 * gear), skinned / morphed meshes, additive glows, blinking lamps and parts with children are left as they are.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
/** materials that would draw identically share a key (paint is cloned per part, so uuids differ) */
export function materialKey(m: any): string {
  const tex = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'clearcoatNormalMap'].map((k) => m[k]?.uuid ?? '-').join(',');
  return [m.type, m.name, m.color?.getHexString?.() ?? '', m.emissive?.getHexString?.() ?? '', r4(m.emissiveIntensity ?? 0), r4(m.metalness ?? 0), r4(m.roughness ?? 0), r4(m.opacity ?? 1),
    m.transparent ? 1 : 0, m.depthWrite ? 1 : 0, m.side, m.blending, m.toneMapped ? 1 : 0, r4(m.envMapIntensity ?? 1), r4(m.clearcoat ?? 0), r4(m.clearcoatRoughness ?? 0), m.vertexColors ? 1 : 0,
    m.alphaTest ?? 0, (m.clippingPlanes ?? []).length, tex].join('|');
}

/** a plain float copy of a geometry (quantized / interleaved attributes de-normalized), indexed, in `rel` space */
function bake(src: THREE.BufferGeometry, names: string[], rel: THREE.Matrix4): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const nm of names) {
    const a = src.getAttribute(nm) as THREE.BufferAttribute | THREE.InterleavedBufferAttribute; const n = a.count, s = a.itemSize; const out = new Float32Array(n * s);
    for (let i = 0; i < n; i++) for (let c = 0; c < s; c++) out[i * s + c] = a.getComponent(i, c);
    g.setAttribute(nm, new THREE.BufferAttribute(out, s));
  }
  const cnt = src.getAttribute('position').count;
  const idx = src.index ? Uint32Array.from(src.index.array as ArrayLike<number>) : Uint32Array.from({ length: cnt }, (_, i) => i);
  if (rel.determinant() < 0) for (let i = 0; i + 2 < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } // mirrored part: keep the winding
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.applyMatrix4(rel);
  if (g.getAttribute('normal')) (g.getAttribute('normal') as THREE.BufferAttribute).normalized = false;
  return g;
}

export interface MergeResult { before: number; after: number; groups: number }
/**
 * Merge the static meshes under `root` (in place). `keep`: nodes whose whole subtree must stay separate; `keepMat`:
 * materials animated by reference (blinking lamps). Returns the mesh count before / after.
 */
export function mergeStatic(root: THREE.Object3D, keep: Iterable<THREE.Object3D | null | undefined>, keepMat: Set<THREE.Material> = new Set()): MergeResult {
  const skip = new Set<THREE.Object3D>(); for (const k of keep) if (k) skip.add(k);
  root.updateMatrixWorld(true); const inv = root.matrixWorld.clone().invert();
  const groups = new Map<string, { mat: THREE.Material; meshes: THREE.Mesh[]; names: string[] }>(); let before = 0;
  const visit = (o: THREE.Object3D) => {
    if (skip.has(o) || !o.visible) { o.traverse((n: any) => { if (n.isMesh) before++; }); return; }
    const n = o as any;
    if (n.isMesh) {
      before++;
      const m = n.material as THREE.Material; const g = n.geometry as THREE.BufferGeometry;
      const ok = !n.isSkinnedMesh && !n.isInstancedMesh && !Array.isArray(m) && m && !keepMat.has(m) && m.blending !== THREE.AdditiveBlending
        && !Object.keys(g.morphAttributes ?? {}).length && n.children.length === 0 && g.getAttribute('position') && !g.groups?.length;
      if (ok) { const names = Object.keys(g.attributes).filter((a) => a !== 'tangent').sort(); const key = materialKey(m) + '#' + names.join(',');
        const e = groups.get(key); if (e) e.meshes.push(n); else groups.set(key, { mat: m, meshes: [n], names }); }
    }
    for (const c of o.children.slice()) visit(c);
  };
  visit(root);
  let removed = 0, added = 0;
  const rel = new THREE.Matrix4();
  for (const { mat, meshes, names } of groups.values()) {
    if (meshes.length < 2) continue;
    const parts = meshes.map((n) => bake(n.geometry, names, rel.multiplyMatrices(inv, n.matrixWorld)));
    const merged = mergeGeometries(parts, false); for (const p of parts) p.dispose(); if (!merged) continue;
    merged.computeBoundingBox(); merged.computeBoundingSphere();
    const mesh = new THREE.Mesh(merged, mat); mesh.name = `merged:${mat.name}`; mesh.layers.mask = meshes[0].layers.mask; mesh.renderOrder = meshes[0].renderOrder;
    mesh.castShadow = meshes.some((n) => n.castShadow); mesh.receiveShadow = meshes.some((n) => n.receiveShadow);
    root.add(mesh); added++;
    for (const n of meshes) { n.removeFromParent(); removed++; }
  }
  return { before, after: before - removed + added, groups: added };
}
