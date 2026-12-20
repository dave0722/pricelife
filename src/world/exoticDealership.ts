/**
 * Enterable Exotic Car Dealership ("Skyline Showroom" — Downtown d-downtown-1)
 * - Modern glass-and-marble showroom with animated sliding glass doors
 * - 4 lit rotating display pedestals showcasing iconic PriceLife exotics
 * - Reception desk & NPC salesperson
 * - Walk up to any display pedestal to inspect, buy (or claim in preview), and drive straight out!
 */
import * as THREE from 'three';
import type { Collider } from './physics';
import { deckOf, lotObb, type Deck } from './geo/roofs';
import { DEALERS } from './layout';
import { terrainY } from './geo/world';

export interface ShowroomCar {
  vehicleId: string;
  label: string;
  tagline: string;
  price: number;
  color: number;
  worldX: number;
  worldZ: number;
}

export interface ExoticDealershipResult {
  group: THREE.Group;
  colliders: Collider[];
  decks: Deck[];
  emissiveMats: THREE.MeshStandardMaterial[];
  driveOutSpawn: { x: number; z: number; heading: number };
  cars: ShowroomCar[];
  update(dt: number, px: number, pz: number): { nearCar: ShowroomCar | null; inside: boolean };
  dispose(): void;
}

const SHOWROOM_SPECS: { vehicleId: string; label: string; tagline: string; price: number; color: number; lx: number; lz: number }[] = [
  { vehicleId: 'sports', label: 'Aventador-Class Supercar', tagline: 'V12 Flagship · Carbon Aero · Track Tuned', price: 320000, color: 0xfacc15, lx: -7.0, lz: -2.2 },
  { vehicleId: 'egt', label: 'Electric Grand Tourer', tagline: 'Tri-Motor AWD · Instant Torque', price: 145000, color: 0x38bdf8, lx: -2.4, lz: -3.2 },
  { vehicleId: 'gwagon', label: 'Luxury 4x4 G-Class', tagline: 'Hand-Built Twin-Turbo · All-Terrain Prestige', price: 185000, color: 0x111827, lx: 2.4, lz: -3.2 },
  { vehicleId: 'classic-coupe', label: 'Concours Classic Coupe', tagline: 'Collector Edition · Heritage Grand Tourer', price: 95000, color: 0xdc2626, lx: 7.0, lz: -2.2 },
];

function makeShowroomSign(text: string, sub: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 180;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#090d16';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '900 72px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, c.width / 2, 74);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 28px system-ui, sans-serif';
  ctx.fillText(sub, c.width / 2, 138);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export function buildExoticDealership(): ExoticDealershipResult {
  const group = new THREE.Group();
  group.name = 'exotic-dealership';
  const colliders: Collider[] = [];
  const decks: Deck[] = [];
  const emissiveMats: THREE.MeshStandardMaterial[] = [];
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // Anchor at Skyline Showroom (d-downtown-1), fallback to first dealer
  const dl = DEALERS.find((d) => d.id === 'd-downtown-1') ?? DEALERS[0];
  const sx = dl ? dl.x : -260;
  const sz = dl ? dl.z : -140;
  const rotY = dl ? dl.rotY : 0;
  const y0 = terrainY(sx, sz);

  const root = new THREE.Group();
  root.position.set(sx, y0, sz);
  root.rotation.y = rotY;
  group.add(root);

  const W = 24.0;
  const D = 15.0;
  const H = 6.2;
  const F = D / 2;
  const wallT = 0.42;
  const doorGap = 5.6;

  const std = (c: number, r = 0.7, extra: THREE.MeshStandardMaterialParameters = {}) =>
    track(new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra }));
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, cast = true) => {
    const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), m);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  const marbleFloor = std(0xf1f5f9, 0.18, { metalness: 0.18 });
  const darkSlate = std(0x0f172a, 0.45, { metalness: 0.35 });
  const goldTrim = std(0xfbbf24, 0.25, { metalness: 0.85 });
  const showroomGlass = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      roughness: 0.06,
      metalness: 0.12,
      clearcoat: 1,
      transparent: true,
      opacity: 0.38,
    }),
  );
  const ledGold = std(0xfde68a, 0.2, { emissive: 0xf59e0b, emissiveIntensity: 1.4 });
  const ledWhite = std(0xffffff, 0.2, { emissive: 0xe0f2fe, emissiveIntensity: 1.3 });
  emissiveMats.push(ledGold, ledWhite);

  // 1. Marble showroom slab + exterior red-carpet/paved apron
  box(W + 3.0, 0.16, D + 9.0, 0, -0.04, 4.2, std(0x334155, 0.82), false);
  box(W - 0.2, 0.18, D - 0.2, 0, 0.02, 0, marbleFloor, false);

  // 2. Hollow Modern Glass & Slate Structure
  // Back wall + luxury feature accent
  box(W, H, wallT, 0, 0, -F + wallT / 2, darkSlate);
  box(W - 2, 0.18, 0.12, 0, 4.8, -F + wallT + 0.08, ledGold, false);
  // Left & Right side walls with full-height showroom glass windows
  box(wallT, H, D, -W / 2 + wallT / 2, 0, 0, darkSlate);
  box(wallT, H, D, W / 2 - wallT / 2, 0, 0, darkSlate);
  // Front glass curtain walls flanking central 5.6m sliding entrance
  const sideW = (W - doorGap) / 2;
  const sideCX = doorGap / 2 + sideW / 2;
  box(sideW, 0.65, wallT, -sideCX, 0, F - wallT / 2, darkSlate);
  box(sideW, 0.65, wallT, sideCX, 0, F - wallT / 2, darkSlate);
  box(sideW, H - 1.5, 0.14, -sideCX, 0.65, F - wallT / 2, showroomGlass, false);
  box(sideW, H - 1.5, 0.14, sideCX, 0.65, F - wallT / 2, showroomGlass, false);
  // Upper fascia & roof
  box(W + 0.6, 0.9, wallT + 0.3, 0, H - 0.9, F - wallT / 2, darkSlate);
  box(W + 0.8, 0.45, D + 0.8, 0, H, 0, darkSlate);
  box(W + 1.0, 0.14, D + 1.0, 0, H + 0.45, 0, goldTrim, false);

  // Exterior SKYLINE EXOTICS sign
  const signMat = track(
    new THREE.MeshStandardMaterial({
      map: track(makeShowroomSign('SKYLINE EXOTICS', 'ENTERABLE SHOWROOM · INSPECT, BUY & DRIVE OUT')),
      emissive: 0xffffff,
      emissiveIntensity: 0.6,
      roughness: 0.35,
    }),
  );
  emissiveMats.push(signMat);
  box(14.0, 1.8, 0.24, 0, H + 0.6, F + 0.2, signMat, false);

  // Animated Sliding Glass Doors
  const leafW = doorGap / 2 - 0.04;
  const leftDoor = box(leafW, 3.4, 0.12, -leafW / 2 - 0.02, 0.1, F - 0.16, showroomGlass, false);
  const rightDoor = box(leafW, 3.4, 0.12, leafW / 2 + 0.02, 0.1, F - 0.16, showroomGlass, false);
  const leftClosedX = -leafW / 2 - 0.02;
  const rightClosedX = leafW / 2 + 0.02;
  const slideOffset = leafW - 0.2;

  // Overhead showroom light strips
  for (const lx of [-7, 0, 7]) {
    box(4.0, 0.1, 0.45, lx, H - 0.15, -1.5, ledWhite, false);
  }

  // Reception Desk + NPC Salesperson
  box(4.2, 1.1, 1.15, 0, 0.18, 2.8, darkSlate);
  box(4.4, 0.1, 1.3, 0, 1.28, 2.8, goldTrim);
  // Salesperson NPC in dark suit behind reception desk
  { const ng = new THREE.Group(); ng.position.set(0, 0.18, 1.9); ng.userData.blockyNpc = 0.18; root.add(ng); // t1202u: swapped for a real human GLB in scene.ts
    const nb = (w: number, h: number, d: number, y: number, m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(0, y - 0.18 + h / 2, 0); ng.add(b); };
    nb(0.42, 0.84, 0.28, 0.18, std(0x111827, 0.7)); nb(0.5, 0.66, 0.3, 1.02, std(0x1e293b, 0.6)); nb(0.3, 0.32, 0.3, 1.7, std(0xe8b896, 0.75)); }

  // 3. Four Lit Rotating Display Pedestals + Stylized Clearcoat Display Exotics
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  const toWorld = (lx: number, lz: number) => ({
    x: sx + lx * cos + lz * sin,
    z: sz - lx * sin + lz * cos,
  });

  const turntables: THREE.Group[] = [];
  const cars: ShowroomCar[] = [];
  const pedGeo = track(new THREE.CylinderGeometry(2.15, 2.35, 0.28, 28));
  const ringGeo = track(new THREE.TorusGeometry(2.22, 0.06, 8, 32));
  const wheelGeo = track(new THREE.CylinderGeometry(0.36, 0.36, 0.26, 12));
  wheelGeo.rotateZ(Math.PI / 2);
  const tireMat = std(0x111111, 0.85);
  const canopyMat = track(
    new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.3, clearcoat: 1 }),
  );

  for (const spec of SHOWROOM_SPECS) {
    // Glowing turntable base
    const ped = new THREE.Mesh(pedGeo, darkSlate);
    ped.position.set(spec.lx, 0.32, spec.lz);
    ped.receiveShadow = true;
    root.add(ped);

    const ring = new THREE.Mesh(ringGeo, ledGold);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(spec.lx, 0.45, spec.lz);
    root.add(ring);

    const tt = new THREE.Group();
    tt.position.set(spec.lx, 0.46, spec.lz);
    root.add(tt);
    turntables.push(tt);

    const paintMat = track(
      new THREE.MeshPhysicalMaterial({
        color: spec.color,
        roughness: 0.14,
        metalness: 0.65,
        clearcoat: 1.0,
        clearcoatRoughness: 0.06,
      }),
    );

    const isSuv = spec.vehicleId === 'gwagon';
    const bodyH = isSuv ? 1.05 : 0.62;
    const bodyMesh = new THREE.Mesh(track(new THREE.BoxGeometry(1.92, bodyH, 4.15)), paintMat);
    bodyMesh.position.y = 0.36 + bodyH / 2;
    bodyMesh.castShadow = true;
    tt.add(bodyMesh);

    const cabMesh = new THREE.Mesh(track(new THREE.BoxGeometry(1.62, isSuv ? 0.72 : 0.48, isSuv ? 2.5 : 1.9)), canopyMat);
    cabMesh.position.set(0, 0.36 + bodyH + (isSuv ? 0.34 : 0.2), isSuv ? 0.1 : 0.2);
    tt.add(cabMesh);

    // Headlight & taillight strips
    const hl = new THREE.Mesh(track(new THREE.BoxGeometry(1.65, 0.14, 0.08)), ledWhite);
    hl.position.set(0, 0.62, -2.08);
    tt.add(hl);

    for (const [wx, wz] of [[-0.96, -1.25], [0.96, -1.25], [-0.96, 1.25], [0.96, 1.25]]) {
      const w = new THREE.Mesh(wheelGeo, tireMat);
      w.position.set(wx, 0.36, wz);
      tt.add(w);
    }

    const wp = toWorld(spec.lx, spec.lz);
    cars.push({
      vehicleId: spec.vehicleId,
      label: spec.label,
      tagline: spec.tagline,
      price: spec.price,
      color: spec.color,
      worldX: wp.x,
      worldZ: wp.z,
    });
  }

  // 4. Hollow Wall Colliders (leaving front 5.6m doorway open to walk right inside!)
  const addWallCol = (lx: number, lz: number, hx: number, hz: number) => {
    const p = toWorld(lx, lz);
    colliders.push({ kind: 'obb', x: p.x, z: p.z, hx, hz, h: rotY, id: 'exotic-dealer-wall', maxY: y0 + H + 0.5 });
  };
  addWallCol(0, -F + wallT / 2, W / 2, wallT / 2 + 0.15);
  addWallCol(-W / 2 + wallT / 2, 0, wallT / 2 + 0.15, D / 2);
  addWallCol(W / 2 - wallT / 2, 0, wallT / 2 + 0.15, D / 2);
  addWallCol(-sideCX, F - wallT / 2, sideW / 2, wallT / 2 + 0.15);
  addWallCol(sideCX, F - wallT / 2, sideW / 2, wallT / 2 + 0.15);

  // Roof deck for helicopter landings
  decks.push(deckOf(lotObb({ x: sx, z: sz, rotY, scale: 1 }, 0, 0, W + 0.8, D + 0.8), y0 + H + 0.5));

  const doorWorld = toWorld(0, F);
  const driveOut = toWorld(0, F + 6.5);
  let doorOpenK = 0;

  return {
    group,
    colliders,
    decks,
    emissiveMats,
    driveOutSpawn: { x: driveOut.x, z: driveOut.z, heading: rotY + Math.PI },
    cars,
    update(dt: number, px: number, pz: number) {
      for (let i = 0; i < turntables.length; i++) {
        turntables[i].rotation.y += dt * (0.42 + (i % 2) * 0.08);
      }
      const distDoor = Math.hypot(px - doorWorld.x, pz - doorWorld.z);
      const dx = px - sx;
      const dz = pz - sz;
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const inside = Math.abs(lx) < W / 2 - 0.5 && Math.abs(lz) < F - 0.3;
      const wantOpen = distDoor < 7.5 || inside ? 1 : 0;
      doorOpenK += (wantOpen - doorOpenK) * Math.min(1, dt * 6.5);
      leftDoor.position.x = leftClosedX - slideOffset * doorOpenK;
      rightDoor.position.x = rightClosedX + slideOffset * doorOpenK;

      let nearCar: ShowroomCar | null = null;
      let bestD = 4.2;
      for (const c of cars) {
        const d = Math.hypot(px - c.worldX, pz - c.worldZ);
        if (d < bestD) {
          bestD = d;
          nearCar = c;
        }
      }
      return { nearCar, inside };
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
