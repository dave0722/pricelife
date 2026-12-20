/**
 * 5 Distinct Watercraft & Real Buoyancy / Hull Water Physics (Phase B / AYE-135).
 * NEVER uses car physics: models buoyancy heave, wave rocking, bow rise under throttle,
 * carving roll, quadratic water drag, coasting momentum, rudder turn authority, and
 * shoreline/dock draft collision response.
 */
import * as THREE from 'three';
import type { CarState, DriveInput } from './physics';
import { sampleWaterAt, waveHeightAt, dockDeckAt, type BoatTypeId } from './waterSystem';
import { WATER_Y } from './geo/region';
import { terrainY } from './geo/world';

export interface BoatSpec {
  id: BoatTypeId;
  name: string;
  tier: number;
  length: number;
  beam: number;
  /** Minimum navigable water depth (m) before bow grounds/slides */
  draft: number;
  topSpeed: number;
  reverseSpeed: number;
  thrust: number;
  waterDrag: number;
  turnRate: number;
  /** Carving roll multiplier into turns (rad) */
  bankFactor: number;
  /** Bow rise angle on throttle acceleration (rad) */
  bowRise: number;
  /** Wave pitch/roll responsiveness */
  waveScale: number;
  /** Seated rider local offset */
  seat: { x: number; y: number; z: number; pose: 'sit' | 'cycle' };
  /** Hull base color */
  hullColor: number;
  accentColor: number;
  emergency?: 'police';
  desc: string;
}

export const BOAT_SPECS: Record<BoatTypeId, BoatSpec> = {
  'jet-ski': {
    id: 'jet-ski',
    name: 'Jet Ski',
    tier: 2,
    length: 3.1,
    beam: 1.25,
    draft: 0.42,
    topSpeed: 36,
    reverseSpeed: 9,
    thrust: 26,
    waterDrag: 0.019,
    turnRate: 2.35,
    bankFactor: 0.42,
    bowRise: 0.14,
    waveScale: 1.25,
    seat: { x: 0, y: 0.58, z: 0.25, pose: 'cycle' },
    hullColor: 0x06b6d4,
    accentColor: 0x0f172a,
    desc: 'Hyper-agile personal watercraft. Carves tight wakes with heavy spray.',
  },
  'fishing-boat': {
    id: 'fishing-boat',
    name: 'Harbor Fishing Boat',
    tier: 3,
    length: 6.4,
    beam: 2.45,
    draft: 0.78,
    topSpeed: 24,
    reverseSpeed: 9,
    thrust: 13,
    waterDrag: 0.023,
    turnRate: 1.15,
    bankFactor: 0.14,
    bowRise: 0.07,
    waveScale: 0.85,
    seat: { x: 0, y: 0.95, z: 0.3, pose: 'sit' },
    hullColor: 0xe2e8f0,
    accentColor: 0x1e3a5f,
    desc: 'Steady deep-V coastal trawler with cabin wheelhouse and rod rack.',
  },
  'speedboat': {
    id: 'speedboat',
    name: 'Offshore Speedboat',
    tier: 5,
    length: 7.4,
    beam: 2.35,
    draft: 0.72,
    topSpeed: 40,
    reverseSpeed: 9,
    thrust: 25,
    waterDrag: 0.0125,
    turnRate: 1.55,
    bankFactor: 0.28,
    bowRise: 0.12,
    waveScale: 1.0,
    seat: { x: -0.42, y: 0.78, z: 0.65, pose: 'sit' },
    hullColor: 0xf8fafc,
    accentColor: 0xe11d48,
    desc: 'Stepped-hull twin-outboard runabout. Explosive bow rise and clean V-wake.',
  },
  'police-boat': {
    id: 'police-boat',
    name: 'Marine Patrol Police Boat',
    tier: 0,
    length: 8.2,
    beam: 2.75,
    draft: 0.82,
    topSpeed: 38,
    reverseSpeed: 9,
    thrust: 24,
    waterDrag: 0.013,
    turnRate: 1.48,
    bankFactor: 0.22,
    bowRise: 0.10,
    waveScale: 0.9,
    seat: { x: -0.4, y: 1.05, z: 0.35, pose: 'sit' },
    hullColor: 0x0f2544,
    accentColor: 0xf8fafc,
    emergency: 'police',
    desc: 'High-speed harbor pursuit cruiser with flashing red/blue lightbar and siren.',
  },
  'luxury-yacht': {
    id: 'luxury-yacht',
    name: 'Billionaire Superyacht',
    tier: 10,
    length: 15.5,
    beam: 4.5,
    draft: 1.15,
    topSpeed: 28,
    reverseSpeed: 9,
    thrust: 13,
    waterDrag: 0.014,
    turnRate: 0.68,
    bankFactor: 0.09,
    bowRise: 0.05,
    waveScale: 0.52,
    seat: { x: 0, y: 2.35, z: 0.4, pose: 'sit' },
    hullColor: 0xffffff,
    accentColor: 0xc2985b,
    desc: 'Tri-deck teak superyacht. Heavy momentum, wide graceful turning radius.',
  },
};

export const BOAT_IDS: BoatTypeId[] = ['jet-ski', 'fishing-boat', 'speedboat', 'police-boat', 'luxury-yacht'];
export const isBoatId = (id: string): id is BoatTypeId => id in BOAT_SPECS;

/**
 * Step real watercraft physics at fixed dt (120Hz).
 * Forward vector in PriceLife world convention: (-sin(heading), -cos(heading)).
 */
export function stepBoat(
  s: CarState,
  spec: BoatSpec,
  inp: DriveInput,
  dt: number,
  t: number,
): { groundedShore: boolean } {
  const boostMul = inp.boosting ? 1.28 : 1.0;
  const maxFwd = spec.topSpeed * boostMul;

  // 1. Forward / reverse thrust & quadratic hydrodynamic drag
  let thrust = 0;
  if (inp.throttle > 0.02) {
    thrust = inp.throttle * spec.thrust * boostMul;
  } else if (inp.throttle < -0.02) {
    thrust = inp.throttle * spec.thrust * 0.58;
  }
  if (inp.brake) {
    // Active reverse water-jet / prop braking
    thrust += -Math.sign(s.speed) * Math.min(Math.abs(s.speed) * 4.5, spec.thrust * 1.1);
  }

  // Quadratic + linear water resistance (realistic coasting momentum)
  const drag = spec.waterDrag * s.speed * Math.abs(s.speed) + 0.24 * s.speed;
  const prevSpeed = s.speed;
  s.speed += (thrust - drag) * dt;
  if (s.speed > maxFwd) s.speed = maxFwd;
  if (s.speed < -spec.reverseSpeed) s.speed = -spec.reverseSpeed;
  if (Math.abs(s.speed) < 0.05 && Math.abs(inp.throttle) < 0.02) s.speed = 0;
  s.accel = (s.speed - prevSpeed) / Math.max(dt, 1e-4);

  // 2. Speed-dependent rudder steering + gentle low-speed dock thruster
  const spAbs = Math.abs(s.speed);
  const rudderAuth = Math.min(1, spAbs / (spec.topSpeed * 0.28));
  const dirSign = s.speed >= -0.2 ? 1 : -1;
  const targetSteer = inp.steer;
  s.steer += (targetSteer - s.steer) * Math.min(1, dt * 6.5);
  const yawRate = s.steer * spec.turnRate * (0.28 + 0.72 * rudderAuth) * dirSign;
  s.yawRate = yawRate;
  s.heading += yawRate * dt;

  // Subtle lateral drift / carve slip in water (boats slide slightly in hard turns)
  const wantLat = -yawRate * s.speed * 0.14;
  s.vLat += (wantLat - s.vLat) * Math.min(1, dt * 3.8);

  // 3. Advance horizontal position with shoreline & dock collision (t1197u / t1199u)
  const fx = -Math.sin(s.heading);
  const fz = -Math.cos(s.heading);
  const rx = Math.cos(s.heading);
  const rz = -Math.sin(s.heading);

  const nx = s.x + (fx * s.speed + rx * s.vLat) * dt;
  const nz = s.z + (fz * s.speed + rz * s.vLat) * dt;

  // Navigable wherever the water is at least 0.25 m deep and the bed is below WATER_Y - 0.30 (never onto beach / grass / street).
  const MIN_NAV_DEPTH = 0.25;
  const hullDepth = (cx: number, cz: number, h: number) => {
    const ffx = -Math.sin(h), ffz = -Math.cos(h), rrx = Math.cos(h), rrz = -Math.sin(h);
    const hl = spec.length * 0.44, hw = spec.beam * 0.5;
    let d = Infinity;
    const pts: [number, number][] = [[0, 0], [hl, 0], [-hl, 0], [hl * 0.45, hw], [hl * 0.45, -hw], [-hl * 0.5, hw], [-hl * 0.5, -hw]];
    for (const [f, r] of pts) {
      const x = cx + ffx * f + rrx * r, z = cz + ffz * f + rrz * r;
      const dd = WATER_Y - terrainY(x, z);
      if (dd < d) d = dd;
    }
    return d;
  };
  const dockHit = (cx: number, cz: number, h: number) => {
    const ffx = -Math.sin(h), ffz = -Math.cos(h), rrx = Math.cos(h), rrz = -Math.sin(h);
    const hl = spec.length * 0.42, hw = spec.beam * 0.45;
    return !!(dockDeckAt(cx, cz) || dockDeckAt(cx + ffx * hl, cz + ffz * hl) || dockDeckAt(cx - ffx * hl, cz - ffz * hl) || dockDeckAt(cx + rrx * hw, cz + rrz * hw) || dockDeckAt(cx - rrx * hw, cz - rrz * hw));
  };
  const ok = (cx: number, cz: number, h: number) => hullDepth(cx, cz, h) >= MIN_NAV_DEPTH && terrainY(cx, cz) < WATER_Y - 0.25 && !dockHit(cx, cz, h);
  const curDepth = hullDepth(s.x, s.z, s.heading);
  const curOk = ok(s.x, s.z, s.heading);
  let groundedShore = false;
  if (ok(nx, nz, s.heading)) {
    s.x = nx;
    s.z = nz;
  } else {
    groundedShore = true;
    const newDepth = hullDepth(nx, nz, s.heading);
    if (!curOk && newDepth > curDepth + 1e-4 && !dockHit(nx, nz, s.heading)) {
      // Already in shallows / aground: any move toward deeper water is always allowed
      s.x = nx;
      s.z = nz;
    } else {
      // Slide tangentially along the shore: keep the component parallel to the shoreline (terrain gradient)
      const gx = terrainY(s.x + 1.5, s.z) - terrainY(s.x - 1.5, s.z);
      const gz = terrainY(s.x, s.z + 1.5) - terrainY(s.x, s.z - 1.5);
      const gl = Math.hypot(gx, gz);
      let mx = nx - s.x, mz = nz - s.z;
      if (gl > 1e-4) { const gxN = gx / gl, gzN = gz / gl; const into = mx * gxN + mz * gzN; if (into > 0) { mx -= gxN * into; mz -= gzN * into; } }
      const sx = s.x + mx * 0.92, sz = s.z + mz * 0.92;
      if ((Math.abs(mx) > 1e-6 || Math.abs(mz) > 1e-6) && (ok(sx, sz, s.heading) || (!curOk && hullDepth(sx, sz, s.heading) > curDepth + 1e-4))) {
        s.x = sx;
        s.z = sz;
        s.speed *= 0.985;
      } else {
        const okX = ok(nx, s.z, s.heading) || (!curOk && hullDepth(nx, s.z, s.heading) > curDepth + 1e-4);
        const okZ = ok(s.x, nz, s.heading) || (!curOk && hullDepth(s.x, nz, s.heading) > curDepth + 1e-4);
        if (okX) s.x = nx;
        else if (okZ) s.z = nz;
        // else stay put this step (never pushed onto land)
        s.speed *= 0.9;
      }
      s.vLat *= 0.5;
    }
    if (!curOk && terrainY(s.x, s.z) >= WATER_Y - 0.3) {
      // Beached (e.g. spawned on land): gentle push back toward deeper water
      const gx = terrainY(s.x + 1.5, s.z) - terrainY(s.x - 1.5, s.z);
      const gz = terrainY(s.x, s.z + 1.5) - terrainY(s.x, s.z - 1.5);
      const gl = Math.hypot(gx, gz);
      if (gl > 1e-4) { s.x -= (gx / gl) * 0.06; s.z -= (gz / gl) * 0.06; }
    }
  }

  // 4. Buoyancy heave at WATER_Y + waveHeightAt(x, z, t)
  const targetY = WATER_Y + waveHeightAt(s.x, s.z, t) - 0.04;
  const springF = (targetY - s.y) * 28 - s.vy * 7.5;
  s.vy += springF * dt;
  s.y += s.vy * dt;

  // 5. Dynamic hull pitch (bow rise + wave pitch) & roll (carving bank + wave roll)
  const wavePitch = Math.cos(s.x * 0.09 + t * 1.7) * 0.032 * spec.waveScale;
  const waveRoll = Math.sin(s.z * 0.08 - t * 1.45) * 0.042 * spec.waveScale;
  const speedFrac = Math.min(1, Math.max(0, s.speed / spec.topSpeed));
  const accelLift = Math.max(0, Math.min(1, inp.throttle)) * spec.bowRise * (0.4 + 0.6 * speedFrac);
  const wantPitch = accelLift + wavePitch;
  const wantRoll = -s.steer * spec.bankFactor * speedFrac + waveRoll;

  s.pitch = (s.pitch ?? 0) + (wantPitch - (s.pitch ?? 0)) * Math.min(1, dt * 6);
  s.roll = (s.roll ?? 0) + (wantRoll - (s.roll ?? 0)) * Math.min(1, dt * 6.5);

  return { groundedShore };
}

// ---------------------------------------------------------------- HD PBR Procedural Watercraft Meshes
export interface BoatVisualRig {
  root: THREE.Group;
  updateLights?: (t: number, sirenOn: boolean) => void;
}

/**
 * Builds a detailed, distinct PBR 3D watercraft oriented with bow at -Z (PriceLife forward convention).
 * Hull meshes are tagged with userData._paintable = true so instant vehicle customization paints boats too!
 */
export function createBoatMesh(id: BoatTypeId): BoatVisualRig {
  const spec = BOAT_SPECS[id];
  const root = new THREE.Group();
  root.name = `boat-${id}`;

  const hullMat = new THREE.MeshStandardMaterial({ color: spec.hullColor, roughness: 0.24, metalness: 0.22 });
  const accentMat = new THREE.MeshStandardMaterial({ color: spec.accentColor, roughness: 0.32, metalness: 0.35 });
  const teakMat = new THREE.MeshStandardMaterial({ color: 0xa67c52, roughness: 0.68, metalness: 0.05 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.2 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x0b2239, roughness: 0.08, metalness: 0.85, transparent: true, opacity: 0.78 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.16, metalness: 0.92 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.55, metalness: 0.05 });
  const portLightMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  const stbdLightMat = new THREE.MeshBasicMaterial({ color: 0x34c759 });

  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, paintable = false) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    if (paintable) m.userData._paintable = true;
    root.add(m);
    return m;
  };

  let updateLights: ((t: number, sirenOn: boolean) => void) | undefined;

  // ---- HD sculpted hulls (t1198u): lofted curved V-hulls, no boxes / flat wedges ----
  const phys = (color: number, o: Partial<THREE.MeshPhysicalMaterialParameters> = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.26, metalness: 0.18, clearcoat: 0.9, clearcoatRoughness: 0.08, ...o });
  const hullPBR = phys(spec.hullColor);
  const accentPBR = phys(spec.accentColor, { roughness: 0.3, metalness: 0.35 });
  const glassPBR = phys(0x0a1e33, { roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, opacity: 0.72 });
  const seatPBR = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.62 });
  const rubber = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.85 });

  /** Loft a hull along Z (bow at -Z). Stations: [z, halfBeam, keelY, sheerY, bowPinch] */
  const loftHull = (st: [number, number, number, number][], mat: THREE.Material, vSharp = 0.55, segs = 10) => {
    const pos: number[] = [], idx: number[] = [];
    const ring = segs * 2 + 1; // port sheer -> keel -> starboard sheer
    for (const [z, hb, ky, sy] of st) {
      for (let k = 0; k < ring; k++) {
        const u = (k / (ring - 1)) * 2 - 1; // -1..1
        const au = Math.abs(u);
        const x = Math.sign(u) * hb * Math.pow(au, 0.8);
        const y = ky + (sy - ky) * Math.pow(au, 1 / Math.max(0.2, vSharp));
        pos.push(x, y, z);
      }
    }
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < ring - 1; k++) {
      const a = i * ring + k, b = a + 1, c = a + ring, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    // transom cap
    const last = (st.length - 1) * ring; const tc = pos.length / 3;
    const ls = st[st.length - 1]; pos.push(0, (ls[2] + ls[3]) * 0.5, ls[0]);
    for (let k = 0; k < ring - 1; k++) idx.push(tc, last + k, last + k + 1);
    // bow cap
    const bc = pos.length / 3; const fs = st[0]; pos.push(0, (fs[2] + fs[3]) * 0.55, fs[0] - 0.05);
    for (let k = 0; k < ring - 1; k++) idx.push(bc, k + 1, k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = true; m.receiveShadow = true; m.userData._paintable = true;
    (mat as THREE.Material).side = THREE.DoubleSide;
    root.add(m); return m;
  };
  /** deck slab following hull outline (flat top) */
  const deckSlab = (st: [number, number][], y: number, mat: THREE.Material, inset = 0.92) => {
    const sh = new THREE.Shape();
    st.forEach(([z, hb], i) => { const x = hb * inset; if (i === 0) sh.moveTo(x, -z); else sh.lineTo(x, -z); });
    for (let i = st.length - 1; i >= 0; i--) sh.lineTo(-st[i][1] * inset, -st[i][0]);
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh, 6); g.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true; root.add(m); return m;
  };
  const rail = (pts: [number, number, number][], r = 0.025) => {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(8, pts.length * 6), r, 6, false), chromeMat); root.add(m);
    for (const p of pts) { const post = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.9, r * 0.9, 0.55, 6), chromeMat); post.position.set(p[0], p[1] - 0.27, p[2]); root.add(post); }
  };
  const windshield = (w: number, h: number, y: number, z: number, sweep = 0.45) => {
    const g = new THREE.CylinderGeometry(w * 0.62, w * 0.66, h, 18, 1, true, Math.PI * 0.5 - 0.9, 1.8);
    const m = new THREE.Mesh(g, glassPBR); m.position.set(0, y, z + w * 0.3); m.rotation.x = -sweep * 0.35; root.add(m);
    return m;
  };
  const outboard = (x: number, z: number, s = 1) => {
    const cowl = new THREE.Mesh(new THREE.CapsuleGeometry(0.2 * s, 0.42 * s, 4, 12), darkMat); cowl.rotation.x = Math.PI / 2; cowl.scale.set(1, 1, 0.8); cowl.position.set(x, 0.62 * s, z + 0.1); root.add(cowl);
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.2 * s, 0.025 * s, 6, 16), accentPBR); stripe.rotation.x = Math.PI / 2; stripe.position.set(x, 0.66 * s, z + 0.1); root.add(stripe);
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07 * s, 0.09 * s, 0.7 * s, 8), darkMat); leg.position.set(x, 0.12, z + 0.12); root.add(leg);
    const skeg = new THREE.Mesh(new THREE.ConeGeometry(0.1 * s, 0.5 * s, 8), darkMat); skeg.rotation.x = Math.PI / 2; skeg.position.set(x, -0.2 * s, z + 0.2); root.add(skeg);
    const prop = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.04, 10), chromeMat); prop.rotation.x = Math.PI / 2; prop.position.set(x, -0.18 * s, z + 0.42); root.add(prop);
  };
  const helm = (x: number, y: number, z: number) => {
    const console_ = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.62, 0.42), darkMat); console_.position.set(x, y + 0.31, z); root.add(console_);
    const dash = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 0.06), glassPBR); dash.position.set(x, y + 0.52, z - 0.2); dash.rotation.x = -0.5; root.add(dash);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20), chromeMat); wheel.position.set(x, y + 0.62, z + 0.2); wheel.rotation.x = -0.45; root.add(wheel);
  };
  const cushion = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material = seatPBR) => {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(h / 2, Math.max(0.01, w - h), 4, 10), mat); m.rotation.z = Math.PI / 2; m.scale.set(1, 1, d / h); m.position.set(x, y, z); root.add(m); return m;
  };

  if (id === 'jet-ski') {
    // Sleek contoured personal watercraft: deep-V hull, raised bow, side sponsons, footwells, sculpted seat, handlebars
    const st: [number, number, number, number][] = [[-1.62, 0.03, 0.2, 0.3], [-1.4, 0.26, 0.02, 0.36], [-1.0, 0.46, -0.14, 0.4], [-0.4, 0.56, -0.22, 0.4], [0.4, 0.58, -0.24, 0.38], [1.0, 0.55, -0.22, 0.36], [1.45, 0.5, -0.18, 0.34]];
    loftHull(st, hullPBR, 0.6, 12);
    deckSlab(st.map(([z, hb]) => [z, hb]), 0.37, accentPBR, 0.9);
    for (const sx of [-1, 1]) {
      const sp = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 1.5, 4, 10), accentPBR); sp.rotation.x = Math.PI / 2; sp.position.set(sx * 0.58, 0.02, 0.25); root.add(sp);
      const fw = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 1.5), rubber); fw.position.set(sx * 0.36, 0.38, 0.45); root.add(fw);
      const rub = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sx * 0.3, 0.33, -1.35), new THREE.Vector3(sx * 0.6, 0.3, -0.2), new THREE.Vector3(sx * 0.58, 0.28, 1.4)]), 16, 0.035, 6, false), rubber); root.add(rub);
    }
    const cowl = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 12), accentPBR); cowl.scale.set(1, 0.62, 1.7); cowl.position.set(0, 0.5, -0.72); root.add(cowl);
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), glassPBR); hood.scale.set(1.1, 0.5, 0.9); hood.position.set(0, 0.66, -0.55); root.add(hood);
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.42, 8), darkMat); column.position.set(0, 0.78, -0.42); column.rotation.x = -0.35; root.add(column);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.7, 10), chromeMat); bar.rotation.z = Math.PI / 2; bar.position.set(0, 0.96, -0.34); root.add(bar);
    for (const sx of [-1, 1]) { const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.16, 10), rubber); grip.rotation.z = Math.PI / 2; grip.position.set(sx * 0.34, 0.96, -0.34); root.add(grip); }
    const seat = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.95, 6, 14), seatPBR); seat.rotation.x = Math.PI / 2; seat.scale.set(1.05, 1, 0.75); seat.position.set(0, 0.56, 0.42); root.add(seat);
    const bolster = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.3, 4, 10), accentPBR); bolster.rotation.x = Math.PI / 2 - 0.5; bolster.position.set(0, 0.62, 1.08); root.add(bolster);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.32, 12), darkMat); nozzle.rotation.x = Math.PI / 2; nozzle.position.set(0, -0.02, 1.55); root.add(nozzle);
  } else if (id === 'speedboat' || id === 'police-boat') {
    const police = id === 'police-boat';
    const L = spec.length, B = spec.beam;
    const st: [number, number, number, number][] = [
      [-L * 0.5, 0.04, 0.34, 0.5], [-L * 0.42, B * 0.2, 0.02, 0.62], [-L * 0.3, B * 0.36, -0.28, 0.7], [-L * 0.15, B * 0.46, -0.42, 0.72],
      [0, B * 0.5, -0.48, 0.7], [L * 0.2, B * 0.5, -0.48, 0.66], [L * 0.38, B * 0.48, -0.42, 0.62], [L * 0.46, B * 0.46, -0.36, 0.6]];
    loftHull(st, hullPBR, 0.62, 12);
    // sheer stripe
    const stripeSt = st.map(([z, hb, ky, sy]) => [z, hb * 1.012, sy - 0.2, sy - 0.06] as [number, number, number, number]);
    loftHull(stripeSt, accentPBR, 0.62, 12);
    deckSlab(st.map(([z, hb]) => [z, hb]), 0.6, teakMat, 0.9);
    const bowDeck = new THREE.Mesh(new THREE.SphereGeometry(B * 0.36, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), hullPBR); bowDeck.scale.set(1, 0.28, 2.3); bowDeck.position.set(0, 0.58, -L * 0.33); root.add(bowDeck);
    windshield(B * 0.78, 0.5, 0.86, -L * 0.1, 0.5);
    helm(-B * 0.2, 0.6, L * 0.02);
    cushion(B * 0.34, 0.22, 0.5, -B * 0.2, 0.78, L * 0.13);
    cushion(B * 0.34, 0.22, 0.5, B * 0.2, 0.78, L * 0.13);
    cushion(B * 0.8, 0.24, 0.55, 0, 0.76, L * 0.32);
    cushion(B * 0.42, 0.16, 1.3, 0, 0.7, -L * 0.3);
    outboard(-B * 0.2, L * 0.47, police ? 1.15 : 1.05);
    outboard(B * 0.2, L * 0.47, police ? 1.15 : 1.05);
    rail([[-B * 0.2, 1.0, -L * 0.44], [-B * 0.36, 1.02, -L * 0.3], [-B * 0.42, 1.02, -L * 0.16]]);
    rail([[B * 0.2, 1.0, -L * 0.44], [B * 0.36, 1.02, -L * 0.3], [B * 0.42, 1.02, -L * 0.16]]);
    if (police) {
      // Radar arch + red/blue lightbar
      for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.25, 8), chromeMat); leg.position.set(sx * B * 0.36, 1.25, L * 0.12); leg.rotation.z = sx * 0.12; root.add(leg); }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, B * 0.74, 8), chromeMat); top.rotation.z = Math.PI / 2; top.position.set(0, 1.86, L * 0.12); root.add(top);
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.16, 16), seatPBR); dome.position.set(0, 1.97, L * 0.12); root.add(dome);
      const lbBase = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.22), darkMat); lbBase.position.set(0, 1.9, L * 0.12 - 0.0); root.add(lbBase);
      const redLight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0xff2020, emissive: 0xff1010, emissiveIntensity: 0.4 }));
      redLight.position.set(-0.28, 1.98, L * 0.12); root.add(redLight);
      const blueLight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.12, 0.2), new THREE.MeshStandardMaterial({ color: 0x2060ff, emissive: 0x1040ff, emissiveIntensity: 0.4 }));
      blueLight.position.set(0.28, 1.98, L * 0.12); root.add(blueLight);
      updateLights = (t, sirenOn) => {
        const ph = Math.floor(t * 8) % 4;
        const rOn = sirenOn && (ph === 0 || ph === 1), bOn = sirenOn && (ph === 2 || ph === 3);
        (redLight.material as THREE.MeshStandardMaterial).emissiveIntensity = rOn ? 5 : 0.3;
        (blueLight.material as THREE.MeshStandardMaterial).emissiveIntensity = bOn ? 5 : 0.3;
      };
    }
  } else if (id === 'fishing-boat') {
    const L = spec.length, B = spec.beam;
    const st: [number, number, number, number][] = [
      [-L * 0.5, 0.04, 0.42, 0.62], [-L * 0.4, B * 0.22, 0.04, 0.78], [-L * 0.26, B * 0.4, -0.32, 0.86], [-L * 0.1, B * 0.48, -0.5, 0.86],
      [0.1 * L, B * 0.5, -0.55, 0.82], [L * 0.3, B * 0.49, -0.52, 0.78], [L * 0.46, B * 0.46, -0.46, 0.74]];
    loftHull(st, hullPBR, 0.5, 12);
    loftHull(st.map(([z, hb, ky, sy]) => [z, hb * 1.012, sy - 0.2, sy - 0.06] as [number, number, number, number]), accentPBR, 0.5, 12);
    deckSlab(st.map(([z, hb]) => [z, hb]), 0.72, teakMat, 0.9);
    // Pilothouse cabin with raked front, rounded roof and tinted windows
    const cab = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.36, B * 0.4, 1.25, 4, 1), hullPBR); cab.rotation.y = Math.PI / 4; cab.scale.set(1, 1, 1.25); cab.position.set(0, 1.34, -L * 0.08); cab.userData._paintable = true; root.add(cab);
    const win = new THREE.Mesh(new THREE.CylinderGeometry(B * 0.37, B * 0.39, 0.5, 4, 1), glassPBR); win.rotation.y = Math.PI / 4; win.scale.set(1.01, 1, 1.26); win.position.set(0, 1.52, -L * 0.08); root.add(win);
    const roof = new THREE.Mesh(new THREE.SphereGeometry(B * 0.42, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), accentPBR); roof.scale.set(1, 0.22, 1.35); roof.position.set(0, 1.95, -L * 0.08); root.add(roof);
    helm(0, 0.74, L * 0.04);
    // Aft working deck bench, rod holders & outboard
    cushion(B * 0.7, 0.2, 0.45, 0, 0.86, L * 0.3);
    for (const sx of [-1, 1]) { const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.028, 1.9, 6), chromeMat); rod.position.set(sx * B * 0.32, 1.5, L * 0.38); rod.rotation.x = 0.32; root.add(rod);
      const hold = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.3, 8), darkMat); hold.position.set(sx * B * 0.32, 0.86, L * 0.4); root.add(hold); }
    outboard(0, L * 0.47, 1.0);
    rail([[-B * 0.18, 1.2, -L * 0.45], [-B * 0.38, 1.22, -L * 0.3], [-B * 0.46, 1.2, -L * 0.12]]);
    rail([[B * 0.18, 1.2, -L * 0.45], [B * 0.38, 1.22, -L * 0.3], [B * 0.46, 1.2, -L * 0.12]]);
  } else {
    // Billionaire Superyacht: long flared bow, tri-deck superstructure with curved glass, flybridge, sunpads, stern platform
    const L = spec.length, B = spec.beam;
    const st: [number, number, number, number][] = [
      [-L * 0.5, 0.05, 0.7, 1.05], [-L * 0.44, B * 0.18, 0.2, 1.25], [-L * 0.34, B * 0.34, -0.35, 1.35], [-L * 0.2, B * 0.45, -0.75, 1.32],
      [0, B * 0.5, -0.95, 1.25], [L * 0.2, B * 0.5, -1.0, 1.18], [L * 0.38, B * 0.48, -0.9, 1.12], [L * 0.47, B * 0.45, -0.8, 1.1]];
    loftHull(st, hullPBR, 0.7, 14);
    loftHull(st.map(([z, hb, ky, sy]) => [z, hb * 1.01, sy - 0.28, sy - 0.1] as [number, number, number, number]), accentPBR, 0.7, 14);
    deckSlab(st.map(([z, hb]) => [z, hb]), 1.12, teakMat, 0.92);
    // Main deck salon (rounded superstructure)
    const salon = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.38, L * 0.36, 6, 18), hullPBR); salon.rotation.x = Math.PI / 2; salon.scale.set(1, 1, 0.42); salon.position.set(0, 1.75, L * 0.06); salon.userData._paintable = true; root.add(salon);
    const salonGlass = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.385, L * 0.3, 6, 18), glassPBR); salonGlass.rotation.x = Math.PI / 2; salonGlass.scale.set(1, 1, 0.2); salonGlass.position.set(0, 1.92, L * 0.04); root.add(salonGlass);
    // Upper deck + flybridge with radar arch
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.32, L * 0.24, 6, 18), hullPBR); upper.rotation.x = Math.PI / 2; upper.scale.set(1, 1, 0.36); upper.position.set(0, 2.55, L * 0.08); upper.userData._paintable = true; root.add(upper);
    const upperGlass = new THREE.Mesh(new THREE.CapsuleGeometry(B * 0.325, L * 0.18, 6, 18), glassPBR); upperGlass.rotation.x = Math.PI / 2; upperGlass.scale.set(1, 1, 0.16); upperGlass.position.set(0, 2.62, L * 0.04); root.add(upperGlass);
    const flyDeck = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.1, 24), teakMat); flyDeck.scale.set(B * 0.33, 1, L * 0.17); flyDeck.position.set(0, 3.02, L * 0.08); root.add(flyDeck);
    helm(0, 3.06, -L * 0.02);
    for (const sx of [-1, 1]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 8), chromeMat); leg.position.set(sx * B * 0.26, 3.5, L * 0.12); root.add(leg); }
    const archTop = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, B * 0.54, 8), chromeMat); archTop.rotation.z = Math.PI / 2; archTop.position.set(0, 4.0, L * 0.12); root.add(archTop);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), seatPBR); dome.scale.set(1, 0.6, 1); dome.position.set(0, 4.12, L * 0.12); root.add(dome);
    // Foredeck sunpads & bow rails
    for (const sx of [-0.7, 0.7]) cushion(0.9, 0.18, 2.2, sx, 1.26, -L * 0.27);
    rail([[-B * 0.16, 1.66, -L * 0.46], [-B * 0.34, 1.7, -L * 0.34], [-B * 0.44, 1.7, -L * 0.18], [-B * 0.47, 1.66, 0]]);
    rail([[B * 0.16, 1.66, -L * 0.46], [B * 0.34, 1.7, -L * 0.34], [B * 0.44, 1.7, -L * 0.18], [B * 0.47, 1.66, 0]]);
    // Aft swim platform
    const swim = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.18, 20), teakMat); swim.scale.set(B * 0.42, 1, 0.7); swim.position.set(0, 0.32, L * 0.5); root.add(swim);
  }
  // Maritime navigation lights (Port = red left, Starboard = green right)
  const navX = spec.beam * 0.46;
  const navZ = -spec.length * 0.28;
  add(new THREE.SphereGeometry(0.06, 6, 6), portLightMat, -navX, spec.id === 'luxury-yacht' ? 1.55 : 0.72, navZ);
  add(new THREE.SphereGeometry(0.06, 6, 6), stbdLightMat, navX, spec.id === 'luxury-yacht' ? 1.55 : 0.72, navZ);

  return { root, updateLights };
}
