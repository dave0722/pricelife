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
import { createInterceptorJetMesh, type FleetGlbLoader } from './militaryVehicles';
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

  const M_CONCRETE = std(0x8d959e, 0.88);
  const M_ASPHALT = std(0x2d323a, 0.92);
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
  const milHangars: { left: THREE.Mesh; right: THREE.Mesh; hx: number; hz: number; k: number; col: Collider }[] = [];
  const buildMilHangar = (hx: number, hz: number, id: string) => {
    const hw = 28, hd = 34, hh = 12;
    const hg = new THREE.Group();
    hg.position.set(hx, baseY, hz);
    group.add(hg);
    addBox(hg, hw, 0.2, hd, 0, 0, 0, M_CONCRETE);
    decks.push({ minX: hx - hw / 2, maxX: hx + hw / 2, minZ: hz - hd / 2, maxZ: hz + hd / 2, top: baseY + 0.2 - LIFT });
    addBox(hg, 0.9, hh, hd, -hw / 2, 0.2, 0, M_OLIVE_DARK);
    addBox(hg, hw, hh, 0.9, 0, 0.2, -hd / 2, M_OLIVE_DARK);
    addBox(hg, hw, hh, 0.9, 0, 0.2, hd / 2, M_OLIVE_DARK);
    addBox(hg, hw + 1.4, 0.9, hd + 1.4, 0, hh + 0.2, 0, M_DARK);
    const dl = addBox(hg, 0.5, hh - 0.4, hd / 2 - 0.5, hw / 2, 0.2, -hd / 4, M_STEEL);
    const dr = addBox(hg, 0.5, hh - 0.4, hd / 2 - 0.5, hw / 2, 0.2, hd / 4, M_STEEL);
    addCollider(hx - hw / 2 - 0.6, hx - hw / 2 + 0.6, hz - hd / 2, hz + hd / 2, id + '-w', baseY, hh);
    addCollider(hx - hw / 2, hx + hw / 2, hz - hd / 2 - 0.6, hz - hd / 2 + 0.6, id + '-n', baseY, hh);
    addCollider(hx - hw / 2, hx + hw / 2, hz + hd / 2 - 0.6, hz + hd / 2 + 0.6, id + '-s', baseY, hh);
    const col: Collider = { kind: 'box', minX: hx + hw / 2 - 0.5, maxX: hx + hw / 2 + 0.5, minZ: hz - hd / 2 + 1, maxZ: hz + hd / 2 - 1, id: id + '-door', minY: baseY - 2, maxY: baseY + hh };
    colliders.push(col);
    milHangars.push({ left: dl, right: dr, hx: hx + hw / 2, hz, k: 0, col });
  };
  buildMilHangar(530, -1560, 'mil-hangar-1');
  buildMilHangar(530, -1730, 'mil-hangar-2');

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
  ];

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
      // Restricted Military Hangars (open ONLY when authorized & near)
      for (const h of milHangars) {
        const near = authorized && Math.hypot(playerX - h.hx, playerZ - h.hz) < 34;
        const target = near ? 1 : 0;
        h.k += (target - h.k) * Math.min(1, dt * 2.4);
        h.left.position.z = -8.5 - h.k * 14;
        h.right.position.z = 8.5 + h.k * 14;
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
