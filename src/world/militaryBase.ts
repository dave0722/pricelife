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
  // Main paved base tarmac slab
  const tarmac = new THREE.Mesh(new THREE.PlaneGeometry(540, 540), M_ASPHALT);
  tarmac.rotation.x = -Math.PI / 2;
  tarmac.position.set(440, baseY + 0.08, -1690);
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
    addBox(tg, 4.2, 11.5, 4.2, 0, 0, 0, M_CONCRETE);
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
  addBox(group, 1.2, 6.2, 1.2, gx - gHalf - 0.8, baseY, zS, M_CONCRETE);
  addBox(group, 1.2, 6.2, 1.2, gx + gHalf + 0.8, baseY, zS, M_CONCRETE);
  const gateLampMat = std(0xff2a3c, 0.2, { emissive: 0xff2a3c, emissiveIntensity: 2.2 });
  signs.push(gateLampMat);
  addBox(group, 1.2, 0.6, 1.2, gx, baseY + 6.9, zS, gateLampMat);

  // Checkpoint booth
  addBox(group, 4.2, 3.4, 4.2, gx + gHalf + 4.2, baseY, zS + 3.2, M_CONCRETE);
  addBox(group, 4.3, 1.2, 4.3, gx + gHalf + 4.2, baseY + 1.4, zS + 3.2, M_GLASS);
  addCollider(gx + gHalf + 2.0, gx + gHalf + 6.4, zS + 1.0, zS + 5.4, 'mil-booth', baseY, 4);

  // Dynamic Military Sign facing traffic arriving on Fort Price Causeway
  let signAuth = false;
  const signMat = new THREE.MeshStandardMaterial({ map: makeMilitarySignTex(false), emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.4 });
  signMat.emissiveMap = signMat.map;
  signs.push(signMat);
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(8.2, 4.1, 0.25), [M_DARK, M_DARK, M_DARK, M_DARK, signMat, signMat]);
  signBoard.position.set(gx - gHalf - 5.5, baseY + 4.2, zS + 5.5);
  group.add(signBoard);
  addBox(group, 0.35, 4.2, 0.35, gx - gHalf - 8.5, baseY, zS + 5.5, M_STEEL);
  addBox(group, 0.35, 4.2, 0.35, gx - gHalf - 2.5, baseY, zS + 5.5, M_STEEL);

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
  const M_SKIN = std(0xc99268, 0.7);
  const guards: { g: THREE.Group; bx: number; bz: number; phase: number; axis: 'x' | 'z' }[] = [];
  const addGuard = (x: number, z: number, axis: 'x' | 'z') => {
    const g = new THREE.Group();
    g.userData.blockyNpc = 0;
    g.position.set(x, baseY, z);
    addBox(g, 0.44, 0.85, 0.25, 0, 0, 0, M_OLIVE_DARK);
    addBox(g, 0.52, 0.65, 0.3, 0, 0.85, 0, M_OLIVE);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), M_SKIN);
    hd.position.set(0, 1.66, 0);
    g.add(hd);
    addBox(g, 0.36, 0.14, 0.38, 0, 1.76, 0, M_OLIVE_DARK);
    group.add(g);
    guards.push({ g, bx: x, bz: z, phase: guards.length * 1.4, axis });
  };
  addGuard(gx - 5, zS + 2, 'x');
  addGuard(gx + 5, zS + 2, 'x');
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

  let isAuthorized = false;
  let gateK = 0;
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
    tick(dt: number, playerX: number, playerZ: number, authorized: boolean) {
      tAnim += dt;
      if (authorized !== isAuthorized) this.setAuthorized(authorized);
      // Spin searchlights & access card
      towerLights.forEach((l, i) => { l.rotation.y = tAnim * 0.7 + i * 1.6; });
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
