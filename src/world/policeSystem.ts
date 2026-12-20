/**
 * Enterable Downtown Police HQ + 10-Mission Police Chase & Pursuit System
 * - Hollow enterable Police HQ interior: sliding glass doors, lobby/dispatch desk,
 *   3 holding cells with steel bars, illuminated Chase Ops mission board + Sergeant & Captain NPCs.
 * - 10 varied Police Chase & Pursuit missions with a 3D AI suspect vehicle, pursuit ring,
 *   sirens/takedown progress, and PriceLife wealth rewards.
 */
import * as THREE from 'three';
import type { Collider } from './physics';
import type { Station } from './layout';
import { surfaceY } from './geo/world';
import { APRON, SUMMIT, BRIDGE_POI } from './layout';

export interface PoliceMission {
  id: string;
  num: number;
  title: string;
  subtitle: string;
  suspectName: string;
  suspectColor: number;
  reward: number;
  speedMps: number;
  durationSec: number;
  waypoints: { x: number; z: number }[];
}

export const POLICE_MISSIONS: PoliceMission[] = [
  {
    id: 'speeder-intercept',
    num: 1,
    title: 'Speeder Intercept',
    subtitle: 'Catch a reckless sports coupe weaving through Downtown avenues.',
    suspectName: 'Redline Coupe',
    suspectColor: 0xef4444,
    reward: 18000,
    speedMps: 24,
    durationSec: 120,
    waypoints: [
      { x: 60, z: -120 }, { x: -180, z: -180 }, { x: -240, z: -40 }, { x: 80, z: 40 },
    ],
  },
  {
    id: 'stolen-supercar',
    num: 2,
    title: 'Stolen Supercar Pursuit',
    subtitle: 'High-speed intercept of a stolen hypercar bolting toward Luxury Hills.',
    suspectName: 'Stolen Hypercar',
    suspectColor: 0xfacc15,
    reward: 35000,
    speedMps: 31,
    durationSec: 150,
    waypoints: [
      { x: -260, z: -140 }, { x: -580, z: -160 }, { x: -820, z: -180 }, { x: -540, z: -60 },
    ],
  },
  {
    id: 'highway-roadblock',
    num: 3,
    title: 'Highway Roadblock',
    subtitle: 'Box in a fleeing muscle car tearing down the coastal arterial.',
    suspectName: 'Fugitive Muscle',
    suspectColor: 0xf97316,
    reward: 28000,
    speedMps: 28,
    durationSec: 135,
    waypoints: [
      { x: 180, z: 220 }, { x: 420, z: 460 }, { x: 240, z: 620 }, { x: -80, z: 360 },
    ],
  },
  {
    id: 'armored-van-escort',
    num: 4,
    title: 'Armored Van Escort',
    subtitle: 'Intercept hijackers tailing a downtown Federal Reserve cash van.',
    suspectName: 'Hijacker SUV',
    suspectColor: 0x1e293b,
    reward: 42000,
    speedMps: 26,
    durationSec: 140,
    waypoints: [
      { x: -120, z: -260 }, { x: 140, z: -320 }, { x: 260, z: -140 }, { x: -40, z: -80 },
    ],
  },
  {
    id: 'harbor-smuggler',
    num: 5,
    title: 'Harbor Smuggler Chase',
    subtitle: 'Run down a contraband runner racing along the Billionaire Island causeway & marina.',
    suspectName: 'Smuggler Runner',
    suspectColor: 0x06b6d4,
    reward: 38000,
    speedMps: 27,
    durationSec: 150,
    waypoints: [
      { x: BRIDGE_POI.x, z: BRIDGE_POI.z }, { x: -760, z: -1420 }, { x: -1020, z: -1580 }, { x: -640, z: -1200 },
    ],
  },
  {
    id: 'airport-tarmac',
    num: 6,
    title: 'Airport Tarmac Intercept',
    subtitle: 'Stop a breach suspect speeding across PriceLife International Airport apron.',
    suspectName: 'Tarmac Breach Car',
    suspectColor: 0xeab308,
    reward: 50000,
    speedMps: 30,
    durationSec: 150,
    waypoints: [
      { x: APRON.x, z: APRON.z }, { x: APRON.x - 160, z: APRON.z - 140 }, { x: APRON.x + 120, z: APRON.z - 200 }, { x: APRON.x + 60, z: APRON.z + 100 },
    ],
  },
  {
    id: 'bank-getaway',
    num: 7,
    title: 'Bank Getaway Pursuit',
    subtitle: 'Corner the Downtown vault getaway sedan before they cross Crown Bridge.',
    suspectName: 'Vault Getaway Sedan',
    suspectColor: 0x6366f1,
    reward: 45000,
    speedMps: 29,
    durationSec: 145,
    waypoints: [
      { x: -80, z: -180 }, { x: -300, z: -420 }, { x: BRIDGE_POI.x, z: BRIDGE_POI.z }, { x: -180, z: -260 },
    ],
  },
  {
    id: 'mountain-fugitive',
    num: 8,
    title: 'Mountain Fugitive',
    subtitle: 'Track and neutralize an off-road fugitive climbing Mount Price switchbacks.',
    suspectName: 'Off-Road Fugitive',
    suspectColor: 0x22c55e,
    reward: 55000,
    speedMps: 25,
    durationSec: 160,
    waypoints: [
      { x: SUMMIT.x - 140, z: SUMMIT.z + 120 }, { x: SUMMIT.x, z: SUMMIT.z }, { x: SUMMIT.x + 120, z: SUMMIT.z - 100 }, { x: SUMMIT.x - 80, z: SUMMIT.z - 160 },
    ],
  },
  {
    id: 'night-street-racer',
    num: 9,
    title: 'Night Street Racer Bust',
    subtitle: 'Shut down an illegal neon street-racing leader tearing through Civic Plaza.',
    suspectName: 'Neon Street Tuner',
    suspectColor: 0xd946ef,
    reward: 40000,
    speedMps: 32,
    durationSec: 140,
    waypoints: [
      { x: 40, z: -60 }, { x: -200, z: -260 }, { x: 220, z: -320 }, { x: 180, z: 20 },
    ],
  },
  {
    id: 'convoy-protection',
    num: 10,
    title: 'High-Value Convoy Protection',
    subtitle: 'Takedown an armored syndicate interceptor threatening a billionaire VIP convoy.',
    suspectName: 'Syndicate Interceptor',
    suspectColor: 0x111827,
    reward: 75000,
    speedMps: 33,
    durationSec: 165,
    waypoints: [
      { x: 640, z: -760 }, { x: 920, z: -880 }, { x: 760, z: -560 }, { x: 420, z: -640 },
    ],
  },
];

export interface PoliceStationInterior {
  boardWorld: { x: number; z: number };
  doorWorld: { x: number; z: number };
  update(dt: number, px: number, pz: number): { nearBoard: boolean; inside: boolean };
}

function makeCanvasTex(text: string, bg: string, fg: string, w = 512, h = 128, sub?: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, w - 12, h - 12);
  ctx.fillStyle = fg;
  ctx.font = `900 ${Math.round(h * (sub ? 0.36 : 0.5))}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, sub ? h * 0.36 : h / 2);
  if (sub) {
    ctx.fillStyle = '#e2e8f0';
    ctx.font = `700 ${Math.round(h * 0.22)}px system-ui, sans-serif`;
    ctx.fillText(sub, w / 2, h * 0.72);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * Builds the enterable Downtown Police HQ interior inside station group `g` (local coords: W=28, D=16, F=8).
 */
export function buildEnterablePoliceHQ(
  g: THREE.Group,
  st: Station,
  y0: number,
  colliders: Collider[],
  signs: THREE.MeshStandardMaterial[],
): PoliceStationInterior {
  const W = st.w;
  const D = st.d;
  const F = D / 2;
  const H = 10;
  const wallT = 0.45;
  const doorGap = 5.4;

  const std = (c: number, r = 0.78, extra: THREE.MeshStandardMaterialParameters = {}) =>
    new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    b.position.set(x, y + h / 2, z);
    b.castShadow = cast;
    b.receiveShadow = true;
    g.add(b);
    return b;
  };

  const navy = std(0x1e3a5f, 0.65);
  const upperWall = std(0xcbd5e1, 0.78);
  const interiorWall = std(0xe2e8f0, 0.85);
  const tileFloor = std(0xdbeafe, 0.35, { metalness: 0.12 });
  const deskWood = std(0x334155, 0.5, { metalness: 0.25 });
  const steel = std(0x64748b, 0.35, { metalness: 0.78 });
  const glassDoorMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.08,
    metalness: 0.15,
    clearcoat: 1,
    transparent: true,
    opacity: 0.45,
  });
  const ledCyan = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 1.35, roughness: 0.2 });
  const ledWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0xe0f2fe, emissiveIntensity: 1.15, roughness: 0.2 });
  signs.push(ledCyan, ledWhite);

  // Interior lobby tiled floor
  box(W - 0.6, 0.18, D - 0.6, 0, 0.02, 0, tileFloor, false);

  // Exterior + Interior Hollow Shell: Back, Left, Right walls
  box(W, 4, wallT, 0, 0, -F + wallT / 2, navy);
  box(W, 6, wallT, 0, 4, -F + wallT / 2, upperWall);
  box(wallT, 4, D, -W / 2 + wallT / 2, 0, 0, navy);
  box(wallT, 6, D, -W / 2 + wallT / 2, 4, 0, upperWall);
  box(wallT, 4, D, W / 2 - wallT / 2, 0, 0, navy);
  box(wallT, 6, D, W / 2 - wallT / 2, 4, 0, upperWall);

  // Roof + fascia parapet
  box(W + 0.4, 0.65, D + 0.4, 0, H, 0, navy);

  // Front wall split around central 5.4m sliding-door opening
  const sideW = (W - doorGap) / 2;
  const sideCX = doorGap / 2 + sideW / 2;
  box(sideW, 4, wallT, -sideCX, 0, F - wallT / 2, navy);
  box(sideW, 4, wallT, sideCX, 0, F - wallT / 2, navy);
  // Header above door + upper facade
  box(doorGap + 0.4, 0.8, wallT + 0.1, 0, 3.3, F - wallT / 2, navy);
  box(W, 6, wallT, 0, 4, F - wallT / 2, upperWall);
  // Front upper windows
  for (let i = -2; i <= 2; i++) {
    if (i) box(3.6, 2, 0.2, i * 5.2, 5.5, F + 0.06, std(0x1c2a38, 0.15, { metalness: 0.4 }), false);
  }
  // Entrance canopy + glowing blue trim
  box(doorGap + 2.4, 0.28, 2.2, 0, 3.55, F + 1.0, navy);
  box(doorGap + 2.4, 0.12, 0.18, 0, 3.62, F + 2.08, ledCyan, false);

  // Main exterior signage
  const hqSignMat = new THREE.MeshStandardMaterial({
    map: makeCanvasTex('POLICE HQ · ENTER', '#14264a', '#ffffff', 1024, 160),
    emissive: 0xffffff,
    emissiveIntensity: 0.55,
    roughness: 0.45,
  });
  signs.push(hqSignMat);
  box(W * 0.72, 1.5, 0.22, 0, 8.1, F + 0.14, hqSignMat, false);

  // Animated Sliding Glass Doors (left & right leaves)
  const leafW = doorGap / 2 - 0.04;
  const leftDoor = box(leafW, 3.2, 0.12, -leafW / 2 - 0.02, 0.08, F - 0.12, glassDoorMat, false);
  const rightDoor = box(leafW, 3.2, 0.12, leafW / 2 + 0.02, 0.08, F - 0.12, glassDoorMat, false);
  const leftClosedX = -leafW / 2 - 0.02;
  const rightClosedX = leafW / 2 + 0.02;
  const slideOffset = leafW - 0.25;

  // Interior ceiling lights
  for (const lx of [-7, 0, 7]) {
    box(3.4, 0.1, 0.5, lx, 3.9, 0, ledWhite, false);
  }

  // Central Lobby / Dispatch Desk (facing the entrance)
  box(6.4, 1.15, 1.4, 0, 0.18, -2.4, deskWood);
  box(6.6, 0.12, 1.6, 0, 1.33, -2.4, std(0x94a3b8, 0.3, { metalness: 0.4 }));
  // Dual dispatch monitors
  for (const mx of [-1.4, 1.4]) {
    box(0.9, 0.55, 0.1, mx, 1.45, -2.3, ledCyan, false);
  }
  // Dispatch backdrop wall sign
  const dispSign = new THREE.MeshStandardMaterial({
    map: makeCanvasTex('DISPATCH · PRICELIFE PD', '#0f172a', '#38bdf8', 512, 128, 'PROTECT & SERVE'),
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  signs.push(dispSign);
  box(5.2, 1.3, 0.16, 0, 2.1, -F + 0.55, dispSign, false);

  // Desk Sergeant NPC behind dispatch desk
  const npcUniform = std(0x1e3a8a, 0.7);
  const npcSkin = std(0xe8b896, 0.75);
  const addNpc = (nx: number, nz: number, shirtMat: THREE.Material) => {
    const ng = new THREE.Group(); ng.position.set(nx, 0.18, nz); ng.userData.blockyNpc = 0.18; g.add(ng); // t1202u: swapped for a real human GLB in scene.ts
    const nb = (w: number, h: number, d: number, y: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(0, y - 0.18 + h / 2, 0); ng.add(b); };
    nb(0.46, 0.85, 0.3, 0.18, std(0x0f172a, 0.8));
    nb(0.54, 0.68, 0.32, 1.03, shirtMat);
    nb(0.32, 0.34, 0.32, 1.73, npcSkin);
  };
  addNpc(0, -3.5, npcUniform);

  // West Wing: 3 Holding Cells with steel bars & benches
  box(0.24, 3.8, 7.6, -4.6, 0.18, -3.4, interiorWall); // divider wall
  for (let cIdx = 0; cIdx < 3; cIdx++) {
    const cz = -5.6 + cIdx * 2.5;
    box(5.6, 0.16, 0.18, -10.5, 3.5, cz + 1.2, steel);
    for (let b = 0; b < 6; b++) {
      box(0.08, 3.4, 0.08, -12.8 + b * 0.9, 0.18, cz + 1.2, steel);
    }
    // Cell bench
    box(1.8, 0.45, 0.55, -11.8, 0.18, cz, steel);
  }
  addNpc(-10.8, -5.2, std(0xf97316, 0.85)); // orange jumpsuit inmate

  // East Wing: Police Chase Mission Board & Terminal + Captain NPC
  const boardX = 8.4;
  const boardZ = -2.2;
  const boardSign = new THREE.MeshStandardMaterial({
    map: makeCanvasTex('POLICE CHASE OPS', '#0b192c', '#38bdf8', 512, 256, '10 PURSUIT MISSIONS · PRESS USE'),
    emissive: 0x38bdf8,
    emissiveIntensity: 0.65,
    roughness: 0.25,
  });
  signs.push(boardSign);
  box(3.8, 2.0, 0.22, boardX, 1.4, -F + 0.62, boardSign, false);
  // Mission console pedestal
  box(1.6, 1.05, 0.9, boardX, 0.18, boardZ, deskWood);
  box(1.2, 0.45, 0.12, boardX, 1.25, boardZ - 0.15, ledCyan, false);
  addNpc(boardX + 1.8, boardZ - 0.4, npcUniform); // Police Captain NPC

  // Wall Colliders (OBBs leaving central doorway open!)
  const cos = Math.cos(st.rotY);
  const sin = Math.sin(st.rotY);
  const toWorld = (lx: number, lz: number) => ({
    x: st.x + lx * cos + lz * sin,
    z: st.z - lx * sin + lz * cos,
  });
  const addWallCol = (lx: number, lz: number, hx: number, hz: number) => {
    const p = toWorld(lx, lz);
    colliders.push({ kind: 'obb', x: p.x, z: p.z, hx, hz, h: st.rotY, id: 'police-hq-wall', maxY: y0 + H + 0.5 });
  };
  addWallCol(0, -F + wallT / 2, W / 2, wallT / 2 + 0.15); // Back wall
  addWallCol(-W / 2 + wallT / 2, 0, wallT / 2 + 0.15, D / 2); // Left wall
  addWallCol(W / 2 - wallT / 2, 0, wallT / 2 + 0.15, D / 2); // Right wall
  addWallCol(-sideCX, F - wallT / 2, sideW / 2, wallT / 2 + 0.15); // Front-left wall
  addWallCol(sideCX, F - wallT / 2, sideW / 2, wallT / 2 + 0.15); // Front-right wall
  addWallCol(0, -2.4, 3.2, 0.75); // Dispatch desk

  const doorWorld = toWorld(0, F);
  const boardWorld = toWorld(boardX, boardZ + 1.5);
  let doorOpenK = 0;

  return {
    boardWorld,
    doorWorld,
    update(dt: number, px: number, pz: number) {
      const distDoor = Math.hypot(px - doorWorld.x, pz - doorWorld.z);
      // Transform player to local space to check if inside
      const dx = px - st.x;
      const dz = pz - st.z;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const inside = Math.abs(lx) < W / 2 - 0.5 && Math.abs(lz) < F - 0.3;
      const wantOpen = distDoor < 7.5 || inside ? 1 : 0;
      doorOpenK += (wantOpen - doorOpenK) * Math.min(1, dt * 6.5);
      leftDoor.position.x = leftClosedX - slideOffset * doorOpenK;
      rightDoor.position.x = rightClosedX + slideOffset * doorOpenK;
      const nearBoard = Math.hypot(px - boardWorld.x, pz - boardWorld.z) < 5.5;
      return { nearBoard, inside };
    },
  };
}

export interface PolicePursuitHud {
  missionId: string;
  title: string;
  suspectName: string;
  progress: number; // 0..100
  distM: number;
  timeLeft: number;
  reward: number;
}

export interface PolicePursuitController {
  start(m: PoliceMission): void;
  stop(): void;
  active(): PoliceMission | null;
  suspectPos(): { x: number; z: number } | null;
  step(
    dt: number,
    px: number,
    pz: number,
    pSpeed: number,
    sirenOn: boolean,
    onImpact?: (x: number, y: number, z: number) => void,
  ): { hud: PolicePursuitHud | null; completed?: PoliceMission; failed?: string };
  dispose(): void;
}

export function createPolicePursuitController(scene: THREE.Scene): PolicePursuitController {
  const root = new THREE.Group();
  root.visible = false;
  scene.add(root);

  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.25, metalness: 0.65 });
  const cabinMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.15, metalness: 0.5 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.85 });
  const beaconMat = new THREE.MeshStandardMaterial({ color: 0xff2244, emissive: 0xff2244, emissiveIntensity: 2.0, roughness: 0.2 });
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff3b5c, transparent: true, opacity: 0.6, side: THREE.DoubleSide });

  const body = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.72, 4.4), bodyMat);
  body.position.y = 0.68;
  body.castShadow = true;
  root.add(body);

  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.62, 2.2), cabinMat);
  cabin.position.set(0, 1.3, 0.15);
  cabin.castShadow = true;
  root.add(cabin);

  // 4 wheels
  const wheelGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.28, 12);
  wheelGeo.rotateZ(Math.PI / 2);
  for (const [wx, wz] of [[-1.02, -1.35], [1.02, -1.35], [-1.02, 1.35], [1.02, 1.35]]) {
    const w = new THREE.Mesh(wheelGeo, wheelMat);
    w.position.set(wx, 0.38, wz);
    root.add(w);
  }

  // Flashing fugitive beacon & ground pursuit ring
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), beaconMat);
  beacon.position.set(0, 2.8, 0);
  root.add(beacon);

  const ring = new THREE.Mesh(new THREE.RingGeometry(2.7, 3.25, 28), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.15;
  root.add(ring);

  let current: PoliceMission | null = null;
  let sx = 0;
  let sz = 0;
  let sHeading = 0;
  let wpIdx = 0;
  let progress = 0;
  let timeLeft = 0;
  let ramCooldown = 0;
  let pulseT = 0;

  return {
    start(m: PoliceMission) {
      current = m;
      bodyMat.color.setHex(m.suspectColor);
      sx = m.waypoints[0].x;
      sz = m.waypoints[0].z;
      wpIdx = 1 % m.waypoints.length;
      sHeading = Math.atan2(-(m.waypoints[wpIdx].x - sx), -(m.waypoints[wpIdx].z - sz));
      progress = 0;
      timeLeft = m.durationSec;
      ramCooldown = 0;
      root.visible = true;
      root.position.set(sx, surfaceY(sx, sz), sz);
      root.rotation.y = sHeading;
    },
    stop() {
      current = null;
      root.visible = false;
    },
    active() {
      return current;
    },
    suspectPos() {
      return current ? { x: sx, z: sz } : null;
    },
    step(dt, px, pz, pSpeed, sirenOn, onImpact) {
      if (!current) return { hud: null };
      pulseT += dt;
      timeLeft -= dt;
      if (ramCooldown > 0) ramCooldown -= dt;

      if (timeLeft <= 0) {
        const name = current.title;
        current = null;
        root.visible = false;
        return { hud: null, failed: `${name} failed — suspect escaped!` };
      }

      // Move suspect toward active waypoint (rubber-banding gently so chases stay thrilling & winnable)
      const wp = current.waypoints[wpIdx];
      const dx = wp.x - sx;
      const dz = wp.z - sz;
      const dWp = Math.hypot(dx, dz);
      if (dWp < 16) {
        wpIdx = (wpIdx + 1) % current.waypoints.length;
      }
      const distPlayer = Math.hypot(px - sx, pz - sz);
      const tgtHeading = Math.atan2(-dx, -dz);
      let dh = tgtHeading - sHeading;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      sHeading += Math.max(-2.4 * dt, Math.min(2.4 * dt, dh * 4 * dt));

      // Gentle rubber-band: if player is > 110m behind, suspect eases slightly; if close, suspect pushes harder
      const rubberMul = distPlayer > 110 ? 0.62 : distPlayer > 55 ? 0.85 : 1.0;
      const spd = current.speedMps * rubberMul;
      sx += -Math.sin(sHeading) * spd * dt;
      sz += -Math.cos(sHeading) * spd * dt;
      const sy = surfaceY(sx, sz);

      root.position.set(sx, sy, sz);
      root.rotation.y = sHeading;
      beacon.position.y = 2.6 + Math.sin(pulseT * 8) * 0.25;
      beaconMat.emissiveIntensity = 1.2 + Math.sin(pulseT * 14) * 1.0;
      ring.scale.setScalar(1 + Math.sin(pulseT * 6) * 0.08);

      // Capture / Takedown progress
      if (distPlayer < 20) {
        const rate = (sirenOn ? 18 : 11) * (distPlayer < 10 ? 1.55 : 1.0);
        progress = Math.min(100, progress + rate * dt);
      } else if (distPlayer > 48) {
        progress = Math.max(0, progress - 2.5 * dt);
      }

      // Direct ram / PIT maneuver takedown burst!
      if (distPlayer < 5.2 && Math.abs(pSpeed) > 8 && ramCooldown <= 0) {
        progress = Math.min(100, progress + 24);
        ramCooldown = 1.25;
        onImpact?.(sx, sy + 0.8, sz);
      }

      if (progress >= 100) {
        const done = current;
        current = null;
        root.visible = false;
        return { hud: null, completed: done };
      }

      return {
        hud: {
          missionId: current.id,
          title: current.title,
          suspectName: current.suspectName,
          progress: Math.round(progress),
          distM: Math.round(distPlayer),
          timeLeft: Math.ceil(timeLeft),
          reward: current.reward,
        },
      };
    },
    dispose() {
      scene.remove(root);
      bodyMat.dispose();
      cabinMat.dispose();
      wheelMat.dispose();
      beaconMat.dispose();
      ringMat.dispose();
      wheelGeo.dispose();
    },
  };
}
