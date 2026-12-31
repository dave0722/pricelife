/**
 * Multi-bay Auto Mechanic & Customs Shop built on the Starter Garage site (t1191u).
 * Replaces the old residential house/shed with an unmistakable commercial auto shop:
 * - 3 wide service bays (2 open bays with detailed interior + 1 half-raised ribbed roll-up bay door)
 * - Illuminated "AUTO SHOP · MECHANIC" + "CUSTOMS & REPAIR" fascia signage
 * - Interior 2-post hydraulic car lift, red rolling tool cabinets, tire racks, oil drums, shop lighting
 * - Wide flat paved service forecourt/apron with yellow bay guide stripes and unobstructed drive-out clearance
 */
import * as THREE from 'three';
import { applyDetail } from '../gfx/procSurface';
import { GARAGE, terrainY } from './layout';
import type { Collider } from './physics';
import { deckOf, lotObb, obbCol, ROOF_GAP, type Deck } from './geo/roofs';

function makeSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string,
  w = 1024,
  h = 220
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);

  // Outer neon accent border
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  // Diagonal hazard stripes on left/right caps
  ctx.fillStyle = '#f59e0b';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(26 + i * 16, 26, 8, h - 52);
    ctx.fillRect(w - 34 - i * 16, 26, 8, h - 52);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = accentHex;
  ctx.shadowBlur = 18;
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 76px system-ui, -apple-system, sans-serif';
  ctx.fillText(title, w / 2, h * 0.42);

  ctx.shadowBlur = 10;
  ctx.fillStyle = accentHex;
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.fillText(subtitle, w / 2, h * 0.78);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeRollupDoorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#c8cfd8';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = '#9aa3b0';
    ctx.fillRect(0, y, 256, 3);
    ctx.fillStyle = '#dde3ea';
    ctx.fillRect(0, y + 3, 256, 4);
  }
  // Warning yellow/black bottom stripe
  ctx.fillStyle = '#eab308';
  ctx.fillRect(0, 236, 256, 20);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface MechanicShopResult {
  group: THREE.Group;
  colliders: Collider[];
  decks: Deck[];
  emissiveMats: THREE.MeshStandardMaterial[];
  /** Clean paved service apron point facing out toward the street */
  apronSpawn: { x: number; z: number; heading: number };
  /** Smoothly opens/closes the 3 service bay garage doors as player approaches */
  update(dt: number, px: number, pz: number): void;
  dispose(): void;
}

export function buildMechanicShop(): MechanicShopResult {
  const group = new THREE.Group();
  group.name = 'mechanic-shop';
  const colliders: Collider[] = [];
  const decks: Deck[] = [];
  const emissiveMats: THREE.MeshStandardMaterial[] = [];
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  // Building sits back slightly on the graded garage pad so the front (+Z) is a wide open paved service forecourt
  const W = 21.6;
  const D = 10.6;
  const H = 6.2;
  const backShift = -4.0; // push building back in local -Z so +Z has ~10m+ open paved apron to street

  const cs = Math.cos(GARAGE.rotY);
  const sn = Math.sin(GARAGE.rotY);
  const bx = GARAGE.x + backShift * sn;
  const bz = GARAGE.z + backShift * cs;
  const y0 = terrainY(GARAGE.x, GARAGE.z);

  const root = new THREE.Group();
  root.position.set(bx, y0, bz);
  root.rotation.y = GARAGE.rotY;
  group.add(root);

  const std = (color: number, roughness = 0.78, extra: THREE.MeshStandardMaterialParameters = {}) =>
    track(new THREE.MeshStandardMaterial({ color, roughness, ...extra }));

  const wallM = std(0xd8dde4, 0.84, { metalness: 0.08 });
  const lowerWallM = std(0x3a424e, 0.82, { metalness: 0.12 });
  const stripeM = std(0xf59e0b, 0.45, { metalness: 0.25 });
  const darkSteelM = std(0x1f252e, 0.42, { metalness: 0.65 });
  const roofM = std(0x4b5563, 0.9);
  const floorM = std(0x2a3038, 0.55, { metalness: 0.15 });
  const apronM = std(0x363b42, 0.86, { metalness: 0.04 });
  const yellowPaintM = std(0xfacc15, 0.55);
  const liftYellowM = std(0xf59e0b, 0.35, { metalness: 0.5 });
  const toolRedM = std(0xdc2626, 0.32, { metalness: 0.45 });
  const chromeM = std(0xd1d5db, 0.2, { metalness: 0.88 });
  const tireM = std(0x171717, 0.88);
  const drumBlueM = std(0x1d4ed8, 0.38, { metalness: 0.5 });
  const glassM = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f172a,
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.78,
    })
  );

  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, shadow = true) => {
    const g = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  // 1. Wide paved service forecourt / apron extending cleanly from building front (+D/2) out toward the street
  const apronD = 12.8;
  box(W + 4.4, 0.12, apronD, 0, -0.02, D / 2 + apronD / 2 - 0.6, apronM, false);
  // Concrete shop slab inside
  box(W + 0.6, 0.14, D + 0.6, 0, -0.01, 0, floorM, false);

  // Yellow service-bay entry guide lines on apron
  const bayXs = [-6.4, 0, 6.4];
  for (const bxLocal of bayXs) {
    box(0.18, 0.03, 7.2, bxLocal - 2.35, 0.11, D / 2 + 4.2, yellowPaintM, false);
    box(0.18, 0.03, 7.2, bxLocal + 2.35, 0.11, D / 2 + 4.2, yellowPaintM, false);
  }

  // 2. Main Shop Structure (back wall, left/right side walls, roof slab + parapet, front piers framing 3 wide bays)
  const wallT = 0.45;
  // Back wall
  box(W, H, wallT, 0, 0, -D / 2 + wallT / 2, wallM);
  // Left & right side walls
  box(wallT, H, D, -W / 2 + wallT / 2, 0, 0, wallM);
  box(wallT, H, D, W / 2 - wallT / 2, 0, 0, wallM);
  // Lower industrial wainscot trim on exterior sides
  box(W + 0.12, 1.35, 0.12, 0, 0, -D / 2 - 0.04, lowerWallM);
  box(0.12, 1.35, D + 0.12, -W / 2 - 0.04, 0, 0, lowerWallM);
  box(0.12, 1.35, D + 0.12, W / 2 + 0.04, 0, 0, lowerWallM);
  // High-visibility safety amber accent band wrapping upper facade
  box(W + 0.24, 0.34, D + 0.24, 0, 4.75, 0, stripeM);

  // Front facade piers framing 3 wide service bays (each bay ~4.8m wide x 4.1m tall!)
  const bayW = 4.8;
  const bayH = 4.15;
  const pierXs = [-W / 2 + 0.75, -3.2, 3.2, W / 2 - 0.75];
  for (const px of pierXs) {
    const pw = Math.abs(px) > 8 ? 1.5 : 1.55;
    box(pw, bayH, wallT + 0.12, px, 0, D / 2 - wallT / 2, lowerWallM);
    // Steel bollard bumpers flanking bay entrances
    box(0.24, 1.15, 0.24, px, 0, D / 2 + 0.32, liftYellowM);
  }
  // Upper front header wall above the 3 bays
  box(W, H - bayH, wallT + 0.16, 0, bayH, D / 2 - wallT / 2, wallM);
  // Cantilevered steel awning canopy over bays
  box(W + 1.0, 0.28, 2.2, 0, bayH + 0.12, D / 2 + 1.05, darkSteelM);

  // Roof slab + parapet wall
  box(W + 0.5, 0.35, D + 0.5, 0, H, 0, roofM);
  box(W + 0.6, 0.55, 0.32, 0, H + 0.35, D / 2 + 0.12, darkSteelM);
  box(W + 0.6, 0.55, 0.32, 0, H + 0.35, -D / 2 - 0.12, darkSteelM);
  box(0.32, 0.55, D + 0.6, -W / 2 - 0.12, H + 0.35, 0, darkSteelM);
  box(0.32, 0.55, D + 0.6, W / 2 + 0.12, H + 0.35, 0, darkSteelM);

  // 3. Animated Roll-Up Service Bay Doors (all 3 lift open smoothly when approaching the shop!)
  const doorTex = track(makeRollupDoorTexture());
  const doorMat = track(new THREE.MeshStandardMaterial({ map: doorTex, roughness: 0.45, metalness: 0.55 }));
  const doorGeo = track(new THREE.BoxGeometry(bayW + 0.1, bayH - 0.2, 0.16));
  const bayDoors: THREE.Mesh[] = bayXs.map((bxLocal) => {
    const m = new THREE.Mesh(doorGeo, doorMat);
    m.position.set(bxLocal, (bayH - 0.2) / 2, D / 2 - 0.22);
    m.castShadow = true;
    m.receiveShadow = true;
    root.add(m);
    return m;
  });
  let doorOpenK = 0.25;

  // Side office window on right exterior wall
  box(0.14, 1.8, 3.6, W / 2 + 0.04, 1.5, 1.4, glassM, false);

  // 4. Illuminated AUTO SHOP · MECHANIC Fascia Signage (emissive glow)
  const mainSignTex = track(makeSignTexture('AUTO SHOP · MECHANIC', 'CUSTOMS · TUNING · REPAIR', '#0b1220', '#22e6ff'));
  const mainSignMat = track(
    new THREE.MeshStandardMaterial({
      map: mainSignTex,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: mainSignTex,
      emissiveIntensity: 1.15,
      roughness: 0.25,
    })
  );
  emissiveMats.push(mainSignMat);
  box(13.6, 2.15, 0.32, 0, H + 0.38, D / 2 + 0.24, darkSteelM);
  const signFace = new THREE.Mesh(track(new THREE.PlaneGeometry(13.2, 1.95)), mainSignMat);
  signFace.position.set(0, H + 1.45, D / 2 + 0.42);
  root.add(signFace);

  // Overhead bay LED light strips (emissive white-cyan)
  const ledMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color('#e0f7ff'),
      emissiveIntensity: 1.8,
      roughness: 0.2,
    })
  );
  emissiveMats.push(ledMat);
  for (const bxLocal of bayXs) {
    box(3.2, 0.12, 0.32, bxLocal, bayH - 0.05, D / 2 + 1.35, ledMat, false);
    box(3.4, 0.14, 0.36, bxLocal, H - 0.25, 0, ledMat, false);
  }

  // 5. Interior Workshop Equipment (clearly visible through the open bays!)
  // Bay 1: 2-Post Hydraulic Car Lift (bright yellow posts + overhead crossbeam + swing arms)
  const liftX = bayXs[0];
  box(0.32, 3.85, 0.32, liftX - 1.55, 0.13, 0.2, liftYellowM);
  box(0.32, 3.85, 0.32, liftX + 1.55, 0.13, 0.2, liftYellowM);
  box(3.45, 0.24, 0.28, liftX, 3.85, 0.2, liftYellowM);
  // Lift carriages & swing arms
  box(0.95, 0.14, 0.18, liftX - 1.05, 0.85, 0.75, darkSteelM);
  box(0.95, 0.14, 0.18, liftX - 1.05, 0.85, -0.45, darkSteelM);
  box(0.95, 0.14, 0.18, liftX + 1.05, 0.85, 0.75, darkSteelM);
  box(0.95, 0.14, 0.18, liftX + 1.05, 0.85, -0.45, darkSteelM);

  // Back wall: Red rolling mechanic tool cabinets + steel workbench
  for (const tx of [-7.5, -3.4, 1.8, 5.2]) {
    box(1.65, 1.25, 0.78, tx, 0.13, -D / 2 + 0.95, toolRedM);
    box(1.58, 0.08, 0.76, tx, 1.38, -D / 2 + 0.95, chromeM);
  }
  box(3.6, 0.98, 0.9, -0.8, 0.13, -D / 2 + 1.05, darkSteelM);
  // HD Mechanic NPC stationed by the workbench
  { const mg = new THREE.Group(); mg.position.set(-0.8, 0.13, -D / 2 + 2.35); mg.userData.blockyNpc = 0.13; mg.userData.npcRole = 'mechanic'; root.add(mg); }

  // Tire racks along left interior wall + outdoor tire display stack
  const tireGeo = track(new THREE.TorusGeometry(0.34, 0.13, 8, 16));
  const rimGeo = track(new THREE.CylinderGeometry(0.22, 0.22, 0.18, 12));
  rimGeo.rotateX(Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const tMesh = new THREE.Mesh(tireGeo, tireM);
    tMesh.position.set(-W / 2 + 1.05, 1.15 + (i >= 3 ? 1.05 : 0), -2.4 + (i % 3) * 0.9);
    tMesh.rotation.y = Math.PI / 2;
    root.add(tMesh);
  }
  // Stacked tires beside left front corner
  for (let s = 0; s < 3; s++) {
    const tMesh = new THREE.Mesh(tireGeo, tireM);
    tMesh.rotation.x = Math.PI / 2;
    tMesh.position.set(-W / 2 - 0.65, 0.26 + s * 0.28, D / 2 - 1.2);
    root.add(tMesh);
  }

  // Oil drums (55-gallon blue & red barrels)
  const drumGeo = track(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 14));
  for (const [dx, dz, m] of [
    [3.8, -D / 2 + 1.2, drumBlueM],
    [4.55, -D / 2 + 1.1, toolRedM],
    [W / 2 + 0.72, D / 2 - 1.8, drumBlueM],
    [W / 2 + 0.72, D / 2 - 1.0, drumBlueM],
  ] as const) {
    const dm = new THREE.Mesh(drumGeo, m);
    dm.position.set(dx, 0.13 + 0.475, dz);
    dm.castShadow = true;
    root.add(dm);
  }

  // Colliders (solid building box + walkable roof deck)
  const placeLike = { x: bx, z: bz, rotY: GARAGE.rotY, scale: 1 };
  const mainObb = lotObb(placeLike, 0, 0, W + 0.2, D + 0.2);
  colliders.push(obbCol(mainObb, 'mechanic-shop', { minY: y0 - 2, maxY: y0 + H + 0.35 - ROOF_GAP, air: true }));
  decks.push(deckOf(mainObb, y0 + H + 0.35));

  // Apron spawn: centered on the wide paved service forecourt, 7.5m in front of the bays, facing out toward the street
  const apronForward = D / 2 + 6.2;
  const apronSpawn = {
    x: bx + apronForward * sn,
    z: bz + apronForward * cs,
    heading: GARAGE.rotY,
  };

  return {
    group,
    colliders,
    decks,
    emissiveMats,
    apronSpawn,
    update(dt: number, px: number, pz: number) {
      const dist = Math.hypot(px - apronSpawn.x, pz - apronSpawn.z);
      const want = dist < 20 ? 1 : 0.15;
      doorOpenK += (want - doorOpenK) * Math.min(1, dt * 4.5);
      for (const m of bayDoors) {
        const hScale = Math.max(0.14, 1 - doorOpenK * 0.84);
        m.scale.y = hScale;
        const hCur = (bayH - 0.2) * hScale;
        m.position.y = bayH - hCur / 2;
      }
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
