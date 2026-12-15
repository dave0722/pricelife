/**
 * t1086u (SPEC-flight): the runner's aerial obstacle system. Real-scale structures across the flight corridor, each a set of
 * axis-aligned collision boxes that match its visible members (so you can judge passing above / below / around), placed in
 * low / mid / high altitude bands. Coordinates: x = metres across the road (centre 0), y = metres relative to the heli's base
 * flight height (the runner's yA; base ~ 7.6 m above the ground), z = metres along the road (depth hl each side of the row).
 * Kinds:
 *   boom   tower-crane boom spanning the low path (climb over it), mast + counter-jib outside the road
 *   deck   suspended work platform at mid height covering one side (go round, over or under)
 *   lines  high-voltage lines (3 conductors) spanning the road between two pylons at high altitude (stay under or hop over)
 *   tower  a tall comm / office tower in one lane, ground to above the ceiling (steer around)
 *   gate   a big ring gate (fly through the hole; the ring itself collides)
 *   drone  a quadrotor drone at a given cell (small, scattered)
 * Never all avoidable at one altitude: boom blocks low, lines block high, deck mid, tower everything in its lane.
 */
import * as THREE from 'three';

export type AirKind = 'boom' | 'deck' | 'lines' | 'tower' | 'gate'; // 'tower' = the airborne floating hazard (t1097u): an ad blimp or a hot-air balloon in one lane at a flight band (no building on the road)
export interface AirPart { x: number; hw: number; h0: number; h1: number }
export interface AirSpec { kind: AirKind; variant: string; parts: AirPart[]; hl: number; coinSafe: (x: number, y: number) => boolean }
/** flight corridor (relative to base flight height): -5 = ~2.6 m above the ground, +30 = ~38 m */
export const AIR_YMIN = -5, AIR_YMAX = 30;
/** collectible / drone altitudes across the corridor (low, low-mid, mid, mid-high, high) */
export const AIR_ALTS = [-3, 4, 11, 18, 25];
const EDGE = 12.5;

export function airSpec(kind: AirKind, rnd: () => number, laneXs: number[]): AirSpec {
  const parts: AirPart[] = []; let variant = ''; let hl = 1.2;
  if (kind === 'boom') { const top = 2 + Math.floor(rnd() * 3) * 2; variant = 'b' + top; parts.push({ x: 0, hw: EDGE + 4, h0: top - 2.6, h1: top }); hl = 1.3; } // boom bottom ~ just above ground -> top +2..+6: climb above
  else if (kind === 'deck') { const side = rnd() < 0.5 ? -1 : 1; const y0 = 9 + Math.floor(rnd() * 2) * 4; variant = 'd' + side + y0; parts.push({ x: side * 6.5, hw: 7.5, h0: y0, h1: y0 + 2.2 }); hl = 7; }
  else if (kind === 'lines') { const y0 = 16 + Math.floor(rnd() * 2) * 4; variant = 'l' + y0; for (const dy of [0, 1.6, 3.2]) parts.push({ x: 0, hw: EDGE + 6, h0: y0 + dy - 0.25, h1: y0 + dy + 0.25 }); hl = 0.6; }
  else if (kind === 'tower') { const lx = laneXs[Math.floor(rnd() * laneXs.length)]; const balloon = rnd() < 0.45; const cy = [-1, 6, 13, 20][Math.floor(rnd() * 4)] + (balloon ? 2 : 0); variant = (balloon ? 'B' : 'Z') + lx.toFixed(1) + ':' + cy;
    if (balloon) { parts.push({ x: lx, hw: 3.6, h0: cy, h1: cy + 7.6 }, { x: lx, hw: 1.1, h0: cy - 2.6, h1: cy }); hl = 3.8; } /* envelope + basket */
    else { parts.push({ x: lx, hw: 3.4, h0: cy - 2.6, h1: cy + 2.6 }, { x: lx, hw: 4.6, h0: cy - 3.4, h1: cy - 1.6 }); hl = 9; } /* hull; the side ad panels reach +-4.6 m */ }
  else { const lx = laneXs[1 + Math.floor(rnd() * Math.max(1, laneXs.length - 2))]; const cy = 4 + Math.floor(rnd() * 3) * 7; variant = 'g' + lx.toFixed(1) + ':' + cy; const R = 5.5, t = 0.7;
    parts.push({ x: lx, hw: R + t, h0: cy + R - t, h1: cy + R + t }, { x: lx, hw: R + t, h0: cy - R - t, h1: cy - R + t }, { x: lx - R, hw: t, h0: cy - R, h1: cy + R }, { x: lx + R, hw: t, h0: cy - R, h1: cy + R }); hl = 0.7; }
  const coinSafe = (x: number, y: number) => !parts.some((p) => Math.abs(x - p.x) < p.hw + 1.2 && y > p.h0 - 1.6 && y < p.h1 + 1.6);
  return { kind, variant, parts, hl, coinSafe };
}

const mats = new Map<string, THREE.Material>();
const mat = (k: string, c: string, e = 0) => { let m = mats.get(k); if (!m) { m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: k === 'steel' || k === 'yellow' ? 0.5 : 0.1, emissive: e ? new THREE.Color(c) : undefined, emissiveIntensity: e }); mats.set(k, m); } return m; };
const box = (g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); g.add(o); return o; };
const cyl = (g: THREE.Group, r: number, h: number, x: number, y: number, z: number, m: THREE.Material, rx = 0, rz = 0) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), m); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); g.add(o); return o; };
/** lattice truss between two x ends at height y (boom / jib / pylon arms): chords + diagonals */
function truss(g: THREE.Group, x0: number, x1: number, y0: number, h: number, d: number, m: THREE.Material) {
  const L = x1 - x0, cx = (x0 + x1) / 2; for (const yy of [y0, y0 + h]) for (const zz of [-d / 2, d / 2]) cyl(g, 0.12, L, cx, yy, zz, m, 0, Math.PI / 2);
  const n = Math.max(2, Math.round(L / h)); for (let i = 0; i < n; i++) { const xa = x0 + (i * L) / n, xb = x0 + ((i + 1) * L) / n; const len = Math.hypot(xb - xa, h); const ang = Math.atan2(h, xb - xa) * (i % 2 ? -1 : 1);
    for (const zz of [-d / 2, d / 2]) cyl(g, 0.08, len, (xa + xb) / 2, y0 + h / 2, zz, m, 0, Math.PI / 2 - ang); }
}
const lamp = (g: THREE.Group, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), mat('lamp', '#ff2a2a', 2.5)); o.position.set(x, y, z); o.name = 'blink'; g.add(o); };

/** the visible model, built in item-local coordinates (x across, y relative to base flight height, z along -forward) */
// ---- CC0 models (public/road/gfx, ASSETS.md) for the aerial hazards: loaded through the road scene's KTX2 GLTF loader. A structure
// keeps its procedural collision boxes; a model is scaled to exactly the box it dresses (tower: footprint x height; pylon: height;
// drone: the collider width), so what you see is what you hit. Until the models load (or if one fails) the procedural build stands in.
const AIR_FILES = { pylon: 'power-pylon', office: 'office-tower', drone: 'quad-rotor-recon-drone' } as const; type AirModel = keyof typeof AIR_FILES;
const airTpl: Partial<Record<AirModel, THREE.Object3D>> = {}; let airLoadStarted = false;
export function setAirLoader(load: (u: string) => Promise<any>, base: string) { if (airLoadStarted) return; airLoadStarted = true;
  for (const k of Object.keys(AIR_FILES) as AirModel[]) load(base + 'gfx/' + AIR_FILES[k] + '.glb').then((g) => { const o = g.scene || g.scenes?.[0]; if (o) { o.traverse((n: any) => { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } }); airTpl[k] = o; } }).catch((e) => console.warn('air model', k, e)); }
export const airModelsReady = () => !!(airTpl.pylon && airTpl.office && airTpl.drone);
const _b = new THREE.Box3(), _s = new THREE.Vector3(), _c = new THREE.Vector3();
/** a clone of model k scaled to w x h x d (any of them 0 = keep the uniform scale of the others) with its base centre at (x, y0, z) */
export function airModel(k: AirModel, w: number, h: number, d: number, x = 0, y0 = 0, z = 0): THREE.Object3D | null { const t = airTpl[k]; if (!t) return null; const o = t.clone(true); o.updateMatrixWorld(true); _b.setFromObject(o); _b.getSize(_s);
  const u = h ? h / _s.y : w ? w / _s.x : d / _s.z; o.scale.set(w ? w / _s.x : u, h ? h / _s.y : u, d ? d / _s.z : u); o.updateMatrixWorld(true); _b.setFromObject(o); _b.getCenter(_c);
  o.position.set(x - _c.x, y0 - _b.min.y, z - _c.z); const g = new THREE.Group(); g.add(o); return g; }
export function buildAir(s: AirSpec, groundY: number): THREE.Group {
  const g = new THREE.Group(); const steel = mat('steel', '#59616e'), yellow = mat('yellow', '#e8b21c'), concrete = mat('conc', '#8b8f96'), glass = mat('glass', '#27405e', 0.15), wire = mat('wire', '#1b1b1f');
  const p0 = s.parts[0];
  if (s.kind === 'boom') { const side = 1; const mx = side * (EDGE + 6); // mast just off the road; boom (jib) across the low path; counter-jib + weights; trolley + hook
    truss(g, -(EDGE + 4), EDGE + 4, p0.h0, p0.h1 - p0.h0, 2.2, yellow);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) cyl(g, 0.16, p0.h1 - groundY + 14, mx + dx * 1.0, (groundY + p0.h1 + 14) / 2, dz * 1.0, yellow);
    box(g, 3.2, 2.4, 3.2, mx, p0.h1 + 1.2, 0, mat('cab', '#d9dde3')); truss(g, mx, mx + 12, p0.h1 - 2.4, 2.2, 2.0, yellow); box(g, 3, 3, 2.6, mx + 11, p0.h1 - 3.5, 0, concrete);
    cyl(g, 0.05, 6, -3, p0.h0 - 3, 0, wire); box(g, 1.2, 0.8, 1.2, -3, p0.h0 - 6.4, 0, yellow); lamp(g, -(EDGE + 4), p0.h1 + 0.4, 0); lamp(g, mx, p0.h1 + 15, 0); }
  else if (s.kind === 'deck') { box(g, p0.hw * 2, p0.h1 - p0.h0, 14, p0.x, (p0.h0 + p0.h1) / 2, 0, concrete); // suspended platform + rails + hanging cables to a gantry far above
    for (const zz of [-6.8, 6.8]) box(g, p0.hw * 2, 1.1, 0.1, p0.x, p0.h1 + 0.55, zz, yellow);
    for (const xx of [p0.x - p0.hw + 0.3, p0.x + p0.hw - 0.3]) for (const zz of [-6.5, 6.5]) cyl(g, 0.06, 40, xx, p0.h1 + 20, zz, wire);
    lamp(g, p0.x - p0.hw, p0.h0, 7); lamp(g, p0.x + p0.hw, p0.h0, 7); }
  else if (s.kind === 'lines') { const top = s.parts[s.parts.length - 1].h1; for (const sx of [-1, 1]) { const px = sx * (EDGE + 8); const pm = airModel('pylon', 0, top + 3 - groundY, 0, px, groundY, 0); if (pm) { g.add(pm); continue; } // two lattice pylons, conductors sag slightly
      for (const dx of [-1.6, 1.6]) for (const dz of [-1.2, 1.2]) cyl(g, 0.18, top - groundY + 6, px + dx, (groundY + top + 6) / 2, dz, steel);
      for (const p of s.parts) { box(g, 7, 0.3, 0.3, px, p.h1 + 0.4, 0, steel); } }
    for (const p of s.parts) { const c = cyl(g, 0.09, (EDGE + 8) * 2, 0, (p.h0 + p.h1) / 2, 0, wire, 0, Math.PI / 2); c.scale.set(2.2, 1, 2.2); for (const xx of [-8, 0, 8]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), mat('ball', '#ff6a1a', 0.3)); b.position.set(xx, (p.h0 + p.h1) / 2, 0); g.add(b); } } }
  else if (s.kind === 'tower') { const p = s.parts[0]; const balloon = s.variant[0] === 'B'; // t1097u: floating hazards over the street (procedural; no CC0 blimp / balloon in public/road/gfx)
    if (balloon) { const env = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat('balloon', '#ff5a3c')); env.scale.set(3.6, 3.8, 3.6); env.position.set(p.x, p.h0 + 3.8, 0); g.add(env);
      const band = new THREE.Mesh(new THREE.SphereGeometry(1.01, 20, 16, 0, Math.PI * 2, Math.PI * 0.38, Math.PI * 0.2), mat('balloonB', '#ffd23f')); band.scale.copy(env.scale); band.position.copy(env.position); g.add(band);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 2.0), mat('wicker', '#8a5a2b')); basket.position.set(p.x, s.parts[1].h0 + 0.8, 0); g.add(basket);
      for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) { const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 4), mat('rope', '#d8c8a0')); rope.position.set(p.x + dx, p.h0 - 1.2, dz); g.add(rope); } }
    else { const cy = (p.h0 + p.h1) / 2; const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat('blimp', '#dfe6f2', 0.05)); hull.scale.set(3.2, 2.6, 9); hull.position.set(p.x, cy, 0); g.add(hull);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 1, 24, 1, true), mat('blimpS', '#7b3cff', 0.4)); stripe.rotation.x = Math.PI / 2; stripe.scale.set(3.25, 5.5, 2.65); stripe.position.set(p.x, cy, 0); g.add(stripe);
      for (const sx of [-1, 1]) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 2.6), mat('fin', '#ff3fa4', 0.3)); fin.position.set(p.x, cy + 1.9, 7.2); if (sx < 0) { fin.position.y = cy; fin.rotation.z = Math.PI / 2; fin.scale.set(1, 1, 1); fin.position.x = p.x + sx * 0 ; } g.add(fin);
        const ad = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.6, 10.5), mat('ad', '#19e6ff', 1.4)); ad.position.set(p.x + sx * 4.35, cy - 2.5 + 0.0, 0.3); g.add(ad); }
      const gond = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 3.2), mat('gond', '#2a2d33')); gond.position.set(p.x, cy - 2.9, 0.5); g.add(gond);
      // t1097u: seen nose-on from the chase camera the hull reads as a ball: a tail-facing neon ad board + big tail fins + nose lamp make it read as a blimp
      const tailAd = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 0.3), mat('adT', '#19e6ff', 1.4)); tailAd.position.set(p.x, cy - 0.2, 8.6); g.add(tailAd);
      const tailTxt = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.12), mat('adTT', '#ffffff', 2.2)); tailTxt.position.set(p.x, cy - 0.2, 8.8); g.add(tailTxt);
      for (const [fx, fy, rz] of [[0, 1, 0], [0, -1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]] as const) { const tf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 2.2), mat('fin', '#ff3fa4', 0.3)); tf.rotation.z = rz; tf.position.set(p.x + fx * 2.6, cy + fy * 2.4, 7.4); g.add(tf); }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat('nose', '#ff3b3b', 2)); nose.position.set(p.x, cy, -9); g.add(nose); } }
  else { const [top, , left, right] = s.parts; const cy = (top.h0 + top.h1) / 2 - 5.5 + 0.0; const cx = (left.x + right.x) / 2; const R = 5.5; // ring gate on a mast
    const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.6, 10, 40), mat('ring', '#22e6ff', 0.9)); ring.position.set(cx, cy, 0); ring.visible = false; /* David 12/15: no blue ring on flying-mode gate obstacles; collider parts unchanged */
    const rim = new THREE.Mesh(new THREE.TorusGeometry(R + 0.75, 0.18, 6, 40), mat('rim', '#ffd23f', 0.6)); rim.position.set(cx, cy, 0); g.add(rim);
    cyl(g, 0.3, cy - R - groundY, cx, (groundY + cy - R) / 2, 0, steel); }
  g.userData.air = s.kind; return g;
}
/** blink warning lamps (light animation only) */
export function animAir(g: THREE.Object3D, t: number) { const on = Math.sin(t * 6) > 0; g.traverse((o) => { if (o.name === 'blink') o.visible = on; }); }
