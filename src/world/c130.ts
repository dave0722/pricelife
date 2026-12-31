/**
 * PRICELIFE — HD To-Scale C-130J Super Hercules (t1219u)
 * Real dimensions: 29.8 m long, 40.4 m wingspan, 11.6 m tall.
 * Features:
 *  - Smooth lofted curved fuselage, nose weather radome, 6-pane clearcoat cockpit windshield
 *  - High-mounted tapered airfoil wing, underwing external fuel tanks, flap track fairings
 *  - 4 sculpted turboprop nacelles with chin intakes, exhaust stacks, and spinning 4-blade props
 *  - Side fuselage main landing gear pods (sponsons), tandem dual main wheels + dual nose gear flush on tarmac
 *  - Upswept rear fuselage, tall swept vertical fin (11.6 m) & horizontal stabilizers, tactical markings
 *  - Hollow, lit, walkable cargo bay (roller tracks, tie-down rings, ring ribs, paratroop seats, cockpit bulkhead)
 *  - Working animated rear cargo ramp + upper door with dynamic walkable deck & fuselage wall colliders
 */
import * as THREE from 'three';
import type { Collider } from './physics';
import type { Deck } from './layout';
import { applyDetail } from '../gfx/procSurface';

export interface C130Build {
  group: THREE.Group;
  colliders: Collider[];
  decks: Deck[];
  signs: THREE.MeshStandardMaterial[];
  pose: { x: number; y: number; z: number; heading: number };
  /** true when player is near the tail ramp or inside the cargo bay */
  isNearRamp(px: number, pz: number): boolean;
  /** true when player is inside the forward cargo bay near cockpit bulkhead or at crew door */
  isNearCockpit(px: number, pz: number): boolean;
  /** true when ramp target is open (lowered) */
  isRampOpen(): boolean;
  /** toggle ramp open/closed; returns new target open state */
  toggleRamp(): boolean;
  /** immediately close ramp and upper cargo door */
  closeRampImmediate(): void;
  /** show or hide the parked walk-in C-130 (hidden while player is flying it) */
  setParkedVisible(visible: boolean): void;
  /** animate ramp, upper door, and gently idling propellers */
  tick(dt: number, px: number, pz: number): void;
}

function makePhys(
  color: number,
  roughness: number,
  metalness: number,
  extra: THREE.MeshPhysicalMaterialParameters = {},
): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness,
    envMapIntensity: extra.envMapIntensity ?? 1.45,
    ...extra,
  });
}

function makeLiveryDecal(text: string, sub: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 512, 128);
  // Subtle tactical star-and-bar emblem on left
  g.fillStyle = 'rgba(30, 38, 48, 0.85)';
  g.fillRect(16, 48, 92, 32);
  g.fillStyle = 'rgba(218, 224, 232, 0.9)';
  g.fillRect(20, 56, 84, 16);
  g.beginPath();
  g.arc(62, 64, 20, 0, Math.PI * 2);
  g.fillStyle = 'rgba(30, 38, 48, 0.92)';
  g.fill();
  // Star
  g.fillStyle = 'rgba(226, 232, 240, 0.95)';
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const a1 = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const a2 = a1 + Math.PI / 5;
    const r1 = 14, r2 = 6;
    if (i === 0) g.moveTo(62 + Math.cos(a1) * r1, 64 + Math.sin(a1) * r1);
    else g.lineTo(62 + Math.cos(a1) * r1, 64 + Math.sin(a1) * r1);
    g.lineTo(62 + Math.cos(a2) * r2, 64 + Math.sin(a2) * r2);
  }
  g.closePath();
  g.fill();

  // Stencil lettering
  g.fillStyle = 'rgba(28, 35, 44, 0.9)';
  g.font = '900 40px system-ui, sans-serif';
  g.textBaseline = 'middle';
  g.fillText(text, 126, 52);
  g.font = '700 22px system-ui, sans-serif';
  g.fillStyle = 'rgba(42, 52, 64, 0.8)';
  g.fillText(sub, 128, 90);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeHazardTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e5b822';
  g.fillRect(0, 0, 256, 64);
  g.fillStyle = '#181c22';
  for (let x = -64; x < 320; x += 32) {
    g.beginPath();
    g.moveTo(x, 64);
    g.lineTo(x + 16, 64);
    g.lineTo(x + 40, 0);
    g.lineTo(x + 24, 0);
    g.closePath();
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

/** Build a smooth lofted mesh from an array of cross-section rings (each ring has N points in [x,y,z]). */
function buildLoft(rings: [number, number, number][][], closed = true): THREE.BufferGeometry {
  const nr = rings.length;
  const ns = rings[0].length;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let r = 0; r < nr; r++) {
    const v = r / Math.max(1, nr - 1);
    for (let s = 0; s < ns; s++) {
      const p = rings[r][s];
      pos.push(p[0], p[1], p[2]);
      uv.push(s / ns, v * 4);
    }
  }
  const segCount = closed ? ns : ns - 1;
  for (let r = 0; r < nr - 1; r++) {
    for (let s = 0; s < segCount; s++) {
      const s2 = (s + 1) % ns;
      const a = r * ns + s;
      const b = r * ns + s2;
      const c = (r + 1) * ns + s;
      const d = (r + 1) * ns + s2;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Squircle fuselage cross-section ring at z: flat lower belly, rounded sides and crown. */
function fuseRing(z: number, rx: number, ryTop: number, ryBot: number, cy: number, segs = 24): [number, number, number][] {
  const pts: [number, number, number][] = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    // Superellipse exponent makes the lower belly flatter like a real C-130
    const p = sa < 0 ? 0.72 : 0.88;
    const x = Math.sign(ca) * Math.pow(Math.abs(ca), p) * rx;
    const y = cy + Math.sign(sa) * Math.pow(Math.abs(sa), p) * (sa >= 0 ? ryTop : ryBot);
    pts.push([x, y, z]);
  }
  return pts;
}

/** Build a thick-walled hollow fuselage shell (outer + inner surface + end caps) so the cargo bay is open & solid. */
function buildHollowFuselage(
  zStart: number,
  zEnd: number,
  outerRx: number,
  outerRyTop: number,
  outerRyBot: number,
  cy: number,
  wallT: number,
  segs = 24,
): THREE.BufferGeometry {
  const outer0 = fuseRing(zStart, outerRx, outerRyTop, outerRyBot, cy, segs);
  const outer1 = fuseRing(zEnd, outerRx, outerRyTop, outerRyBot, cy, segs);
  const inner0 = fuseRing(zStart, outerRx - wallT, outerRyTop - wallT, outerRyBot - wallT, cy, segs);
  const inner1 = fuseRing(zEnd, outerRx - wallT, outerRyTop - wallT, outerRyBot - wallT, cy, segs);

  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const pushRing = (ring: [number, number, number][], v: number) => {
    const base = pos.length / 3;
    for (let i = 0; i < segs; i++) {
      pos.push(ring[i][0], ring[i][1], ring[i][2]);
      uv.push(i / segs, v);
    }
    return base;
  };
  const o0 = pushRing(outer0, 0);
  const o1 = pushRing(outer1, 4);
  const i0 = pushRing(inner0, 0);
  const i1 = pushRing(inner1, 4);

  for (let s = 0; s < segs; s++) {
    const s2 = (s + 1) % segs;
    // Outer wall (normals outward)
    idx.push(o0 + s, o0 + s2, o1 + s, o0 + s2, o1 + s2, o1 + s);
    // Inner wall (normals inward)
    idx.push(i0 + s, i1 + s, i0 + s2, i0 + s2, i1 + s, i1 + s2);
    // Rear ring cap at zEnd (facing +Z)
    idx.push(o1 + s, o1 + s2, i1 + s, o1 + s2, i1 + s2, i1 + s);
    // Front ring cap at zStart (facing -Z)
    idx.push(o0 + s, i0 + s, o0 + s2, o0 + s2, i0 + s, i0 + s2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/** Smooth continuous hollow rear-fuselage arch from main cabin (z=5.5) into upswept tailcone (z=9.9), sealed on both sides down to the ramp sills. */
function buildRearArch(wallT = 0.24, segs = 18): THREE.BufferGeometry {
  const stations = [
    { z: 5.5, rx: 2.15, ryTop: 2.05, ryBot: 1.92, cy: 3.05, aMin: -0.62, aMax: Math.PI + 0.62 },
    { z: 6.6, rx: 2.04, ryTop: 1.92, ryBot: 1.60, cy: 3.24, aMin: -0.52, aMax: Math.PI + 0.52 },
    { z: 7.7, rx: 1.91, ryTop: 1.78, ryBot: 1.25, cy: 3.45, aMin: -0.40, aMax: Math.PI + 0.40 },
    { z: 8.8, rx: 1.77, ryTop: 1.63, ryBot: 0.90, cy: 3.66, aMin: -0.28, aMax: Math.PI + 0.28 },
    { z: 9.9, rx: 1.62, ryTop: 1.48, ryBot: 0.52, cy: 3.85, aMin: -0.18, aMax: Math.PI + 0.18 },
  ];
  const samplePt = (st: typeof stations[0], a: number, inset: number): [number, number, number] => {
    const ca = Math.cos(a), sa = Math.sin(a);
    const p = sa < 0 ? 0.72 : 0.88;
    const rx = Math.max(0.2, st.rx - inset);
    const ry = Math.max(0.2, (sa >= 0 ? st.ryTop : st.ryBot) - inset);
    return [
      Math.sign(ca) * Math.pow(Math.abs(ca), p) * rx,
      st.cy + Math.sign(sa) * Math.pow(Math.abs(sa), p) * ry,
      st.z,
    ];
  };
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const oBase: number[] = [];
  const iBase: number[] = [];
  for (let r = 0; r < stations.length; r++) {
    const st = stations[r];
    const v = r / (stations.length - 1);
    oBase.push(pos.length / 3);
    for (let s = 0; s <= segs; s++) {
      const a = st.aMin + (s / segs) * (st.aMax - st.aMin);
      const p = samplePt(st, a, 0);
      pos.push(p[0], p[1], p[2]);
      uv.push(s / segs, v * 2);
    }
    iBase.push(pos.length / 3);
    for (let s = 0; s <= segs; s++) {
      const a = st.aMin + (s / segs) * (st.aMax - st.aMin);
      const p = samplePt(st, a, wallT);
      pos.push(p[0], p[1], p[2]);
      uv.push(s / segs, v * 2);
    }
  }
  for (let r = 0; r < stations.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
      const oa = oBase[r] + s, ob = oa + 1, oc = oBase[r + 1] + s, od = oc + 1;
      idx.push(oa, ob, oc, ob, od, oc);
      const ia = iBase[r] + s, ib = ia + 1, ic = iBase[r + 1] + s, id = ic + 1;
      idx.push(ia, ic, ib, ib, ic, id);
    }
    const ro0 = oBase[r], ro1 = oBase[r + 1], ri0 = iBase[r], ri1 = iBase[r + 1];
    idx.push(ro0, ro1, ri0, ri0, ro1, ri1);
    const lo0 = oBase[r] + segs, lo1 = oBase[r + 1] + segs, li0 = iBase[r] + segs, li1 = iBase[r + 1] + segs;
    idx.push(lo0, li0, lo1, lo1, li0, li1);
  }
  const rLast = stations.length - 1;
  for (let s = 0; s < segs; s++) {
    idx.push(oBase[0] + s, iBase[0] + s, oBase[0] + s + 1, oBase[0] + s + 1, iBase[0] + s, iBase[0] + s + 1);
    idx.push(oBase[rLast] + s, oBase[rLast] + s + 1, iBase[rLast] + s, oBase[rLast] + s + 1, iBase[rLast] + s + 1, iBase[rLast] + s);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export function buildC130(cx: number, tarmacY: number, cz: number): C130Build {
  const LIFT = 0.07;
  const group = new THREE.Group();
  group.name = 'fort-price-c130';
  group.position.set(cx, tarmacY, cz);

  const colliders: Collider[] = [];
  const decks: Deck[] = [];
  const signs: THREE.MeshStandardMaterial[] = [];

  // ---- Shared PBR Materials (matching HD business jet quality bar)
  const M_FUSE = makePhys(0x88939e, 0.34, 0.38, { clearcoat: 0.45, clearcoatRoughness: 0.28 });
  const M_FUSE_DARK = makePhys(0x525d68, 0.42, 0.42, { clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const M_RADOME = makePhys(0x1f252c, 0.48, 0.22, { clearcoat: 0.25 });
  const M_GLASS = makePhys(0x091624, 0.06, 0.25, { clearcoat: 1.0, clearcoatRoughness: 0.04, transparent: true, opacity: 0.88 });
  const M_METAL = makePhys(0xb8c3ce, 0.22, 0.88, { clearcoat: 0.5 });
  const M_GUNMETAL = makePhys(0x272e36, 0.38, 0.78, { clearcoat: 0.2 });
  const M_RUBBER = makePhys(0x14171b, 0.92, 0.04);
  const M_YELLOW = makePhys(0xe4b622, 0.45, 0.15, { clearcoat: 0.25 });
  const M_BAY_WALL = makePhys(0x6d776a, 0.74, 0.18);
  const M_BAY_FLOOR = makePhys(0x3b424a, 0.68, 0.42);
  const M_SEAT_RED = makePhys(0x8f2d24, 0.82, 0.05);
  const M_BAY_LED = new THREE.MeshStandardMaterial({
    color: 0xfff4d6,
    emissive: 0xffe4aa,
    emissiveIntensity: 2.2,
    roughness: 0.3,
  });
  const M_CONSOLE = new THREE.MeshStandardMaterial({
    color: 0x1ce6ff,
    emissive: 0x1ce6ff,
    emissiveIntensity: 1.6,
    roughness: 0.25,
  });
  signs.push(M_BAY_LED, M_CONSOLE);

  applyDetail(M_FUSE, 'wall', 0.22, 0.7);
  applyDetail(M_FUSE_DARK, 'wall', 0.28, 0.7);
  applyDetail(M_BAY_FLOOR, 'wall', 0.45, 0.9);
  applyDetail(M_BAY_WALL, 'wall', 0.35, 0.85);

  const FLOOR_Y = 1.28; // cargo bay floor height above tarmac
  const FUSE_CY = 3.05; // fuselage centerline Y
  const FUSE_RX = 2.15; // outer half-width (4.3m wide)
  const FUSE_RY_TOP = 2.05;
  const FUSE_RY_BOT = 1.92;

  // =========================================================================
  // 1. SMOOTH CURVED NOSE & STEPPED COCKPIT SECTION (z = -14.9 .. -7.2)
  // =========================================================================
  {
    // Nose cone & forward fuselage loft
    const noseRings: [number, number, number][][] = [
      fuseRing(-14.9, 0.18, 0.18, 0.18, 2.35, 24),
      fuseRing(-14.4, 0.72, 0.68, 0.62, 2.38, 24),
      fuseRing(-13.6, 1.22, 1.12, 0.98, 2.45, 24),
      fuseRing(-12.4, 1.68, 1.50, 1.38, 2.65, 24),
      fuseRing(-11.0, 1.96, 1.78, 1.68, 2.86, 24),
      fuseRing(-9.4,  2.10, 1.98, 1.86, 3.00, 24),
      fuseRing(-7.2,  FUSE_RX, FUSE_RY_TOP, FUSE_RY_BOT, FUSE_CY, 24),
    ];
    const nose = new THREE.Mesh(buildLoft(noseRings, true), M_FUSE);
    nose.castShadow = true;
    nose.receiveShadow = true;
    group.add(nose);

    // Dark weather radome tip cap (z = -14.95..-13.55)
    const radomeRings: [number, number, number][][] = [
      fuseRing(-14.96, 0.12, 0.12, 0.12, 2.35, 20),
      fuseRing(-14.45, 0.73, 0.69, 0.63, 2.38, 20),
      fuseRing(-13.55, 1.25, 1.14, 1.00, 2.45, 20),
    ];
    const radome = new THREE.Mesh(buildLoft(radomeRings, true), M_RADOME);
    radome.castShadow = true;
    group.add(radome);

    // Stepped 6-pane wrap-around cockpit windshield (reflective clearcoat glass + metallic mullions)
    const windArc = new THREE.CylinderGeometry(1.78, 1.96, 0.92, 18, 1, true, Math.PI * 0.64, Math.PI * 0.72);
    const wind = new THREE.Mesh(windArc, M_GLASS);
    wind.position.set(0, 3.68, -10.85);
    wind.rotation.x = 0.24;
    group.add(wind);
    // Windshield mullions
    for (const a of [-0.55, -0.26, 0, 0.26, 0.55]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.96, 0.08), M_FUSE_DARK);
      m.position.set(Math.sin(a) * 1.88, 3.68, -10.85 - Math.cos(a) * 1.88);
      m.rotation.y = -a;
      m.rotation.x = 0.24;
      group.add(m);
    }
    // Lower chin observation windows
    for (const s of [-1, 1]) {
      const cw = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.06), M_GLASS);
      cw.position.set(s * 0.78, 2.72, -12.35);
      cw.rotation.y = s * -0.45;
      cw.rotation.x = 0.22;
      group.add(cw);
    }
    // Pitot probes on nose sides
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.025, 0.7, 6), M_METAL);
      p.rotation.x = Math.PI / 2;
      p.position.set(s * 1.35, 2.55, -13.1);
      group.add(p);
    }
  }

  // =========================================================================
  // 2. HOLLOW MAIN FUSELAGE (z = -7.2 .. +5.5) — OPEN WALKABLE CARGO BAY
  // =========================================================================
  {
    const shell = new THREE.Mesh(
      buildHollowFuselage(-7.2, 5.5, FUSE_RX, FUSE_RY_TOP, FUSE_RY_BOT, FUSE_CY, 0.26, 24),
      M_FUSE,
    );
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);

    // Side paratroop doors, porthole windows, and tactical livery decals
    const liveryMat = new THREE.MeshStandardMaterial({
      map: makeLiveryDecal('FORT PRICE', 'AIRLIFT WING · C-130J'),
      transparent: true,
      roughness: 0.45,
      metalness: 0.2,
    });
    for (const s of [-1, 1]) {
      // Livery decal panel along upper fuselage side
      const dec = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 1.35), liveryMat);
      dec.position.set(s * (FUSE_RX + 0.03), 3.45, -1.6);
      dec.rotation.y = s > 0 ? Math.PI / 2 : -Math.PI / 2;
      group.add(dec);

      // Flush paratroop door outline near rear
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.85, 0.96), M_FUSE_DARK);
      door.position.set(s * (FUSE_RX - 0.02), 2.55, 3.6);
      group.add(door);

      // Circular cabin porthole windows
      for (const wz of [-5.2, -3.2, 1.8, 3.6]) {
        const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.08, 12), M_METAL);
        frame.rotation.z = Math.PI / 2;
        frame.position.set(s * (FUSE_RX + 0.01), 3.18, wz);
        group.add(frame);
        const pane = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.10, 12), M_GLASS);
        pane.rotation.z = Math.PI / 2;
        pane.position.set(s * (FUSE_RX + 0.01), 3.18, wz);
        group.add(pane);
      }
    }

    // Dorsal SATCOM dome & blade antennas on fuselage crown
    const sat = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), M_FUSE_DARK);
    sat.scale.set(0.85, 0.55, 1.9);
    sat.position.set(0, FUSE_CY + FUSE_RY_TOP - 0.05, -3.4);
    group.add(sat);
    for (const az of [-6.0, 2.2]) {
      const ant = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.55, 0.36), M_FUSE_DARK);
      ant.position.set(0, FUSE_CY + FUSE_RY_TOP + 0.22, az);
      group.add(ant);
    }
  }

  // =========================================================================
  // 3. UPSWEPT REAR FUSELAGE & TAILCONE (z = +5.5 .. +14.9) + TALL FIN (11.6m)
  // =========================================================================
  {
    // Upper upswept tailcone above the cargo ramp opening (z = +5.5..+14.9)
    // Open underneath between z=+5.5..+9.9 so the player walks cleanly up the ramp into the bay!
    const tailRings: [number, number, number][][] = [
      fuseRing(9.9,  1.62, 1.48, 0.52, 3.85, 20),
      fuseRing(11.6, 1.25, 1.12, 0.45, 4.18, 20),
      fuseRing(13.4, 0.78, 0.72, 0.36, 4.42, 20),
      fuseRing(14.9, 0.22, 0.22, 0.18, 4.55, 20),
    ];
    const tailCone = new THREE.Mesh(buildLoft(tailRings, true), M_FUSE);
    tailCone.castShadow = true;
    group.add(tailCone);

    // Continuous curved hollow rear fuselage arch bridging z=+5.5 to z=+9.9 around the ramp opening (zero gaps, zero floating slabs)
    const rearArch = new THREE.Mesh(buildRearArch(0.24, 18), M_FUSE);
    rearArch.castShadow = true;
    rearArch.receiveShadow = true;
    group.add(rearArch);

    // Tall Swept Vertical Stabilizer (Fin): reaches y = 11.6 m!
    const finShape = new THREE.Shape();
    finShape.moveTo(0, 0);
    finShape.lineTo(5.8, 0);
    finShape.lineTo(5.1, 7.05);
    finShape.lineTo(2.9, 7.05);
    finShape.lineTo(0.8, 2.2);
    finShape.closePath();
    const finGeo = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 3,
    });
    finGeo.translate(0, 0, -0.21);
    const fin = new THREE.Mesh(finGeo, M_FUSE);
    fin.rotation.y = -Math.PI / 2;
    fin.position.set(0, 4.42, 8.2);
    fin.castShadow = true;
    group.add(fin);

    // Dorsal fillet fairing into fin
    const fillet = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.85, 3.6), M_FUSE_DARK);
    fillet.position.set(0, 5.15, 7.6);
    fillet.rotation.x = 0.28;
    group.add(fillet);

    // Horizontal Stabilizers (16.0 m tailspan)
    const hstabShape = new THREE.Shape();
    hstabShape.moveTo(0, 0);
    hstabShape.lineTo(8.0, 1.35);
    hstabShape.lineTo(8.0, 2.95);
    hstabShape.lineTo(0, 3.6);
    hstabShape.closePath();
    const hstabGeo = new THREE.ExtrudeGeometry(hstabShape, {
      depth: 0.24,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.08,
      bevelSegments: 2,
    });
    hstabGeo.rotateX(Math.PI / 2);
    for (const s of [-1, 1]) {
      const hs = new THREE.Mesh(hstabGeo, M_FUSE);
      hs.scale.x = s;
      hs.position.set(0, 4.75, 10.7);
      hs.castShadow = true;
      group.add(hs);
    }
  }

  // =========================================================================
  // 4. HIGH-MOUNTED TAPERED WING (40.4 m SPAN) + EXTERNAL FUEL TANKS
  // =========================================================================
  {
    const WING_Y = 4.78;
    // Center wing box over fuselage
    const cBox = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.72, 4.9), M_FUSE);
    cBox.position.set(0, WING_Y, -1.6);
    cBox.castShadow = true;
    group.add(cBox);

    // Left & right tapered outer wing panels (each extends from x=±3.0 to ±20.2 -> 40.4m total span!)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, -2.45);
    wingShape.lineTo(17.2, -0.75);
    wingShape.lineTo(17.2, 1.15);
    wingShape.lineTo(0, 2.45);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 3,
    });
    wingGeo.rotateX(Math.PI / 2);

    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(wingGeo, M_FUSE);
      w.scale.x = s;
      w.position.set(s * 3.0, WING_Y + 0.18, -1.6);
      w.rotation.z = s * 0.035; // authentic gentle C-130 dihedral
      w.castShadow = true;
      w.receiveShadow = true;
      group.add(w);

      // Underwing external fuel tank between inboard & outboard engines (x = ±8.0)
      const tank = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 3.8, 8, 14), M_FUSE_DARK);
      tank.rotation.x = Math.PI / 2;
      tank.position.set(s * 8.0, WING_Y - 0.85, -1.8);
      tank.castShadow = true;
      group.add(tank);
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 2.2), M_FUSE_DARK);
      pylon.position.set(s * 8.0, WING_Y - 0.35, -1.8);
      group.add(pylon);

      // Flap track fairings along trailing edge
      for (const fx of [4.4, 7.6, 11.4, 14.8]) {
        const ff = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 1.3, 4, 8), M_FUSE_DARK);
        ff.rotation.x = Math.PI / 2;
        ff.position.set(s * fx, WING_Y - 0.24 + (fx - 3) * 0.035, 0.55 - (fx - 3) * 0.06);
        group.add(ff);
      }
    }
  }

  // =========================================================================
  // 5. FOUR TURBOPROP ENGINES + SPINNING 4-BLADE PROPELLERS
  // =========================================================================
  const props: THREE.Group[] = [];
  {
    const engineXs = [-10.8, -5.4, 5.4, 10.8];
    const nacelleGeo = new THREE.CylinderGeometry(0.56, 0.68, 4.4, 16);
    nacelleGeo.rotateX(Math.PI / 2);
    const intakeGeo = new THREE.BoxGeometry(0.68, 0.42, 1.4);
    const spinnerGeo = new THREE.ConeGeometry(0.42, 0.95, 14);
    spinnerGeo.rotateX(-Math.PI / 2);
    const bladeGeo = new THREE.BoxGeometry(0.24, 2.05, 0.05);
    const tipGeo = new THREE.BoxGeometry(0.245, 0.26, 0.055);

    for (const ex of engineXs) {
      const ey = 4.62 + (Math.abs(ex) - 3) * 0.035;
      const ez = -3.35 + (Math.abs(ex) > 8 ? 0.45 : 0);
      const eg = new THREE.Group();
      eg.position.set(ex, ey, ez);

      const nac = new THREE.Mesh(nacelleGeo, M_FUSE_DARK);
      nac.castShadow = true;
      eg.add(nac);

      const chin = new THREE.Mesh(intakeGeo, M_GUNMETAL);
      chin.position.set(0, -0.58, -1.25);
      eg.add(chin);

      const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 0.9, 10), M_GUNMETAL);
      exh.rotation.x = Math.PI / 2;
      exh.position.set(0, 0.05, 2.4);
      eg.add(exh);

      // 4-blade scimitar propeller hub
      const hub = new THREE.Group();
      hub.name = 'prop_' + props.length;
      hub.position.set(0, 0, -2.55);
      const sp = new THREE.Mesh(spinnerGeo, M_METAL);
      sp.position.z = -0.35;
      hub.add(sp);
      for (let b = 0; b < 4; b++) {
        const bg = new THREE.Group();
        bg.rotation.z = (b * Math.PI) / 2;
        const bl = new THREE.Mesh(bladeGeo, M_GUNMETAL);
        bl.position.y = 1.1;
        bl.rotation.y = 0.24;
        bg.add(bl);
        const tp = new THREE.Mesh(tipGeo, M_YELLOW);
        tp.position.y = 2.02;
        tp.rotation.y = 0.24;
        bg.add(tp);
        hub.add(bg);
      }
      eg.add(hub);
      props.push(hub);
      group.add(eg);
    }
  }

  // =========================================================================
  // 6. SIDE FUSELAGE LANDING GEAR PODS (SPONSONS) + TANDEM MAIN & NOSE GEAR
  // =========================================================================
  {
    const tireGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.44, 18);
    tireGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.48, 12);
    hubGeo.rotateZ(Math.PI / 2);

    const addWheel = (x: number, y: number, z: number, scale = 1) => {
      const t = new THREE.Mesh(tireGeo, M_RUBBER);
      t.scale.setScalar(scale);
      t.position.set(x, y, z);
      t.castShadow = true;
      group.add(t);
      const h = new THREE.Mesh(hubGeo, M_METAL);
      h.scale.setScalar(scale);
      h.position.set(x, y, z);
      group.add(h);
    };

    for (const s of [-1, 1]) {
      // Sculpted side landing gear fairing pod (sponson)
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.76, 6.2, 8, 14), M_FUSE);
      pod.rotation.x = Math.PI / 2;
      pod.scale.set(0.72, 1.0, 1.05);
      pod.position.set(s * 2.25, 1.72, -0.8);
      pod.castShadow = true;
      group.add(pod);

      // Tandem main gear wheels (2 per side, flush on tarmac y = 0!)
      for (const wz of [-1.75, 0.15]) {
        addWheel(s * 2.28, 0.62, wz, 1.0);
        const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.25, 8), M_METAL);
        strut.position.set(s * 2.28, 1.25, wz);
        group.add(strut);
      }
    }

    // Dual Nose Landing Gear (z = -11.4, flush on tarmac y = 0!)
    for (const s of [-1, 1]) addWheel(s * 0.34, 0.44, -11.4, 0.71);
    const noseStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.45, 10), M_METAL);
    noseStrut.position.set(0, 1.15, -11.4);
    group.add(noseStrut);
    const noseAxle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.85, 8), M_METAL);
    noseAxle.rotation.z = Math.PI / 2;
    noseAxle.position.set(0, 0.44, -11.4);
    group.add(noseAxle);
  }

  // =========================================================================
  // 7. HOLLOW, LIT, WALKABLE CARGO BAY INTERIOR (z = -7.1 .. +5.5, y = FLOOR_Y)
  // =========================================================================
  {
    // Solid cargo floor deck
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.22, 12.7), M_BAY_FLOOR);
    floor.position.set(0, FLOOR_Y - 0.11, -0.85);
    floor.receiveShadow = true;
    group.add(floor);

    // Dual metallic roller-conveyor tracks + tie-down rings along cargo floor
    for (const rx of [-0.95, 0.95]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 12.1), M_METAL);
      track.position.set(rx, FLOOR_Y + 0.02, -0.85);
      group.add(track);
    }
    for (let rz = -6.2; rz <= 4.8; rz += 1.8) {
      for (const tx of [-1.35, 0, 1.35]) {
        const ring = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.16), M_YELLOW);
        ring.position.set(tx, FLOOR_Y + 0.015, rz);
        group.add(ring);
      }
    }

    // Structural fuselage ring ribs along walls & ceiling (every 1.6m)
    const ribGeo = new THREE.TorusGeometry(1.84, 0.075, 6, 20, Math.PI * 1.35);
    for (let rz = -6.4; rz <= 4.8; rz += 1.6) {
      const rib = new THREE.Mesh(ribGeo, M_BAY_WALL);
      rib.position.set(0, 3.05, rz);
      rib.rotation.z = -Math.PI * 0.175;
      group.add(rib);
    }

    // Fold-down red-canvas paratroop troop seats & webbing along both side walls
    for (const s of [-1, 1]) {
      const bench = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 10.4), M_SEAT_RED);
      bench.position.set(s * 1.48, FLOOR_Y + 0.48, -0.9);
      group.add(bench);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 10.4), M_SEAT_RED);
      back.position.set(s * 1.72, FLOOR_Y + 0.92, -0.9);
      group.add(back);
      for (let pz = -5.6; pz <= 4.0; pz += 1.6) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.48, 6), M_METAL);
        leg.position.set(s * 1.34, FLOOR_Y + 0.24, pz);
        group.add(leg);
      }
    }

    // Forward cockpit bulkhead at z = -7.15 (sized strictly inside inner fuselage cross-section)
    const bulk = new THREE.Mesh(new THREE.BoxGeometry(3.26, 2.85, 0.24), M_BAY_WALL);
    bulk.position.set(0, FLOOR_Y + 1.425, -7.15);
    group.add(bulk);
    const cDoor = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.05, 0.08), M_FUSE_DARK);
    cDoor.position.set(0, FLOOR_Y + 1.04, -7.0);
    group.add(cDoor);
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.35, 0.35), M_GUNMETAL);
    consoleBox.position.set(-1.15, FLOOR_Y + 1.05, -6.85);
    group.add(consoleBox);
    const consoleScr = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.42, 0.04), M_CONSOLE);
    consoleScr.position.set(-1.15, FLOOR_Y + 1.32, -6.66);
    group.add(consoleScr);

    // Overhead cargo bay LED light strips
    for (const lz of [-4.2, -0.8, 2.6]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 2.2), M_BAY_LED);
      led.position.set(0, 4.65, lz);
      group.add(led);
    }
  }

  // Interior warm light (enabled when ramp is open or player is near/inside)
  const bayLight = new THREE.PointLight(0xffe6b8, 2.2, 16, 1.4);
  bayLight.position.set(0, 4.1, -0.5);
  group.add(bayLight);

  // =========================================================================
  // 8. WORKING ANIMATED REAR CARGO RAMP + UPPER CARGO DOOR
  // =========================================================================
  const RAMP_LEN = 4.45;
  const RAMP_HINGE_Z = 5.5;
  const RAMP_CLOSED_ANGLE = -0.40; // tilted up flush with upswept rear fuselage sills
  const RAMP_OPEN_ANGLE = 0.295;   // lowered smoothly to touch tarmac (1.28 - 4.45*sin(0.295) ≈ 0.01m!)

  const rampPivot = new THREE.Group();
  rampPivot.position.set(0, FLOOR_Y, RAMP_HINGE_Z);
  rampPivot.rotation.x = RAMP_CLOSED_ANGLE;
  group.add(rampPivot);
  {
    const rampSlab = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.20, RAMP_LEN), M_BAY_FLOOR);
    rampSlab.position.set(0, -0.10, RAMP_LEN / 2);
    rampSlab.castShadow = true;
    rampSlab.receiveShadow = true;
    rampPivot.add(rampSlab);

    // Outer skin under the ramp so it matches fuselage grey when closed
    const rampSkin = new THREE.Mesh(new THREE.BoxGeometry(3.32, 0.08, RAMP_LEN), M_FUSE);
    rampSkin.position.set(0, -0.22, RAMP_LEN / 2);
    rampPivot.add(rampSkin);

    // Side rails & hydraulic actuator rods
    for (const s of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.28, RAMP_LEN), M_FUSE_DARK);
      rail.position.set(s * 1.58, 0.08, RAMP_LEN / 2);
      rampPivot.add(rail);
    }
    // Non-slip tread ribs across the ramp
    for (let rz = 0.45; rz < RAMP_LEN - 0.35; rz += 0.55) {
      const tread = new THREE.Mesh(new THREE.BoxGeometry(2.85, 0.03, 0.10), M_METAL);
      tread.position.set(0, 0.015, rz);
      rampPivot.add(tread);
    }
    // Yellow/black hazard stripe at the ramp lip
    const hazMat = new THREE.MeshStandardMaterial({ map: makeHazardTex(), roughness: 0.6 });
    const lip = new THREE.Mesh(new THREE.BoxGeometry(3.24, 0.04, 0.32), hazMat);
    lip.position.set(0, 0.02, RAMP_LEN - 0.16);
    rampPivot.add(lip);
  }

  // Upper rear cargo door (seals upper tail opening when closed; swings upward into tailcone when ramp opens)
  const upperDoorPivot = new THREE.Group();
  upperDoorPivot.position.set(0, 4.45, 9.85);
  upperDoorPivot.rotation.x = 0.36; // closed: angled down to meet the closed ramp lip cleanly
  group.add(upperDoorPivot);
  {
    const uDoor = new THREE.Mesh(new THREE.BoxGeometry(3.16, 0.18, 2.1), M_FUSE);
    uDoor.position.set(0, -0.78, -0.82);
    uDoor.rotation.x = 0.42;
    upperDoorPivot.add(uDoor);
  }

  // =========================================================================
  // 9. WALKABLE DECKS + COLLIDERS (CARGO FLOOR, RAMP, FUSELAGE WALLS)
  // =========================================================================
  let rampTargetOpen = false;
  let rampProgress = 0; // 0 = closed, 1 = open
  let parkedVisible = true;

  // Cargo bay floor walkable deck
  const bayDeck: Deck = {
    minX: cx - 1.68,
    maxX: cx + 1.68,
    minZ: cz - 7.05,
    maxZ: cz + RAMP_HINGE_Z + 0.1,
    top: tarmacY + FLOOR_Y - LIFT,
    topAt: () => (parkedVisible ? tarmacY + FLOOR_Y - LIFT : tarmacY - LIFT),
  };
  decks.push(bayDeck);

  // Dynamic sloped rear cargo ramp deck (walkable when ramp is lowered)
  decks.push({
    minX: cx - 1.68,
    maxX: cx + 1.68,
    minZ: cz + RAMP_HINGE_Z,
    maxZ: cz + RAMP_HINGE_Z + RAMP_LEN + 0.5,
    top: tarmacY + FLOOR_Y - LIFT,
    topAt: (_x, z) => {
      if (!parkedVisible || rampProgress < 0.55) return tarmacY - LIFT;
      const u = THREE.MathUtils.clamp((z - (cz + RAMP_HINGE_Z)) / (RAMP_LEN - 0.1), 0, 1);
      return tarmacY + FLOOR_Y * (1 - u) + 0.02 * u - LIFT;
    },
  });

  // Fuselage side wall colliders (prevent walking through walls from inside or outside)
  colliders.push(
    { kind: 'box', minX: cx - 2.65, maxX: cx - 1.65, minZ: cz - 7.3, maxZ: cz + 5.7, minY: tarmacY, maxY: tarmacY + 5.5, id: 'c130-wall-w' },
    { kind: 'box', minX: cx + 1.65, maxX: cx + 2.65, minZ: cz - 7.3, maxZ: cz + 5.7, minY: tarmacY, maxY: tarmacY + 5.5, id: 'c130-wall-e' },
    // Forward nose & cockpit bulkhead solid collider
    { kind: 'box', minX: cx - 2.35, maxX: cx + 2.35, minZ: cz - 15.0, maxZ: cz - 7.0, minY: tarmacY, maxY: tarmacY + 5.5, id: 'c130-nose' },
  );

  // Dynamic rear ramp gate collider (active when ramp is closed, opens when lowered)
  const rampGateCol: Collider = {
    kind: 'box',
    minX: cx - 1.75,
    maxX: cx + 1.75,
    minZ: cz + RAMP_HINGE_Z - 0.2,
    maxZ: cz + RAMP_HINGE_Z + 0.7,
    minY: tarmacY,
    maxY: tarmacY + 4.8,
    id: 'c130-ramp-gate',
  };
  colliders.push(rampGateCol);

  const isNearRamp = (px: number, pz: number) => {
    if (!parkedVisible) return false;
    const dx = px - cx;
    const dz = pz - (cz + 8.5);
    // Near the rear ramp/tail (within ~12m) OR anywhere inside the cargo bay
    const insideBay = Math.abs(dx) < 2.2 && pz >= cz - 7.2 && pz <= cz + 11.8;
    return insideBay || Math.hypot(dx, dz) < 12.5;
  };

  const isNearCockpit = (px: number, pz: number) => {
    if (!parkedVisible) return false;
    const dx = px - cx;
    // Inside forward cargo bay near cockpit bulkhead OR outside beside forward crew door
    const inForwardBay = Math.abs(dx) < 2.1 && pz >= cz - 7.3 && pz <= cz - 1.2;
    const atCrewDoor = Math.abs(dx) < 4.8 && pz >= cz - 12.0 && pz <= cz - 5.2;
    return inForwardBay || atCrewDoor;
  };

  const applyRampPose = (p: number) => {
    const ease = p * p * (3 - 2 * p);
    rampPivot.rotation.x = RAMP_CLOSED_ANGLE + (RAMP_OPEN_ANGLE - RAMP_CLOSED_ANGLE) * ease;
    upperDoorPivot.rotation.x = 0.36 - 1.35 * ease;
    if (!parkedVisible || p > 0.55) {
      rampGateCol.minY = 1e9;
      rampGateCol.maxY = -1e9;
    } else {
      rampGateCol.minY = tarmacY;
      rampGateCol.maxY = tarmacY + 4.8;
    }
  };

  const toggleRamp = () => {
    if (!parkedVisible) return false;
    rampTargetOpen = !rampTargetOpen;
    return rampTargetOpen;
  };

  const closeRampImmediate = () => {
    rampTargetOpen = false;
    rampProgress = 0;
    applyRampPose(0);
  };

  const setParkedVisible = (visible: boolean) => {
    parkedVisible = visible;
    group.visible = visible;
    for (const c of colliders) {
      if (visible) {
        c.minY = tarmacY;
        c.maxY = c.id === 'c130-ramp-gate' ? tarmacY + 4.8 : tarmacY + 5.5;
      } else {
        c.minY = 1e9;
        c.maxY = -1e9;
      }
    }
    if (visible) applyRampPose(rampProgress);
  };

  const tick = (dt: number, px: number, pz: number) => {
    if (!parkedVisible) return;
    const target = rampTargetOpen ? 1 : 0;
    if (rampProgress !== target) {
      const step = dt * 0.65; // ~1.5s smooth hydraulic animation
      rampProgress = rampProgress < target ? Math.min(target, rampProgress + step) : Math.max(target, rampProgress - step);
      applyRampPose(rampProgress);
    }
    // Gentle ground-idle propeller rotation
    const spin = dt * 4.2;
    for (let i = 0; i < props.length; i++) props[i].rotation.z += spin * (i % 2 === 0 ? 1 : -1);
    // Keep interior light active when ramp is open or player is close
    bayLight.visible = rampProgress > 0.05 || isNearRamp(px, pz);
  };

  return {
    group,
    colliders,
    decks,
    signs,
    pose: { x: cx, y: tarmacY, z: cz, heading: 0 },
    isNearRamp,
    isNearCockpit,
    isRampOpen: () => rampTargetOpen,
    toggleRamp,
    closeRampImmediate,
    setParkedVisible,
    tick,
  };
}

/** Build a flyable HD C-130J Super Hercules oriented facing +Z (matching militaryVehicles.ts convention; scene.ts rotates holder by Math.PI). */
export function createC130FlightMesh(): THREE.Group {
  const built = buildC130(0, 0, 0);
  built.closeRampImmediate();
  const root = new THREE.Group();
  root.name = 'hd_fleet_c130-hercules';
  built.group.position.set(0, 0, 0);
  built.group.rotation.y = Math.PI;
  root.add(built.group);
  return root;
}
