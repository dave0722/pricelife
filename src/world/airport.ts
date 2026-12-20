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
  // Multi-level Parking Garage (outside east drop-off)
  {
    const px = 8, pz = -842, py = Y(px, pz);
    for (let fl = 0; fl < 3; fl++) {
      addBox(group, 22, 0.5, 36, px, py + fl * 3.6, pz, M_CONCRETE);
      addBox(group, 22.2, 0.9, 0.4, px, py + fl * 3.6 + 0.5, pz - 17.8, M_NAVY);
      addBox(group, 22.2, 0.9, 0.4, px, py + fl * 3.6 + 0.5, pz + 17.8, M_NAVY);
    }
    addCollider(px - 11.2, px + 11.2, pz - 18.2, pz + 18.2, 'airport-garage', py, 12);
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
