/**
 * CH-47 Chinook (David, Nov 28 11:40 PM): the helicopter ride, built procedurally in three.js (no outside art, so no
 * licence question). Tandem counter-rotating 3-blade rotors (front low over the cockpit, rear high on the aft pylon),
 * long boxy fuselage with rounded corners, side fuel sponsons, twin aft engines, rear loading ramp, fixed quad gear.
 * Glossy navy paint (material 'paint_navy', so the garage paint / gold tint applies) with neon cyan / magenta trim.
 *
 * Optimised: every static part is merged into one geometry per material (paint, dark metal, glass, neon cyan, neon
 * magenta, tyres = 6 draw calls) plus 2 rotor groups (blades + hub) that spin; ~4k triangles; shared materials.
 * Model space: +Z is the nose, Y up, wheels on y = 0 (the scene re-centres and grounds it from its bounding box).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const LEN = 10.6; // fuselage length (m, ride scale: the real one is 15.5 m; the whole ride is scaled like the old heli)
const FW = 2.25, FH = 2.15, R = 0.48; // fuselage cross-section width / height / corner radius
const BELLY = 0.55; // fuselage floor above the ground (gear height)
const ROTOR_R = 4.3;

function roundRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape(); const x = -w / 2, y = 0;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
}
/** an extruded rounded box along z, from z0 to z1 */
function tube(w: number, h: number, r: number, z0: number, z1: number, y0: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(roundRect(w, h, r), { depth: z1 - z0, bevelEnabled: false, curveSegments: 3 });
  g.translate(0, y0, z0); return g.toNonIndexed();
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, rx = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(x, y, z); return g.toNonIndexed(); };
const cyl = (r0: number, r1: number, h: number, seg: number, x: number, y: number, z: number, axis: 'x' | 'y' | 'z' = 'y') => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); if (axis === 'x') g.rotateZ(Math.PI / 2); if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return g.toNonIndexed(); };
const strip = (g: THREE.BufferGeometry[]) => g.map((x) => { const y = x.index ? x.toNonIndexed() : x; for (const k of Object.keys(y.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') y.deleteAttribute(k); return y; });
const merged = (parts: THREE.BufferGeometry[]) => { const g = mergeGeometries(strip(parts)); g.computeBoundingBox(); g.computeBoundingSphere(); return g; };

let mats: Record<string, THREE.MeshStandardMaterial> | null = null;
function materials() {
  if (mats) return mats;
  const m = (name: string, p: THREE.MeshStandardMaterialParameters) => { const x = new THREE.MeshStandardMaterial(p); x.name = name; return x; };
  mats = {
    paint: m('paint_navy', { color: 0x1d2b5e, metalness: 0.55, roughness: 0.28, envMapIntensity: 1.3 }),
    dark: m('trim_dark', { color: 0x15161c, metalness: 0.7, roughness: 0.35 }),
    glass: m('glass_canopy', { color: 0x0b1626, metalness: 0.9, roughness: 0.06, envMapIntensity: 2 }),
    cyan: m('neon_cyan', { color: 0x0a2a33, emissive: new THREE.Color(0.25, 1.9, 2.4), emissiveIntensity: 1, roughness: 0.4 }),
    pink: m('neon_pink_light', { color: 0x33081f, emissive: new THREE.Color(2.4, 0.3, 1.6), emissiveIntensity: 1, roughness: 0.4 }),
    tyre: m('tyre', { color: 0x0c0c0e, metalness: 0, roughness: 0.85 }),
    blade: m('rotor_blade', { color: 0x22252e, metalness: 0.6, roughness: 0.32 }),
  };
  return mats;
}

function rotor(name: string, spinDir: 1 | -1, phase: number): THREE.Object3D {
  const M = materials(); const g = new THREE.Group(); g.name = name;
  const blades: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) { const b = new THREE.BoxGeometry(0.32, 0.05, ROTOR_R); b.translate(0, 0, ROTOR_R / 2 + 0.25); b.rotateX(spinDir * 0.035); b.rotateY(phase + (i * Math.PI * 2) / 3); blades.push(b.toNonIndexed()); }
  const tips: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) { const t = new THREE.BoxGeometry(0.33, 0.055, 0.35); t.translate(0, 0, ROTOR_R + 0.08); t.rotateY(phase + (i * Math.PI * 2) / 3); tips.push(t.toNonIndexed()); }
  g.add(new THREE.Mesh(merged(blades), M.blade));
  g.add(new THREE.Mesh(merged([cyl(0.32, 0.38, 0.42, 12, 0, 0, 0), cyl(0.12, 0.12, 0.5, 8, 0, -0.35, 0)]), M.dark));
  g.add(new THREE.Mesh(merged(tips), M.cyan)); // glowing blade tips trace the rotor disc in the neon look
  return g;
}

export function buildChinook(): THREE.Object3D {
  const M = materials(); const root = new THREE.Group(); root.name = 'chinook';
  const zN = LEN / 2, zT = -LEN / 2; // nose / tail ends of the cabin box
  const paint: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [], glass: THREE.BufferGeometry[] = [], cyan: THREE.BufferGeometry[] = [], pink: THREE.BufferGeometry[] = [], tyre: THREE.BufferGeometry[] = [];
  // cabin: the long rounded box, a slightly narrower cockpit section at the front, a tapered nose
  paint.push(tube(FW, FH, R, zT + 1.2, zN - 1.6, BELLY));
  paint.push(tube(FW * 0.96, FH * 0.92, R * 0.9, zN - 1.6, zN - 0.35, BELLY + 0.02));
  { const n = new THREE.SphereGeometry(1, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2); n.rotateX(Math.PI / 2); n.scale(FW * 0.47, FH * 0.42, 0.95); n.translate(0, BELLY + FH * 0.42, zN - 0.35); paint.push(n.toNonIndexed()); }
  // cockpit glass: the wrap-around windscreen and the chin windows
  glass.push(box(FW * 0.86, 0.62, 0.9, 0, BELLY + FH * 0.66, zN - 0.32, -0.42));
  glass.push(box(FW + 0.02, 0.5, 1.0, 0, BELLY + FH * 0.66, zN - 1.05));
  glass.push(box(FW * 0.6, 0.32, 0.4, 0, BELLY + 0.35, zN + 0.32, 0.5));
  // cabin windows down both sides
  for (let i = 0; i < 5; i++) glass.push(box(FW + 0.02, 0.34, 0.42, 0, BELLY + FH * 0.62, zN - 2.6 - i * 1.15));
  // aft section: the body steps up into the tall rear pylon that carries the rear rotor
  paint.push(tube(FW, FH, R, zT, zT + 1.25, BELLY + 0.18));
  paint.push(tube(1.1, 1.55, 0.35, zT - 0.15, zT + 2.6, BELLY + FH - 0.2));
  // rear loading ramp: an angled slab under the tail (closed in flight)
  paint.push(box(FW * 0.92, 0.12, 1.5, 0, BELLY + 0.55, zT - 0.45, -0.5));
  dark.push(box(FW * 0.8, 0.04, 1.3, 0, BELLY + 0.6, zT - 0.5, -0.5));
  // front rotor pylon over the cockpit
  paint.push(tube(0.9, 0.55, 0.25, zN - 2.9, zN - 1.2, BELLY + FH - 0.15));
  // the long dorsal walkway / drive-shaft fairing joining the two pylons
  paint.push(tube(0.7, 0.32, 0.14, zT + 1.5, zN - 2.4, BELLY + FH - 0.08));
  // twin engines on the aft pylon
  for (const sx of [-1, 1]) { dark.push(cyl(0.34, 0.3, 2.0, 12, sx * 0.85, BELLY + FH + 0.55, zT + 1.0, 'z')); cyan.push(cyl(0.22, 0.22, 0.06, 12, sx * 0.85, BELLY + FH + 0.55, zT - 0.02, 'z')); }
  // side fuel sponsons along the lower cabin
  for (const sx of [-1, 1]) { const s = new THREE.CapsuleGeometry(0.36, 4.6, 3, 10); s.rotateX(Math.PI / 2); s.scale(0.85, 1, 1); s.translate(sx * (FW / 2 + 0.22), BELLY + 0.42, -0.4); paint.push(s.toNonIndexed()); }
  // neon trim: a cyan line along each flank and round the nose, magenta nav strips on the sponsons
  for (const sx of [-1, 1]) { cyan.push(box(0.03, 0.06, LEN - 1.4, sx * (FW / 2 + 0.005), BELLY + FH * 0.42, -0.3)); pink.push(box(0.03, 0.05, 3.6, sx * (FW / 2 + 0.53), BELLY + 0.5, -0.4)); }
  cyan.push(box(0.06, 0.06, 1.2, 0, BELLY + FH + 0.1, zT + 0.6));
  // fixed quad landing gear: two forward, two aft on the sponsons
  for (const [z, sx] of [[zN - 2.0, -1], [zN - 2.0, 1], [zT + 1.6, -1], [zT + 1.6, 1]] as [number, number][]) {
    const x = sx * (FW / 2 + 0.18); dark.push(box(0.12, BELLY, 0.12, x, BELLY / 2 + 0.12, z));
    tyre.push(cyl(0.3, 0.3, 0.22, 14, x, 0.3, z, 'x')); dark.push(cyl(0.14, 0.14, 0.24, 8, x, 0.3, z, 'x'));
  }
  // nav lights: red / green wingtips on the sponsons, a white tail light (scene.ts LIGHT_RE makes them glow)
  const add = (geo: THREE.BufferGeometry[], mat: THREE.Material, name: string) => { const m = new THREE.Mesh(merged(geo), mat); m.name = name; root.add(m); return m; };
  add(paint, M.paint, 'fuselage'); add(dark, M.dark, 'trim'); add(glass, M.glass, 'glass_canopy'); add(cyan, M.cyan, 'neon_trim'); add(pink, M.pink, 'neon_nav'); add(tyre, M.tyre, 'gear_wheels');
  // the two rotors: the front one turns one way, the rear one the other (tandem rotors cancel each other's torque)
  const front = rotor('rotor_front', 1, 0); front.position.set(0, BELLY + FH + 0.68, zN - 2.05); root.add(front);
  const rear = rotor('rotor_rear', -1, Math.PI / 3); rear.position.set(0, BELLY + FH + 1.6, zT + 1.05); root.add(rear);
  return root;
}
