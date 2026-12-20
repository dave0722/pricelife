/**
 * PRICELIFE — International Airport & Military Base Fleet (Procedural HD PBR 3D Models)
 * 8 Flyable Aircraft + 7 Military Ground Vehicles + AI Military Interceptor Jet.
 * Local coordinate convention: +Z = forward (nose), +Y = up, +X = port/left (matches GLB vehicles after scene's Math.PI Y-flip).
 * Spinning parts use standard names (rotor_main, rotor_tail, rotor_fore, rotor_aft, prop_*, wheel_FL/FR/RL/RR)
 * and retractable landing gear uses gear_* so scene.ts automatically animates and retracts them in flight.
 */
import * as THREE from 'three';

export const PROC_AIRCRAFT_IDS = new Set([
  'passenger-airliner',
  'cargo-aircraft',
  'private-jet',
  'military-transport',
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

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mStd(
  key: string,
  color: number,
  roughness = 0.35,
  metalness = 0.45,
  extra: THREE.MeshStandardMaterialParameters = {}
): THREE.MeshStandardMaterial {
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
    matCache.set(key, m);
  }
  return m;
}

const M_GLASS = () => mStd('glass', 0x16283d, 0.08, 0.85, { transparent: true, opacity: 0.78 });
const M_TIRE = () => mStd('tire', 0x1a1c20, 0.9, 0.08);
const M_RIM = () => mStd('rim', 0x8d95a0, 0.32, 0.82);
const M_DARK = () => mStd('dark', 0x22262e, 0.55, 0.5);
const M_STEEL = () => mStd('steel', 0xaab2bd, 0.25, 0.85);
const M_OLIVE = () => mStd('olive', 0x4b563c, 0.62, 0.28);
const M_OLIVE_DARK = () => mStd('olive_dark', 0x353e2b, 0.68, 0.24);
const M_DESERT = () => mStd('desert', 0x9c8b68, 0.65, 0.2);
const M_SLATE = () => mStd('slate', 0x4c5664, 0.42, 0.58);
const M_WHITE = () => mStd('white', 0xf2f5fa, 0.24, 0.35);
const M_NAVY = () => mStd('navy', 0x142c54, 0.26, 0.55);
const M_RED_ACC = () => mStd('red_acc', 0xd61c2e, 0.3, 0.45);
const M_GOLD_ACC = () => mStd('gold_acc', 0xeab308, 0.3, 0.6);
const M_GLOW_RED = () => mStd('glow_red', 0xff2233, 0.2, 0.1, { emissive: 0xff2233, emissiveIntensity: 2.2 });
const M_GLOW_GRN = () => mStd('glow_grn', 0x22ff66, 0.2, 0.1, { emissive: 0x22ff66, emissiveIntensity: 2.2 });
const M_GLOW_WHT = () => mStd('glow_wht', 0xffffff, 0.2, 0.1, { emissive: 0xfff4d0, emissiveIntensity: 2.0 });
const M_AFTERBURN = () => mStd('afterburn', 0xff7b1a, 0.1, 0.1, { emissive: 0xff6200, emissiveIntensity: 4.0 });
const M_ROTOR = () => mStd('rotor', 0x1e2228, 0.45, 0.6);

function addBox(parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, name?: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addCyl(parent: THREE.Object3D, rt: number, rb: number, h: number, x: number, y: number, z: number, mat: THREE.Material, rx = 0, rz = 0, seg = 12, name?: string): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, 0, rz);
  if (name) mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function addWheel(parent: THREE.Object3D, name: string, x: number, y: number, z: number, radius: number, width: number): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  g.position.set(x, y, z);
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, width, 14), M_TIRE());
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.03, 10), M_RIM());
  rim.rotation.z = Math.PI / 2;
  g.add(rim);
  parent.add(g);
  return g;
}

function addLandingGear(parent: THREE.Object3D, noseZ: number, mainZ: number, mainX: number, h: number): void {
  const g = new THREE.Group();
  g.name = 'gear_root';
  addCyl(g, 0.09, 0.09, h, 0, h * 0.5, noseZ, M_STEEL(), 0, 0, 8, 'gear_nose_strut');
  addCyl(g, 0.24, 0.24, 0.2, 0, 0.24, noseZ, M_TIRE(), 0, Math.PI / 2, 10, 'gear_nose_wheel');
  for (const sx of [-1, 1]) {
    addCyl(g, 0.11, 0.11, h, sx * mainX, h * 0.5, mainZ, M_STEEL(), 0, 0, 8, 'gear_main_strut');
    addCyl(g, 0.3, 0.3, 0.28, sx * mainX, 0.3, mainZ, M_TIRE(), 0, Math.PI / 2, 10, 'gear_main_wheel');
  }
  parent.add(g);
}

function addRotorHub(parent: THREE.Object3D, name: string, x: number, y: number, z: number, bladeLen: number, blades = 4, axis: 'y' | 'x' = 'y'): THREE.Group {
  const hub = new THREE.Group();
  hub.name = name;
  hub.position.set(x, y, z);
  addCyl(hub, 0.18, 0.22, 0.28, 0, 0, 0, M_DARK(), 0, axis === 'x' ? Math.PI / 2 : 0, 8);
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2;
    const b = new THREE.Group();
    if (axis === 'y') {
      b.rotation.y = a;
      addBox(b, 0.2, 0.035, bladeLen, 0, 0.05, bladeLen * 0.5, M_ROTOR());
    } else {
      b.rotation.x = a;
      addBox(b, 0.04, 0.13, bladeLen, 0, 0, bladeLen * 0.5, M_ROTOR());
    }
    hub.add(b);
  }
  parent.add(hub);
  return hub;
}

function addPropeller(parent: THREE.Object3D, name: string, x: number, y: number, z: number, r: number): THREE.Group {
  const hub = new THREE.Group();
  hub.name = name;
  hub.position.set(x, y, z);
  addCyl(hub, 0.12, 0.16, 0.26, 0, 0, 0, M_DARK(), Math.PI / 2, 0, 8);
  for (let i = 0; i < 4; i++) {
    const b = new THREE.Group();
    b.rotation.z = (i / 4) * Math.PI * 2;
    addBox(b, 0.12, r, 0.03, 0, r * 0.5, 0.04, M_ROTOR());
    hub.add(b);
  }
  parent.add(hub);
  return hub;
}

function buildPassengerAirliner(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_passenger_airliner';
  const y0 = 1.95;
  addCyl(g, 1.35, 1.35, 13.5, 0, y0, 0, M_WHITE(), Math.PI / 2, 0, 16, 'body_fuselage');
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.34, 14, 12), M_WHITE());
  nose.scale.set(1, 0.92, 1.7);
  nose.position.set(0, y0 - 0.06, 6.75);
  g.add(nose);
  addCyl(g, 0.4, 1.34, 3.8, 0, y0 + 0.15, -8.5, M_WHITE(), Math.PI / 2, 0, 14);
  addBox(g, 2.74, 0.26, 12.6, 0, y0 - 0.1, 0.2, M_NAVY());
  addBox(g, 2.76, 0.12, 12.4, 0, y0 + 0.08, 0.2, M_RED_ACC());
  addBox(g, 1.55, 0.42, 1.1, 0, y0 + 0.48, 6.95, M_GLASS(), 'window_cockpit');
  for (let i = -5; i <= 5; i++) addBox(g, 2.76, 0.24, 0.36, 0, y0 + 0.38, i * 1.02, M_GLASS());
  for (const sx of [-1, 1]) {
    const wing = addBox(g, 7.2, 0.26, 2.4, sx * 4.4, y0 - 0.35, -0.4, M_WHITE());
    wing.rotation.y = sx * -0.26;
    wing.rotation.z = sx * 0.05;
    const wl = addBox(g, 0.14, 1.05, 0.9, sx * 7.85, y0 + 0.32, -1.45, M_NAVY());
    wl.rotation.z = sx * -0.18;
    addCyl(g, 0.58, 0.54, 2.1, sx * 3.4, y0 - 0.95, 0.3, M_NAVY(), Math.PI / 2, 0, 12);
    addCyl(g, 0.48, 0.48, 0.18, sx * 3.4, y0 - 0.95, 1.32, M_DARK(), Math.PI / 2, 0, 12);
    addCyl(g, 0.35, 0.42, 0.4, sx * 3.4, y0 - 0.95, -0.82, M_STEEL(), Math.PI / 2, 0, 10);
    addBox(g, 0.22, 0.14, 0.22, sx * 7.8, y0 - 0.1, -1.35, sx > 0 ? M_GLOW_RED() : M_GLOW_GRN());
  }
  addBox(g, 5.2, 0.18, 1.35, 0, y0 + 0.35, -8.8, M_WHITE());
  const vTail = addBox(g, 0.24, 3.3, 2.3, 0, y0 + 1.95, -8.4, M_NAVY());
  vTail.rotation.x = -0.28;
  addBox(g, 0.26, 0.7, 1.8, 0, y0 + 2.4, -8.55, M_GOLD_ACC());
  addLandingGear(g, 6.2, -0.8, 2.2, 1.4);
  return g;
}

function buildCargoAircraft(military = false): THREE.Group {
  const g = new THREE.Group();
  g.name = military ? 'proc_military_transport' : 'proc_cargo_aircraft';
  const y0 = 1.85;
  const bodyM = military ? M_OLIVE() : M_WHITE();
  const accentM = military ? M_OLIVE_DARK() : M_GOLD_ACC();
  const stripeM = military ? M_DARK() : M_NAVY();
  addBox(g, 2.75, 2.55, 12.2, 0, y0, 0, bodyM, 'body_fuselage');
  addBox(g, 2.3, 1.95, 2.3, 0, y0 - 0.2, 6.9, bodyM);
  addBox(g, 2.35, 0.52, 0.9, 0, y0 + 0.45, 7.2, M_GLASS(), 'window_cockpit');
  const ramp = addBox(g, 2.4, 1.6, 3.4, 0, y0 + 0.35, -7.4, bodyM);
  ramp.rotation.x = 0.22;
  addBox(g, 2.8, 0.24, 11.8, 0, y0 - 0.4, 0, accentM);
  addBox(g, 2.82, 0.14, 11.6, 0, y0 - 0.18, 0, stripeM);
  addBox(g, 16.4, 0.3, 2.25, 0, y0 + 1.25, 0.3, bodyM);
  const propXs = [-5.4, -2.8, 2.8, 5.4];
  propXs.forEach((px, idx) => {
    addCyl(g, 0.34, 0.38, 1.9, px, y0 + 0.95, 0.85, accentM, Math.PI / 2, 0, 10);
    addPropeller(g, 'prop_' + idx, px, y0 + 0.95, 1.92, 1.05);
  });
  addBox(g, 0.28, 3.5, 2.1, 0, y0 + 2.45, -8.3, accentM);
  addBox(g, 5.4, 0.2, 1.2, 0, y0 + 4.05, -8.5, bodyM);
  addBox(g, 0.22, 0.14, 0.22, 8.1, y0 + 1.25, 0.3, M_GLOW_RED());
  addBox(g, 0.22, 0.14, 0.22, -8.1, y0 + 1.25, 0.3, M_GLOW_GRN());
  addLandingGear(g, 6.2, -0.5, 1.75, 1.15);
  return g;
}

function buildPrivateJet(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_private_jet';
  const y0 = 1.35;
  addCyl(g, 0.82, 0.82, 8.6, 0, y0, 0, M_WHITE(), Math.PI / 2, 0, 14, 'body_fuselage');
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.82, 2.4, 14), M_WHITE());
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, y0 - 0.05, 5.5);
  g.add(nose);
  addCyl(g, 0.25, 0.8, 2.5, 0, y0 + 0.1, -5.5, M_WHITE(), Math.PI / 2, 0, 12);
  addBox(g, 1.68, 0.14, 8.2, 0, y0 + 0.06, 0.2, M_GOLD_ACC());
  addBox(g, 1.1, 0.34, 1.0, 0, y0 + 0.32, 4.35, M_GLASS(), 'window_cockpit');
  for (let i = -2; i <= 2; i++) addBox(g, 1.68, 0.2, 0.34, 0, y0 + 0.22, i * 0.95, M_GLASS());
  for (const sx of [-1, 1]) {
    const w = addBox(g, 4.8, 0.18, 1.55, sx * 2.8, y0 - 0.25, -0.2, M_WHITE());
    w.rotation.y = sx * -0.32;
    addBox(g, 0.1, 0.65, 0.65, sx * 5.05, y0 + 0.12, -1.0, M_NAVY());
    addCyl(g, 0.32, 0.3, 1.65, sx * 1.15, y0 + 0.22, -3.9, M_NAVY(), Math.PI / 2, 0, 10);
    addBox(g, 0.16, 0.1, 0.16, sx * 5.0, y0 - 0.2, -0.95, sx > 0 ? M_GLOW_RED() : M_GLOW_GRN());
  }
  const vt = addBox(g, 0.18, 2.1, 1.5, 0, y0 + 1.35, -5.4, M_NAVY());
  vt.rotation.x = -0.32;
  addBox(g, 3.3, 0.14, 0.85, 0, y0 + 2.35, -5.75, M_WHITE());
  addLandingGear(g, 4.5, -0.5, 1.35, 0.95);
  return g;
}

function buildFighterJet(interceptor = false): THREE.Group {
  const g = new THREE.Group();
  g.name = interceptor ? 'proc_interceptor_jet' : 'proc_fighter_jet';
  const y0 = 1.25;
  const hull = interceptor ? M_DARK() : M_SLATE();
  const trim = interceptor ? M_RED_ACC() : M_DARK();
  addBox(g, 1.45, 0.85, 8.8, 0, y0, 0, hull, 'body_fuselage');
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.76, 3.4, 10), hull);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, y0 - 0.04, 6.1);
  g.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.68, 12, 10), M_GLASS());
  canopy.scale.set(0.95, 0.72, 2.4);
  canopy.position.set(0, y0 + 0.56, 2.4);
  g.add(canopy);
  for (const sx of [-1, 1]) {
    const w = addBox(g, 3.8, 0.14, 2.8, sx * 2.4, y0 - 0.05, -0.8, hull);
    w.rotation.y = sx * -0.42;
    addBox(g, 0.55, 0.55, 2.8, sx * 0.95, y0 - 0.08, 1.1, trim);
    const vt = addBox(g, 0.14, 1.65, 1.5, sx * 0.85, y0 + 0.95, -3.5, hull);
    vt.rotation.z = sx * -0.22;
    vt.rotation.x = -0.25;
    addCyl(g, 0.34, 0.3, 0.75, sx * 0.42, y0 - 0.04, -4.65, M_DARK(), Math.PI / 2, 0, 10);
    addCyl(g, 0.24, 0.12, 0.85, sx * 0.42, y0 - 0.04, -5.25, M_AFTERBURN(), Math.PI / 2, 0, 10);
    addBox(g, 0.16, 0.1, 0.16, sx * 4.2, y0 - 0.05, -1.9, sx > 0 ? M_GLOW_RED() : M_GLOW_GRN());
  }
  addBox(g, 3.6, 0.12, 1.0, 0, y0 - 0.02, -3.9, hull);
  if (!interceptor) addLandingGear(g, 4.2, -1.0, 1.45, 0.95);
  return g;
}

function buildCH47Chinook(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_ch47_chinook';
  const y0 = 1.45;
  addBox(g, 2.15, 1.85, 8.8, 0, y0, 0, M_OLIVE(), 'body_fuselage');
  addBox(g, 1.9, 1.45, 1.6, 0, y0 - 0.12, 5.0, M_OLIVE());
  addBox(g, 1.8, 0.65, 1.1, 0, y0 + 0.25, 5.2, M_GLASS(), 'window_cockpit');
  for (const sx of [-1, 1]) {
    addBox(g, 0.48, 0.7, 6.8, sx * 1.28, y0 - 0.48, -0.2, M_OLIVE_DARK());
    addCyl(g, 0.34, 0.32, 1.65, sx * 1.25, y0 + 0.45, -3.2, M_DARK(), Math.PI / 2, 0, 10);
  }
  addBox(g, 0.8, 0.95, 1.35, 0, y0 + 1.25, 3.4, M_OLIVE_DARK());
  addBox(g, 0.85, 1.55, 1.6, 0, y0 + 1.55, -3.9, M_OLIVE_DARK());
  addRotorHub(g, 'rotor_fore', 0, y0 + 1.85, 3.4, 3.85, 3, 'y');
  addRotorHub(g, 'rotor_aft', 0, y0 + 2.45, -3.9, 3.85, 3, 'y');
  for (const sx of [-1, 1]) {
    addWheel(g, 'gear_f_' + sx, sx * 1.35, 0.35, 2.8, 0.35, 0.24);
    addWheel(g, 'gear_r_' + sx, sx * 1.35, 0.35, -3.2, 0.35, 0.24);
  }
  return g;
}

function buildAH64Apache(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_ah64_apache';
  const y0 = 1.35;
  addBox(g, 1.15, 1.15, 5.2, 0, y0, 0.4, M_OLIVE_DARK(), 'body_fuselage');
  addBox(g, 1.05, 0.72, 2.8, 0, y0 + 0.55, 1.55, M_GLASS(), 'window_cockpit');
  addBox(g, 0.65, 0.58, 0.85, 0, y0 - 0.1, 3.35, M_DARK());
  addCyl(g, 0.06, 0.06, 1.35, 0, y0 - 0.55, 2.55, M_DARK(), Math.PI / 2, 0, 8);
  for (const sx of [-1, 1]) {
    addBox(g, 2.1, 0.16, 0.85, sx * 1.45, y0 - 0.12, 0.45, M_OLIVE());
    addCyl(g, 0.2, 0.2, 1.15, sx * 1.65, y0 - 0.38, 0.55, M_DARK(), Math.PI / 2, 0, 8);
    addCyl(g, 0.12, 0.12, 1.25, sx * 2.25, y0 - 0.35, 0.55, M_STEEL(), Math.PI / 2, 0, 8);
    addCyl(g, 0.28, 0.26, 1.75, sx * 0.82, y0 + 0.35, -0.35, M_OLIVE(), Math.PI / 2, 0, 10);
  }
  addBox(g, 0.42, 0.55, 4.6, 0, y0 + 0.15, -4.2, M_OLIVE_DARK());
  addBox(g, 0.18, 1.55, 0.85, 0, y0 + 0.85, -6.3, M_OLIVE());
  addBox(g, 1.9, 0.12, 0.48, 0, y0 + 0.25, -5.9, M_OLIVE());
  addRotorHub(g, 'rotor_main', 0, y0 + 1.35, 0.35, 4.2, 4, 'y');
  addRotorHub(g, 'rotor_tail', 0.24, y0 + 1.25, -6.3, 0.85, 4, 'x');
  for (const sx of [-1, 1]) {
    addCyl(g, 0.08, 0.08, 0.85, sx * 0.88, 0.65, 1.2, M_DARK(), 0, sx * -0.25, 8);
    addWheel(g, 'gear_m_' + sx, sx * 1.05, 0.3, 1.2, 0.3, 0.22);
  }
  addWheel(g, 'gear_tail', 0, 0.2, -6.1, 0.2, 0.14);
  return g;
}

function buildUH60BlackHawk(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_uh60_blackhawk';
  const y0 = 1.35;
  addBox(g, 1.85, 1.45, 5.4, 0, y0, 0.3, M_DARK(), 'body_fuselage');
  addBox(g, 1.65, 0.72, 1.45, 0, y0 + 0.18, 3.35, M_GLASS(), 'window_cockpit');
  addBox(g, 1.9, 0.62, 1.85, 0, y0 + 0.15, 0.65, M_GLASS());
  addBox(g, 1.35, 0.55, 2.2, 0, y0 + 0.95, 0.1, M_SLATE());
  addBox(g, 0.48, 0.6, 4.8, 0, y0 + 0.12, -4.4, M_DARK());
  const fin = addBox(g, 0.18, 1.75, 0.95, 0, y0 + 0.88, -6.65, M_DARK());
  fin.rotation.x = -0.22;
  addBox(g, 2.4, 0.12, 0.55, 0, y0 + 0.05, -6.45, M_DARK());
  addRotorHub(g, 'rotor_main', 0, y0 + 1.45, 0.25, 4.35, 4, 'y');
  addRotorHub(g, 'rotor_tail', 0.26, y0 + 1.35, -6.65, 0.95, 4, 'x');
  for (const sx of [-1, 1]) addWheel(g, 'gear_m_' + sx, sx * 1.15, 0.32, 1.35, 0.32, 0.24);
  addWheel(g, 'gear_tail', 0, 0.22, -6.35, 0.22, 0.16);
  return g;
}

function buildHumvee(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_humvee';
  addBox(g, 2.15, 0.78, 4.55, 0, 0.85, 0, M_DESERT(), 'body_main');
  addBox(g, 2.02, 0.76, 2.35, 0, 1.56, -0.35, M_DESERT());
  addBox(g, 1.9, 0.48, 0.12, 0, 1.55, 0.85, M_GLASS(), 'window_front');
  addBox(g, 2.06, 0.44, 1.85, 0, 1.55, -0.35, M_GLASS());
  addBox(g, 1.95, 0.12, 0.25, 0, 0.92, 2.36, M_DARK());
  addCyl(g, 0.42, 0.46, 0.22, 0, 2.04, -0.25, M_DARK(), 0, 0, 10);
  addBox(g, 0.28, 0.22, 0.1, 0.72, 0.95, 2.3, M_GLOW_WHT());
  addBox(g, 0.28, 0.22, 0.1, -0.72, 0.95, 2.3, M_GLOW_WHT());
  addWheel(g, 'wheel_FL', 1.1, 0.48, 1.48, 0.48, 0.34);
  addWheel(g, 'wheel_FR', -1.1, 0.48, 1.48, 0.48, 0.34);
  addWheel(g, 'wheel_RL', 1.1, 0.48, -1.48, 0.48, 0.34);
  addWheel(g, 'wheel_RR', -1.1, 0.48, -1.48, 0.48, 0.34);
  return g;
}

function buildMilitaryTruck(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_military_truck';
  addBox(g, 2.35, 1.55, 2.2, 0, 1.55, 2.2, M_OLIVE(), 'body_cab');
  addBox(g, 2.1, 0.62, 0.12, 0, 1.82, 3.32, M_GLASS(), 'window_front');
  addBox(g, 2.42, 0.85, 4.75, 0, 1.25, -1.45, M_OLIVE_DARK());
  addBox(g, 2.36, 1.45, 4.65, 0, 2.32, -1.45, M_DESERT());
  addBox(g, 2.4, 0.28, 6.9, 0, 0.72, 0.1, M_DARK());
  addWheel(g, 'wheel_FL', 1.22, 0.56, 2.35, 0.56, 0.38);
  addWheel(g, 'wheel_FR', -1.22, 0.56, 2.35, 0.56, 0.38);
  addWheel(g, 'wheel_RL', 1.22, 0.56, -1.25, 0.56, 0.38);
  addWheel(g, 'wheel_RR', -1.22, 0.56, -1.25, 0.56, 0.38);
  addWheel(g, 'wheel_RL2', 1.22, 0.56, -2.55, 0.56, 0.38);
  addWheel(g, 'wheel_RR2', -1.22, 0.56, -2.55, 0.56, 0.38);
  return g;
}

function buildMilitaryAPC(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_military_apc';
  addBox(g, 2.55, 1.22, 6.2, 0, 1.25, 0, M_SLATE(), 'body_hull');
  const glacis = addBox(g, 2.45, 0.95, 1.5, 0, 1.15, 3.35, M_SLATE());
  glacis.rotation.x = 0.45;
  addBox(g, 1.25, 0.28, 0.18, 0, 1.65, 3.15, M_GLASS());
  addBox(g, 1.15, 0.55, 1.45, 0, 2.12, 0.35, M_DARK());
  addCyl(g, 0.08, 0.09, 2.1, 0, 2.15, 1.8, M_STEEL(), Math.PI / 2, 0, 8);
  const zs = [2.1, 0.75, -0.75, -2.1];
  zs.forEach((z, i) => {
    addWheel(g, i === 0 ? 'wheel_FL' : i === 3 ? 'wheel_RL' : 'wheel_L' + i, 1.32, 0.54, z, 0.54, 0.36);
    addWheel(g, i === 0 ? 'wheel_FR' : i === 3 ? 'wheel_RR' : 'wheel_R' + i, -1.32, 0.54, z, 0.54, 0.36);
  });
  return g;
}

function buildBattleTank(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_battle_tank';
  for (const sx of [-1, 1]) {
    addBox(g, 0.68, 0.88, 6.2, sx * 1.45, 0.46, 0, M_DARK());
    addBox(g, 0.76, 0.45, 6.3, sx * 1.48, 0.85, 0, M_OLIVE_DARK());
    for (let i = -2; i <= 2; i++) addCyl(g, 0.34, 0.34, 0.7, sx * 1.45, 0.34, i * 1.15, M_TIRE(), 0, Math.PI / 2, 10);
  }
  addBox(g, 2.55, 0.92, 6.35, 0, 1.05, 0, M_OLIVE(), 'body_hull');
  const turret = new THREE.Group();
  turret.name = 'tank_turret';
  turret.position.set(0, 1.85, -0.15);
  addBox(turret, 2.15, 0.78, 3.15, 0, 0, 0, M_OLIVE());
  addBox(turret, 1.6, 0.32, 1.2, 0, 0.52, -0.45, M_OLIVE_DARK());
  addCyl(turret, 0.13, 0.16, 4.85, 0, 0.08, 3.65, M_OLIVE_DARK(), Math.PI / 2, 0, 10);
  addCyl(turret, 0.19, 0.19, 0.65, 0, 0.08, 2.6, M_DARK(), Math.PI / 2, 0, 10);
  g.add(turret);
  return g;
}

function buildMilitaryUtility(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_military_utility';
  addBox(g, 1.85, 0.65, 3.65, 0, 0.72, 0, M_OLIVE(), 'body_main');
  for (const sx of [-0.82, 0.82]) {
    addCyl(g, 0.05, 0.05, 1.1, sx, 1.45, 0.7, M_DARK(), -0.2, 0, 6);
    addCyl(g, 0.05, 0.05, 1.1, sx, 1.45, -1.1, M_DARK(), 0.15, 0, 6);
    addBox(g, 0.08, 0.08, 1.9, sx, 1.95, -0.2, M_DARK());
  }
  addBox(g, 1.72, 0.08, 0.08, 0, 1.95, 0.65, M_DARK());
  addBox(g, 1.72, 0.08, 0.08, 0, 1.95, -1.05, M_DARK());
  addWheel(g, 'wheel_FL', 0.98, 0.42, 1.25, 0.42, 0.3);
  addWheel(g, 'wheel_FR', -0.98, 0.42, 1.25, 0.42, 0.3);
  addWheel(g, 'wheel_RL', 0.98, 0.42, -1.25, 0.42, 0.3);
  addWheel(g, 'wheel_RR', -0.98, 0.42, -1.25, 0.42, 0.3);
  return g;
}

function buildFuelTruck(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_fuel_truck';
  addBox(g, 2.3, 1.55, 2.1, 0, 1.5, 2.45, M_GOLD_ACC(), 'body_cab');
  addBox(g, 2.05, 0.62, 0.12, 0, 1.78, 3.52, M_GLASS());
  addBox(g, 2.35, 0.3, 7.2, 0, 0.72, 0, M_DARK());
  addCyl(g, 1.08, 1.08, 4.9, 0, 1.95, -1.25, M_WHITE(), Math.PI / 2, 0, 16);
  addCyl(g, 1.11, 1.11, 0.45, 0, 1.95, -1.25, M_RED_ACC(), Math.PI / 2, 0, 16);
  addBox(g, 0.35, 0.24, 0.35, 0, 2.4, 2.45, M_AFTERBURN());
  addWheel(g, 'wheel_FL', 1.2, 0.54, 2.5, 0.54, 0.36);
  addWheel(g, 'wheel_FR', -1.2, 0.54, 2.5, 0.54, 0.36);
  addWheel(g, 'wheel_RL', 1.2, 0.54, -1.2, 0.54, 0.36);
  addWheel(g, 'wheel_RR', -1.2, 0.54, -1.2, 0.54, 0.36);
  addWheel(g, 'wheel_RL2', 1.2, 0.54, -2.5, 0.54, 0.36);
  addWheel(g, 'wheel_RR2', -1.2, 0.54, -2.5, 0.54, 0.36);
  return g;
}

function buildMilitaryBus(): THREE.Group {
  const g = new THREE.Group();
  g.name = 'proc_military_bus';
  addBox(g, 2.45, 2.25, 9.2, 0, 1.72, 0, M_OLIVE(), 'body_bus');
  addBox(g, 2.48, 0.22, 9.22, 0, 1.25, 0, M_OLIVE_DARK());
  addBox(g, 2.25, 0.85, 0.14, 0, 2.08, 4.62, M_GLASS(), 'window_front');
  for (let i = -3; i <= 3; i++) addBox(g, 2.5, 0.72, 0.92, 0, 2.08, i * 1.18, M_GLASS());
  addWheel(g, 'wheel_FL', 1.22, 0.52, 2.95, 0.52, 0.34);
  addWheel(g, 'wheel_FR', -1.22, 0.52, 2.95, 0.52, 0.34);
  addWheel(g, 'wheel_RL', 1.22, 0.52, -2.95, 0.52, 0.34);
  addWheel(g, 'wheel_RR', -1.22, 0.52, -2.95, 0.52, 0.34);
  return g;
}

export function createProcFleetMesh(id: string): THREE.Group {
  switch (id) {
    case 'passenger-airliner': return buildPassengerAirliner();
    case 'cargo-aircraft': return buildCargoAircraft(false);
    case 'private-jet': return buildPrivateJet();
    case 'military-transport': return buildCargoAircraft(true);
    case 'fighter-jet': return buildFighterJet(false);
    case 'ch47-chinook': return buildCH47Chinook();
    case 'ah64-apache': return buildAH64Apache();
    case 'uh60-blackhawk': return buildUH60BlackHawk();
    case 'humvee': return buildHumvee();
    case 'military-truck': return buildMilitaryTruck();
    case 'military-apc': return buildMilitaryAPC();
    case 'battle-tank': return buildBattleTank();
    case 'military-utility': return buildMilitaryUtility();
    case 'fuel-truck': return buildFuelTruck();
    case 'military-bus': return buildMilitaryBus();
    default: return buildHumvee();
  }
}

export function createInterceptorJetMesh(): THREE.Group {
  return buildFighterJet(true);
}
