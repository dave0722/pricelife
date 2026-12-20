/**
 * PRICELIFE — Complete International Airport (t1180u)
 * Connected to the city via Airport Road (unrestricted civilian airspace & open terminal access).
 * Features:
 *  - Enterable Passenger Terminal (animated sliding glass doors, check-in counters, security screening,
 *    waiting lounges, cafe/shops, boarding gates A1-A4, animated baggage claim carousel, NPC passengers/staff)
 *  - Enterable Air Traffic Control (ATC) Tower (walkable radar lobby + tall glass observation cab)
 *  - 2 Functional Aircraft Hangars with animated opening/closing hangar doors & lit inspection bays
 *  - Cargo Terminal, Parking Garage, Fuel Depot, Ground Support Equipment, and Instanced Runway Lights
 *  - Parked flyable civilian aircraft (Passenger Airliner, Cargo Aircraft, Private Jet + existing apron fleet)
 */
import * as THREE from 'three';
import { AIRPORT, AIRPORT_GATE, RUNWAYS, APRON, surfaceY, terrainY, type Deck } from './layout';
import type { Collider } from './physics';

export interface ProcVehicleSpawn {
  id: string;
  x: number;
  z: number;
  rotY: number;
  militaryOnly?: boolean;
}

export interface AirportBuild {
  group: THREE.Group;
  colliders: Collider[];
  decks: Deck[];
  gate: Collider;
  vehicles: { model: string; x: number; z: number; rotY: number; scale: number; y: number }[];
  procVehicles: ProcVehicleSpawn[];
  signs: THREE.MeshStandardMaterial[];
  setOpen(open: boolean, animate: boolean): void;
  tick(dt: number, playerX?: number, playerZ?: number): void;
}

function makeSignTex(title: string, sub: string, accent: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 384;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0c1832';
  x.fillRect(0, 0, 1024, 384);
  x.fillStyle = accent;
  x.fillRect(0, 0, 1024, 84);
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '900 44px system-ui, sans-serif';
  x.fillText('PRICELIFE INTERNATIONAL · OPEN CIVILIAN AIRSPACE', 512, 44);
  x.font = '900 72px system-ui, sans-serif';
  x.fillText(title, 512, 190);
  x.font = '700 42px system-ui, sans-serif';
  x.fillStyle = '#FFD23F';
  x.fillText(sub, 512, 298);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeBoardTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#081224';
  x.fillRect(0, 0, 512, 256);
  x.fillStyle = '#1e3a8a';
  x.fillRect(0, 0, 512, 42);
  x.fillStyle = '#ffffff';
  x.font = '800 24px system-ui, sans-serif';
  x.fillText('DEPARTURES · GATES A1 - A4', 18, 29);
  const rows = [
    ['PL 101', 'BILLIONAIRE ISLE', 'A1', 'BOARDING'],
    ['PL 204', 'MOUNT PRICE', 'A2', 'ON TIME'],
    ['PL 318', 'ELITE HARBOR', 'A3', 'OPEN'],
    ['PL 490', 'CARGO EXPRESS', 'A4', 'READY'],
  ];
  x.font = '700 20px monospace';
  rows.forEach((r, i) => {
    const y = 84 + i * 42;
    x.fillStyle = '#38bdf8';
    x.fillText(r[0], 18, y);
    x.fillStyle = '#f8fafc';
    x.fillText(r[1], 112, y);
    x.fillStyle = '#facc15';
    x.fillText(r[2], 325, y);
    x.fillStyle = '#4ade80';
    x.fillText(r[3], 378, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildAirport(): AirportBuild {
  const group = new THREE.Group();
  group.name = 'international-airport';
  const colliders: Collider[] = [];
  const decks: Deck[] = [];
  const LIFT = 0.07;
  // Register exact Airport Apron & Runway top heights so groundAt(x,z) matches rendered tarmac to <= 1cm (zero sinking!)
  const apronTopY = terrainY(APRON.x, APRON.z) + 0.13;
  decks.push({ minX: APRON.x - APRON.w / 2 - 2, maxX: APRON.x + APRON.w / 2 + 2, minZ: APRON.z - APRON.d / 2 - 2, maxZ: APRON.z + APRON.d / 2 + 2, top: apronTopY - LIFT });
  for (const rw of RUNWAYS) {
    decks.push({ minX: rw.x - rw.w / 2 - 2, maxX: rw.x + rw.w / 2 + 2, minZ: rw.z1 - 2, maxZ: rw.z0 + 2, top: terrainY(rw.x, (rw.z0 + rw.z1) / 2) + 0.12 - LIFT });
  }
  const signs: THREE.MeshStandardMaterial[] = [];

  const std = (color: number, roughness = 0.65, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color, roughness, ...extra });
  const Y = (x: number, z: number) => surfaceY(x, z);

  const M_CONCRETE = std(0xc8cdd4, 0.85);
  const M_FLOOR = std(0xdbe2ea, 0.35, { metalness: 0.15 });
  const M_STEEL = std(0x475569, 0.38, { metalness: 0.72 });
  const M_DARK = std(0x1e293b, 0.48, { metalness: 0.45 });
  const M_WHITE = std(0xf1f5f9, 0.45);
  const M_NAVY = std(0x16315c, 0.35, { metalness: 0.4 });
  const M_GLASS = std(0x88c4eb, 0.08, { metalness: 0.3, transparent: true, opacity: 0.42 });
  const M_GOLD = std(0xeab308, 0.35, { metalness: 0.5 });
  const M_WOOD = std(0x9a6b43, 0.65);
  const M_RED = std(0xd62839, 0.4);
  const M_CYAN_GLOW = std(0x22e6ff, 0.2, { emissive: 0x22e6ff, emissiveIntensity: 1.5 });
  const M_WARM_GLOW = std(0xfff1c9, 0.2, { emissive: 0xffdf99, emissiveIntensity: 1.2 });
  const M_GRN_GLOW = std(0x22ff66, 0.2, { emissive: 0x22ff66, emissiveIntensity: 2.0 });
  const M_BLU_GLOW = std(0x3b82f6, 0.2, { emissive: 0x3b82f6, emissiveIntensity: 1.8 });
  signs.push(M_CYAN_GLOW, M_WARM_GLOW, M_GRN_GLOW, M_BLU_GLOW);

  const addBox = (parent: THREE.Object3D, w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y + h / 2, z);
    b.castShadow = true;
    b.receiveShadow = true;
    parent.add(b);
    return b;
  };

  const addCollider = (minX: number, maxX: number, minZ: number, maxZ: number, id: string, y0: number, h: number) => {
    colliders.push({ kind: 'box', minX, maxX, minZ, maxZ, id, minY: y0 - 2, maxY: y0 + h });
  };

  // ===========================================================================
  // 1. GRAND AIRPORT ENTRANCE ARCHWAY & SIGNAGE (open, no $20B lock)
  // ===========================================================================
  const gx = AIRPORT_GATE.x;
  const gz = AIRPORT_GATE.z;
  const gy = Y(gx, gz);
  const arch = new THREE.Group();
  arch.position.set(gx + 2, gy, gz);
  group.add(arch);
  addBox(arch, 1.4, 7.6, 1.4, 0, 0, -10.5, M_STEEL);
  addBox(arch, 1.4, 7.6, 1.4, 0, 0, 10.5, M_STEEL);
  addBox(arch, 1.6, 1.2, 22.4, 0, 6.8, 0, M_NAVY);
  const archSignMat = new THREE.MeshStandardMaterial({ map: makeSignTex('✈ INTERNATIONAL AIRPORT', 'TERMINAL · RUNWAYS · HANGARS · OPEN', '#14532d'), emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 });
  archSignMat.emissiveMap = archSignMat.map;
  signs.push(archSignMat);
  const archBoard = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 12.5), [archSignMat, archSignMat, M_DARK, M_DARK, M_DARK, M_DARK]);
  archBoard.position.set(0, 8.3, 0);
  arch.add(archBoard);
  addCollider(gx + 1.2, gx + 2.8, gz - 11.3, gz - 9.7, 'airport-arch-s', gy, 8);
  addCollider(gx + 1.2, gx + 2.8, gz + 9.7, gz + 11.3, 'airport-arch-n', gy, 8);

  // Keep a non-blocking dummy gate collider for interface compatibility
  const gate: Collider = { kind: 'box', minX: gx, maxX: gx + 1, minZ: gz - 1, maxZ: gz + 1, id: 'gate:airport', minY: 1e9, maxY: -1e9 };

  // ===========================================================================
  // 2. ENTERABLE INTERNATIONAL PASSENGER TERMINAL (walkable interior!)
  // ===========================================================================
  const tx = -22;
  const tz = -760;
  const ty = Y(tx, tz);
  const TW = 32; // X width (-38 .. -6)
  const TD = 76; // Z length (-798 .. -722)
  const TH = 10.5;
  const term = new THREE.Group();
  term.position.set(tx, ty, tz);
  group.add(term);

  decks.push({ minX: tx - TW / 2 - 2, maxX: tx + TW / 2 + 2, minZ: tz - TD / 2 - 2, maxZ: tz + TD / 2 + 2, top: ty + 0.24 - LIFT });
  // Terrazzo floor slab + sweeping curved roof overhang
  addBox(term, TW + 4, 0.24, TD + 4, 0, 0, 0, M_FLOOR);
  addBox(term, TW + 8, 0.9, TD + 8, 0, TH, 0, M_WHITE);
  addBox(term, TW + 8.4, 0.35, TD + 8.4, 0, TH + 0.9, 0, M_NAVY);
  // Skylight ceiling strips
  for (let zi = -28; zi <= 28; zi += 14) {
    addBox(term, TW - 6, 0.16, 3.2, 0, TH - 0.15, zi, M_WARM_GLOW);
  }
  // North & South solid glass-and-concrete walls
  addBox(term, TW, TH, 0.8, 0, 0.24, -TD / 2, M_CONCRETE);
  addBox(term, TW, TH, 0.8, 0, 0.24, TD / 2, M_CONCRETE);
  addCollider(tx - TW / 2, tx + TW / 2, tz - TD / 2 - 0.5, tz - TD / 2 + 0.5, 'term-wall-n', ty, TH);
  addCollider(tx - TW / 2, tx + TW / 2, tz + TD / 2 - 0.5, tz + TD / 2 + 0.5, 'term-wall-s', ty, TH);

  // East (street drop-off) & West (apron boarding) glass facade walls with wide 10m center doorways
  const doorHalf = 5.2;
  const segLen = TD / 2 - doorHalf;
  for (const sx of [-1, 1]) {
    const wx = sx * (TW / 2);
    for (const sz of [-1, 1]) {
      const wz = sz * (doorHalf + segLen / 2);
      addBox(term, 0.5, 1.4, segLen, wx, 0.24, wz, M_CONCRETE);
      addBox(term, 0.35, TH - 1.6, segLen, wx, 1.64, wz, M_GLASS);
      addCollider(tx + wx - 0.4, tx + wx + 0.4, tz + wz - segLen / 2, tz + wz + segLen / 2, 'term-wall-side', ty, TH);
    }
    // Header beam above doorway
    addBox(term, 0.8, 3.2, doorHalf * 2 + 0.6, wx, TH - 3.2, 0, M_NAVY);
  }
  // Terminal exterior roof sign
  const termSignMat = new THREE.MeshStandardMaterial({ map: makeSignTex('TERMINAL 1 · DEPARTURES', 'CHECK-IN · LOUNGE · GATES A1–A4', '#1d4ed8'), emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.4 });
  termSignMat.emissiveMap = termSignMat.map;
  signs.push(termSignMat);
  const termSign = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.4, 14), [termSignMat, termSignMat, M_DARK, M_DARK, M_DARK, M_DARK]);
  termSign.position.set(TW / 2 + 2.4, TH + 1.8, 0);
  term.add(termSign);

  // Animated sliding glass doors (East + West)
  const slidingDoors: { left: THREE.Mesh; right: THREE.Mesh; wx: number; wz: number; k: number }[] = [];
  for (const sx of [-1, 1]) {
    const wx = sx * (TW / 2);
    const dl = addBox(term, 0.16, 4.4, doorHalf - 0.2, wx, 0.24, -doorHalf / 2, M_GLASS);
    const dr = addBox(term, 0.16, 4.4, doorHalf - 0.2, wx, 0.24, doorHalf / 2, M_GLASS);
    slidingDoors.push({ left: dl, right: dr, wx: tx + wx, wz: tz, k: 0 });
  }

  // Interior: Check-in counters (East concourse)
  const boardTex = makeBoardTex();
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, emissive: 0xffffff, emissiveMap: boardTex, emissiveIntensity: 0.7, roughness: 0.3 });
  signs.push(boardMat);
  for (let i = 0; i < 4; i++) {
    const cz = -24 + i * 16;
    if (Math.abs(cz) < 7) continue;
    addBox(term, 2.4, 1.15, 6.2, 7.5, 0.24, cz, M_NAVY);
    addBox(term, 2.55, 0.12, 6.4, 7.5, 1.38, cz, M_WHITE);
    const scr = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.5, 3.6), [boardMat, boardMat, M_DARK, M_DARK, M_DARK, M_DARK]);
    scr.position.set(6.4, 3.4, cz);
    term.add(scr);
  }

  // Interior: Security screening archways & X-ray belts (center concourse)
  for (const sz of [-14, 14]) {
    addBox(term, 0.45, 2.8, 0.45, 0, 0.24, sz - 1.3, M_STEEL);
    addBox(term, 0.45, 2.8, 0.45, 0, 0.24, sz + 1.3, M_STEEL);
    addBox(term, 0.55, 0.45, 3.1, 0, 3.04, sz, M_NAVY);
    addBox(term, 2.8, 1.05, 1.1, 0, 0.24, sz + 3.0, M_DARK);
    addBox(term, 0.9, 1.45, 1.2, 0, 0.24, sz + 3.0, M_STEEL);
  }

  // Interior: Waiting lounge seating rows (West concourse)
  for (let row = 0; row < 3; row++) {
    const rz = -26 + row * 26;
    for (let seat = -2; seat <= 2; seat++) {
      addBox(term, 0.85, 0.48, 0.78, -6.5, 0.24, rz + seat * 1.15, M_NAVY);
      addBox(term, 0.16, 0.72, 0.78, -6.9, 0.72, rz + seat * 1.15, M_STEEL);
    }
  }

  // Interior: Airport Cafe & Duty-Free Shop (North-west interior corner)
  addBox(term, 5.5, 1.15, 7.5, -8.5, 0.24, -31.5, M_WOOD);
  addBox(term, 5.8, 0.15, 7.8, -8.5, 1.4, -31.5, M_GOLD);
  addBox(term, 5.6, 0.65, 7.6, -8.5, 3.8, -31.5, M_NAVY);

  // Interior: Boarding Gates A1 - A4 desks along West glass wall
  for (let gIdx = 0; gIdx < 4; gIdx++) {
    const gzGate = -27 + gIdx * 18;
    if (Math.abs(gzGate) < 6) continue;
    addBox(term, 1.8, 1.15, 3.4, -12.6, 0.24, gzGate, M_NAVY);
    addBox(term, 0.2, 0.6, 2.6, -12.6, 3.2, gzGate, M_CYAN_GLOW);
  }

  // Interior: Animated Baggage Claim Carousel (South concourse)
  const carousel = new THREE.Group();
  carousel.position.set(2.5, 0.62, 27);
  term.add(carousel);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.2, 0.55, 8, 20), M_DARK);
  ring.rotation.x = Math.PI / 2;
  carousel.add(ring);
  const bagColors = [M_RED, M_NAVY, M_GOLD, M_STEEL];
  for (let b = 0; b < 6; b++) {
    const a = (b / 6) * Math.PI * 2;
    const bag = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.5, 0.45), bagColors[b % bagColors.length]);
    bag.position.set(Math.cos(a) * 3.2, 0.5, Math.sin(a) * 3.2);
    bag.rotation.y = -a;
    carousel.add(bag);
  }

  // Interior + Apron NPCs (passengers & airport staff)
  const M_SKIN = std(0xd19a72, 0.7);
  const npcs: { g: THREE.Group; baseX: number; baseZ: number; phase: number; amp: number }[] = [];
  const addNpc = (x: number, z: number, shirt: THREE.Material, amp = 2.6) => {
    const g = new THREE.Group();
    g.userData.blockyNpc = 0.24;
    g.position.set(x, ty + 0.24, z);
    addBox(g, 0.42, 0.82, 0.24, 0, 0, 0, M_DARK);
    addBox(g, 0.48, 0.62, 0.28, 0, 0.82, 0, shirt);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), M_SKIN);
    hd.position.set(0, 1.62, 0);
    g.add(hd);
    group.add(g);
    npcs.push({ g, baseX: x, baseZ: z, phase: npcs.length * 1.3, amp });
  };
  addNpc(tx + 4, tz - 18, M_RED, 3.2);
  addNpc(tx - 3, tz - 8, M_GOLD, 2.8);
  addNpc(tx + 3, tz + 10, M_NAVY, 2.4);
  addNpc(tx - 5, tz + 21, M_RED, 3.0);
  addNpc(tx + 6, tz + 24, M_GOLD, 0.4);
  addNpc(tx - 18, tz - 6, M_GOLD, 3.5); // apron ground crew

  // ===========================================================================
  // 3. ENTERABLE AIR TRAFFIC CONTROL (ATC) TOWER
  // ===========================================================================
  const atcX = -22;
  const atcZ = -665;
  const atcY = Y(atcX, atcZ);
  const atc = new THREE.Group();
  atc.position.set(atcX, atcY, atcZ);
  group.add(atc);
  decks.push({ minX: atcX - 7, maxX: atcX + 7, minZ: atcZ - 7, maxZ: atcZ + 7, top: atcY + 0.25 - LIFT });
  // Walkable lobby (14x14, open doorway on West side)
  addBox(atc, 14, 0.25, 14, 0, 0, 0, M_FLOOR);
  addBox(atc, 14, 5.2, 0.7, 0, 0.25, -6.65, M_CONCRETE);
  addBox(atc, 14, 5.2, 0.7, 0, 0.25, 6.65, M_CONCRETE);
  addBox(atc, 0.7, 5.2, 14, 6.65, 0.25, 0, M_CONCRETE);
  addBox(atc, 0.7, 5.2, 4.2, -6.65, 0.25, -4.9, M_CONCRETE);
  addBox(atc, 0.7, 5.2, 4.2, -6.65, 0.25, 4.9, M_CONCRETE);
  addBox(atc, 14.8, 0.6, 14.8, 0, 5.45, 0, M_NAVY);
  // Radar consoles inside lobby
  addBox(atc, 2.2, 1.1, 6.5, 3.2, 0.25, 0, M_DARK);
  addBox(atc, 0.2, 1.0, 5.6, 2.3, 1.45, 0, M_CYAN_GLOW);
  // Tall concrete shaft + canted glass observation cab + spinning radar dish
  addBox(atc, 6.8, 22, 6.8, 1.5, 6.0, 0, M_CONCRETE);
  addBox(atc, 11.4, 1.2, 11.4, 1.5, 28, 0, M_NAVY);
  addBox(atc, 10.6, 4.2, 10.6, 1.5, 29.2, 0, M_GLASS);
  addBox(atc, 12.2, 1.0, 12.2, 1.5, 33.4, 0, M_WHITE);
  const radarDish = new THREE.Group();
  radarDish.position.set(1.5, 35.6, 0);
  addBox(radarDish, 4.6, 0.85, 0.3, 0, 0, 0, M_GOLD);
  atc.add(radarDish);
  addCollider(atcX + 5.9, atcX + 7.2, atcZ - 7, atcZ + 7, 'atc-e', atcY, 6);
  addCollider(atcX - 7, atcX + 7, atcZ - 7.2, atcZ - 6.1, 'atc-n', atcY, 6);
  addCollider(atcX - 7, atcX + 7, atcZ + 6.1, atcZ + 7.2, 'atc-s', atcY, 6);

  // ===========================================================================
  // 4. FUNCTIONAL AIRCRAFT HANGARS (Animated Opening/Closing Doors)
  // ===========================================================================
  const hangars: { left: THREE.Mesh; right: THREE.Mesh; hx: number; hz: number; k: number; col: Collider }[] = [];
  const buildHangar = (hx: number, hz: number, label: string) => {
    const hy = Y(hx, hz);
    const hw = 26;
    const hd = 32;
    const hh = 11.5;
    const hg = new THREE.Group();
    hg.position.set(hx, hy, hz);
    group.add(hg);
    addBox(hg, hw, 0.2, hd, 0, 0, 0, M_FLOOR);
    decks.push({ minX: hx - hw / 2, maxX: hx + hw / 2, minZ: hz - hd / 2, maxZ: hz + hd / 2, top: hy + 0.2 - LIFT });
    // Back (East), North, South walls + Roof
    addBox(hg, 0.8, hh, hd, hw / 2, 0.2, 0, M_STEEL);
    addBox(hg, hw, hh, 0.8, 0, 0.2, -hd / 2, M_STEEL);
    addBox(hg, hw, hh, 0.8, 0, 0.2, hd / 2, M_STEEL);
    addBox(hg, hw + 1.2, 0.8, hd + 1.2, 0, hh + 0.2, 0, M_NAVY);
    addBox(hg, hw - 4, 0.2, 2.2, 0, hh - 0.1, 0, M_WARM_GLOW);
    // Tool bench inside
    addBox(hg, 2.0, 1.1, 8.0, hw / 2 - 2.2, 0.2, 0, M_RED);
    // Sliding doors on West (apron) side
    const dl = addBox(hg, 0.45, hh - 0.4, hd / 2 - 0.5, -hw / 2, 0.2, -hd / 4, M_DARK);
    const dr = addBox(hg, 0.45, hh - 0.4, hd / 2 - 0.5, -hw / 2, 0.2, hd / 4, M_DARK);
    addCollider(hx + hw / 2 - 0.6, hx + hw / 2 + 0.6, hz - hd / 2, hz + hd / 2, label + '-e', hy, hh);
    addCollider(hx - hw / 2, hx + hw / 2, hz - hd / 2 - 0.6, hz - hd / 2 + 0.6, label + '-n', hy, hh);
    addCollider(hx - hw / 2, hx + hw / 2, hz + hd / 2 - 0.6, hz + hd / 2 + 0.6, label + '-s', hy, hh);
    const doorCol: Collider = { kind: 'box', minX: hx - hw / 2 - 0.5, maxX: hx - hw / 2 + 0.5, minZ: hz - hd / 2 + 1, maxZ: hz + hd / 2 - 1, id: label + '-door', minY: hy - 2, maxY: hy + hh };
    colliders.push(doorCol);
    hangars.push({ left: dl, right: dr, hx: hx - hw / 2, hz, k: 0, col: doorCol });
  };
  buildHangar(-24, -915, 'airport-hangar-n');
  buildHangar(-24, -585, 'airport-hangar-s');

  // ===========================================================================
  // 5. CARGO TERMINAL, PARKING GARAGE, FUEL DEPOT & GROUND SUPPORT EQUIPMENT
  // ===========================================================================
  // Cargo Terminal
  {
    const cx = -28, cz = -1005, cy = Y(cx, cz);
    addBox(group, 28, 8.5, 42, cx, cy, cz, M_CONCRETE);
    addBox(group, 29, 0.8, 43, cx, cy + 8.5, cz, M_GOLD);
    addCollider(cx - 14.5, cx + 14.5, cz - 21.5, cz + 21.5, 'airport-cargo', cy, 9.5);
  }
  // ===========================================================================
  // 5B. COMPLETE 3-LEVEL DRIVABLE AIRPORT PARKING GARAGE (P1 - P3, t1194u)
  // ===========================================================================
  {
    const px = 8;
    const pz = -846;
    const GW = 28; // X: -6 .. 22
    const GD = 48; // Z: -870 .. -822
    const x0 = px - GW / 2; // -6
    const x1 = px + GW / 2; // 22
    const z0 = pz - GD / 2; // -870 (North)
    const z1 = pz + GD / 2; // -822 (South - faces terminal drop-off road)
    const py = Y(px, pz);
    const FLOOR_H = 3.9;
    const SLAB_T = 0.36;
    const yP1 = py + 0.16;
    const yP2 = yP1 + FLOOR_H;
    const yP3 = yP2 + FLOOR_H;
    const RAMP_Z_S = -834;
    const RAMP_Z_N = -860;
    const RAMP_LEN = RAMP_Z_S - RAMP_Z_N; // 26m -> 15% smooth grade
    const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

    const gGarage = new THREE.Group();
    gGarage.name = 'airport-parking-garage';
    group.add(gGarage);

    const M_ASPHALT = std(0x2c333d, 0.88);
    const M_DECK = std(0x9aa3ae, 0.82);
    const M_STRIPE = std(0xf8fafc, 0.55);
    const M_YELLOW = std(0xf5b800, 0.42);
    const M_LED_COOL = std(0xe6f7ff, 0.15, { emissive: 0xcbeeff, emissiveIntensity: 1.65 });
    signs.push(M_LED_COOL);

    // Hazard yellow/black striped texture for column corner bumpers & clearance bar
    const hazCanvas = document.createElement('canvas');
    hazCanvas.width = 128;
    hazCanvas.height = 128;
    const hctx = hazCanvas.getContext('2d')!;
    hctx.fillStyle = '#f5b800';
    hctx.fillRect(0, 0, 128, 128);
    hctx.fillStyle = '#111827';
    for (let i = -128; i < 256; i += 32) {
      hctx.beginPath();
      hctx.moveTo(i, 0);
      hctx.lineTo(i + 16, 0);
      hctx.lineTo(i - 48, 128);
      hctx.lineTo(i - 64, 128);
      hctx.closePath();
      hctx.fill();
    }
    const hazTex = new THREE.CanvasTexture(hazCanvas);
    hazTex.wrapS = THREE.RepeatWrapping;
    hazTex.wrapT = THREE.RepeatWrapping;
    hazTex.colorSpace = THREE.SRGBColorSpace;
    const M_HAZARD = new THREE.MeshStandardMaterial({ map: hazTex, roughness: 0.55 });

    // Paved Entry/Exit Apron connecting South Portal (z = -822) to Terminal Drop-off Road (z = -796)
    addBox(gGarage, GW, 0.24, 26, px, yP1 - 0.24, z1 + 13, M_ASPHALT);
    decks.push({ minX: x0, maxX: x1, minZ: z1, maxZ: z1 + 26, top: yP1 - LIFT });
    // t1198u: extend the paved apron + a connector lane south/east so it joins curved Airport Road (z ~ -761) with no grass strip
    {
      const zA = z1 + 26, zB = -754;
      addBox(gGarage, GW + 4, 0.24, zB - zA + 0.5, px + 2, yP1 - 0.24, (zA + zB) / 2, M_ASPHALT);
      decks.push({ minX: x0 - 2, maxX: x1 + 6, minZ: zA - 0.5, maxZ: zB, top: yP1 - LIFT });
      // sloped connector from apron level down to the road edge if heights differ
      const roadY = 4.73;
      const drop = yP1 - (roadY + 0.08);
      if (Math.abs(drop) > 0.05) {
        const ramp = new THREE.BoxGeometry(GW + 4, 0.24, 6.2); ramp.rotateX(Math.atan2(drop, 6)); ramp.translate(px + 2, (yP1 + roadY + 0.08) / 2 - 0.12, zB + 2.6); gGarage.add(new THREE.Mesh(ramp, M_ASPHALT));
      }
    }
    // Center yellow double line + white lane lines on apron
    addBox(gGarage, 0.14, 0.02, 24, px - 0.16, yP1 + 0.01, z1 + 12.5, M_YELLOW);
    addBox(gGarage, 0.14, 0.02, 24, px + 0.16, yP1 + 0.01, z1 + 12.5, M_YELLOW);
    addBox(gGarage, 0.18, 0.02, 24, x0 + 0.8, yP1 + 0.01, z1 + 12.5, M_STRIPE);
    addBox(gGarage, 0.18, 0.02, 24, x1 - 0.8, yP1 + 0.01, z1 + 12.5, M_STRIPE);

    // Helper for level slab + matching Deck registration
    const addDeckSlab = (minX: number, maxX: number, minZ: number, maxZ: number, topY: number, thick = SLAB_T, mat: THREE.Material = M_DECK) => {
      addBox(gGarage, maxX - minX, thick, maxZ - minZ, (minX + maxX) / 2, topY - thick, (minZ + maxZ) / 2, mat);
      decks.push({ minX, maxX, minZ, maxZ, top: topY - LIFT });
    };

    // P1 (Ground Level): Full solid 28 x 48 concrete floor
    addDeckSlab(x0, x1, z0, z1, yP1, 0.3, M_ASPHALT);

    // P2 (Level 2): Full West + Center + North/South East turnarounds (cleanly open for Ramp 1 at x=14.4..22, z=-860..-834)
    addDeckSlab(x0, 14.4, z0, z1, yP2);
    addDeckSlab(14.4, x1, z0, RAMP_Z_N, yP2);
    addDeckSlab(14.4, x1, RAMP_Z_S, z1, yP2);

    // P3 (Rooftop Level 3): Full Center + East + North/South West turnarounds (cleanly open for Ramp 2 at x=-6..1.6, z=-860..-834)
    addDeckSlab(1.6, x1, z0, z1, yP3);
    addDeckSlab(x0, 1.6, z0, RAMP_Z_N, yP3);
    addDeckSlab(x0, 1.6, RAMP_Z_S, z1, yP3);

    // Smooth Wide Drivable Concrete Ramps (6.8m wide, 26m long)
    const buildRamp = (rx0: number, rx1: number, yLow: number, yHigh: number, northUp: boolean) => {
      const rw = rx1 - rx0;
      const rx = (rx0 + rx1) / 2;
      const rz = (RAMP_Z_S + RAMP_Z_N) / 2;
      const diag = Math.hypot(RAMP_LEN, yHigh - yLow);
      const slope = Math.atan2(yHigh - yLow, RAMP_LEN);
      const rampMesh = new THREE.Mesh(new THREE.BoxGeometry(rw, SLAB_T, diag), M_DECK);
      rampMesh.position.set(rx, (yLow + yHigh) / 2 - SLAB_T / 2, rz);
      rampMesh.rotation.x = northUp ? slope : -slope;
      rampMesh.castShadow = true;
      rampMesh.receiveShadow = true;
      gGarage.add(rampMesh);

      // Painted center dashed guide on ramp
      const guide = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.02, diag - 1.2), M_YELLOW);
      guide.position.set(rx, (yLow + yHigh) / 2 + 0.02, rz);
      guide.rotation.x = northUp ? slope : -slope;
      gGarage.add(guide);

      // Inner concrete safety curb along ramp edge
      const curbX = northUp ? rx0 + 0.16 : rx1 - 0.16;
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.72, diag), M_CONCRETE);
      curb.position.set(curbX, (yLow + yHigh) / 2 + 0.34, rz);
      curb.rotation.x = northUp ? slope : -slope;
      gGarage.add(curb);

      decks.push({
        minX: rx0 - 0.2,
        maxX: rx1 + 0.2,
        minZ: RAMP_Z_N - 0.4,
        maxZ: RAMP_Z_S + 0.4,
        top: yHigh - LIFT,
        topAt: (_x, z) => {
          const t = northUp ? clamp01((RAMP_Z_S - z) / RAMP_LEN) : clamp01((z - RAMP_Z_N) / RAMP_LEN);
          return yLow + t * (yHigh - yLow) - LIFT;
        },
      });
    };
    // Ramp 1: East bay (x = 14.6 .. 21.6), rises North from P1 -> P2
    buildRamp(14.6, 21.6, yP1, yP2, true);
    // Ramp 2: West bay (x = -5.6 .. 1.4), rises South from P2 -> P3
    buildRamp(-5.6, 1.4, yP2, yP3, false);

    // Structural Concrete Support Columns + Yellow/Black Corner Bumpers
    const colXs = [x0 + 0.4, 1.6, 14.4, x1 - 0.4];
    const colZs = [z0 + 0.6, RAMP_Z_N, -847, RAMP_Z_S, z1 - 0.6];
    for (const cx of colXs) {
      for (const cz of colZs) {
        // Skip interior columns that would pinch the P1 South entry/exit lanes
        if (cz === z1 - 0.6 && (cx === 1.6 || cx === 14.4)) continue;
        addBox(gGarage, 0.68, FLOOR_H * 2, 0.68, cx, yP1, cz, M_CONCRETE);
        // Yellow/black corner column bumpers on P1 & P2
        addBox(gGarage, 0.76, 1.15, 0.76, cx, yP1, cz, M_HAZARD);
        addBox(gGarage, 0.76, 1.15, 0.76, cx, yP2, cz, M_HAZARD);
        // Slim column collider (clear of ramps & driving lanes)
        if (cx === x0 + 0.4 || cx === x1 - 0.4) {
          addCollider(cx - 0.42, cx + 0.42, cz - 0.42, cz + 0.42, 'pg-col', yP1, FLOOR_H * 2);
        }
      }
    }

    // Perimeter Concrete Safety Parapet Walls + Brushed Steel Guardrails (every level)
    const addParapet = (minX: number, maxX: number, minZ: number, maxZ: number, baseY: number, id: string) => {
      const w = maxX - minX;
      const d = maxZ - minZ;
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      addBox(gGarage, w, 1.05, d, cx, baseY, cz, M_CONCRETE);
      addBox(gGarage, w + 0.06, 0.14, d + 0.06, cx, baseY + 1.05, cz, M_NAVY);
      addBox(gGarage, w, 0.08, d, cx, baseY + 1.38, cz, M_STEEL);
      colliders.push({ kind: 'box', minX, maxX, minZ, maxZ, id, minY: baseY - 0.2, maxY: baseY + 1.6 });
    };
    const levelYs = [yP1, yP2, yP3];
    levelYs.forEach((ly, idx) => {
      // North, West, East perimeter parapets on all 3 levels
      addParapet(x0, x1, z0, z0 + 0.45, ly, 'pg-n-' + idx);
      addParapet(x0, x0 + 0.45, z0, z1, ly, 'pg-w-' + idx);
      addParapet(x1 - 0.45, x1, z0, z1, ly, 'pg-e-' + idx);
      // South perimeter parapet on P2 & P3 only (P1 South is the open drive-in entrance/exit!)
      if (idx > 0) {
        addParapet(x0, x1, z1 - 0.45, z1, ly, 'pg-s-' + idx);
      }
    });
    // Safety railings along P2 & P3 inner ramp shaft edges so players don't drop into ramp wells
    addParapet(14.1, 14.45, RAMP_Z_N, RAMP_Z_S, yP2, 'pg-shaft-p2');
    addParapet(1.55, 1.9, RAMP_Z_N, RAMP_Z_S, yP3, 'pg-shaft-p3');

    // Marked White Parking Stalls + Painted Directional Arrows + Overhead LED Light Strips
    const addArrow = (ax: number, ay: number, az: number, dirZ: number) => {
      addBox(gGarage, 0.24, 0.02, 2.2, ax, ay, az, M_STRIPE);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.48, 0.9, 3), M_STRIPE);
      tip.position.set(ax, ay + 0.02, az + dirZ * 1.3);
      tip.rotation.x = dirZ > 0 ? Math.PI / 2 : -Math.PI / 2;
      gGarage.add(tip);
    };
    levelYs.forEach((ly, idx) => {
      // Center parking stalls (8 stalls per level in center bay x = 4.2 .. 11.8, z = -856 .. -836)
      for (let s = 0; s <= 4; s++) {
        const sz = -856 + s * 5.0;
        addBox(gGarage, 7.6, 0.02, 0.14, px, ly + 0.015, sz, M_STRIPE);
      }
      addBox(gGarage, 0.14, 0.02, 20.0, px, ly + 0.015, -846, M_STRIPE);

      // Painted directional arrows in driving aisles
      addArrow(18.0, ly + 0.015, -828, -1); // East lane -> North up Ramp 1
      addArrow(8.0, ly + 0.015, -865, -1);  // North turnaround
      addArrow(-2.0, ly + 0.015, -828, 1);  // West lane -> South

      // Overhead LED light strips under P2 and P3 ceilings
      if (idx < 2) {
        const ceilY = ly + FLOOR_H - SLAB_T - 0.08;
        for (const lz of [-864, -852, -840, -828]) {
          addBox(gGarage, 6.4, 0.08, 0.28, px, ceilY, lz, M_LED_COOL);
        }
      }
    });

    // Rooftop P3 LED Light Poles
    for (const lx of [x0 + 0.6, x1 - 0.6]) {
      for (const lz of [-866, -846, -826]) {
        addBox(gGarage, 0.18, 4.6, 0.18, lx, yP3 + 1.0, lz, M_STEEL);
        addBox(gGarage, 0.7, 0.14, 0.35, lx + (lx < px ? 0.3 : -0.3), yP3 + 5.6, lz, M_LED_COOL);
      }
    }

    // Glass Stairwell & Elevator Core (North-West exterior corner, clear of West ramp)
    {
      const ex = x0 + 2.2;
      const ez = z0 + 2.8;
      const ew = 4.2;
      const ed = 4.8;
      const eh = FLOOR_H * 3 + 0.8;
      addBox(gGarage, ew, eh, ed, ex, yP1, ez, M_GLASS);
      addBox(gGarage, 2.0, eh - 0.4, 2.0, ex, yP1 + 0.2, ez, M_CONCRETE);
      addBox(gGarage, 1.4, eh - 1.0, 0.15, ex, yP1 + 0.5, ez + 1.05, M_WARM_GLOW);
      addBox(gGarage, ew + 0.5, 0.45, ed + 0.5, ex, yP1 + eh, ez, M_NAVY);
      addCollider(ex - ew / 2, ex + ew / 2, ez - ed / 2, ez + ed / 2, 'pg-elevator', yP1, eh);
    }

    // Illuminated "AIRPORT PARKING · P1–P3" Entrance Fascia Sign + Clearance Bar + Ticket Booths
    {
      addBox(gGarage, GW + 0.6, 1.55, 0.65, px, yP2 - 0.35, z1 + 0.15, M_NAVY);
      const pgSignMat = new THREE.MeshStandardMaterial({
        map: makeSignTex('🅿 AIRPORT PARKING · P1–P3', 'TERMINAL ACCESS · DRIVABLE RAMPS · ROOFTOP DECK', '#1d4ed8'),
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
        roughness: 0.35,
      });
      pgSignMat.emissiveMap = pgSignMat.map;
      signs.push(pgSignMat);
      const pgBoard = new THREE.Mesh(
        new THREE.BoxGeometry(14.5, 1.35, 0.22),
        [M_DARK, M_DARK, M_DARK, M_DARK, pgSignMat, pgSignMat],
      );
      pgBoard.position.set(px, yP2 + 0.42, z1 + 0.52);
      gGarage.add(pgBoard);

      // Height Clearance Bar (3.2m) hanging across portal
      addBox(gGarage, 18.0, 0.24, 0.24, px, yP1 + 3.25, z1 + 0.4, M_HAZARD);
      addBox(gGarage, 0.08, 0.55, 0.08, px - 7.5, yP1 + 3.45, z1 + 0.4, M_STEEL);
      addBox(gGarage, 0.08, 0.55, 0.08, px + 7.5, yP1 + 3.45, z1 + 0.4, M_STEEL);

      // Center Entry/Exit Ticket Booth Island (leaves wide 8m+ IN & OUT lanes on both sides!)
      const bx = px;
      const bz = z1 + 2.2;
      addBox(gGarage, 2.2, 0.22, 4.6, bx, yP1, bz, M_CONCRETE);
      addBox(gGarage, 1.6, 2.35, 2.6, bx, yP1 + 0.22, bz, M_GLASS);
      addBox(gGarage, 1.9, 0.26, 3.0, bx, yP1 + 2.57, bz, M_NAVY);
      addBox(gGarage, 1.5, 0.14, 0.2, bx, yP1 + 2.42, bz + 1.48, M_GRN_GLOW);
      // Ticket dispensers + raised entry/exit barrier arms
      for (const sx of [-1.05, 1.05]) {
        addBox(gGarage, 0.36, 1.15, 0.42, bx + sx, yP1 + 0.22, bz + 1.55, M_NAVY);
        addBox(gGarage, 0.14, 0.22, 0.06, bx + sx, yP1 + 0.95, bz + 1.78, M_CYAN_GLOW);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.2, 0.1), M_RED);
        arm.position.set(bx + sx * 1.1, yP1 + 2.6, bz + 1.55);
        arm.rotation.z = sx > 0 ? -0.12 : 0.12; // raised open
        gGarage.add(arm);
      }
      addCollider(bx - 1.15, bx + 1.15, bz - 2.3, bz + 2.3, 'pg-booth', yP1, 3.0);
    }

    // Varied Parked Cars neatly inside center stalls on P1, P2, and P3 (never blocking ramps/lanes)
    const carPalette = [0xe2e8f0, 0x1e3a8a, 0xb91c1c, 0x1f2937, 0x0f766e, 0xd97706, 0x64748b, 0xf8fafc];
    const addParkedPropCar = (cx: number, cy: number, cz: number, rotY: number, colorHex: number) => {
      const car = new THREE.Group();
      car.position.set(cx, cy, cz);
      car.rotation.y = rotY;
      const bodyM = std(colorHex, 0.22, { metalness: 0.65 });
      addBox(car, 1.82, 0.68, 4.15, 0, 0.32, 0, bodyM);
      addBox(car, 1.54, 0.56, 2.05, 0, 0.96, -0.15, M_GLASS);
      addBox(car, 1.48, 0.08, 1.65, 0, 1.5, -0.15, bodyM);
      // 4 wheels
      const wGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.24, 12);
      wGeo.rotateZ(Math.PI / 2);
      for (const [wx, wz] of [[-0.88, 1.25], [0.88, 1.25], [-0.88, -1.25], [0.88, -1.25]]) {
        const w = new THREE.Mesh(wGeo, M_DARK);
        w.position.set(wx, 0.32, wz);
        car.add(w);
      }
      gGarage.add(car);
    };
    const parkedSpecs: [number, number, number, number, number][] = [
      // P1 center stalls
      [px - 1.85, yP1, -853.5, Math.PI / 2, 0],
      [px + 1.85, yP1, -848.5, -Math.PI / 2, 1],
      [px - 1.85, yP1, -838.5, Math.PI / 2, 2],
      // P2 center stalls
      [px + 1.85, yP2, -853.5, -Math.PI / 2, 3],
      [px - 1.85, yP2, -843.5, Math.PI / 2, 4],
      [px + 1.85, yP2, -838.5, -Math.PI / 2, 5],
      // P3 Rooftop center stalls
      [px - 1.85, yP3, -853.5, Math.PI / 2, 6],
      [px + 1.85, yP3, -848.5, -Math.PI / 2, 7],
      [px - 1.85, yP3, -843.5, Math.PI / 2, 1],
    ];
    for (const [cx, cy, cz, ry, ci] of parkedSpecs) {
      addParkedPropCar(cx, cy, cz, ry, carPalette[ci % carPalette.length]);
    }
  }
  // Jet-A1 Fuel Depot (3 large cylindrical tanks)
  for (let i = 0; i < 3; i++) {
    const fx = -145 - i * 16, fz = -1035, fy = Y(fx, fz);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 5.2, 7.5, 16), M_WHITE);
    tank.position.set(fx, fy + 3.75, fz);
    tank.castShadow = true;
    group.add(tank);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(5.3, 5.3, 0.9, 16), M_RED);
    band.position.set(fx, fy + 5.2, fz);
    group.add(band);
    addCollider(fx - 5.4, fx + 5.4, fz - 5.4, fz + 5.4, 'airport-fuel-' + i, fy, 8);
  }
  // Ground Support Equipment (baggage tugs + airstairs on apron)
  for (const [gx2, gz2] of [[-58, -735], [-58, -788], [-64, -840]]) {
    const gy2 = Y(gx2, gz2);
    addBox(group, 2.2, 1.3, 4.2, gx2, gy2, gz2, M_GOLD);
    addBox(group, 1.8, 1.0, 2.6, gx2, gy2, gz2 + 4.8, M_STEEL);
  }

  // ===========================================================================
  // 6. INSTANCED RUNWAY & TAXIWAY LIGHTING (high FPS, zero draw-call bloat)
  // ===========================================================================
  const lightPts: [number, number, number][] = [];
  for (const rw of RUNWAYS) {
    for (let z = rw.z0; z >= rw.z1; z -= 34) {
      lightPts.push([rw.x - rw.w / 2 - 1.2, Y(rw.x, z) + 0.35, z]);
      lightPts.push([rw.x + rw.w / 2 + 1.2, Y(rw.x, z) + 0.35, z]);
    }
  }
  const rwGeo = new THREE.BoxGeometry(0.45, 0.5, 0.45);
  const rwInst = new THREE.InstancedMesh(rwGeo, M_WARM_GLOW, lightPts.length);
  const tmpM = new THREE.Matrix4();
  lightPts.forEach(([lx, ly, lz], i) => {
    tmpM.makeTranslation(lx, ly, lz);
    rwInst.setMatrixAt(i, tmpM);
  });
  group.add(rwInst);

  const thrPts: [number, number, number][] = [];
  for (const rw of RUNWAYS) {
    for (let dx = -rw.w / 2 + 3; dx <= rw.w / 2 - 3; dx += 5.5) {
      thrPts.push([rw.x + dx, Y(rw.x + dx, rw.z0) + 0.3, rw.z0]);
      thrPts.push([rw.x + dx, Y(rw.x + dx, rw.z1) + 0.3, rw.z1]);
    }
  }
  const thrInst = new THREE.InstancedMesh(rwGeo, M_GRN_GLOW, thrPts.length);
  thrPts.forEach(([lx, ly, lz], i) => {
    tmpM.makeTranslation(lx, ly, lz);
    thrInst.setMatrixAt(i, tmpM);
  });
  group.add(thrInst);

  // ===========================================================================
  // 7. PARKED FLYABLE CIVILIAN AIRCRAFT & SERVICE VEHICLES ON THE APRON
  // ===========================================================================
  const vehicles: AirportBuild['vehicles'] = [];
  ([
    ['utility-helicopter', APRON.x + 12, APRON.z - 52],
    ['hover-car', APRON.x + 32, APRON.z - 52],
    ['vintage-prop-fighter', APRON.x - 36, APRON.z - 14],
    ['delta-fighter', APRON.x - 36, APRON.z + 32],
    ['scifi-shuttle', APRON.x + 14, APRON.z + 52],
  ] as const).forEach(([m, x, z]) => vehicles.push({ model: m, x, z, rotY: Math.PI / 2, scale: 1, y: Math.max(Y(x, z) + 0.07, apronTopY) }));

  const procVehicles: ProcVehicleSpawn[] = [
    { id: 'passenger-airliner', x: APRON.x + 10, z: APRON.z, rotY: Math.PI / 2 },
    { id: 'private-jet', x: APRON.x + 10, z: APRON.z - 82, rotY: Math.PI / 2 },
    { id: 'cargo-aircraft', x: APRON.x - 6, z: -985, rotY: Math.PI / 2 },
    { id: 'fuel-truck', x: APRON.x - 24, z: -945, rotY: 0 },
  ];

  let tAnim = 0;
  return {
    group,
    colliders,
    decks,
    gate,
    vehicles,
    procVehicles,
    signs,
    setOpen() {},
    tick(dt: number, playerX = 1e9, playerZ = 1e9) {
      tAnim += dt;
      carousel.rotation.y += dt * 0.55;
      radarDish.rotation.y += dt * 1.1;
      for (const d of slidingDoors) {
        const near = Math.hypot(playerX - d.wx, playerZ - d.wz) < 11.5;
        const target = near ? 1 : 0;
        d.k += (target - d.k) * Math.min(1, dt * 6);
        d.left.position.z = -doorHalf / 2 - d.k * (doorHalf - 0.6);
        d.right.position.z = doorHalf / 2 + d.k * (doorHalf - 0.6);
      }
      for (const h of hangars) {
        const near = Math.hypot(playerX - h.hx, playerZ - h.hz) < 34;
        const target = near ? 1 : 0;
        h.k += (target - h.k) * Math.min(1, dt * 2.4);
        h.left.position.z = -8 - h.k * 13.5;
        h.right.position.z = 8 + h.k * 13.5;
        if (h.k > 0.65) {
          h.col.minY = 1e9;
          h.col.maxY = -1e9;
        } else {
          h.col.minY = ty - 2;
          h.col.maxY = ty + 12;
        }
      }
      for (const n of npcs) {
        n.g.position.z = n.baseZ + Math.sin(tAnim * 0.65 + n.phase) * n.amp;
      }
    },
  };
}
