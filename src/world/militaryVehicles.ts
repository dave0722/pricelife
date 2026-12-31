/**
 * PRICELIFE — HD Aircraft & Military Vehicle Fleet (t1195u)
 * Uses studio-quality CC0 GLB models (matching the Personal Jet, CH-47 Chinook, and main vehicles)
 * with custom PBR commercial/tactical repaints and sculpted tactical attachments, plus museum-grade
 * beveled ExtrudeGeometry armored hulls for the Main Battle Tank and 8x8 Armored Personnel Carrier.
 * All models face +Z (matching GLB convention; scene.ts rotates holder by Math.PI).
 */
import * as THREE from 'three';
import { createC130FlightMesh } from './c130';

export const PROC_AIRCRAFT_IDS = new Set([
  'passenger-airliner',
  'cargo-aircraft',
  'private-jet',
  'military-transport',
  'c130-hercules',
  'fighter-jet',
  'ch47-chinook',
  'ah64-apache',
  'uh60-blackhawk',
]);

export const PROC_MILITARY_GROUND_IDS = new Set([
  'humvee',
  'military-truck',
  'military-apc',
  'battle-tank',
  'military-utility',
  'fuel-truck',
  'military-bus',
]);

export function isProcFleetId(id: string): boolean {
  return PROC_AIRCRAFT_IDS.has(id) || PROC_MILITARY_GROUND_IDS.has(id);
}

export type FleetGlbLoader = (source: 'road' | 'world', file: string) => Promise<THREE.Object3D>;

// ---------------------------------------------------------------------------
// PBR Material Palette
// ---------------------------------------------------------------------------
function makePhys(
  color: number,
  roughness: number,
  metalness: number,
  extra: THREE.MeshPhysicalMaterialParameters = {},
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    envMapIntensity: extra.envMapIntensity ?? 1.4,
    ...extra,
  });
  return m;
}

const M_OLIVE = makePhys(0x4b563c, 0.72, 0.14, { clearcoat: 0.06, clearcoatRoughness: 0.7 });
const M_OLIVE_DARK = makePhys(0x363f2b, 0.76, 0.16, { clearcoat: 0.04 });
const M_TAN = makePhys(0x9a8c6c, 0.74, 0.12, { clearcoat: 0.05 });
const M_STEALTH = makePhys(0x282f38, 0.52, 0.34, { clearcoat: 0.18, clearcoatRoughness: 0.35 });
const M_AIRFORCE = makePhys(0x646e78, 0.58, 0.28, { clearcoat: 0.14, clearcoatRoughness: 0.4 });
const M_GUNMETAL = makePhys(0x2b323b, 0.36, 0.78, { clearcoat: 0.2 });
const M_STEEL = makePhys(0x8894a2, 0.3, 0.85, { clearcoat: 0.25 });
const M_CHROME = makePhys(0xd8e0e8, 0.14, 0.96, { clearcoat: 0.8 });
const M_RUBBER = makePhys(0x16181c, 0.92, 0.04);
const M_TRACK = makePhys(0x1d2024, 0.82, 0.42);
const M_GLASS_TINT = makePhys(0x0b1826, 0.06, 0.2, { clearcoat: 1.0, clearcoatRoughness: 0.04, transparent: true, opacity: 0.82 });
const M_PERISCOPE = makePhys(0x0d3b2e, 0.05, 0.3, { clearcoat: 1.0, emissive: 0x063022, emissiveIntensity: 0.55 });
const M_WHITE_GLOSS = makePhys(0xf4f7fb, 0.18, 0.25, { clearcoat: 1.0, clearcoatRoughness: 0.06 });
const M_NAVY_GLOSS = makePhys(0x112a54, 0.2, 0.45, { clearcoat: 1.0, clearcoatRoughness: 0.06 });
const M_GOLD_GLOSS = makePhys(0xd9a426, 0.22, 0.82, { clearcoat: 0.9, clearcoatRoughness: 0.08 });
const M_RED_SAFETY = makePhys(0xc92534, 0.26, 0.35, { clearcoat: 0.85, clearcoatRoughness: 0.1 });
const M_ORANGE_CARGO = makePhys(0xe85d1a, 0.28, 0.3, { clearcoat: 0.8, clearcoatRoughness: 0.12 });
const M_YELLOW_HAZ = makePhys(0xf5b800, 0.35, 0.25, { clearcoat: 0.5 });
const M_HEADLIGHT = makePhys(0xfff6dc, 0.1, 0.2, { emissive: 0xffefbe, emissiveIntensity: 2.2 });
const M_TAILLIGHT = makePhys(0xff1e2d, 0.15, 0.2, { emissive: 0xff1e2d, emissiveIntensity: 2.0 });
const M_AMBER_LED = makePhys(0xffaa00, 0.15, 0.2, { emissive: 0xff9900, emissiveIntensity: 2.4 });
const M_AFTERBURNER = makePhys(0xff7722, 0.1, 0.1, { emissive: 0xff6200, emissiveIntensity: 4.5 });
const M_CABIN_WIN = makePhys(0xd8f0ff, 0.08, 0.2, { emissive: 0x8cc8ff, emissiveIntensity: 0.85 });

// Mark tactical matte materials so scene.ts setVehicle preserves their matte finish
for (const m of [M_OLIVE, M_OLIVE_DARK, M_TAN, M_STEALTH, M_AIRFORCE, M_RUBBER, M_TRACK]) {
  m.userData.preserveFinish = true;
}

// ---------------------------------------------------------------------------
// Material Repaint Helper for Cloned Studio GLB Models
// ---------------------------------------------------------------------------
function repaintGlb(
  root: THREE.Object3D,
  paintRule: (matName: string, meshName: string, orig: THREE.MeshStandardMaterial) => THREE.Material | null,
): void {
  root.traverse((obj: any) => {
    if (!obj.isMesh) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const meshName = ((obj.name || '') + ' ' + (obj.parent?.name || '')).toLowerCase();
    const applyOne = (m: any) => {
      if (!m || !m.isMeshStandardMaterial) return m;
      const matName = (m.name || '').toLowerCase();
      const rep = paintRule(matName, meshName, m);
      if (rep) return rep;
      return m;
    };
    if (Array.isArray(obj.material)) {
      obj.material = obj.material.map(applyOne);
    } else {
      obj.material = applyOne(obj.material);
    }
  });
}

function cloneMatColor(
  orig: THREE.MeshStandardMaterial,
  hex: number,
  roughness: number,
  metalness: number,
  clearcoat = 0.1,
  preserveFinish = true,
): THREE.MeshPhysicalMaterial {
  const pm = new THREE.MeshPhysicalMaterial({
    color: hex,
    map: orig.map ?? null,
    normalMap: orig.normalMap ?? null,
    roughnessMap: orig.roughnessMap ?? null,
    metalnessMap: orig.metalnessMap ?? null,
    roughness,
    metalness,
    clearcoat,
    clearcoatRoughness: clearcoat > 0.5 ? 0.08 : 0.65,
    envMapIntensity: clearcoat > 0.5 ? 1.8 : 1.15,
  });
  pm.name = orig.name;
  if (preserveFinish) pm.userData.preserveFinish = true;
  return pm;
}

// ---------------------------------------------------------------------------
// Sculpted Tactical & Aviation Attachment Helpers
// ---------------------------------------------------------------------------
function addMesh(
  parent: THREE.Object3D,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  rx = 0,
  ry = 0,
  rz = 0,
  name?: string,
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  if (name) m.name = name;
  parent.add(m);
  return m;
}

function addUnderwingTurbofan(parent: THREE.Object3D, x: number, y: number, z: number, scale = 1): void {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  // Sculpted tapered cowling via LatheGeometry
  const pts = [
    new THREE.Vector2(0.01, -1.65 * scale),
    new THREE.Vector2(0.42 * scale, -1.55 * scale),
    new THREE.Vector2(0.62 * scale, -0.7 * scale),
    new THREE.Vector2(0.68 * scale, 0.35 * scale),
    new THREE.Vector2(0.66 * scale, 1.35 * scale),
    new THREE.Vector2(0.56 * scale, 1.48 * scale),
    new THREE.Vector2(0.48 * scale, 1.25 * scale),
  ];
  const cowlGeo = new THREE.LatheGeometry(pts, 20);
  cowlGeo.rotateX(Math.PI / 2);
  addMesh(g, cowlGeo, M_WHITE_GLOSS);
  // Metallic intake lip ring
  const lipGeo = new THREE.TorusGeometry(0.61 * scale, 0.06 * scale, 10, 20);
  addMesh(g, lipGeo, M_CHROME, 0, 0, 1.42 * scale);
  // Dark bypass duct + titanium spinner cone
  addMesh(g, new THREE.CylinderGeometry(0.52 * scale, 0.52 * scale, 0.25 * scale, 16), M_GUNMETAL, 0, 0, 1.15 * scale, Math.PI / 2);
  addMesh(g, new THREE.ConeGeometry(0.16 * scale, 0.42 * scale, 12), M_CHROME, 0, 0, 1.35 * scale, Math.PI / 2);
  // Exhaust core nozzle
  addMesh(g, new THREE.CylinderGeometry(0.28 * scale, 0.38 * scale, 0.65 * scale, 14), M_GUNMETAL, 0, 0, -1.65 * scale, Math.PI / 2);
  // Swept aerodynamic pylon
  const pyShape = new THREE.Shape();
  pyShape.moveTo(-0.8 * scale, 0);
  pyShape.lineTo(1.0 * scale, 0);
  pyShape.lineTo(0.6 * scale, 0.65 * scale);
  pyShape.lineTo(-1.1 * scale, 0.55 * scale);
  pyShape.closePath();
  const pyGeo = new THREE.ExtrudeGeometry(pyShape, { depth: 0.16 * scale, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 });
  pyGeo.rotateY(Math.PI / 2);
  addMesh(g, pyGeo, M_STEEL, -0.08 * scale, 0.55 * scale, 0.1 * scale);
  parent.add(g);
}

function addApacheWeaponSuite(parent: THREE.Object3D): void {
  // 1. Longbow millimeter-wave radar dome atop main rotor mast
  const dome = new THREE.Group();
  dome.position.set(0, 3.05, 0.35);
  addMesh(dome, new THREE.CylinderGeometry(0.58, 0.64, 0.36, 18), M_OLIVE_DARK);
  addMesh(dome, new THREE.SphereGeometry(0.58, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M_OLIVE_DARK, 0, 0.18, 0);
  addMesh(dome, new THREE.CylinderGeometry(0.12, 0.15, 0.45, 10), M_GUNMETAL, 0, -0.32, 0);
  parent.add(dome);

  // 2. Stub weapon wings (left & right) with 4x AGM-114 Hellfire missiles + Hydra-70 rocket pods
  for (const sx of [-1, 1]) {
    const wing = new THREE.Group();
    wing.position.set(sx * 1.45, 1.38, 0.4);
    addMesh(wing, new THREE.BoxGeometry(1.75, 0.14, 0.72), M_OLIVE, 0, 0, 0, 0, 0, -sx * 0.12);
    // Outer pylon + 2 Hellfire missiles
    for (const mz of [-0.14, 0.14]) {
      const msl = new THREE.Group();
      msl.position.set(sx * 0.55, -0.26 + (mz > 0 ? 0.06 : -0.06), 0.1);
      addMesh(msl, new THREE.CylinderGeometry(0.055, 0.055, 1.35, 10), M_GUNMETAL, 0, 0, 0, Math.PI / 2);
      addMesh(msl, new THREE.ConeGeometry(0.055, 0.22, 10), M_YELLOW_HAZ, 0, 0, 0.78, Math.PI / 2);
      wing.add(msl);
    }
    // Inner Hydra-70 19-tube rocket pod
    const pod = new THREE.Group();
    pod.position.set(sx * 0.05, -0.28, 0.05);
    addMesh(pod, new THREE.CylinderGeometry(0.2, 0.2, 1.15, 14), M_OLIVE_DARK, 0, 0, 0, Math.PI / 2);
    addMesh(pod, new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14), M_GUNMETAL, 0, 0, 0.58, Math.PI / 2);
    wing.add(pod);
    parent.add(wing);
  }

  // 3. Nose TADS/PNVS target acquisition sensor turret + Chin 30mm M230 chain gun
  addMesh(parent, new THREE.BoxGeometry(0.54, 0.42, 0.52), M_GUNMETAL, 0, 1.35, 3.05);
  addMesh(parent, new THREE.SphereGeometry(0.15, 12, 10), M_GLASS_TINT, -0.14, 1.36, 3.3);
  addMesh(parent, new THREE.SphereGeometry(0.12, 12, 10), M_PERISCOPE, 0.15, 1.36, 3.3);
  addMesh(parent, new THREE.CylinderGeometry(0.045, 0.06, 1.45, 10), M_GUNMETAL, 0, 0.85, 2.45, Math.PI / 2 + 0.08);
}

function addBlackHawkTacticalKit(parent: THREE.Object3D): void {
  // Nose FLIR electro-optical sensor ball
  addMesh(parent, new THREE.CylinderGeometry(0.09, 0.11, 0.22, 10), M_GUNMETAL, 0, 0.98, 2.95);
  addMesh(parent, new THREE.SphereGeometry(0.2, 14, 12), M_STEALTH, 0, 0.82, 3.02);
  addMesh(parent, new THREE.SphereGeometry(0.09, 10, 8), M_GLASS_TINT, 0, 0.82, 3.19);
  // ESSS auxiliary fuel/stub wings + twin infrared exhaust shrouds
  for (const sx of [-1, 1]) {
    addMesh(parent, new THREE.BoxGeometry(1.1, 0.12, 0.52), M_STEALTH, sx * 1.15, 1.55, 0.35, 0, 0, -sx * 0.1);
    addMesh(parent, new THREE.CylinderGeometry(0.18, 0.2, 1.25, 12), M_STEALTH, sx * 1.55, 1.35, 0.35, Math.PI / 2);
    addMesh(parent, new THREE.BoxGeometry(0.28, 0.28, 0.85), M_GUNMETAL, sx * 0.55, 2.15, -0.55);
  }
  // Tactical whip antennas
  addMesh(parent, new THREE.CylinderGeometry(0.012, 0.018, 1.3, 6), M_GUNMETAL, -0.25, 2.3, -2.2, -0.25);
  addMesh(parent, new THREE.CylinderGeometry(0.012, 0.018, 1.1, 6), M_GUNMETAL, 0.25, 2.25, -2.4, -0.2);
}

function addHumveeTacticalKit(parent: THREE.Object3D): void {
  // Heavy steel front brush guard + winch bumper
  addMesh(parent, new THREE.BoxGeometry(2.15, 0.28, 0.32), M_GUNMETAL, 0, 0.62, 2.48);
  for (const sx of [-0.62, 0.62]) {
    addMesh(parent, new THREE.BoxGeometry(0.08, 0.72, 0.1), M_GUNMETAL, sx, 0.96, 2.54);
  }
  addMesh(parent, new THREE.BoxGeometry(1.4, 0.07, 0.08), M_GUNMETAL, 0, 1.28, 2.54);
  addMesh(parent, new THREE.BoxGeometry(1.4, 0.07, 0.08), M_GUNMETAL, 0, 0.96, 2.54);
  // Roof armored gunner turret ring + .50-cal M2 Browning heavy machine gun
  const tur = new THREE.Group();
  tur.position.set(0, 2.32, 0.05);
  addMesh(tur, new THREE.TorusGeometry(0.46, 0.06, 8, 18), M_OLIVE_DARK, 0, 0, 0, Math.PI / 2);
  // Gun shield plates
  addMesh(tur, new THREE.BoxGeometry(0.68, 0.42, 0.06), M_TAN, 0, 0.24, 0.44);
  addMesh(tur, new THREE.BoxGeometry(0.06, 0.36, 0.38), M_TAN, -0.34, 0.22, 0.26);
  addMesh(tur, new THREE.BoxGeometry(0.06, 0.36, 0.38), M_TAN, 0.34, 0.22, 0.26);
  // Receiver + barrel + ammo can
  addMesh(tur, new THREE.BoxGeometry(0.14, 0.16, 0.58), M_GUNMETAL, 0, 0.32, 0.15);
  addMesh(tur, new THREE.CylinderGeometry(0.028, 0.036, 1.15, 10), M_GUNMETAL, 0, 0.34, 0.95, Math.PI / 2);
  addMesh(tur, new THREE.BoxGeometry(0.16, 0.2, 0.26), M_OLIVE_DARK, -0.18, 0.28, 0.18);
  parent.add(tur);
  // Rear jerry cans & whip antennas
  addMesh(parent, new THREE.BoxGeometry(0.18, 0.46, 0.34), M_OLIVE_DARK, -1.02, 1.15, -1.65);
  addMesh(parent, new THREE.BoxGeometry(0.18, 0.46, 0.34), M_RED_SAFETY, 1.02, 1.15, -1.65);
  addMesh(parent, new THREE.CylinderGeometry(0.012, 0.018, 2.2, 6), M_GUNMETAL, -0.88, 2.6, -2.05, -0.18);
  addMesh(parent, new THREE.CylinderGeometry(0.012, 0.018, 1.9, 6), M_GUNMETAL, 0.88, 2.45, -2.05, -0.14);
}

function addFighterOrdnance(parent: THREE.Object3D, interceptor = false): void {
  // Twin glowing afterburner inner rings
  for (const sx of [-0.74, 0.74]) {
    addMesh(parent, new THREE.CylinderGeometry(0.32, 0.38, 0.35, 16), M_AFTERBURNER, sx, 1.82, -8.35, Math.PI / 2);
  }
  // Underwing AIM-9 / AMRAAM missiles
  for (const sx of [-1, 1]) {
    for (const [mx, mz] of [[2.8, -1.8], [4.2, -2.6]]) {
      const m = new THREE.Group();
      m.position.set(sx * mx, 1.52, mz);
      addMesh(m, new THREE.CylinderGeometry(0.06, 0.06, 2.6, 10), interceptor ? M_RED_SAFETY : M_WHITE_GLOSS, 0, 0, 0, Math.PI / 2);
      addMesh(m, new THREE.ConeGeometry(0.06, 0.34, 10), M_GUNMETAL, 0, 0, 1.47, Math.PI / 2);
      parent.add(m);
    }
  }
}

function addFuelTankerDrum(parent: THREE.Object3D): void {
  // Pressurized brushed stainless-steel cylindrical Jet-A1 aviation fuel tanker atop the rear deck
  const tank = new THREE.Group();
  tank.position.set(0, 2.15, -0.95);
  const body = new THREE.CylinderGeometry(1.05, 1.05, 4.4, 24);
  body.rotateX(Math.PI / 2);
  addMesh(tank, body, M_STEEL);
  // Domed endcaps
  addMesh(tank, new THREE.SphereGeometry(1.05, 20, 14), M_STEEL, 0, 0, 2.2);
  addMesh(tank, new THREE.SphereGeometry(1.05, 20, 14), M_STEEL, 0, 0, -2.2);
  // High-vis red & yellow safety bands
  for (const bz of [-1.2, 0, 1.2]) {
    const band = new THREE.CylinderGeometry(1.07, 1.07, 0.22, 24);
    band.rotateX(Math.PI / 2);
    addMesh(tank, band, bz === 0 ? M_YELLOW_HAZ : M_RED_SAFETY, 0, 0, bz);
  }
  // Top inspection hatches + safety catwalk rails
  for (const hz of [-1.3, 0, 1.3]) {
    addMesh(tank, new THREE.CylinderGeometry(0.24, 0.26, 0.16, 14), M_GUNMETAL, 0, 1.08, hz);
  }
  for (const sx of [-0.52, 0.52]) {
    addMesh(tank, new THREE.CylinderGeometry(0.025, 0.025, 4.1, 8), M_YELLOW_HAZ, sx, 1.22, 0, Math.PI / 2);
  }
  // Amber roof beacon + rear pump valve manifold
  addMesh(tank, new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), M_AMBER_LED, 0, 1.3, 2.6);
  addMesh(tank, new THREE.BoxGeometry(1.3, 0.55, 0.45), M_GUNMETAL, 0, -0.55, -2.65);
  parent.add(tank);
}

// ---------------------------------------------------------------------------
// Sculpted HD Armored Vehicles (Beveled ExtrudeGeometry, ERA Armor, Tracks, Turrets)
// ---------------------------------------------------------------------------
function buildWheelAssembly(radius: number, width: number, armored = true): THREE.Group {
  const w = new THREE.Group();
  // Deep-tread outer tire with beveled profile
  const tire = new THREE.CylinderGeometry(radius, radius, width, 24);
  tire.rotateZ(Math.PI / 2);
  addMesh(w, tire, M_RUBBER);
  // Tread shoulder ribs
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    addMesh(w, new THREE.BoxGeometry(width * 0.94, 0.045, 0.075), M_RUBBER, 0, Math.cos(a) * radius, Math.sin(a) * radius, a);
  }
  // Recessed steel rim + armored hubcap + lug bolts
  const rim = new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.03, 18);
  rim.rotateZ(Math.PI / 2);
  addMesh(w, rim, armored ? M_OLIVE_DARK : M_STEEL);
  const hub = new THREE.CylinderGeometry(radius * 0.24, radius * 0.28, width + 0.09, 12);
  hub.rotateZ(Math.PI / 2);
  addMesh(w, hub, M_GUNMETAL);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const bx = width * 0.5 + 0.03;
    addMesh(w, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 6), M_CHROME, bx, Math.cos(a) * radius * 0.4, Math.sin(a) * radius * 0.4, 0, 0, Math.PI / 2);
    addMesh(w, new THREE.CylinderGeometry(0.022, 0.022, 0.04, 6), M_CHROME, -bx, Math.cos(a) * radius * 0.4, Math.sin(a) * radius * 0.4, 0, 0, Math.PI / 2);
  }
  return w;
}

function buildMilitaryAPC(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hd_military_apc';

  // 1. Beveled sloped-glacis 8x8 Stryker/LAV armored hull (extruded side profile along X)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-3.35, 0.72);  // lower rear
  hullShape.lineTo(2.45, 0.72);   // lower front belly
  hullShape.lineTo(3.45, 1.38);   // lower glacis beak
  hullShape.lineTo(2.35, 2.08);   // upper glacis slope
  hullShape.lineTo(-3.25, 2.12);  // roof deck
  hullShape.lineTo(-3.55, 1.45);  // rear ramp upper
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 2.38,
    bevelEnabled: true,
    bevelSize: 0.14,
    bevelThickness: 0.14,
    bevelSegments: 3,
  });
  hullGeo.translate(0, 0, -1.19);
  hullGeo.rotateY(-Math.PI / 2); // now X = width, Y = height, Z = length (+Z forward)
  addMesh(g, hullGeo, M_OLIVE);

  // V-hull mine-resistant underbelly keel
  addMesh(g, new THREE.BoxGeometry(1.55, 0.32, 5.4), M_OLIVE_DARK, 0, 0.56, -0.2);

  // 2. Side ERA reactive armor applique blocks + wheel arch fenders
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      addMesh(g, new THREE.BoxGeometry(0.14, 0.42, 0.78), M_OLIVE_DARK, sx * 1.36, 1.62, -2.2 + i * 0.88);
    }
    // Sloped upper side stowage sponsons
    addMesh(g, new THREE.BoxGeometry(0.16, 0.24, 5.1), M_OLIVE, sx * 1.24, 1.98, -0.35, 0, 0, sx * 0.22);
    // Tow shackles front & rear
    addMesh(g, new THREE.TorusGeometry(0.1, 0.03, 8, 12), M_GUNMETAL, sx * 0.78, 1.15, 3.45);
    addMesh(g, new THREE.TorusGeometry(0.1, 0.03, 8, 12), M_GUNMETAL, sx * 0.78, 1.05, -3.55);
    // Armored headlight & taillight housings
    addMesh(g, new THREE.BoxGeometry(0.28, 0.18, 0.14), M_GUNMETAL, sx * 0.92, 1.54, 3.12);
    addMesh(g, new THREE.BoxGeometry(0.22, 0.11, 0.06), M_HEADLIGHT, sx * 0.92, 1.54, 3.19);
    addMesh(g, new THREE.BoxGeometry(0.26, 0.14, 0.08), M_TAILLIGHT, sx * 0.96, 1.68, -3.48);
  }

  // 3. Driver armored periscope blocks + louvered engine grille on front right deck
  for (const dx of [-0.55, -0.25, 0.05]) {
    addMesh(g, new THREE.BoxGeometry(0.22, 0.14, 0.26), M_OLIVE_DARK, dx, 2.22, 1.75);
    addMesh(g, new THREE.BoxGeometry(0.16, 0.07, 0.05), M_PERISCOPE, dx, 2.23, 1.88);
  }
  addMesh(g, new THREE.BoxGeometry(0.95, 0.08, 1.35), M_GUNMETAL, 0.58, 2.02, 2.15, 0.34);

  // 4. Rear hydraulic troop ramp + door frame
  addMesh(g, new THREE.BoxGeometry(1.65, 1.18, 0.12), M_OLIVE_DARK, 0, 1.38, -3.48, -0.18);
  addMesh(g, new THREE.BoxGeometry(0.14, 1.05, 0.16), M_GUNMETAL, -0.85, 1.38, -3.5);
  addMesh(g, new THREE.BoxGeometry(0.14, 1.05, 0.16), M_GUNMETAL, 0.85, 1.38, -3.5);

  // 5. Remote Weapon Station (RWS) Roof Turret with 30mm Autocannon + Optics + Smoke Launchers
  const tur = new THREE.Group();
  tur.position.set(0, 2.28, 0.25);
  const turShape = new THREE.Shape();
  turShape.moveTo(-0.85, 0);
  turShape.lineTo(0.85, 0);
  turShape.lineTo(0.68, 0.56);
  turShape.lineTo(-0.72, 0.56);
  turShape.closePath();
  const turGeo = new THREE.ExtrudeGeometry(turShape, { depth: 1.35, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2 });
  turGeo.translate(0, 0, -0.675);
  turGeo.rotateY(-Math.PI / 2);
  addMesh(tur, turGeo, M_OLIVE_DARK);
  // 30mm autocannon + perforated shroud + muzzle brake
  addMesh(tur, new THREE.CylinderGeometry(0.055, 0.075, 2.45, 14), M_GUNMETAL, 0, 0.34, 1.75, Math.PI / 2);
  addMesh(tur, new THREE.CylinderGeometry(0.085, 0.085, 0.28, 12), M_STEEL, 0, 0.34, 2.98, Math.PI / 2);
  // Thermal optic sight + ammo box
  addMesh(tur, new THREE.BoxGeometry(0.32, 0.34, 0.42), M_GUNMETAL, 0.52, 0.58, 0.35);
  addMesh(tur, new THREE.BoxGeometry(0.22, 0.18, 0.05), M_PERISCOPE, 0.52, 0.6, 0.57);
  addMesh(tur, new THREE.BoxGeometry(0.28, 0.32, 0.48), M_OLIVE, -0.58, 0.36, 0.15);
  // 6x Smoke grenade dischargers (3 per cheek)
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      addMesh(tur, new THREE.CylinderGeometry(0.036, 0.036, 0.28, 8), M_GUNMETAL, sx * (0.72 + k * 0.06), 0.38 + k * 0.04, 0.68, Math.PI / 3, sx * 0.3);
    }
  }
  g.add(tur);

  // Roof commander & troop hatches + twin tactical whip antennas
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.36, 0.12, 16), M_OLIVE_DARK, -0.45, 2.26, -1.6);
  addMesh(g, new THREE.CylinderGeometry(0.34, 0.36, 0.12, 16), M_OLIVE_DARK, 0.45, 2.26, -1.6);
  addMesh(g, new THREE.CylinderGeometry(0.014, 0.022, 2.4, 8), M_GUNMETAL, -1.05, 3.3, -2.65, -0.15);
  addMesh(g, new THREE.CylinderGeometry(0.014, 0.022, 2.1, 8), M_GUNMETAL, 1.05, 3.15, -2.65, -0.12);

  // 6. Eight Heavy Armored Off-Road Wheels (8x8)
  const wheelZ = [2.15, 0.72, -0.78, -2.2];
  wheelZ.forEach((wz, idx) => {
    for (const [sx, side] of [[-1, 'L'], [1, 'R']] as const) {
      const w = buildWheelAssembly(0.58, 0.44, true);
      w.position.set(sx * 1.36, 0.58, wz);
      if (idx === 0) w.name = 'wheel_F' + side;
      if (idx === 3) w.name = 'wheel_R' + side;
      g.add(w);
    }
  });

  return g;
}

function buildBattleTank(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'hd_battle_tank';

  // 1. Low-profile M1A2 Abrams-class sloped composite armored hull
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-3.95, 0.62);  // rear lower
  hullShape.lineTo(3.1, 0.58);    // front lower belly
  hullShape.lineTo(4.05, 1.06);   // sharp front glacis nose
  hullShape.lineTo(2.45, 1.56);   // upper glacis plate
  hullShape.lineTo(-3.75, 1.62);  // rear engine deck
  hullShape.lineTo(-4.08, 1.18);  // rear exhaust transom
  hullShape.closePath();
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, {
    depth: 3.1,
    bevelEnabled: true,
    bevelSize: 0.12,
    bevelThickness: 0.12,
    bevelSegments: 3,
  });
  hullGeo.translate(0, 0, -1.55);
  hullGeo.rotateY(-Math.PI / 2);
  addMesh(g, hullGeo, M_TAN);

  // Heavy ballistic side skirts + ERA reactive armor panels
  for (const sx of [-1, 1]) {
    addMesh(g, new THREE.BoxGeometry(0.18, 0.72, 7.6), M_OLIVE_DARK, sx * 1.88, 1.02, -0.05);
    for (let i = 0; i < 8; i++) {
      addMesh(g, new THREE.BoxGeometry(0.08, 0.54, 0.84), M_TAN, sx * 1.98, 1.04, -3.15 + i * 0.9);
    }
    // Track upper & lower runs + front idler + rear toothed drive sprocket + 7 armored road wheels
    addMesh(g, new THREE.BoxGeometry(0.68, 0.16, 7.15), M_TRACK, sx * 1.48, 0.1, -0.05);
    addMesh(g, new THREE.BoxGeometry(0.68, 0.14, 7.25), M_TRACK, sx * 1.48, 1.12, -0.05);
    // Angled front & rear track runs
    addMesh(g, new THREE.BoxGeometry(0.68, 0.14, 1.05), M_TRACK, sx * 1.48, 0.52, 3.68, -0.78);
    addMesh(g, new THREE.BoxGeometry(0.68, 0.14, 1.05), M_TRACK, sx * 1.48, 0.52, -3.72, 0.78);

    // 7 road wheels per side
    for (let r = 0; r < 7; r++) {
      const rw = new THREE.CylinderGeometry(0.38, 0.38, 0.56, 18);
      rw.rotateZ(Math.PI / 2);
      addMesh(g, rw, M_RUBBER, sx * 1.48, 0.44, -2.7 + r * 0.9);
      const hub = new THREE.CylinderGeometry(0.24, 0.24, 0.6, 14);
      hub.rotateZ(Math.PI / 2);
      addMesh(g, hub, M_TAN, sx * 1.48, 0.44, -2.7 + r * 0.9);
    }
    // Front idler & rear drive sprocket
    const spr = new THREE.CylinderGeometry(0.36, 0.36, 0.6, 16);
    spr.rotateZ(Math.PI / 2);
    addMesh(g, spr, M_GUNMETAL, sx * 1.48, 0.86, 3.62);
    addMesh(g, spr, M_GUNMETAL, sx * 1.48, 0.86, -3.66);

    // Armored front headlights, tow hooks & rear taillights
    addMesh(g, new THREE.BoxGeometry(0.32, 0.2, 0.22), M_GUNMETAL, sx * 1.38, 1.46, 3.45);
    addMesh(g, new THREE.BoxGeometry(0.24, 0.12, 0.06), M_HEADLIGHT, sx * 1.38, 1.46, 3.57);
    addMesh(g, new THREE.BoxGeometry(0.28, 0.14, 0.08), M_TAILLIGHT, sx * 1.42, 1.42, -4.08);
    addMesh(g, new THREE.TorusGeometry(0.12, 0.035, 8, 12), M_GUNMETAL, sx * 0.95, 0.98, 4.02);
  }

  // Rear turbine engine exhaust grilles + top deck louvers
  addMesh(g, new THREE.BoxGeometry(2.4, 0.52, 0.12), M_GUNMETAL, 0, 1.24, -4.08);
  for (let i = 0; i < 4; i++) {
    addMesh(g, new THREE.BoxGeometry(1.15, 0.06, 0.45), M_GUNMETAL, -0.7, 1.72, -1.6 - i * 0.58);
    addMesh(g, new THREE.BoxGeometry(1.15, 0.06, 0.45), M_GUNMETAL, 0.7, 1.72, -1.6 - i * 0.58);
  }
  // Driver hatch & periscopes
  addMesh(g, new THREE.BoxGeometry(0.62, 0.12, 0.42), M_OLIVE_DARK, 0, 1.66, 2.35);
  addMesh(g, new THREE.BoxGeometry(0.46, 0.08, 0.06), M_PERISCOPE, 0, 1.72, 2.55);

  // 2. Angular Composite Turret (Beveled ExtrudeGeometry wedge profile)
  const tur = new THREE.Group();
  tur.position.set(0, 1.72, 0.15);

  const turPlan = new THREE.Shape();
  turPlan.moveTo(-1.35, -2.55);  // rear bustle left
  turPlan.lineTo(1.35, -2.55);   // rear bustle right
  turPlan.lineTo(1.58, 0.35);    // widest cheek right
  turPlan.lineTo(0.86, 1.88);    // sloped front cheek right
  turPlan.lineTo(-0.86, 1.88);   // sloped front cheek left
  turPlan.lineTo(-1.58, 0.35);   // widest cheek left
  turPlan.closePath();
  const turGeo = new THREE.ExtrudeGeometry(turPlan, {
    depth: 0.86,
    bevelEnabled: true,
    bevelSize: 0.14,
    bevelThickness: 0.12,
    bevelSegments: 3,
  });
  turGeo.rotateX(-Math.PI / 2); // now X = width, Y = height, Z = length
  // Flip Z so +Z is forward
  turGeo.scale(1, 1, -1);
  addMesh(tur, turGeo, M_TAN);

  // Armored Gun Mantlet + 120mm L/44 Smoothbore Cannon + Bore Evacuator + Thermal Sleeve + Muzzle Reference Sensor
  addMesh(tur, new THREE.BoxGeometry(0.95, 0.56, 0.62), M_OLIVE_DARK, 0, 0.48, 1.98);
  addMesh(tur, new THREE.CylinderGeometry(0.115, 0.135, 2.35, 16), M_TAN, 0, 0.5, 3.35, Math.PI / 2);
  // Bulged bore evacuator (fume extractor)
  addMesh(tur, new THREE.CylinderGeometry(0.185, 0.185, 0.92, 18), M_OLIVE_DARK, 0, 0.5, 4.75, Math.PI / 2);
  // Forward tapered barrel + muzzle brake collar
  addMesh(tur, new THREE.CylinderGeometry(0.095, 0.115, 2.55, 16), M_TAN, 0, 0.5, 6.25, Math.PI / 2);
  addMesh(tur, new THREE.CylinderGeometry(0.125, 0.125, 0.24, 16), M_GUNMETAL, 0, 0.5, 7.52, Math.PI / 2);
  addMesh(tur, new THREE.BoxGeometry(0.04, 0.16, 0.04), M_GUNMETAL, 0, 0.66, 7.56);

  // Commander's Independent Thermal Viewer (CITV), Cupola + .50-cal M2 Browning MG, Loader Hatch
  addMesh(tur, new THREE.CylinderGeometry(0.38, 0.42, 0.22, 16), M_OLIVE_DARK, 0.62, 1.08, -0.15);
  addMesh(tur, new THREE.CylinderGeometry(0.16, 0.18, 0.36, 12), M_GUNMETAL, -0.58, 1.15, 0.55);
  addMesh(tur, new THREE.BoxGeometry(0.18, 0.14, 0.06), M_PERISCOPE, -0.58, 1.24, 0.72);
  // Pintle-mounted .50-cal MG
  addMesh(tur, new THREE.BoxGeometry(0.12, 0.14, 0.54), M_GUNMETAL, 0.66, 1.38, 0.15);
  addMesh(tur, new THREE.CylinderGeometry(0.025, 0.032, 1.1, 8), M_GUNMETAL, 0.66, 1.4, 0.92, Math.PI / 2);
  // Loader's hatch + rear bustle stowage rack & tactical packs
  addMesh(tur, new THREE.CylinderGeometry(0.32, 0.34, 0.12, 16), M_OLIVE_DARK, -0.62, 1.04, -0.35);
  addMesh(tur, new THREE.BoxGeometry(2.35, 0.48, 0.68), M_GUNMETAL, 0, 0.68, -2.92);
  addMesh(tur, new THREE.BoxGeometry(0.68, 0.42, 0.52), M_OLIVE_DARK, -0.68, 0.74, -2.92);
  addMesh(tur, new THREE.BoxGeometry(0.75, 0.38, 0.5), M_OLIVE, 0.12, 0.72, -2.92);
  addMesh(tur, new THREE.BoxGeometry(0.55, 0.4, 0.48), M_OLIVE_DARK, 0.82, 0.74, -2.92);

  // 8x Smoke grenade dischargers (4 per turret cheek)
  for (const sx of [-1, 1]) {
    for (let k = 0; k < 4; k++) {
      addMesh(tur, new THREE.CylinderGeometry(0.04, 0.04, 0.3, 8), M_GUNMETAL, sx * (1.38 + k * 0.05), 0.62 + k * 0.04, 1.05 - k * 0.06, Math.PI / 3, sx * 0.35);
    }
  }
  // Twin tactical whip antennas
  addMesh(tur, new THREE.CylinderGeometry(0.014, 0.022, 2.5, 8), M_GUNMETAL, -1.18, 2.2, -2.25, -0.14);
  addMesh(tur, new THREE.CylinderGeometry(0.014, 0.022, 2.2, 8), M_GUNMETAL, 1.18, 2.05, -2.25, -0.12);

  g.add(tur);
  return g;
}

// ---------------------------------------------------------------------------
// Async HD GLB Fleet Loader (13 studio GLB-based vehicles + 2 sculpted armored vehicles)
// ---------------------------------------------------------------------------
/**
 * t1208u: lowest point of `obj` expressed in its parent's local frame, computed from LOCAL matrices only.
 * THREE.Box3.setFromObject() reads ancestor matrixWorld values, which are still identity until the first render:
 * synchronously built models (APC, tank) were measured in local space while the parent Y was read in world space,
 * which lifted every parked APC / tank by the ground height (~9.5 m at Fort Price). This is immune to that.
 */
export function localBottomY(obj: THREE.Object3D): number {
  let minY = Infinity;
  const v = new THREE.Vector3();
  const walk = (o: THREE.Object3D, pm: THREE.Matrix4) => {
    o.updateMatrix();
    const m = new THREE.Matrix4().multiplyMatrices(pm, o.matrix);
    const mesh = o as THREE.Mesh;
    if ((mesh as unknown as { isMesh?: boolean }).isMesh && mesh.geometry) {
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox;
      if (bb && Number.isFinite(bb.min.y)) {
        for (let i = 0; i < 8; i++) {
          v.set(i & 1 ? bb.max.x : bb.min.x, i & 2 ? bb.max.y : bb.min.y, i & 4 ? bb.max.z : bb.min.z).applyMatrix4(m);
          if (v.y < minY) minY = v.y;
        }
      }
    }
    for (const c of o.children) walk(c, m);
  };
  walk(obj, new THREE.Matrix4());
  return minY;
}

/** Sit `inner` (child of `holder`) so its lowest point is `clear` above the holder origin. */
export function groundLocal(inner: THREE.Object3D, clear = 0.02): number {
  inner.position.y = 0;
  const b = localBottomY(inner);
  if (Number.isFinite(b)) inner.position.y = clear - b;
  return Number.isFinite(b) ? b : 0;
}

export async function loadProcFleetMesh(id: string, loadGlb: FleetGlbLoader): Promise<THREE.Group> {
  if (id === 'military-apc') return buildMilitaryAPC();
  if (id === 'battle-tank') return buildBattleTank();
  if (id === 'c130-hercules') return createC130FlightMesh();

  const root = new THREE.Group();
  root.name = 'hd_fleet_' + id;

  try {
    switch (id) {
      case 'private-jet': {
        const m = (await loadGlb('road', 'business-jet.glb')).clone(true);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_white')) return cloneMatColor(orig, 0xf6f8fc, 0.16, 0.3, 1.0, false);
          if (mn.includes('paint_pinstripe')) return cloneMatColor(orig, 0xd4a12a, 0.2, 0.85, 0.9, false);
          if (mn.includes('paint_charcoal')) return cloneMatColor(orig, 0x102850, 0.2, 0.45, 1.0, false);
          return null;
        });
        root.add(m);
        return root;
      }

      case 'passenger-airliner': {
        const m = (await loadGlb('road', 'business-jet.glb')).clone(true);
        m.scale.set(1.42, 1.48, 1.72);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_white')) return cloneMatColor(orig, 0xf7f9fc, 0.18, 0.25, 1.0, false);
          if (mn.includes('paint_charcoal')) return cloneMatColor(orig, 0x112d5e, 0.2, 0.48, 1.0, false);
          if (mn.includes('paint_pinstripe')) return cloneMatColor(orig, 0xe0ab2c, 0.22, 0.82, 0.9, false);
          if (mn.includes('paint_wing')) return cloneMatColor(orig, 0xdce3ec, 0.26, 0.42, 0.7, false);
          if (mn.includes('cabin_window')) return M_CABIN_WIN;
          return null;
        });
        root.add(m);
        // Add twin underwing commercial high-bypass turbofan pods
        addUnderwingTurbofan(root, -4.4, 2.35, 0.9, 1.15);
        addUnderwingTurbofan(root, 4.4, 2.35, 0.9, 1.15);
        return root;
      }

      case 'cargo-aircraft': {
        const m = (await loadGlb('road', 'business-jet.glb')).clone(true);
        m.scale.set(1.52, 1.62, 1.62);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_white')) return cloneMatColor(orig, 0xf2f4f8, 0.24, 0.22, 0.85, false);
          if (mn.includes('paint_charcoal')) return cloneMatColor(orig, 0xe85d1a, 0.26, 0.35, 0.85, false);
          if (mn.includes('paint_pinstripe')) return cloneMatColor(orig, 0x263240, 0.3, 0.45, 0.6, false);
          if (mn.includes('paint_wing')) return cloneMatColor(orig, 0xd4dbe3, 0.32, 0.38, 0.5, false);
          return null;
        });
        root.add(m);
        addUnderwingTurbofan(root, -4.8, 2.55, 1.0, 1.25);
        addUnderwingTurbofan(root, 4.8, 2.55, 1.0, 1.25);
        return root;
      }

      case 'military-transport': {
        const m = (await loadGlb('road', 'business-jet.glb')).clone(true);
        m.scale.set(1.52, 1.66, 1.64);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_white')) return cloneMatColor(orig, 0x626c76, 0.62, 0.24, 0.1, true);
          if (mn.includes('paint_charcoal')) return cloneMatColor(orig, 0x3b4436, 0.68, 0.2, 0.08, true);
          if (mn.includes('paint_pinstripe')) return cloneMatColor(orig, 0x2b3138, 0.66, 0.24, 0.08, true);
          if (mn.includes('paint_wing')) return cloneMatColor(orig, 0x57616b, 0.62, 0.24, 0.1, true);
          return null;
        });
        root.add(m);
        addUnderwingTurbofan(root, -4.8, 2.55, 1.0, 1.28);
        addUnderwingTurbofan(root, 4.8, 2.55, 1.0, 1.28);
        // Aerial refueling probe atop nose + tactical comms fairing
        addMesh(root, new THREE.CylinderGeometry(0.08, 0.12, 2.6, 10), M_GUNMETAL, 0.45, 4.6, 12.2, Math.PI / 2 - 0.18);
        return root;
      }

      case 'fighter-jet': {
        const m = (await loadGlb('road', 'stealth-fighter.glb')).clone(true);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn === 'skin' || mn === 'skin_plain') return cloneMatColor(orig, 0x323a44, 0.46, 0.42, 0.22, true);
          return null;
        });
        root.add(m);
        addFighterOrdnance(root, false);
        return root;
      }

      case 'ch47-chinook': {
        const m = (await loadGlb('road', 'tandem-rotor-helicopter.glb')).clone(true);
        m.scale.setScalar(0.65);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_slate') || mn === 'skin') return cloneMatColor(orig, 0x4b563c, 0.7, 0.16, 0.08, true);
          return null;
        });
        root.add(m);
        return root;
      }

      case 'ah64-apache': {
        const m = (await loadGlb('road', 'light-helicopter.glb')).clone(true);
        m.scale.setScalar(1.32);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_navy') || mn === 'skin') return cloneMatColor(orig, 0x3f4a33, 0.7, 0.18, 0.08, true);
          if (mn.includes('glass')) return M_GLASS_TINT;
          return null;
        });
        addApacheWeaponSuite(m);
        root.add(m);
        return root;
      }

      case 'uh60-blackhawk': {
        const m = (await loadGlb('road', 'light-helicopter.glb')).clone(true);
        m.scale.setScalar(1.36);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('paint_navy') || mn === 'skin') return cloneMatColor(orig, 0x262c33, 0.58, 0.28, 0.14, true);
          if (mn.includes('glass')) return M_GLASS_TINT;
          return null;
        });
        addBlackHawkTacticalKit(m);
        root.add(m);
        return root;
      }

      case 'humvee': {
        const m = (await loadGlb('road', 'offroad-4x4.glb')).clone(true);
        m.scale.set(1.14, 1.04, 1.08);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('body')) return cloneMatColor(orig, 0x9b8d6d, 0.72, 0.14, 0.06, true);
          if (mn.includes('chrome')) return M_GUNMETAL;
          return null;
        });
        addHumveeTacticalKit(m);
        root.add(m);
        return root;
      }

      case 'military-utility': {
        const m = (await loadGlb('world', 'dune-buggy.glb')).clone(true);
        m.scale.setScalar(1.08);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn.includes('body')) return cloneMatColor(orig, 0x4b563c, 0.7, 0.18, 0.08, true);
          if (mn.includes('chrome')) return M_GUNMETAL;
          return null;
        });
        // Roof LED tactical bar + rear radio pack & whip antenna
        addMesh(m, new THREE.BoxGeometry(1.1, 0.1, 0.12), M_GUNMETAL, 0, 1.62, 0.55);
        addMesh(m, new THREE.BoxGeometry(0.96, 0.06, 0.05), M_HEADLIGHT, 0, 1.62, 0.62);
        addMesh(m, new THREE.CylinderGeometry(0.012, 0.018, 1.9, 6), M_GUNMETAL, -0.58, 2.25, -1.35, -0.18);
        root.add(m);
        return root;
      }

      case 'military-truck': {
        const m = (await loadGlb('road', 'vehicles/box-truck.glb')).clone(true);
        m.scale.setScalar(1.18);
        repaintGlb(m, (mn, mesh, orig) => {
          if (mesh.includes('glass')) return M_GLASS_TINT;
          if (mesh.includes('headlight')) return M_HEADLIGHT;
          if (mesh.includes('taillight') || mesh.includes('brakelight')) return M_TAILLIGHT;
          if (mn.includes('palette')) return cloneMatColor(orig, 0x485339, 0.74, 0.16, 0.06, true);
          return null;
        });
        // Heavy steel military push bumper + roof tactical rack & amber beacon
        addMesh(m, new THREE.BoxGeometry(2.35, 0.36, 0.3), M_GUNMETAL, 0, 0.68, 3.22);
        addMesh(m, new THREE.BoxGeometry(1.75, 0.12, 1.25), M_GUNMETAL, 0, 2.68, 1.85);
        addMesh(m, new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), M_AMBER_LED, 0, 2.82, 1.95);
        addMesh(m, new THREE.CylinderGeometry(0.014, 0.02, 1.8, 6), M_GUNMETAL, -0.95, 3.2, 1.35, -0.15);
        root.add(m);
        return root;
      }

      case 'fuel-truck': {
        const m = (await loadGlb('road', 'vehicles/box-truck.glb')).clone(true);
        m.scale.setScalar(1.16);
        repaintGlb(m, (mn, mesh, orig) => {
          if (mesh.includes('glass')) return M_GLASS_TINT;
          if (mesh.includes('headlight')) return M_HEADLIGHT;
          if (mesh.includes('taillight') || mesh.includes('brakelight')) return M_TAILLIGHT;
          if (mn.includes('palette')) return cloneMatColor(orig, 0xc92534, 0.28, 0.35, 0.85, false);
          return null;
        });
        addFuelTankerDrum(m);
        root.add(m);
        return root;
      }

      case 'military-bus': {
        const m = (await loadGlb('world', 'non-step-city-bus.glb')).clone(true);
        m.scale.setScalar(1.04);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn === 'paint' || mn === 'roof_paint' || mn === 'skirt') return cloneMatColor(orig, 0x485339, 0.72, 0.16, 0.08, true);
          if (mn === 'accent') return cloneMatColor(orig, 0x2a3126, 0.74, 0.18, 0.06, true);
          if (mn === 'glass') return M_GLASS_TINT;
          return null;
        });
        addMesh(m, new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), M_AMBER_LED, 0, 3.22, 4.1);
        root.add(m);
        return root;
      }
    }
  } catch (err) {
    console.warn('[militaryVehicles] GLB load fallback for', id, err);
  }

  return createProcFleetMesh(id);
}

/** Synchronous builder: returns the sculpted HD APC/Tank directly, or compact fallback while async GLB loads. */
export function createProcFleetMesh(id: string): THREE.Group {
  if (id === 'military-apc') return buildMilitaryAPC();
  if (id === 'battle-tank') return buildBattleTank();
  if (id === 'c130-hercules') return createC130FlightMesh();
  const g = new THREE.Group();
  g.name = 'proc_fallback_' + id;
  return g;
}

/** AI Military Interceptor Jet (loads HD stealth-fighter.glb asynchronously into the returned Group) */
export function createInterceptorJetMesh(loadGlb?: FleetGlbLoader): THREE.Group {
  const g = new THREE.Group();
  g.name = 'military_interceptor_jet';
  if (loadGlb) {
    loadGlb('road', 'stealth-fighter.glb')
      .then((src) => {
        const m = src.clone(true);
        repaintGlb(m, (mn, _mesh, orig) => {
          if (mn === 'skin' || mn === 'skin_plain') return cloneMatColor(orig, 0x1e242c, 0.42, 0.48, 0.25, true);
          return null;
        });
        addFighterOrdnance(m, true);
        g.add(m);
      })
      .catch(() => undefined);
  }
  return g;
}
