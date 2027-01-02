/**
 * PRICELIFE AERIAL OBSTACLE SYSTEM (v5 Cinematic — Blender-sculpted flying craft, ZERO circle/ring loops).
 * Real-scale airborne traffic & hazards across the flight corridor, each with exact AABB collision boxes
 * matching its visible model so players can cleanly dodge left/right/above/below.
 *
 * Flying vehicle kinds (Blender GLBs in public/road/models/air/):
 *   flycar    — Futuristic flying car (oncoming or low-flying lane hazard)
 *   hover     — Compact hover vehicle (agile mid-altitude or dual-lane formation with guaranteed safe gap)
 *   cruiser   — Larger airborne traffic craft (wide silhouette, clear altitude dodge)
 *   airdrone  — Heavy cargo delivery drone (low/mid-height precision dodge)
 *   transport — Futuristic VTOL transport craft (large high-visibility airborne hauler)
 * Plus clean non-loop structural hazards: boom, deck, lines, tower (blimp/balloon).
 */
import * as THREE from 'three';

export type AirKind =
  | 'boom'
  | 'deck'
  | 'lines'
  | 'tower'
  | 'flycar'
  | 'hover'
  | 'cruiser'
  | 'airdrone'
  | 'transport';

export interface AirPart { x: number; hw: number; h0: number; h1: number }
export interface AirSpec {
  kind: AirKind;
  variant: string;
  parts: AirPart[];
  hl: number;
  coinSafe: (x: number, y: number) => boolean;
  craftYaw?: number;
}

/** flight corridor relative to the base flight height; the road is 7.6 m below that base.
 *  Cruise is 25 m above the road, with manual flight from 17 m to 35 m. */
export const AIR_CRUISE = 17.4;
export const AIR_YMIN = 9.4, AIR_YMAX = 27.4;
/** collectible / drone altitudes across the corridor, centred on the default cruise height */
export const AIR_ALTS = [-7, -3.5, 0, 4, 8].map((d) => AIR_CRUISE + d);
const AIR_SHIFT = AIR_CRUISE - 11;
const EDGE = 12.5;

export function airSpec(kind: AirKind, rnd: () => number, laneXs: number[]): AirSpec {
  const parts: AirPart[] = [];
  let variant = '';
  let hl = 1.2;
  let craftYaw = 0;

  if (kind === 'boom') {
    const top = 2 + Math.floor(rnd() * 3) * 2;
    variant = 'b' + top;
    parts.push({ x: 0, hw: EDGE + 4, h0: top - 2.6, h1: top });
    hl = 1.3;
  } else if (kind === 'deck') {
    const side = rnd() < 0.5 ? -1 : 1;
    const y0 = 9 + Math.floor(rnd() * 2) * 4;
    variant = 'd' + side + y0;
    parts.push({ x: side * 6.5, hw: 7.5, h0: y0, h1: y0 + 2.2 });
    hl = 7;
  } else if (kind === 'lines') {
    const y0 = 16 + Math.floor(rnd() * 2) * 4;
    variant = 'l' + y0;
    for (const dy of [0, 1.6, 3.2]) parts.push({ x: 0, hw: EDGE + 6, h0: y0 + dy - 0.25, h1: y0 + dy + 0.25 });
    hl = 0.6;
  } else if (kind === 'tower') {
    const lx = laneXs[Math.floor(rnd() * laneXs.length)];
    const balloon = rnd() < 0.45;
    const cy = [-1, 6, 13, 20][Math.floor(rnd() * 4)] + (balloon ? 2 : 0);
    variant = (balloon ? 'B' : 'Z') + lx.toFixed(1) + ':' + cy;
    if (balloon) {
      parts.push({ x: lx, hw: 3.6, h0: cy, h1: cy + 7.6 }, { x: lx, hw: 1.1, h0: cy - 2.6, h1: cy });
      hl = 3.8;
    } else {
      parts.push({ x: lx, hw: 3.4, h0: cy - 2.6, h1: cy + 2.6 }, { x: lx, hw: 4.6, h0: cy - 3.4, h1: cy - 1.6 });
      hl = 9;
    }
  } else if (kind === 'flycar') {
    // Low/mid futuristic flying car — single oncoming or crossing formation
    const crossing = rnd() < 0.3;
    const lx = laneXs[Math.floor(rnd() * laneXs.length)];
    const cy = [-2, 3, 9, 15][Math.floor(rnd() * 4)];
    craftYaw = crossing ? (rnd() < 0.5 ? Math.PI * 0.42 : -Math.PI * 0.42) : 0;
    variant = 'fc' + (crossing ? 'X' : 'O') + lx.toFixed(1) + ':' + cy;
    parts.push({ x: lx, hw: crossing ? 2.8 : 1.7, h0: cy - 1.1, h1: cy + 1.2 });
    hl = crossing ? 1.8 : 2.9;
  } else if (kind === 'hover') {
    // Dual compact hover formation with guaranteed safe middle/side gap
    const cy = [0, 6, 12, 18][Math.floor(rnd() * 4)];
    const i1 = Math.floor(rnd() * laneXs.length);
    const lx1 = laneXs[i1];
    parts.push({ x: lx1, hw: 1.5, h0: cy - 1.0, h1: cy + 1.1 });
    // Optional second craft separated by at least 2 lanes so there is always a clean safe gap
    if (laneXs.length >= 3 && rnd() < 0.55) {
      const i2 = (i1 + 2) % laneXs.length;
      if (Math.abs(laneXs[i2] - lx1) >= 4.5) {
        parts.push({ x: laneXs[i2], hw: 1.5, h0: cy - 1.0, h1: cy + 1.1 });
      }
    }
    variant = 'hv' + parts.map((p) => p.x.toFixed(1)).join(',') + ':' + cy;
    hl = 2.1;
  } else if (kind === 'cruiser') {
    // Larger airborne traffic craft at mid/high band — wide wings, dodge under/over/around
    const lx = laneXs[Math.floor(rnd() * laneXs.length)];
    const cy = [5, 11, 17, 22][Math.floor(rnd() * 4)];
    variant = 'cr' + lx.toFixed(1) + ':' + cy;
    parts.push({ x: lx, hw: 3.3, h0: cy - 1.4, h1: cy + 1.5 });
    hl = 4.2;
  } else if (kind === 'airdrone') {
    // Delivery drone — low/mid precision obstacle, sometimes paired vertically at different lanes
    const lx = laneXs[Math.floor(rnd() * laneXs.length)];
    const cy = [-2, 4, 10, 16][Math.floor(rnd() * 4)];
    variant = 'dr' + lx.toFixed(1) + ':' + cy;
    parts.push({ x: lx, hw: 1.8, h0: cy - 1.1, h1: cy + 1.1 });
    hl = 1.9;
  } else if (kind === 'transport') {
    // Futuristic VTOL transport craft — unmistakable large silhouette
    const lx = laneXs[Math.floor(rnd() * laneXs.length)];
    const cy = [3, 10, 17][Math.floor(rnd() * 3)];
    variant = 'tr' + lx.toFixed(1) + ':' + cy;
    parts.push({ x: lx, hw: 3.6, h0: cy - 1.8, h1: cy + 2.0 });
    hl = 4.6;
  }

  // Move the entire flight lane up together, so both the visible obstacles and their collision boxes match the new cruise height.
  for (const p of parts) { p.h0 += AIR_SHIFT; p.h1 += AIR_SHIFT; }
  variant += ':h' + AIR_SHIFT.toFixed(1);

  const coinSafe = (x: number, y: number) =>
    !parts.some((p) => Math.abs(x - p.x) < p.hw + 1.2 && y > p.h0 - 1.6 && y < p.h1 + 1.6);
  return { kind, variant, parts, hl, coinSafe, craftYaw };
}

const mats = new Map<string, THREE.Material>();
const mat = (k: string, c: string, e = 0) => {
  let m = mats.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color: c,
      roughness: 0.6,
      metalness: k === 'steel' || k === 'yellow' ? 0.5 : 0.1,
      emissive: e ? new THREE.Color(c) : undefined,
      emissiveIntensity: e,
    });
    mats.set(k, m);
  }
  return m;
};

function box(g: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  o.position.set(x, y, z);
  g.add(o);
  return o;
}
function cyl(g: THREE.Group, r: number, h: number, x: number, y: number, z: number, m: THREE.Material, rx = 0, rz = 0) {
  const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 8), m);
  o.position.set(x, y, z);
  o.rotation.set(rx, 0, rz);
  g.add(o);
  return o;
}
function lamp(g: THREE.Group, x: number, y: number, z: number) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), mat('warn', '#ff3b3b', 2.4));
  o.position.set(x, y, z);
  o.name = 'blink';
  o.userData.attachedFixture = true;
  g.add(o);
}
function truss(g: THREE.Group, x0: number, x1: number, y0: number, h: number, d: number, m: THREE.Material) {
  const len = Math.abs(x1 - x0), cx = (x0 + x1) / 2;
  for (const dy of [0, h]) for (const dz of [-d / 2, d / 2]) box(g, len, 0.18, 0.18, cx, y0 + dy, dz, m);
  const n = Math.max(3, Math.round(len / 3.2));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    for (const dz of [-d / 2, d / 2]) box(g, 0.14, h, 0.14, x, y0 + h / 2, dz, m);
    box(g, 0.14, 0.14, d, x, y0, 0, m);
    box(g, 0.14, 0.14, d, x, y0 + h, 0, m);
  }
}

// CC0 structural models (public/road/gfx) + 5 Blender-sculpted flying craft (public/road/models/air)
const AIR_GFX_FILES = { pylon: 'power-pylon', office: 'office-tower', drone: 'quad-rotor-recon-drone' } as const;
const AIR_CRAFT_FILES = {
  flycar: 'flying-car',
  hover: 'hover-compact',
  cruiser: 'air-cruiser',
  airdrone: 'delivery-drone',
  transport: 'transport-craft',
} as const;
export type AirModel = keyof typeof AIR_GFX_FILES | keyof typeof AIR_CRAFT_FILES;

const airTpl: Partial<Record<AirModel, THREE.Object3D>> = {};
let airLoadStarted = false;

export function setAirLoader(load: (u: string) => Promise<any>, base: string) {
  if (airLoadStarted) return;
  airLoadStarted = true;
  const prep = (k: AirModel, g: any) => {
    const o = g.scene || g.scenes?.[0];
    if (o) {
      o.traverse((n: any) => {
        if (n.isMesh) {
          n.castShadow = false;
          n.receiveShadow = false;
          const m = n.material as THREE.MeshStandardMaterial;
          if (m?.emissive && m.emissive.getHex()) m.emissiveIntensity = Math.max(1.8, m.emissiveIntensity);
        }
      });
      airTpl[k] = o;
    }
  };
  for (const k of Object.keys(AIR_GFX_FILES) as (keyof typeof AIR_GFX_FILES)[]) {
    load(base + 'gfx/' + AIR_GFX_FILES[k] + '.glb').then((g) => prep(k, g)).catch((e) => console.warn('air model', k, e));
  }
  for (const k of Object.keys(AIR_CRAFT_FILES) as (keyof typeof AIR_CRAFT_FILES)[]) {
    load(base + 'models/air/' + AIR_CRAFT_FILES[k] + '.glb').then((g) => prep(k, g)).catch((e) => console.warn('air craft', k, e));
  }
}

export const airModelsReady = () => !!(airTpl.pylon && airTpl.flycar && airTpl.hover && airTpl.cruiser && airTpl.airdrone && airTpl.transport);

const _b = new THREE.Box3(), _s = new THREE.Vector3(), _c = new THREE.Vector3();
/** a clone of model k scaled to w x h x d (any of them 0 = keep uniform scale of the others) with its base centre at (x, y0, z) */
export function airModel(k: AirModel, w: number, h: number, d: number, x = 0, y0 = 0, z = 0, rotY = 0): THREE.Object3D | null {
  const t = airTpl[k];
  if (!t) return null;
  const o = t.clone(true);
  o.rotation.y = rotY;
  o.updateMatrixWorld(true);
  _b.setFromObject(o);
  _b.getSize(_s);
  const u = h ? h / Math.max(1e-3, _s.y) : w ? w / Math.max(1e-3, _s.x) : d / Math.max(1e-3, _s.z);
  o.scale.set(
    w ? w / Math.max(1e-3, _s.x) : u,
    h ? h / Math.max(1e-3, _s.y) : u,
    d ? d / Math.max(1e-3, _s.z) : u,
  );
  o.updateMatrixWorld(true);
  _b.setFromObject(o);
  _b.getCenter(_c);
  o.position.set(x - _c.x, y0 - _b.min.y, z - _c.z);
  const g = new THREE.Group();
  g.add(o);
  return g;
}

export function buildAir(s: AirSpec, groundY: number): THREE.Group {
  const g = new THREE.Group();
  const steel = mat('steel', '#59616e'), yellow = mat('yellow', '#e8b21c'), concrete = mat('conc', '#8b8f96'), wire = mat('wire', '#1b1b1f');
  const p0 = s.parts[0];

  if (s.kind === 'flycar' || s.kind === 'hover' || s.kind === 'cruiser' || s.kind === 'airdrone' || s.kind === 'transport') {
    const yaw = s.craftYaw ?? 0;
    for (const p of s.parts) {
      const w = p.hw * 2;
      const h = p.h1 - p.h0;
      const d = s.hl * 2;
      // Front of Blender GLB faces +Z (toward the oncoming player), so oncoming craft shows headlights!
      const craft = airModel(s.kind, w, h, d, p.x, p.h0, 0, yaw);
      if (craft) {
        craft.name = 'hover_craft';
        g.add(craft);
      } else {
        // Fallback sleek hull if GLB is still streaming in
        box(g, w * 0.88, h * 0.72, d * 0.88, p.x, (p.h0 + p.h1) * 0.5, 0, mat('fb_' + s.kind, '#26a9ff', 0.4));
      }
      // Subtle attached warning strobe on craft top
      lamp(g, p.x, p.h1 + 0.15, 0);
    }
  } else if (s.kind === 'boom') {
    const side = 1;
    const mx = side * (EDGE + 6);
    truss(g, -(EDGE + 4), EDGE + 4, p0.h0, p0.h1 - p0.h0, 2.2, yellow);
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) cyl(g, 0.16, p0.h1 - groundY + 14, mx + dx * 1.0, (groundY + p0.h1 + 14) / 2, dz * 1.0, yellow);
    box(g, 3.2, 2.4, 3.2, mx, p0.h1 + 1.2, 0, mat('cab', '#d9dde3'));
    truss(g, mx, mx + 12, p0.h1 - 2.4, 2.2, 2.0, yellow);
    box(g, 3, 3, 2.6, mx + 11, p0.h1 - 3.5, 0, concrete);
    cyl(g, 0.05, 6, -3, p0.h0 - 3, 0, wire);
    box(g, 1.2, 0.8, 1.2, -3, p0.h0 - 6.4, 0, yellow);
    lamp(g, -(EDGE + 4), p0.h1 + 0.4, 0);
    lamp(g, mx, p0.h1 + 15, 0);
  } else if (s.kind === 'deck') {
    box(g, p0.hw * 2, p0.h1 - p0.h0, 14, p0.x, (p0.h0 + p0.h1) / 2, 0, concrete);
    for (const zz of [-6.8, 6.8]) box(g, p0.hw * 2, 1.1, 0.1, p0.x, p0.h1 + 0.55, zz, yellow);
    for (const xx of [p0.x - p0.hw + 0.3, p0.x + p0.hw - 0.3]) for (const zz of [-6.5, 6.5]) cyl(g, 0.06, 40, xx, p0.h1 + 20, zz, wire);
    lamp(g, p0.x - p0.hw, p0.h0, 7);
    lamp(g, p0.x + p0.hw, p0.h0, 7);
  } else if (s.kind === 'lines') {
    const top = s.parts[s.parts.length - 1].h1;
    for (const sx of [-1, 1]) {
      const px = sx * (EDGE + 8);
      const pm = airModel('pylon', 0, top + 3 - groundY, 0, px, groundY, 0);
      if (pm) { g.add(pm); continue; }
      for (const dx of [-1.6, 1.6]) for (const dz of [-1.2, 1.2]) cyl(g, 0.18, top - groundY + 6, px + dx, (groundY + top + 6) / 2, dz, steel);
      for (const p of s.parts) box(g, 7, 0.3, 0.3, px, p.h1 + 0.4, 0, steel);
    }
    for (const p of s.parts) {
      const c = cyl(g, 0.09, (EDGE + 8) * 2, 0, (p.h0 + p.h1) / 2, 0, wire, 0, Math.PI / 2);
      c.scale.set(2.2, 1, 2.2);
      for (const xx of [-8, 0, 8]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), mat('ball', '#ff6a1a', 0.3));
        b.position.set(xx, (p.h0 + p.h1) / 2, 0);
        g.add(b);
      }
    }
  } else if (s.kind === 'tower') {
    const p = s.parts[0];
    const balloon = s.variant[0] === 'B';
    if (balloon) {
      const env = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 16), mat('balloon', '#ff5a3c'));
      env.scale.set(3.6, 3.8, 3.6);
      env.position.set(p.x, p.h0 + 3.8, 0);
      g.add(env);
      const band = new THREE.Mesh(new THREE.SphereGeometry(1.01, 20, 16, 0, Math.PI * 2, Math.PI * 0.38, Math.PI * 0.2), mat('balloonB', '#ffd23f'));
      band.scale.copy(env.scale);
      band.position.copy(env.position);
      g.add(band);
      const basket = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.6, 2.0), mat('wicker', '#8a5a2b'));
      basket.position.set(p.x, s.parts[1].h0 + 0.8, 0);
      g.add(basket);
      for (const [dx, dz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.8, 4), mat('rope', '#d8c8a0'));
        rope.position.set(p.x + dx, p.h0 - 1.2, dz);
        g.add(rope);
      }
    } else {
      const cy = (p.h0 + p.h1) / 2;
      const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), mat('blimp', '#dfe6f2', 0.05));
      hull.scale.set(3.2, 2.6, 9);
      hull.position.set(p.x, cy, 0);
      g.add(hull);
      const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.02, 1.02, 1, 24, 1, true), mat('blimpS', '#7b3cff', 0.4));
      stripe.rotation.x = Math.PI / 2;
      stripe.scale.set(3.25, 5.5, 2.65);
      stripe.position.set(p.x, cy, 0);
      g.add(stripe);
      for (const sx of [-1, 1]) {
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.2, 2.6), mat('fin', '#ff3fa4', 0.3));
        fin.position.set(p.x, cy + 1.9, 7.2);
        if (sx < 0) { fin.position.y = cy; fin.rotation.z = Math.PI / 2; fin.position.x = p.x; }
        g.add(fin);
        const ad = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.6, 10.5), mat('ad', '#19e6ff', 1.4));
        ad.position.set(p.x + sx * 4.35, cy - 2.5, 0.3);
        g.add(ad);
      }
      const gond = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.0, 3.2), mat('gond', '#2a2d33'));
      gond.position.set(p.x, cy - 2.9, 0.5);
      g.add(gond);
      const tailAd = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.4, 0.3), mat('adT', '#19e6ff', 1.4));
      tailAd.position.set(p.x, cy - 0.2, 8.6);
      g.add(tailAd);
      const tailTxt = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.55, 0.12), mat('adTT', '#ffffff', 2.2));
      tailTxt.position.set(p.x, cy - 0.2, 8.8);
      g.add(tailTxt);
      for (const [fx, fy, rz] of [[0, 1, 0], [0, -1, 0], [-1, 0, Math.PI / 2], [1, 0, Math.PI / 2]] as const) {
        const tf = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 2.2), mat('fin', '#ff3fa4', 0.3));
        tf.rotation.z = rz;
        tf.position.set(p.x + fx * 2.6, cy + fy * 2.4, 7.4);
        g.add(tf);
      }
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), mat('nose', '#ff3b3b', 2));
      nose.position.set(p.x, cy, -9);
      g.add(nose);
    }
  }

  g.userData.air = s.kind;
  return g;
}

/** blink warning lamps + subtle hover bob on Blender flying craft */
export function animAir(g: THREE.Object3D, t: number) {
  const on = Math.sin(t * 6.5) > 0;
  g.traverse((o) => {
    if (o.name === 'blink') o.visible = on;
    else if (o.name === 'hover_craft') o.position.y = Math.sin(t * 2.8) * 0.18;
  });
}
