/**
 * PRICELIFE — Fort Price Military Base & Hidden Military Access Card Site (t1180u)
 * Features:
 *  - High-security perimeter fence, 4 Guard Towers with rotating searchlights, Main & Secondary Entrance Gates
 *  - Enterable Command Center (walkable interior with holographic map table & military mission terminal)
 *  - Barracks, Mess Hall, Medical Building, Storage Warehouses, Fuel Depot, Maintenance Bay
 *  - Off-Road Training Grounds, Hidden Underground Research Bunker (animated blast doors)
 *  - Military Runway 09M/27M + 2 Restricted Aircraft Hangars (animated doors) + 3 Helipads (H1-H3)
 *  - Patrolling military guards + parked fleet (7 military ground vehicles + 5 military aircraft)
 *  - Secret Abandoned Coastal Radar Bunker at MILITARY_CARD_SPOT holding the collectible Military Access Card
 *  - 3D AI Military Interceptor Jet for restricted airspace escalation
 */
import * as THREE from 'three';
import { MILITARY_BASE, MILITARY_GATE, MILITARY_RUNWAY, MILITARY_CARD_SPOT, surfaceY, type Deck } from './layout';
import { createInterceptorJetMesh, loadProcFleetMesh, groundLocal, type FleetGlbLoader } from './militaryVehicles';
import type { ProcVehicleSpawn } from './airport';
import type { Collider } from './physics';
import { applyDetail } from '../gfx/procSurface';
import { buildC130 } from './c130';

export interface MilitaryBaseBuild {
  group: THREE.Group;
  colliders: Collider[];
  decks: Deck[];
  gateCollider: Collider;
  procVehicles: ProcVehicleSpawn[];
  signs: THREE.MeshStandardMaterial[];
  interceptor: THREE.Group;
  setAuthorized(auth: boolean): void;
  setCardCollected(collected: boolean): void;
  isNearC130Ramp(playerX: number, playerZ: number): boolean;
  isNearC130Cockpit(playerX: number, playerZ: number): boolean;
  isC130RampOpen(): boolean;
  toggleC130Ramp(): boolean;
  closeC130Ramp(): void;
  setC130Parked(visible: boolean): void;
  getC130Pose(): { x: number; y: number; z: number; heading: number };
  tick(dt: number, playerX: number, playerZ: number, authorized: boolean): void;
}

function makeMilitarySignTex(authorized: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = '#11161d';
  x.fillRect(0, 0, 1024, 512);
  x.fillStyle = authorized ? '#15803d' : '#b91c1c';
  x.fillRect(0, 0, 1024, 118);
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '900 62px system-ui, sans-serif';
  x.fillText(authorized ? 'CLEARANCE GRANTED · AUTHORIZED' : 'RESTRICTED MILITARY ZONE', 512, 60);
  x.font = '900 80px system-ui, sans-serif';
  x.fillText('FORT PRICE BASE', 512, 220);
  x.font = '800 50px system-ui, sans-serif';
  x.fillStyle = authorized ? '#4ade80' : '#facc15';
  x.fillText(authorized ? 'GROUND & AIRSPACE CLEARED' : 'MILITARY ACCESS CARD REQUIRED', 512, 338);
  x.font = '700 36px system-ui, sans-serif';
  x.fillStyle = '#cbd5e1';
  x.fillText(authorized ? 'Hangars, Command Center & Runway Open' : 'All-Altitude Airspace Strictly Enforced', 512, 430);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeHelipadTex(label: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#334155';
  x.fillRect(0, 0, 256, 256);
  x.strokeStyle = '#facc15';
  x.lineWidth = 14;
  x.beginPath();
  x.arc(128, 128, 102, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = '#f8fafc';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '900 124px system-ui, sans-serif';
  x.fillText('H', 128, 122);
  x.font = '800 28px system-ui, sans-serif';
  x.fillStyle = '#facc15';
  x.fillText(label, 128, 210);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildMilitaryBase(loadGlb?: FleetGlbLoader): MilitaryBaseBuild {
  const group = new THREE.Group();
  group.name = 'fort-price-military-base';
  const colliders: Collider[] = [];
  const decks: Deck[] = [];
  const LIFT = 0.07;
  const signs: THREE.MeshStandardMaterial[] = [];

  const std = (color: number, roughness = 0.72, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const Y = (x: number, z: number) => surfaceY(x, z);
  const baseY = MILITARY_BASE.level;

  const M_CONCRETE = std(0x8a929b, 0.84);
  const M_ASPHALT = std(0x272c33, 0.86); // t1208u: deeper tarmac with a touch more specular contrast
  const M_OLIVE = std(0x4b563c, 0.72);
  const M_OLIVE_DARK = std(0x313a27, 0.78);
  const M_DESERT = std(0xa3916e, 0.75);
  const M_STEEL = std(0x525d6b, 0.45, { metalness: 0.65 });
  const M_DARK = std(0x1f252e, 0.55, { metalness: 0.45 });
  const M_GLASS = std(0x7cb8db, 0.1, { metalness: 0.3, transparent: true, opacity: 0.48 });
  const M_RED_GLOW = std(0xff2a3c, 0.2, { emissive: 0xff2a3c, emissiveIntensity: 2.2 });
  const M_GRN_GLOW = std(0x22ff66, 0.2, { emissive: 0x22ff66, emissiveIntensity: 2.0 });
  const M_CYAN_GLOW = std(0x22e6ff, 0.2, { emissive: 0x22e6ff, emissiveIntensity: 1.8 });
  const M_GOLD_GLOW = std(0xffd23f, 0.2, { emissive: 0xffc800, emissiveIntensity: 2.4 });
  const M_WHITE = std(0xeef2f6, 0.5);
  signs.push(M_RED_GLOW, M_GRN_GLOW, M_CYAN_GLOW, M_GOLD_GLOW);

  const addBox = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y + h / 2, z);
    b.castShadow = true;
    b.receiveShadow = true;
    parent.add(b);
    return b;
  };

  const addCollider = (minX: number, maxX: number, minZ: number, maxZ: number, id: string, y0 = baseY, h = 10) => {
    colliders.push({ kind: 'box', minX, maxX, minZ, maxZ, id, minY: y0 - 3, maxY: y0 + h });
  };

  // ===========================================================================
  // 1. BASE PAVED APRON, MILITARY RUNWAY 09M/27M & 3 HELIPADS
  // ===========================================================================
  // Main paved base tarmac slab (solid 1.8m concrete apron with textured asphalt top — no thin floating edge from air)
  const tarmacMats = [M_CONCRETE, M_CONCRETE, M_ASPHALT, M_CONCRETE, M_CONCRETE, M_CONCRETE];
  const tarmac = new THREE.Mesh(new THREE.BoxGeometry(540, 1.8, 540), tarmacMats);
  tarmac.position.set(440, baseY + 0.08 - 0.9, -1690);
  tarmac.receiveShadow = true;
  group.add(tarmac);
  decks.push({ minX: 170, maxX: 710, minZ: -1960, maxZ: -1420, top: baseY + 0.08 - LIFT });

  // Military Runway 09M/27M centerline stripes & edge lights
  const rw = MILITARY_RUNWAY;
  const stripeGeo = new THREE.BoxGeometry(1.2, 0.08, 14);
  const stripeZs: number[] = [];
  for (let z = rw.z0 - 20; z >= rw.z1 + 20; z -= 28) stripeZs.push(z);
  const rwStripes = new THREE.InstancedMesh(stripeGeo, M_WHITE, stripeZs.length);
  const tmpM = new THREE.Matrix4();
  stripeZs.forEach((z, i) => {
    tmpM.makeTranslation(rw.x, baseY + 0.14, z);
    rwStripes.setMatrixAt(i, tmpM);
  });
  group.add(rwStripes);

  const rwLightGeo = new THREE.BoxGeometry(0.45, 0.45, 0.45);
  const rwLightPts: [number, number][] = [];
  for (let z = rw.z0; z >= rw.z1; z -= 36) {
    rwLightPts.push([rw.x - rw.w / 2 - 1.5, z]);
    rwLightPts.push([rw.x + rw.w / 2 + 1.5, z]);
  }
  const rwLights = new THREE.InstancedMesh(rwLightGeo, M_GOLD_GLOW, rwLightPts.length);
  rwLightPts.forEach(([lx, lz], i) => {
    tmpM.makeTranslation(lx, baseY + 0.35, lz);
    rwLights.setMatrixAt(i, tmpM);
  });
  group.add(rwLights);

  // 3 Military Helipads (H1, H2, H3)
  const padZs = [-1560, -1670, -1780];
  padZs.forEach((pz, idx) => {
    const pm = new THREE.MeshStandardMaterial({ map: makeHelipadTex('H' + (idx + 1)), roughness: 0.7 });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(24, 0.25, 24), pm);
    pad.position.set(470, baseY + 0.16, pz);
    pad.receiveShadow = true;
    group.add(pad);
    decks.push({ minX: 470 - 12, maxX: 470 + 12, minZ: pz - 12, maxZ: pz + 12, top: baseY + 0.285 - LIFT });
  });

  // ===========================================================================
  // 2. HIGH-SECURITY PERIMETER FENCE, 4 GUARD TOWERS & MAIN CHECKPOINT GATE
  // ===========================================================================
  const x0 = MILITARY_BASE.x0 + 4;
  const x1 = MILITARY_BASE.x1 - 4;
  const zS = MILITARY_BASE.z0 - 4;
  const zN = MILITARY_BASE.z1 + 4;
  const gx = MILITARY_GATE.x;
  const gHalf = MILITARY_GATE.half;
  const fenceRuns: [number, number, number, number][] = [
    [x0, zN, x1, zN],
    [x0, zS, x0, zN],
    [x1, zS, x1, zN],
    [x0, zS, gx - gHalf, zS],
    [gx + gHalf, zS, x1, zS],
  ];
  const FH = 4.2;
  const M_FENCE = std(0x64748b, 0.5, { metalness: 0.7, transparent: true, opacity: 0.55, side: THREE.DoubleSide });
  for (const [ax, az, bx, bz] of fenceRuns) {
    const L = Math.hypot(bx - ax, bz - az);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(L, FH), M_FENCE);
    pl.position.set((ax + bx) / 2, baseY + FH / 2, (az + bz) / 2);
    pl.rotation.y = Math.atan2(-(bz - az), bx - ax);
    group.add(pl);
    // Razor wire top rail
    const rail = new THREE.Mesh(new THREE.BoxGeometry(L, 0.35, 0.45), M_DARK);
    rail.position.set((ax + bx) / 2, baseY + FH + 0.15, (az + bz) / 2);
    rail.rotation.y = pl.rotation.y;
    group.add(rail);
    const hx = Math.abs(bx - ax) / 2 + 0.4;
    const hz = Math.abs(bz - az) / 2 + 0.4;
    addCollider((ax + bx) / 2 - hx, (ax + bx) / 2 + hx, (az + bz) / 2 - hz, (az + bz) / 2 + hz, 'mil-fence', baseY, FH + 2);
  }

  // 4 Corner Guard Towers with rotating searchlights
  const towerLights: THREE.Object3D[] = [];
  for (const [tx2, tz2] of [[x0 + 6, zS - 6], [x1 - 6, zS - 6], [x0 + 6, zN + 6], [x1 - 6, zN + 6]]) {
    const tg = new THREE.Group();
    tg.position.set(tx2, baseY, tz2);
    addBox(tg, 4.2, 15.5, 4.2, 0, -4.0, 0, M_CONCRETE);
    addBox(tg, 5.4, 2.8, 5.4, 0, 11.5, 0, M_OLIVE_DARK);
    addBox(tg, 5.5, 1.4, 5.5, 0, 12.2, 0, M_GLASS);
    addBox(tg, 6.2, 0.6, 6.2, 0, 14.3, 0, M_DARK);
    const lamp = new THREE.Group();
    lamp.position.set(0, 15.2, 0);
    addBox(lamp, 0.9, 0.6, 1.2, 0, 0, 0.4, M_GOLD_GLOW);
    tg.add(lamp);
    towerLights.push(lamp);
    group.add(tg);
  }

  // Main Entrance Sliding Blast Gate + Checkpoint Booth + Status Sign
  const gateLeft = addBox(group, gHalf, 3.8, 0.65, gx - gHalf / 2, baseY, zS, M_DARK);
  const gateRight = addBox(group, gHalf, 3.8, 0.65, gx + gHalf / 2, baseY, zS, M_DARK);
  addBox(group, gHalf * 2 + 2.4, 1.1, 1.2, gx, baseY + 5.8, zS, M_OLIVE_DARK);
  addBox(group, 1.2, 10.2, 1.2, gx - gHalf - 0.8, baseY - 4.0, zS, M_CONCRETE);
  addBox(group, 1.2, 10.2, 1.2, gx + gHalf + 0.8, baseY - 4.0, zS, M_CONCRETE);
  const gateLampMat = std(0xff2a3c, 0.2, { emissive: 0xff2a3c, emissiveIntensity: 2.2 });
  signs.push(gateLampMat);
  addBox(group, 1.2, 0.6, 1.2, gx, baseY + 6.9, zS, gateLampMat);

  // Dynamic Military Sign facing traffic arriving on Fort Price Causeway (grounded on solid checkpoint plaza)
  let signAuth = false;
  const signMat = new THREE.MeshStandardMaterial({ map: makeMilitarySignTex(false), emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.4 });
  signMat.emissiveMap = signMat.map;
  signs.push(signMat);
  const signX = gx + gHalf + 3.2, signZ = zS - 3.5;
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.1, 0.25), [M_DARK, M_DARK, M_DARK, M_DARK, signMat, signMat]);
  signBoard.position.set(signX, baseY + 4.4, signZ);
  group.add(signBoard);
  addBox(group, 0.35, 6.4, 0.35, signX - 3.0, baseY - 2.0, signZ, M_STEEL);
  addBox(group, 0.35, 6.4, 0.35, signX + 3.0, baseY - 2.0, signZ, M_STEEL);

  const gateCollider: Collider = { kind: 'box', minX: gx - gHalf, maxX: gx + gHalf, minZ: zS - 1.2, maxZ: zS + 1.2, id: 'gate:military', minY: baseY - 3, maxY: baseY + 8 };
  colliders.push(gateCollider);

  // ===========================================================================
  // 3. ENTERABLE COMMAND CENTER (Walkable Tactical Interior + Mission Terminal)
  // ===========================================================================
  const ccX = 320, ccZ = -1535, ccW = 34, ccD = 26, ccH = 9.5;
  const cc = new THREE.Group();
  cc.position.set(ccX, baseY, ccZ);
  group.add(cc);
  addBox(cc, ccW, 0.25, ccD, 0, 0, 0, M_CONCRETE);
  decks.push({ minX: ccX - ccW / 2, maxX: ccX + ccW / 2, minZ: ccZ - ccD / 2, maxZ: ccZ + ccD / 2, top: baseY + 0.25 - LIFT });
  addBox(cc, ccW + 2, 1.0, ccD + 2, 0, ccH, 0, M_OLIVE_DARK);
  addBox(cc, ccW, ccH, 0.8, 0, 0.25, -ccD / 2, M_OLIVE);
  addBox(cc, 0.8, ccH, ccD, -ccW / 2, 0.25, 0, M_OLIVE);
  addBox(cc, 0.8, ccH, ccD, ccW / 2, 0.25, 0, M_OLIVE);
  // South front wall with 8m open doorway
  addBox(cc, 13, ccH, 0.8, -10.5, 0.25, ccD / 2, M_OLIVE);
  addBox(cc, 13, ccH, 0.8, 10.5, 0.25, ccD / 2, M_OLIVE);
  addBox(cc, 8.2, 3.2, 0.9, 0, ccH - 3.2, ccD / 2, M_DARK);
  // Interior glowing holographic tactical map table + radar consoles
  addBox(cc, 8.5, 1.15, 5.2, 0, 0.25, -1.5, M_DARK);
  addBox(cc, 7.6, 0.16, 4.4, 0, 1.42, -1.5, M_CYAN_GLOW);
  addBox(cc, 16, 3.4, 0.4, 0, 2.2, -ccD / 2 + 1.2, M_DARK);
  addBox(cc, 14.5, 2.4, 0.2, 0, 2.7, -ccD / 2 + 1.45, M_CYAN_GLOW);
  // Roof radar array
  addBox(cc, 1.2, 6.5, 1.2, 6, ccH + 1.0, -4, M_STEEL);
  addCollider(ccX - ccW / 2, ccX + ccW / 2, ccZ - ccD / 2 - 0.5, ccZ - ccD / 2 + 0.5, 'mil-cc-n', baseY, ccH);
  addCollider(ccX - ccW / 2 - 0.5, ccX - ccW / 2 + 0.5, ccZ - ccD / 2, ccZ + ccD / 2, 'mil-cc-w', baseY, ccH);
  addCollider(ccX + ccW / 2 - 0.5, ccX + ccW / 2 + 0.5, ccZ - ccD / 2, ccZ + ccD / 2, 'mil-cc-e', baseY, ccH);
  addCollider(ccX - ccW / 2, ccX - 4.2, ccZ + ccD / 2 - 0.5, ccZ + ccD / 2 + 0.5, 'mil-cc-sl', baseY, ccH);
  addCollider(ccX + 4.2, ccX + ccW / 2, ccZ + ccD / 2 - 0.5, ccZ + ccD / 2 + 0.5, 'mil-cc-sr', baseY, ccH);

  // ===========================================================================
  // 4. BARRACKS, MESS HALL, MEDICAL, WAREHOUSES, FUEL DEPOT & TRAINING GROUNDS
  // ===========================================================================
  const placeBlock = (x: number, z: number, w: number, h: number, d: number, mat: THREE.Material, roof: THREE.Material, id: string) => {
    addBox(group, w, h, d, x, baseY, z, mat);
    addBox(group, w + 0.8, 0.65, d + 0.8, x, baseY + h, z, roof);
    addCollider(x - w / 2 - 0.3, x + w / 2 + 0.3, z - d / 2 - 0.3, z + d / 2 + 0.3, id, baseY, h + 1);
  };
  // Barracks 1 & 2
  placeBlock(215, -1485, 42, 7.2, 16, M_DESERT, M_OLIVE_DARK, 'mil-barracks-1');
  placeBlock(215, -1545, 42, 7.2, 16, M_DESERT, M_OLIVE_DARK, 'mil-barracks-2');
  // Mess Hall & Medical Building
  placeBlock(215, -1610, 36, 6.2, 18, M_CONCRETE, M_OLIVE, 'mil-mess');
  placeBlock(320, -1615, 26, 6.5, 18, M_WHITE, M_RED_GLOW, 'mil-medical');
  // Storage Warehouses & Maintenance Bay
  placeBlock(395, -1475, 34, 8.5, 20, M_STEEL, M_DARK, 'mil-warehouse-1');
  placeBlock(395, -1875, 38, 8.5, 22, M_STEEL, M_DARK, 'mil-warehouse-2');
  // Armored Fuel Storage Depot
  for (let i = 0; i < 3; i++) {
    const fx = 345 + i * 15, fz = -1925;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(4.8, 4.8, 6.5, 14), M_OLIVE_DARK);
    t.position.set(fx, baseY + 3.25, fz);
    t.castShadow = true;
    group.add(t);
    addCollider(fx - 5, fx + 5, fz - 5, fz + 5, 'mil-fuel-' + i, baseY, 7);
  }

  // Off-Road Training Grounds (dirt berms & ramps, west sector x=180..295, z=-1680..-1845)
  for (let i = 0; i < 4; i++) {
    const bx = 210 + (i % 2) * 52, bz = -1705 - Math.floor(i / 2) * 62;
    addBox(group, 18, 1.4, 8, bx, baseY, bz, M_DESERT);
    addBox(group, 14, 0.8, 5, bx, baseY + 1.4, bz, M_OLIVE_DARK);
  }

  // Hidden Underground Research Bunker Entrance (NW corner of base)
  const bnkX = 215, bnkZ = -1910;
  addBox(group, 28, 7.5, 22, bnkX, baseY, bnkZ, M_CONCRETE);
  addBox(group, 30, 1.2, 24, bnkX, baseY + 7.5, bnkZ, M_OLIVE_DARK);
  const bunkerDoor = addBox(group, 10, 5.4, 0.8, bnkX, baseY, bnkZ + 11.2, M_STEEL);
  addBox(group, 1.4, 0.6, 0.6, bnkX, baseY + 6.0, bnkZ + 11.4, M_CYAN_GLOW);
  addCollider(bnkX - 14, bnkX + 14, bnkZ - 11, bnkZ + 10.5, 'mil-bunker', baseY, 9);

  // ===========================================================================
  // 5. RESTRICTED MILITARY AIRCRAFT HANGARS (Animated Sliding Doors)
  // ===========================================================================
  // t1204u: BIG hollow walk-in / drive-in hangars. Open east front (sliding doors only), separate side + back walls,
  // arched roof on steel trusses, concrete floor, bay lights and tool racks. Colliders only on the side/back walls (+ closed doors).
  type MilHangar = { left: THREE.Mesh; right: THREE.Mesh; hx: number; hz: number; k: number; col: Collider; doorTravel: number; doorClosedZ: number };
  const milHangars: MilHangar[] = [];
  const M_HANGER_IN = std(0x6d7682, 0.8, { metalness: 0.2 });
  const M_BAY_LIGHT = std(0xfff4d6, 0.2, { emissive: 0xffe6b0, emissiveIntensity: 2.6 });
  const M_TRUSS = std(0x8a95a3, 0.4, { metalness: 0.75 });
  const HW = 44, HD = 56, HH = 13, ARCH = 5.5; // interior ~44 m deep (X) x 56 m wide (Z), 13 m walls + 5.5 m arch
  const buildMilHangar = (hx: number, hz: number, id: string) => {
    const hg = new THREE.Group();
    hg.position.set(hx, baseY, hz);
    group.add(hg);
    addBox(hg, HW, 0.2, HD, 0, 0, 0, M_CONCRETE);
    decks.push({ minX: hx - HW / 2, maxX: hx + HW / 2 + 1, minZ: hz - HD / 2, maxZ: hz + HD / 2, top: baseY + 0.2 - LIFT });
    addBox(hg, 0.9, HH, HD, -HW / 2, 0.2, 0, M_OLIVE_DARK);
    addBox(hg, 0.5, HH - 0.2, HD - 1.8, -HW / 2 + 0.7, 0.2, 0, M_HANGER_IN);
    addBox(hg, HW, HH, 0.9, 0, 0.2, -HD / 2, M_OLIVE_DARK);
    addBox(hg, HW - 1.8, HH - 0.2, 0.5, 0, 0.2, -HD / 2 + 0.7, M_HANGER_IN);
    addBox(hg, HW, HH, 0.9, 0, 0.2, HD / 2, M_OLIVE_DARK);
    addBox(hg, HW - 1.8, HH - 0.2, 0.5, 0, 0.2, HD / 2 - 0.7, M_HANGER_IN);
    // East front: header above the door + two narrow corner posts (doorway itself fully open, no wall behind the doors)
    addBox(hg, 0.9, 2.2, HD, HW / 2, HH - 2.0, 0, M_OLIVE_DARK);
    addBox(hg, 0.9, HH - 2.0, 1.6, HW / 2, 0.2, -HD / 2 + 0.8, M_OLIVE_DARK);
    addBox(hg, 0.9, HH - 2.0, 1.6, HW / 2, 0.2, HD / 2 - 0.8, M_OLIVE_DARK);
    const archGeo = new THREE.CylinderGeometry(HD / 2 + 0.6, HD / 2 + 0.6, HW + 1.6, 28, 1, true, 0, Math.PI);
    const arch = new THREE.Mesh(archGeo, new THREE.MeshStandardMaterial({ color: 0x3b4631, roughness: 0.7, metalness: 0.3, side: THREE.DoubleSide }));
    arch.rotation.z = Math.PI / 2;
    arch.scale.set(1, 1, ARCH / (HD / 2 + 0.6));
    arch.position.set(0, HH + 0.2, 0);
    arch.castShadow = true;
    hg.add(arch);
    const capShape = new THREE.Shape();
    capShape.moveTo(-HD / 2 - 0.6, 0);
    capShape.absellipse(0, 0, HD / 2 + 0.6, ARCH, 0, Math.PI, false, 0);
    capShape.lineTo(-HD / 2 - 0.6, 0);
    const capGeo = new THREE.ShapeGeometry(capShape, 20);
    for (const sx of [-HW / 2 - 0.4, HW / 2 + 0.4]) {
      const cap = new THREE.Mesh(capGeo, M_OLIVE_DARK);
      cap.rotation.y = Math.PI / 2;
      cap.position.set(sx, HH + 0.2, 0);
      hg.add(cap);
    }
    for (let i = 0; i < 5; i++) {
      const tx = -HW / 2 + 4 + i * ((HW - 8) / 4);
      const rib = new THREE.Mesh(new THREE.TorusGeometry(HD / 2 - 0.4, 0.22, 6, 24, Math.PI), M_TRUSS);
      rib.rotation.y = Math.PI / 2;
      rib.scale.set(1, ARCH / (HD / 2 - 0.4), 1);
      rib.position.set(tx, HH + 0.1, 0);
      hg.add(rib);
      for (const lz of [-HD / 4, HD / 4]) {
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.25, 0.9), M_BAY_LIGHT);
        lamp.position.set(tx, HH + ARCH * 0.72, lz);
        hg.add(lamp);
      }
    }
    for (const sz of [-HD / 2 + 2.2, HD / 2 - 2.2]) {
      addBox(hg, 10, 1.1, 1.6, -HW / 2 + 8, 0.2, sz, M_STEEL);
      addBox(hg, 6, 2.4, 0.6, -HW / 2 + 8, 1.3, sz + (sz < 0 ? -0.6 : 0.6), M_TRUSS);
      addBox(hg, 8, 1.1, 1.6, HW / 2 - 10, 0.2, sz, M_STEEL);
    }
    addBox(hg, HW - 2, 0.02, 0.3, 0, 0.2, -HD / 2 + 6, M_GOLD_GLOW);
    addBox(hg, HW - 2, 0.02, 0.3, 0, 0.2, HD / 2 - 6, M_GOLD_GLOW);
    const doorW = HD / 2 - 1.2;
    const dl = addBox(hg, 0.5, HH - 2.2, doorW, HW / 2 + 0.35, 0.2, -doorW / 2, M_STEEL);
    const dr = addBox(hg, 0.5, HH - 2.2, doorW, HW / 2 + 0.35, 0.2, doorW / 2, M_STEEL);
    addCollider(hx - HW / 2 - 0.6, hx - HW / 2 + 0.6, hz - HD / 2, hz + HD / 2, id + '-w', baseY, HH);
    addCollider(hx - HW / 2, hx + HW / 2, hz - HD / 2 - 0.6, hz - HD / 2 + 0.6, id + '-n', baseY, HH);
    addCollider(hx - HW / 2, hx + HW / 2, hz + HD / 2 - 0.6, hz + HD / 2 + 0.6, id + '-s', baseY, HH);
    const col: Collider = { kind: 'box', minX: hx + HW / 2 - 0.5, maxX: hx + HW / 2 + 0.9, minZ: hz - HD / 2 + 1, maxZ: hz + HD / 2 - 1, id: id + '-door', minY: baseY - 2, maxY: baseY + HH };
    colliders.push(col);
    milHangars.push({ left: dl, right: dr, hx: hx + HW / 2, hz, k: 0, col, doorTravel: doorW + 0.6, doorClosedZ: doorW / 2 });
  };
  buildMilHangar(522, -1560, 'mil-hangar-1');
  buildMilHangar(522, -1730, 'mil-hangar-2');

  // ===========================================================================
  // 6. PATROLLING MILITARY GUARDS
  // ===========================================================================
  const guards: { g: THREE.Group; bx: number; bz: number; phase: number; axis: 'x' | 'z' }[] = [];
  const addGuard = (x: number, z: number, axis: 'x' | 'z') => {
    const g = new THREE.Group();
    g.userData.blockyNpc = 0;
    g.userData.npcRole = 'guard';
    g.position.set(x, baseY + 0.08, z);
    group.add(g);
    guards.push({ g, bx: x, bz: z, phase: guards.length * 1.4, axis });
  };
  addGuard(gx - 5, zS - 6, 'x');
  addGuard(gx + 5, zS - 6, 'x');
  addGuard(320, -1512, 'x');
  addGuard(420, -1620, 'z');
  addGuard(280, -1455, 'x');

  // ===========================================================================
  // 7. SECRET HIDDEN MILITARY ACCESS CARD SITE (Abandoned Coastal Radar Bunker)
  // ===========================================================================
  const cx = MILITARY_CARD_SPOT.x;
  const cz = MILITARY_CARD_SPOT.z;
  const cy = Y(cx, cz);
  const cardSite = new THREE.Group();
  cardSite.position.set(cx, cy, cz);
  group.add(cardSite);
  // Concrete radar pad + alcove walls + rotating radar dish
  addBox(cardSite, 12, 0.3, 12, 0, 0, 0, M_CONCRETE);
  decks.push({ minX: cx - 6, maxX: cx + 6, minZ: cz - 6, maxZ: cz + 6, top: cy + 0.3 - LIFT });
  addBox(cardSite, 12, 3.6, 0.7, 0, 0.3, -5.6, M_CONCRETE);
  addBox(cardSite, 0.7, 3.6, 11.2, -5.6, 0.3, 0, M_CONCRETE);
  addBox(cardSite, 12.6, 0.5, 6.2, 0, 3.9, -2.8, M_OLIVE_DARK);
  addBox(cardSite, 1.4, 1.1, 1.4, 0, 0.3, 0, M_DARK); // security pedestal
  // Floating glowing Military Access Card + beacon beam
  const cardGroup = new THREE.Group();
  cardGroup.position.set(0, 1.85, 0);
  addBox(cardGroup, 0.95, 0.6, 0.08, 0, 0, 0, M_GOLD_GLOW);
  addBox(cardGroup, 0.35, 0.24, 0.1, -0.22, 0.06, 0, M_CYAN_GLOW);
  const cardBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.35, 0.85, 16, 12, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
  );
  cardBeam.position.set(0, 8, 0);
  cardGroup.add(cardBeam);
  cardSite.add(cardGroup);

  // ===========================================================================
  // 8. AI MILITARY INTERCEPTOR JET (for restricted airspace escalation)
  // ===========================================================================
  const interceptor = createInterceptorJetMesh(loadGlb);
  interceptor.visible = false;
  group.add(interceptor);

  // ===========================================================================
  // 9. PARKED USABLE MILITARY FLEET (7 Ground Vehicles + 5 Military Aircraft)
  // ===========================================================================
  const procVehicles: ProcVehicleSpawn[] = [
    // Motor pool ground vehicles
    { id: 'humvee', x: 295, z: -1465, rotY: 0, militaryOnly: true },
    { id: 'military-utility', x: 312, z: -1465, rotY: 0, militaryOnly: true },
    { id: 'military-truck', x: 332, z: -1465, rotY: 0, militaryOnly: true },
    { id: 'military-apc', x: 352, z: -1465, rotY: 0, militaryOnly: true },
    { id: 'battle-tank', x: 270, z: -1580, rotY: Math.PI / 2, militaryOnly: true },
    { id: 'fuel-truck', x: 390, z: -1530, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'military-bus', x: 260, z: -1485, rotY: 0, militaryOnly: true },
    // Military aircraft on helipads & runway apron
    { id: 'ah64-apache', x: 470, z: -1560, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'uh60-blackhawk', x: 470, z: -1670, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'ch47-chinook', x: 470, z: -1780, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'fighter-jet', x: 562, z: -1560, rotY: 0, militaryOnly: true },
    { id: 'military-transport', x: 562, z: -1730, rotY: 0, militaryOnly: true },
    // t1208u: the aircraft INSIDE both big hangars are real enterable / flyable spawns (nose toward the east door so they taxi straight out)
    { id: 'fighter-jet', x: 514, z: -1574, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'ah64-apache', x: 514, z: -1546, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'ch47-chinook', x: 512, z: -1742, rotY: -Math.PI / 2, militaryOnly: true },
    { id: 'uh60-blackhawk', x: 514, z: -1716, rotY: -Math.PI / 2, militaryOnly: true },
  ];

  // ===========================================================================
  // 9b. HD DISPLAY AIRCRAFT INSIDE THE BIG HANGARS + AMBIENT MILITARY AIR TRAFFIC (t1204u / t1205u)
  // ===========================================================================
  // t1208u: hangar display aircraft replaced by enterable ProcVehicleSpawn entries above (scene.ts parks + grounds them).

  type Ambient = { root: THREE.Group; rotors: THREE.Object3D[]; kind: 'jet' | 'heli'; phase: number; period: number; lane: number };
  const ambient: Ambient[] = [];
  const RWX = MILITARY_RUNWAY.x;
  const addAmbient = (id: string, kind: 'jet' | 'heli', phase: number, period: number, lane = 0) => {
    const root = new THREE.Group();
    root.name = 'mil-ambient-' + id;
    root.rotation.order = 'YXZ';
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI;
    root.add(holder);
    group.add(root);
    const a: Ambient = { root, rotors: [], kind, phase, period, lane };
    ambient.push(a);
    if (loadGlb) void loadProcFleetMesh(id, loadGlb).then((inner) => {
      holder.add(inner);
      groundLocal(inner, 0.02); // gear / skids 2 cm above the root origin
      inner.traverse((o) => { if (/^(front_rotor|rear_rotor|main_rotor|tail_rotor)$/.test(o.name)) a.rotors.push(o); });
    }).catch(() => undefined);
  };
  addAmbient('fighter-jet', 'jet', 0, 120, 0);
  addAmbient('fighter-jet', 'jet', 0.5, 132, 1);
  addAmbient('uh60-blackhawk', 'heli', 0.25, 140);

  const smooth = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const DEG = Math.PI / 180;
  // Surfaces: tarmac top baseY+0.08, helipad top baseY+0.285. Root sits on the surface so gear (root+0.02) never sinks in.
  const JET_GY = baseY + 0.08;
  const HELI_GY = baseY + 0.285;
  const PADX = 404, PADZ = -1780; // dedicated ambient helipad spot west of H3 (clear of the parked Chinook)
  /** position along the ambient loop */
  const ambientPos = (a: Ambient, u: number, out: THREE.Vector3) => {
    u = ((u % 1) + 1) % 1;
    if (a.kind === 'jet') {
      const gy = JET_GY;
      const x0 = RWX; // both jets use the runway centreline, separated in time by phase
      if (u < 0.16) { // takeoff roll: accelerating
        const t = u / 0.16; out.set(x0, gy, lerp(-1900, -1660, t * t));
      } else if (u < 0.21) { // rotation + lift-off
        const t = (u - 0.16) / 0.05; out.set(x0, gy + 6 * t * t, lerp(-1660, -1560, t));
      } else if (u < 0.34) { // steady climb
        const t = (u - 0.21) / 0.13; out.set(x0, gy + 6 + 134 * smooth(t) , lerp(-1560, -1300, t));
      } else if (u < 0.68) { // wide orbit over base & bay
        const t = (u - 0.34) / 0.34; const ang = -Math.PI / 2 + t * Math.PI * 2;
        out.set(RWX + Math.cos(ang) * 260, gy + 140 + Math.sin(t * Math.PI * 2) * 8, -1040 + Math.sin(ang) * 260);
      } else if (u < 0.80) { // turn onto final + stabilized descent (gentle slope)
        const t = smooth((u - 0.68) / 0.12); out.set(RWX, lerp(gy + 140, gy + 28, t), lerp(-1300, -1660, t));
      } else if (u < 0.88) { // short final + flare to touchdown
        const t = (u - 0.80) / 0.08; const e = 1 - (1 - t) * (1 - t); out.set(RWX, gy + 28 * (1 - e), lerp(-1660, -1800, t));
      } else { // rollout, decelerating
        const t = (u - 0.88) / 0.12; out.set(RWX, gy, lerp(-1800, -1900, 1 - (1 - t) * (1 - t)));
      }
    } else {
      const gy = HELI_GY;
      const px = PADX, pz = PADZ;
      if (u < 0.08) { const t = smooth(u / 0.08); out.set(px, gy + 16 * t, pz); } // vertical liftoff
      else if (u < 0.18) { const t = smooth((u - 0.08) / 0.10); out.set(lerp(px, 500, t), gy + 16 + 34 * t, lerp(pz, -1560, t)); } // transition
      else if (u < 0.74) { const t = (u - 0.18) / 0.56; const ang = t * Math.PI * 2; out.set(330 + Math.cos(ang) * 170, gy + 50 + Math.sin(ang * 2) * 4, -1560 + Math.sin(ang) * 180); }
      else if (u < 0.84) { const t = smooth((u - 0.74) / 0.10); out.set(lerp(330 + Math.cos(0) * 170, px, t), lerp(gy + 50, gy + 14, t), lerp(-1560, pz, t)); } // return, descending to hover
      else if (u < 0.90) { out.set(px, gy + 14, pz); } // level hover over the pad
      else { const t = smooth((u - 0.90) / 0.10); out.set(px, gy + 14 * (1 - t), pz); } // gentle vertical touchdown
    }
  };
  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const headingOf = (p: THREE.Vector3, q: THREE.Vector3) => Math.atan2(-(q.x - p.x), -(q.z - p.z));
  const wrapPi = (d: number) => Math.atan2(Math.sin(d), Math.cos(d));
  const updateAmbient = (dt: number) => {
    for (const a of ambient) {
      a.phase = (a.phase + dt / a.period) % 1;
      const u = a.phase;
      ambientPos(a, u, tmpA);
      ambientPos(a, u + 0.003, tmpB);
      ambientPos(a, u - 0.003, tmpC);
      a.root.position.copy(tmpA);
      const dx = tmpB.x - tmpA.x, dy = tmpB.y - tmpA.y, dz = tmpB.z - tmpA.z;
      const moving = dx * dx + dz * dz > 1e-4;
      let pitch = 0, roll = 0;
      if (a.kind === 'jet') {
        if (moving) a.root.rotation.y = headingOf(tmpA, tmpB);
        const fpa = Math.atan2(dy, Math.hypot(dx, dz)); // flight-path angle
        if (u < 0.16) pitch = 0;
        else if (u < 0.21) pitch = lerp(0, 12 * DEG, smooth((u - 0.16) / 0.05));
        else if (u < 0.34) pitch = Math.max(6 * DEG, Math.min(13 * DEG, fpa + 4 * DEG));
        else if (u < 0.68) pitch = Math.max(-3 * DEG, Math.min(6 * DEG, fpa + 2 * DEG));
        else if (u < 0.80) pitch = lerp(-5 * DEG, -4 * DEG, (u - 0.68) / 0.12);
        else if (u < 0.88) pitch = lerp(-4 * DEG, 6 * DEG, smooth((u - 0.80) / 0.08)); // flare
        else pitch = lerp(3 * DEG, 0, smooth((u - 0.88) / 0.05));
        // bank from turn rate (heading change across the sample window)
        if (u >= 0.21 && u < 0.86 && moving) {
          const hPrev = headingOf(tmpC, tmpA), hNext = headingOf(tmpA, tmpB);
          const dH = wrapPi(hNext - hPrev);
          roll = Math.max(-38 * DEG, Math.min(38 * DEG, dH * 9));
        }
      } else {
        if (moving) a.root.rotation.y = headingOf(tmpA, tmpB);
        if (u < 0.08) pitch = 0;
        else if (u < 0.18) pitch = -7 * DEG * smooth((u - 0.08) / 0.06);
        else if (u < 0.74) pitch = -6 * DEG;
        else if (u < 0.84) pitch = lerp(-6 * DEG, 6 * DEG, smooth((u - 0.74) / 0.10)); // deceleration flare
        else if (u < 0.90) pitch = 6 * DEG * (1 - smooth((u - 0.84) / 0.06));
        else pitch = 0;
        pitch = Math.max(-9 * DEG, Math.min(7 * DEG, pitch));
        if (u >= 0.18 && u < 0.80 && moving) {
          const hPrev = headingOf(tmpC, tmpA), hNext = headingOf(tmpA, tmpB);
          roll = Math.max(-20 * DEG, Math.min(20 * DEG, wrapPi(hNext - hPrev) * 7));
        }
      }
      a.root.rotation.x = pitch;
      a.root.rotation.z += (roll - a.root.rotation.z) * Math.min(1, dt * 3);
      for (const r of a.rotors) { if (r.name === 'tail_rotor') r.rotation.x += dt * 40; else r.rotation.y += dt * 28; }
    }
  };


  // ===========================================================================
  // t1216u: FORT PRICE CAUSEWAY DRIVE-IN APPROACH + SECURITY CHECKPOINT, and HD military architecture
  // ===========================================================================
  applyDetail(M_CONCRETE, 'wall', 0.35, 0.9);
  applyDetail(M_ASPHALT, 'asphalt', 0.45, 1);
  applyDetail(M_OLIVE, 'wall', 0.4, 0.9);
  applyDetail(M_OLIVE_DARK, 'wall', 0.4, 0.9);
  applyDetail(M_DESERT, 'wall', 0.4, 0.9);
  applyDetail(M_STEEL, 'wall', 0.5, 0.7);
  applyDetail(M_HANGER_IN, 'wall', 0.4, 0.8);
  const M_ROOF_RED = std(0x8e2f24, 0.7);
  const M_TRIM = std(0xb9b2a4, 0.8);
  const M_WIN = std(0x1b2a3a, 0.18, { metalness: 0.55, emissive: 0xffd9a0, emissiveIntensity: 0.35 });
  const M_GLASS_DARK = std(0x16283a, 0.12, { metalness: 0.7, emissive: 0x6fb7d8, emissiveIntensity: 0.28 });
  const M_RIB = std(0x5d6750, 0.55, { metalness: 0.45 });
  const M_YELLOW = std(0xe2b423, 0.6);
  const M_STRIPE_RED = std(0xc62828, 0.5);
  const M_FLOOD = std(0xfff1cf, 0.3, { emissive: 0xffe2a8, emissiveIntensity: 2.4 });
  const M_JERSEY = std(0xc9c3b4, 0.85);
  applyDetail(M_TRIM, 'wall', 0.4, 0.8); applyDetail(M_JERSEY, 'wall', 0.4, 0.8); applyDetail(M_RIB, 'wall', 0.6, 0.8);
  signs.push(M_FLOOD);

  // ---- instanced detail buckets (one draw call per material)
  type Inst = { g: THREE.BufferGeometry; m: THREE.Material; mats: THREE.Matrix4[] };
  const buckets = new Map<string, Inst>();
  const boxG = new THREE.BoxGeometry(1, 1, 1);
  const put = (key: string, m: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, ry = 0, rz = 0, g: THREE.BufferGeometry = boxG) => {
    let b = buckets.get(key); if (!b) { b = { g, m, mats: [] }; buckets.set(key, b); }
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz));
    b.mats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz)));
  };
  const flushBuckets = () => {
    for (const b of buckets.values()) {
      const im = new THREE.InstancedMesh(b.g, b.m, b.mats.length);
      b.mats.forEach((mm, i) => im.setMatrixAt(i, mm));
      im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false;
      group.add(im);
    }
    buckets.clear();
  };

  // ---- Causeway -> base approach: the bridge deck (8.3 m) ends ~z -1412 over the channel, the base plateau (9.5 m)
  // starts at z -1420, leaving a water gap. Bridge it with a solid ramp deck + sloped road surface.
  const AP_X0 = 223.5, AP_X1 = 256.5, AP_Z_S = -1402, AP_Z_N = -1423;
  const roadTop = 8.37, apronTop = baseY + 0.08;
  const rampY = (z: number) => { const t = THREE.MathUtils.clamp((AP_Z_S - z) / (AP_Z_S - AP_Z_N), 0, 1); return roadTop + (apronTop - roadTop) * t; };
  {
    const cx = 240;
    const yS = rampY(AP_Z_S), yN = rampY(AP_Z_N);
    const geo = new THREE.BufferGeometry();
    const bot = -6.0;
    // 8 corners: south top/bottom, north top/bottom (wide solid abutment foundation under ramp + gate)
    const v = [
      AP_X0, yS, AP_Z_S, AP_X1, yS, AP_Z_S, AP_X0, yN, AP_Z_N, AP_X1, yN, AP_Z_N,
      AP_X0, bot, AP_Z_S, AP_X1, bot, AP_Z_S, AP_X0, bot, AP_Z_N, AP_X1, bot, AP_Z_N,
    ];
    const idx = [
      0, 2, 1, 1, 2, 3, // top
      4, 5, 6, 5, 7, 6, // bottom
      0, 1, 4, 1, 5, 4, // south
      2, 6, 3, 3, 6, 7, // north
      0, 4, 2, 2, 4, 6, // west
      1, 3, 5, 3, 7, 5, // east
    ];
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const ramp = new THREE.Mesh(geo, M_CONCRETE); ramp.receiveShadow = true; ramp.name = 'fort-price-causeway-approach'; group.add(ramp);
    // asphalt roadway strip on top of the sloped approach
    const len = AP_Z_S - AP_Z_N; const slope = Math.atan2(yN - yS, len);
    const roadStrip = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.08, len + 0.5), M_ASPHALT);
    roadStrip.position.set(cx, (yS + yN) / 2 + 0.02, (AP_Z_S + AP_Z_N) / 2);
    roadStrip.rotation.x = slope; roadStrip.receiveShadow = true; group.add(roadStrip);
    // concrete parapets along both outer edges of the approach
    for (const px of [AP_X0 + 0.35, AP_X1 - 0.35]) {
      const par = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.05, len), M_CONCRETE);
      par.position.set(px, (yS + yN) / 2 + 0.5, (AP_Z_S + AP_Z_N) / 2);
      par.rotation.x = slope; par.castShadow = true; par.receiveShadow = true; group.add(par);
    }
    // painted entry lane markings on the approach
    for (let z = AP_Z_S - 2; z > AP_Z_N + 2; z -= 4.5) put('yellow', M_YELLOW, cx, rampY(z) + 0.07, z, 0.22, 0.02, 2.4);
    for (const ex of [233.2, 246.8]) put('white', M_WHITE, ex, (yS + yN) / 2 + 0.07, (AP_Z_S + AP_Z_N) / 2, 0.18, 0.02, len - 1);
    decks.push({ minX: AP_X0, maxX: AP_X1, minZ: AP_Z_N, maxZ: AP_Z_S, top: yN - LIFT, topAt: (_x, z) => rampY(z) + 0.04 - LIFT });

    // Solid concrete checkpoint plaza foundation under z=-1385..-1402 (grounds guardhouse, canopy, barriers, floodlights)
    const cpLen = 17;
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(AP_X1 - AP_X0, roadTop - bot, cpLen), M_CONCRETE);
    plaza.position.set(cx, (roadTop + bot) / 2, -1393.5);
    plaza.receiveShadow = true;
    group.add(plaza);
    const plazaRoad = new THREE.Mesh(new THREE.BoxGeometry(15.2, 0.06, cpLen), M_ASPHALT);
    plazaRoad.position.set(cx, roadTop + 0.01, -1393.5);
    plazaRoad.receiveShadow = true;
    group.add(plazaRoad);
    for (const px of [AP_X0 + 0.35, AP_X1 - 0.35]) {
      addBox(group, 0.7, 1.05, cpLen, px, roadTop, -1393.5, M_CONCRETE);
    }
    decks.push({ minX: AP_X0, maxX: AP_X1, minZ: -1402, maxZ: -1385, top: roadTop + 0.04 - LIFT });

    // Solid concrete bridge piers under Fort Price Causeway over the water channel (z=-1120..-1368)
    for (let pz = -1120; pz >= -1368; pz -= 36) {
      for (const px of [234.5, 245.5]) {
        put('pier', M_CONCRETE, px, -1.3, pz, 2.2, 17.4, 2.2);
      }
      put('pier', M_CONCRETE, cx, 7.05, pz, 14.6, 1.0, 2.6);
    }
  }

  // ---- Security checkpoint on the causeway, just before the main gate (road surface ~8.3 m)
  const cpZ = -1394;
  const cpY = roadTop;
  const barrierArms: THREE.Group[] = [];
  {
    // concrete guardhouse with windows and roof overhang, west side of the lanes
    const ghX = 227.2;
    addBox(group, 4.6, 3.2, 5.2, ghX, cpY, cpZ, M_CONCRETE);
    addBox(group, 4.7, 1.25, 5.3, ghX, cpY + 1.35, cpZ, M_GLASS_DARK);
    addBox(group, 6.2, 0.35, 6.8, ghX, cpY + 3.2, cpZ, M_OLIVE_DARK);
    addBox(group, 4.8, 0.25, 5.4, ghX, cpY + 0.0, cpZ, M_TRIM);
    addCollider(ghX - 2.4, ghX + 2.4, cpZ - 2.7, cpZ + 2.7, 'mil-guardhouse', cpY, 3.6);
    // security canopy spanning the lanes
    for (const px of [229.9, 250.1]) addBox(group, 0.55, 6.0, 0.55, px, cpY, cpZ - 1.5, M_STEEL);
    addBox(group, 21.6, 0.45, 7.2, 240, cpY + 6.0, cpZ - 1.5, M_OLIVE_DARK);
    addBox(group, 21.8, 0.18, 0.3, 240, cpY + 5.8, cpZ + 2.1, M_YELLOW);
    for (const lx of [235, 240, 245]) put('flood', M_FLOOD, lx, cpY + 5.85, cpZ - 1.5, 1.2, 0.12, 0.5);
    // checkpoint sign band
    addBox(group, 12, 0.9, 0.2, 240, cpY + 6.45, cpZ + 2.15, M_DARK);

    // red/white striped barrier arms, one per lane, hinged on posts beside the lanes
    const armLane = (postX: number, dir: 1 | -1) => {
      addBox(group, 0.5, 1.15, 0.5, postX, cpY, cpZ + 2.6, M_YELLOW);
      const pivot = new THREE.Group(); pivot.position.set(postX + dir * 0.3, cpY + 1.05, cpZ + 2.6); group.add(pivot);
      const L = 7.6;
      for (let i = 0; i < 6; i++) {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(L / 6, 0.16, 0.16), i % 2 ? M_WHITE : M_STRIPE_RED);
        seg.position.set(dir * (i + 0.5) * (L / 6), 0, 0); pivot.add(seg);
      }
      barrierArms.push(pivot);
    };
    armLane(231.6, 1);
    armLane(248.4, -1);

    // yellow/black Jersey barriers + bollards flanking the lanes
    for (const bx of [229.6, 250.4]) {
      for (let i = 0; i < 3; i++) {
        const bz = cpZ + 6 - i * 4.2;
        addBox(group, 0.8, 0.95, 3.4, bx, cpY, bz, M_JERSEY);
        put('yellow', M_YELLOW, bx, cpY + 0.62, bz, 0.84, 0.22, 3.42);
      }
      for (let i = 0; i < 3; i++) {
        const bol = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 1.05, 8), M_YELLOW);
        bol.position.set(bx + (bx < 240 ? 1.1 : -1.1), cpY + 0.52, cpZ + 8.5 + i * 1.6); group.add(bol);
      }
    }
    // checkpoint floodlight poles
    for (const fx of [228.6, 251.4]) {
      addBox(group, 0.28, 8.5, 0.28, fx, cpY, cpZ + 4.5, M_STEEL);
      put('flood', M_FLOOD, fx, cpY + 8.6, cpZ + 4.5, 1.4, 0.35, 0.6);
    }
    // painted STOP line + lane arrows on the approach road
    put('white', M_WHITE, 240, cpY + 0.03, cpZ + 4.2, 15, 0.02, 0.45);
  }

  // ---- HD architecture details on the flat block buildings
  const dress = (x: number, z: number, w: number, h: number, d: number, floors: number) => {
    // concrete plinth + cornice trim
    put('trim', M_TRIM, x, baseY + 0.35, z, w + 0.5, 0.7, d + 0.5);
    put('trim', M_TRIM, x, baseY + h - 0.15, z, w + 1.1, 0.35, d + 1.1);
    // recessed framed windows on the long south/north faces and short east/west faces
    const rows = Math.max(1, floors);
    for (let r = 0; r < rows; r++) {
      const wy = baseY + 1.9 + r * ((h - 2.6) / Math.max(1, rows));
      const n = Math.max(2, Math.floor(w / 5));
      for (let i = 0; i < n; i++) {
        const wx = x - w / 2 + (i + 0.5) * (w / n);
        for (const s of [-1, 1]) {
          put('trim', M_TRIM, wx, wy, z + s * (d / 2 + 0.04), 2.3, 1.8, 0.12);
          put('win', M_WIN, wx, wy, z + s * (d / 2 + 0.1), 1.9, 1.45, 0.08);
        }
      }
      const m = Math.max(1, Math.floor(d / 5));
      for (let i = 0; i < m; i++) {
        const wz = z - d / 2 + (i + 0.5) * (d / m);
        for (const s of [-1, 1]) {
          put('trim', M_TRIM, x + s * (w / 2 + 0.04), wy, wz, 0.12, 1.8, 2.3);
          put('win', M_WIN, x + s * (w / 2 + 0.1), wy, wz, 0.08, 1.45, 1.9);
        }
      }
    }
    // entrance door on the south face
    put('dark', M_DARK, x, baseY + 1.3, z + d / 2 + 0.08, 1.8, 2.6, 0.12);
    // rooftop HVAC units + comms antenna
    put('steel', M_STEEL, x - w * 0.22, baseY + h + 1.25, z, 2.6, 1.2, 1.8);
    put('steel', M_STEEL, x + w * 0.18, baseY + h + 1.15, z + d * 0.15, 2.0, 1.0, 1.6);
    put('steel', M_STEEL, x + w * 0.36, baseY + h + 3.4, z - d * 0.25, 0.12, 4.6, 0.12);
  };
  dress(215, -1485, 42, 7.2, 16, 2);
  dress(215, -1545, 42, 7.2, 16, 2);
  dress(215, -1610, 36, 6.2, 18, 1);
  dress(320, -1615, 26, 6.5, 18, 1);
  dress(395, -1475, 34, 8.5, 20, 1);
  dress(395, -1875, 38, 8.5, 22, 1);
  dress(215, -1910, 28, 7.5, 22, 1);
  // Command Center ("Fort Price Operations Terminal") — dedicated exterior architecture keeping 8m south doorway & walkable interior clear
  {
    const x = ccX, z = ccZ, w = ccW, h = ccH, d = ccD;
    // Exterior plinth strips on N/E/W walls and left/right wings of S wall (never inside, never across doorway)
    put('trim', M_TRIM, x, baseY + 0.35, z - d / 2 - 0.15, w + 0.6, 0.7, 0.4);
    put('trim', M_TRIM, x - w / 2 - 0.15, baseY + 0.35, z, 0.4, 0.7, d + 0.6);
    put('trim', M_TRIM, x + w / 2 + 0.15, baseY + 0.35, z, 0.4, 0.7, d + 0.6);
    put('trim', M_TRIM, x - 10.6, baseY + 0.35, z + d / 2 + 0.15, 13.0, 0.7, 0.4);
    put('trim', M_TRIM, x + 10.6, baseY + 0.35, z + d / 2 + 0.15, 13.0, 0.7, 0.4);
    // Roof cornice trim
    put('trim', M_TRIM, x, baseY + h - 0.15, z, w + 1.2, 0.35, d + 1.2);
    // Recessed framed windows on North, East, West walls (2 floors)
    for (let r = 0; r < 2; r++) {
      const wy = baseY + 2.4 + r * 3.6;
      for (let i = 0; i < 6; i++) {
        const wx = x - w / 2 + (i + 0.5) * (w / 6);
        put('trim', M_TRIM, wx, wy, z - d / 2 - 0.08, 2.5, 1.85, 0.14);
        put('win', M_WIN, wx, wy, z - d / 2 - 0.14, 2.1, 1.45, 0.08);
      }
      for (let i = 0; i < 4; i++) {
        const wz = z - d / 2 + (i + 0.5) * (d / 4);
        for (const s of [-1, 1]) {
          put('trim', M_TRIM, x + s * (w / 2 + 0.08), wy, wz, 0.14, 1.85, 2.5);
          put('win', M_WIN, x + s * (w / 2 + 0.14), wy, wz, 0.08, 1.45, 2.1);
        }
      }
      // South facade windows ONLY on left/right wings (clear of 8m doorway at x = -4.2..+4.2)
      for (const wx of [x - 13.2, x - 8.2, x + 8.2, x + 13.2]) {
        put('trim', M_TRIM, wx, wy, z + d / 2 + 0.08, 2.6, 1.85, 0.14);
        put('win', M_WIN, wx, wy, z + d / 2 + 0.14, 2.2, 1.45, 0.08);
      }
    }
    // South entrance architectural portal: canopy overhang, flanked steel columns, glazed transom header, warm downlights
    addBox(group, 11.4, 0.45, 4.2, x, baseY + 6.4, z + d / 2 + 2.0, M_OLIVE_DARK);
    addBox(group, 11.6, 0.14, 0.2, x, baseY + 6.32, z + d / 2 + 4.1, M_YELLOW);
    addBox(group, 8.0, 1.6, 0.25, x, baseY + 7.0, z + d / 2 + 0.12, M_GLASS_DARK);
    for (const sx of [-4.6, 4.6]) {
      addBox(group, 0.55, 6.4, 0.55, x + sx, baseY + 0.08, z + d / 2 + 3.6, M_STEEL);
      addBox(group, 0.75, 0.35, 0.75, x + sx, baseY + 0.08, z + d / 2 + 3.6, M_CONCRETE);
      addBox(group, 0.45, 6.4, 0.9, x + sx * 0.9, baseY + 0.25, z + d / 2, M_TRIM);
    }
    for (const lx of [-2.8, 0, 2.8]) put('flood', M_FLOOD, x + lx, baseY + 6.32, z + d / 2 + 2.0, 1.2, 0.1, 0.4);
    // Interior overhead light strips
    for (const lz of [-6, 0, 6]) put('flood', M_FLOOD, x, baseY + h - 0.15, z + lz, 14, 0.12, 0.5);
    // Rooftop HVAC & comms mast
    put('steel', M_STEEL, x - 7.5, baseY + h + 1.25, z, 2.8, 1.2, 2.0);
    put('steel', M_STEEL, x + 6.5, baseY + h + 1.15, z + 3.5, 2.2, 1.0, 1.8);
    put('steel', M_STEEL, x + 12, baseY + h + 3.4, z - 6, 0.14, 4.8, 0.14);
  }
  // medical building: repaint the emissive red roof as a real red metal roof
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.material === M_RED_GLOW && Math.abs(m.position.x - 320) < 0.1 && Math.abs(m.position.z + 1615) < 0.1) m.material = M_ROOF_RED;
  });
  // satellite dish on HQ roof
  {
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2.6), M_WHITE);
    dish.position.set(311, baseY + 11.2, -1542); dish.rotation.x = -0.9; group.add(dish);
  }

  // ---- ATC control tower near the runway threshold
  let radarDish: THREE.Group | null = null;
  const beaconMat = std(0xff3b30, 0.3, { emissive: 0xff3020, emissiveIntensity: 2.5 });
  signs.push(beaconMat);
  {
    const tx = 556, tz = -1452;
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 4.0, 22, 12), M_CONCRETE); shaft.position.set(tx, baseY + 11, tz); shaft.castShadow = true; group.add(shaft);
    for (let i = 0; i < 5; i++) put('win', M_WIN, tx, baseY + 4 + i * 3.4, tz + 3.3 - i * 0.2, 1.1, 1.6, 0.1);
    const cat = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 0.35, 16), M_TRIM); cat.position.set(tx, baseY + 22, tz); group.add(cat);
    // catwalk railing
    const rail = new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.06, 5, 24), M_STEEL); rail.rotation.x = Math.PI / 2; rail.position.set(tx, baseY + 23.1, tz); group.add(rail);
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; put('steel', M_STEEL, tx + Math.cos(a) * 5.1, baseY + 22.65, tz + Math.sin(a) * 5.1, 0.08, 1.0, 0.08); }
    // angled dark-glass observation cab
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(4.6, 3.6, 3.6, 12), M_GLASS_DARK); cab.position.set(tx, baseY + 24.0, tz); group.add(cab);
    const roof = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 4.8, 0.45, 12), M_OLIVE_DARK); roof.position.set(tx, baseY + 26.0, tz); group.add(roof);
    radarDish = new THREE.Group(); radarDish.position.set(tx, baseY + 26.3, tz);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 1.6, 6), M_STEEL); mast.position.y = 0.8; radarDish.add(mast);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.7, 12, 6, 0, Math.PI * 2, 0, Math.PI / 3), M_WHITE); dish.rotation.x = Math.PI / 2; dish.position.set(0, 1.8, 0.3); radarDish.add(dish);
    group.add(radarDish);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 6), beaconMat); beacon.position.set(tx, baseY + 28.6, tz); group.add(beacon);
    addBox(group, 0.12, 1.0, 0.12, tx, baseY + 27.6, tz, M_STEEL);
    addCollider(tx - 4.2, tx + 4.2, tz - 4.2, tz + 4.2, 'mil-atc', baseY, 26);
  }

  // ---- Hangar exterior ribs, roof vents, bay stencils, floodlights, apron taxi lines
  const stencil = (txt: string) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d')!;
    g.clearRect(0, 0, 256, 128); g.fillStyle = '#e8e2c8'; g.font = '900 96px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, 128, 68);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.7 });
  };
  ([['01', -1560], ['02', -1730]] as [string, number][]).forEach(([lab, hz]) => {
    const hx = 522;
    for (let k = 0; k < 9; k++) {
      const rx = hx - HW / 2 + 2 + k * ((HW - 4) / 8);
      for (const s of [-1, 1]) put('rib', M_RIB, rx, baseY + HH / 2, hz + s * (HD / 2 + 0.5), 0.35, HH, 0.3);
    }
    for (const vx of [-12, 0, 12]) {
      const vent = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 1.4, 10), M_STEEL); vent.position.set(hx + vx, baseY + HH + ARCH + 0.4, hz); group.add(vent);
    }
    const st = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), stencil(lab));
    st.position.set(hx + HW / 2 + 0.55, baseY + HH - 1.0, hz); st.rotation.y = Math.PI / 2; group.add(st);
    for (const s of [-1, 1]) {
      addBox(group, 0.25, 7, 0.25, hx + HW / 2 + 1.2, baseY + HH - 4.5, hz + s * (HD / 2 - 1), M_STEEL);
      put('flood', M_FLOOD, hx + HW / 2 + 1.5, baseY + HH - 4.2, hz + s * (HD / 2 - 1), 0.5, 0.4, 1.1);
    }
    put('yellow', M_YELLOW, hx + HW / 2 + 16, baseY + 0.1, hz, 28, 0.02, 0.35);
  });

  // ---- Runway threshold stripes, touchdown zone bars, edge lines
  {
    const rx = MILITARY_RUNWAY.x;
    for (const end of [MILITARY_RUNWAY.z0, MILITARY_RUNWAY.z1]) {
      const dir = end === MILITARY_RUNWAY.z0 ? -1 : 1;
      for (let i = 0; i < 8; i++) put('white', M_WHITE, rx - 14 + i * 4, baseY + 0.1, end + dir * 8, 1.8, 0.02, 12);
      for (const tz of [45, 90]) for (const s of [-1, 1]) put('white', M_WHITE, rx + s * 7, baseY + 0.1, end + dir * tz, 3.2, 0.02, 9);
    }
    for (const s of [-1, 1]) put('white', M_WHITE, rx + s * (MILITARY_RUNWAY.w / 2 - 0.8), baseY + 0.1, (MILITARY_RUNWAY.z0 + MILITARY_RUNWAY.z1) / 2, 0.6, 0.02, MILITARY_RUNWAY.z0 - MILITARY_RUNWAY.z1);
  }
  for (const pz of [-1560, -1670, -1780]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(9.2, 9.8, 40), M_WHITE); ring.rotation.x = -Math.PI / 2; ring.position.set(470, baseY + 0.3, pz); group.add(ring);
  }
  for (let i = 0; i < 2; i++) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 15, 8), M_STEEL); pipe.rotation.z = Math.PI / 2; pipe.position.set(352.5 + i * 15, baseY + 1.2, -1925); group.add(pipe);
  }
  for (let i = 0; i < 3; i++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 4.9, 0.5, 14), M_YELLOW); band.position.set(345 + i * 15, baseY + 5.6, -1925); group.add(band);
  }
  {
    const dx = 300, dz = -1880;
    addBox(group, 5, 6, 5, dx, baseY, dz, M_CONCRETE);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(4.2, 18, 12), M_WHITE); dome.position.set(dx, baseY + 6, dz); dome.castShadow = true; group.add(dome);
    addCollider(dx - 3, dx + 3, dz - 3, dz + 3, 'mil-radar-dome', baseY, 10);
  }
  for (const [fx, fz] of [[262, -1440], [262, -1640], [440, -1440], [440, -1940], [560, -1500], [560, -1860]] as [number, number][]) {
    addBox(group, 0.3, 11, 0.3, fx, baseY, fz, M_STEEL);
    put('flood', M_FLOOD, fx, baseY + 11.1, fz, 1.8, 0.4, 0.7);
  }
  // ---- HD To-Scale C-130J Super Hercules parked in clear apron space (x=395, z=-1740, facing North, ramp facing South)
  const c130 = buildC130(395, baseY + 0.08, -1740);
  group.add(c130.group);
  colliders.push(...c130.colliders);
  decks.push(...c130.decks);
  signs.push(...c130.signs);
  // Painted yellow apron parking box & centerline around the C-130 stand
  put('yellow', M_YELLOW, 395, baseY + 0.1, -1740, 0.35, 0.02, 34);
  for (const sx of [-22, 22]) put('yellow', M_YELLOW, 395 + sx, baseY + 0.1, -1740, 0.3, 0.02, 36);
  for (const sz of [-18, 18]) put('yellow', M_YELLOW, 395, baseY + 0.1, -1740 + sz, 44, 0.02, 0.3);

  flushBuckets();

  let isAuthorized = false;
  let gateK = 0;
  const barrierArmPivots = barrierArms;
  let bunkerK = 0;
  let tAnim = 0;

  return {
    group,
    colliders,
    decks,
    gateCollider,
    procVehicles,
    signs,
    interceptor,
    setAuthorized(auth: boolean) {
      isAuthorized = auth;
      if (auth !== signAuth) {
        signAuth = auth;
        signMat.map?.dispose();
        signMat.map = makeMilitarySignTex(auth);
        signMat.emissiveMap = signMat.map;
        signMat.needsUpdate = true;
      }
      gateLampMat.color.setHex(auth ? 0x22ff66 : 0xff2a3c);
      gateLampMat.emissive.setHex(auth ? 0x22ff66 : 0xff2a3c);
    },
    setCardCollected(collected: boolean) {
      cardGroup.visible = !collected;
    },
    isNearC130Ramp(playerX: number, playerZ: number) {
      return c130.isNearRamp(playerX, playerZ);
    },
    isNearC130Cockpit(playerX: number, playerZ: number) {
      return c130.isNearCockpit(playerX, playerZ);
    },
    isC130RampOpen() {
      return c130.isRampOpen();
    },
    toggleC130Ramp() {
      return c130.toggleRamp();
    },
    closeC130Ramp() {
      c130.closeRampImmediate();
    },
    setC130Parked(visible: boolean) {
      c130.setParkedVisible(visible);
    },
    getC130Pose() {
      return c130.pose;
    },
    tick(dt: number, playerX: number, playerZ: number, authorized: boolean) {
      tAnim += dt;
      if (authorized !== isAuthorized) this.setAuthorized(authorized);
      // Spin searchlights & access card
      towerLights.forEach((l, i) => { l.rotation.y = tAnim * 0.7 + i * 1.6; });
      if (radarDish) radarDish.rotation.y = tAnim * 0.9;
      beaconMat.emissiveIntensity = 1.2 + 1.8 * (0.5 + 0.5 * Math.sin(tAnim * 3.2));
      if (cardGroup.visible) {
        cardGroup.rotation.y += dt * 1.6;
        cardGroup.position.y = 1.85 + Math.sin(tAnim * 2.8) * 0.16;
      }
      // Patrolling guards
      for (const gd of guards) {
        const off = Math.sin(tAnim * 0.6 + gd.phase) * 3.8;
        if (gd.axis === 'x') gd.g.position.x = gd.bx + off;
        else gd.g.position.z = gd.bz + off;
      }
      // Main sliding blast gate: opens ONLY when authorized AND player is within 36m
      const nearGate = Math.hypot(playerX - gx, playerZ - zS) < 36;
      const gateTarget = authorized && nearGate ? 1 : 0;
      gateK += (gateTarget - gateK) * Math.min(1, dt * 3.2);
      gateLeft.position.x = gx - gHalf / 2 - gateK * (gHalf - 0.5);
      barrierArmPivots.forEach((arm, i) => { arm.rotation.z = (i === 0 ? 1 : -1) * gateK * Math.PI * 0.47; });
      gateRight.position.x = gx + gHalf / 2 + gateK * (gHalf - 0.5);
      if (authorized && gateK > 0.55) {
        gateCollider.minY = 1e9;
        gateCollider.maxY = -1e9;
      } else {
        gateCollider.minY = baseY - 3;
        gateCollider.maxY = baseY + 8;
      }
      // Underground Research Bunker blast door (opens when authorized & near)
      const nearBunker = Math.hypot(playerX - bnkX, playerZ - (bnkZ + 12)) < 18;
      const bTarget = authorized && nearBunker ? 1 : 0;
      bunkerK += (bTarget - bunkerK) * Math.min(1, dt * 2.5);
      bunkerDoor.position.y = baseY + 2.7 + bunkerK * 4.5;
      updateAmbient(dt);
      c130.tick(dt, playerX, playerZ);
      // Restricted Military Hangars (open ONLY when authorized & near)
      for (const h of milHangars) {
        const near = authorized && Math.hypot(playerX - h.hx, playerZ - h.hz) < 34;
        const target = near ? 1 : 0;
        h.k += (target - h.k) * Math.min(1, dt * 2.4);
        h.left.position.z = -h.doorClosedZ - h.k * h.doorTravel;
        h.right.position.z = h.doorClosedZ + h.k * h.doorTravel;
        if (authorized && h.k > 0.6) {
          h.col.minY = 1e9;
          h.col.maxY = -1e9;
        } else {
          h.col.minY = baseY - 2;
          h.col.maxY = baseY + 12;
        }
      }
    },
  };
}
