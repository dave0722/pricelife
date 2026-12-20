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
    topSpeed: 31,
    reverseSpeed: 6,
    thrust: 18.5,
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
    topSpeed: 18,
    reverseSpeed: 5.5,
    thrust: 7.5,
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
    topSpeed: 36,
    reverseSpeed: 7,
    thrust: 16.0,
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
    topSpeed: 34,
    reverseSpeed: 7.5,
    thrust: 15.2,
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
    topSpeed: 22,
    reverseSpeed: 6,
    thrust: 6.8,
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

  // 3. Advance horizontal position with shoreline & dock draft collision
  const fx = -Math.sin(s.heading);
  const fz = -Math.cos(s.heading);
  const rx = Math.cos(s.heading);
  const rz = -Math.sin(s.heading);

  const nx = s.x + (fx * s.speed + rx * s.vLat) * dt;
  const nz = s.z + (fz * s.speed + rz * s.vLat) * dt;

  // Check bow & center water depth + dock overlap
  const bowX = nx + fx * (spec.length * 0.44);
  const bowZ = nz + fz * (spec.length * 0.44);
  const sternX = nx - fx * (spec.length * 0.42);
  const sternZ = nz - fz * (spec.length * 0.42);

  const wCenter = sampleWaterAt(nx, nz, WATER_Y, t);
  const wBow = sampleWaterAt(bowX, bowZ, WATER_Y, t);
  const wStern = sampleWaterAt(sternX, sternZ, WATER_Y, t);
  const hitDock = !!(dockDeckAt(bowX, bowZ) || dockDeckAt(nx, nz) || dockDeckAt(sternX, sternZ));
  const tooShallow =
    !wCenter.inWater ||
    wCenter.depth < spec.draft ||
    (s.speed > 0 && (!wBow.inWater || wBow.depth < spec.draft * 0.85)) ||
    (s.speed < 0 && (!wStern.inWater || wStern.depth < spec.draft * 0.85));

  let groundedShore = false;
  if (hitDock || tooShallow) {
    groundedShore = true;
    // Slide gently along shoreline or back off safely without ever clipping onto land
    const tryX = sampleWaterAt(nx, s.z, WATER_Y, t);
    const tryZ = sampleWaterAt(s.x, nz, WATER_Y, t);
    const okX = tryX.inWater && tryX.depth >= spec.draft && !dockDeckAt(nx, s.z);
    const okZ = tryZ.inWater && tryZ.depth >= spec.draft && !dockDeckAt(s.x, nz);
    if (okX) s.x = nx;
    else if (okZ) s.z = nz;
    else {
      // Gently nudge away from shallow bank
      s.x -= fx * Math.sign(s.speed || 1) * 0.08;
      s.z -= fz * Math.sign(s.speed || 1) * 0.08;
    }
    s.speed *= 0.45;
    s.vLat *= 0.3;
  } else {
    s.x = nx;
    s.z = nz;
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

  if (id === 'jet-ski') {
    // Sleek personal watercraft with sculpted bow, handlebars, and bolster seat
    add(new THREE.BoxGeometry(1.08, 0.38, 2.3), hullMat, 0, 0.18, 0.15, true);
    const bow = add(new THREE.ConeGeometry(0.62, 1.1, 4), hullMat, 0, 0.22, -1.45, true);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    add(new THREE.BoxGeometry(1.16, 0.12, 2.45), accentMat, 0, 0.36, 0.1);
    // Straddle saddle
    add(new THREE.BoxGeometry(0.46, 0.26, 1.15), darkMat, 0, 0.52, 0.35);
    // Front cowl & handlebars
    add(new THREE.BoxGeometry(0.68, 0.32, 0.65), accentMat, 0, 0.54, -0.58);
    const bar = add(new THREE.CylinderGeometry(0.028, 0.028, 0.72, 8), chromeMat, 0, 0.76, -0.45);
    bar.rotation.z = Math.PI / 2;
    // Jet pump nozzle
    add(new THREE.CylinderGeometry(0.12, 0.15, 0.35, 10), darkMat, 0, 0.14, 1.38).rotation.x = Math.PI / 2;
  } else if (id === 'fishing-boat') {
    // Deep-V coastal trawler with forward pilothouse & aft working deck
    add(new THREE.BoxGeometry(2.25, 0.78, 5.0), hullMat, 0, 0.28, 0.45, true);
    const bow = add(new THREE.ConeGeometry(1.38, 1.9, 4), hullMat, 0, 0.32, -2.95, true);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    // Navy sheer stripe
    add(new THREE.BoxGeometry(2.32, 0.18, 5.1), accentMat, 0, 0.62, 0.45);
    // Teak working deck
    add(new THREE.BoxGeometry(1.96, 0.08, 4.4), teakMat, 0, 0.68, 0.55);
    // Wheelhouse cabin
    add(new THREE.BoxGeometry(1.65, 1.15, 1.85), hullMat, 0, 1.28, -0.45, true);
    add(new THREE.BoxGeometry(1.75, 0.1, 2.05), accentMat, 0, 1.88, -0.45);
    add(new THREE.BoxGeometry(1.5, 0.55, 1.65), glassMat, 0, 1.48, -0.5);
    // Fishing rod holders at stern
    for (const sx of [-0.75, 0.75]) {
      const rod = add(new THREE.CylinderGeometry(0.025, 0.03, 1.8, 6), chromeMat, sx, 1.45, 2.65);
      rod.rotation.x = 0.35;
    }
    add(new THREE.BoxGeometry(0.45, 0.65, 0.5), darkMat, 0, 0.45, 3.15);
  } else if (id === 'speedboat') {
    // Low-slung razor V-hull offshore speedboat with twin outboards & wrap windshield
    add(new THREE.BoxGeometry(2.15, 0.58, 5.2), hullMat, 0, 0.22, 0.65, true);
    const bow = add(new THREE.ConeGeometry(1.32, 2.6, 4), hullMat, 0, 0.25, -3.15, true);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    // Racing stripe & sunpad
    add(new THREE.BoxGeometry(2.22, 0.14, 5.3), accentMat, 0, 0.48, 0.6);
    add(new THREE.BoxGeometry(0.55, 0.06, 2.5), accentMat, 0, 0.54, -2.1);
    // Wraparound tinted windshield
    const ws = add(new THREE.BoxGeometry(1.85, 0.42, 0.85), glassMat, 0, 0.74, -0.55);
    ws.rotation.x = 0.38;
    // Cockpit & bolster seats
    add(new THREE.BoxGeometry(1.75, 0.08, 2.6), teakMat, 0, 0.52, 0.85);
    for (const sx of [-0.45, 0.45]) add(new THREE.BoxGeometry(0.52, 0.48, 0.55), seatMat, sx, 0.74, 0.65);
    add(new THREE.BoxGeometry(1.72, 0.34, 1.05), seatMat, 0, 0.68, 2.25);
    // Twin performance outboards
    for (const sx of [-0.42, 0.42]) {
      add(new THREE.BoxGeometry(0.32, 0.72, 0.48), darkMat, sx, 0.46, 3.45);
      add(new THREE.BoxGeometry(0.34, 0.12, 0.5), accentMat, sx, 0.74, 3.45);
    }
  } else if (id === 'police-boat') {
    // Tactical Harbor Patrol Police Cruiser with radar arch + flashing red/blue lightbar
    add(new THREE.BoxGeometry(2.55, 0.72, 5.8), hullMat, 0, 0.28, 0.6, true);
    const bow = add(new THREE.ConeGeometry(1.55, 2.5, 4), hullMat, 0, 0.32, -3.45, true);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    // White tactical patrol collar & stripe
    add(new THREE.BoxGeometry(2.68, 0.24, 5.95), accentMat, 0, 0.62, 0.55);
    // Armored patrol cabin
    add(new THREE.BoxGeometry(1.9, 1.1, 2.25), accentMat, 0, 1.24, -0.15);
    add(new THREE.BoxGeometry(1.78, 0.52, 2.05), glassMat, 0, 1.42, -0.2);
    // Radar arch
    add(new THREE.BoxGeometry(2.1, 0.12, 0.35), chromeMat, 0, 2.02, 0.65);
    // Twin outboards
    for (const sx of [-0.5, 0.5]) add(new THREE.BoxGeometry(0.36, 0.78, 0.52), darkMat, sx, 0.48, 3.72);
    // Flashing Red / Blue Police Lightbar
    const redMat = new THREE.MeshBasicMaterial({ color: 0xff2233 });
    const blueMat = new THREE.MeshBasicMaterial({ color: 0x2288ff });
    const redBar = add(new THREE.BoxGeometry(0.58, 0.16, 0.24), redMat, -0.34, 1.92, -0.15);
    const blueBar = add(new THREE.BoxGeometry(0.58, 0.16, 0.24), blueMat, 0.34, 1.92, -0.15);
    const redLight = new THREE.PointLight(0xff2233, 0, 18);
    redLight.position.set(-0.4, 2.2, -0.15);
    const blueLight = new THREE.PointLight(0x2288ff, 0, 18);
    blueLight.position.set(0.4, 2.2, -0.15);
    root.add(redLight, blueLight);
    updateLights = (t: number, sirenOn: boolean) => {
      const phase = Math.floor(t * 7.5) % 2;
      const rOn = sirenOn ? phase === 0 : (Math.floor(t * 2) % 2 === 0);
      const bOn = sirenOn ? phase === 1 : !rOn;
      redMat.color.setHex(rOn ? 0xff2233 : 0x440811);
      blueMat.color.setHex(bOn ? 0x2299ff : 0x082244);
      redLight.intensity = sirenOn && rOn ? 6 : 0;
      blueLight.intensity = sirenOn && bOn ? 6 : 0;
      void redBar; void blueBar;
    };
  } else {
    // Billionaire Superyacht (15.5m tri-deck teak & sculpted glass)
    add(new THREE.BoxGeometry(4.2, 1.35, 11.4), hullMat, 0, 0.55, 1.1, true);
    const bow = add(new THREE.ConeGeometry(2.65, 4.5, 4), hullMat, 0, 0.62, -6.7, true);
    bow.rotation.x = -Math.PI / 2;
    bow.rotation.y = Math.PI / 4;
    // Gold/champagne waterline accent & teak decks
    add(new THREE.BoxGeometry(4.3, 0.22, 11.5), accentMat, 0, 0.92, 1.1);
    add(new THREE.BoxGeometry(3.85, 0.1, 10.8), teakMat, 0, 1.24, 1.15);
    // Main salon superstructure with wraparound tinted glass
    add(new THREE.BoxGeometry(3.45, 1.3, 6.4), hullMat, 0, 1.9, 1.0, true);
    add(new THREE.BoxGeometry(3.52, 0.68, 5.8), glassMat, 0, 1.96, 0.9);
    // Upper flybridge deck & helm
    add(new THREE.BoxGeometry(3.1, 0.18, 5.2), hullMat, 0, 2.62, 1.2, true);
    add(new THREE.BoxGeometry(2.8, 0.08, 4.6), teakMat, 0, 2.72, 1.2);
    add(new THREE.BoxGeometry(2.5, 0.48, 0.35), glassMat, 0, 3.0, -0.85);
    // Radar mast & aft swim platform
    add(new THREE.BoxGeometry(2.4, 0.16, 0.45), accentMat, 0, 3.85, 1.4);
    for (const sx of [-1.05, 1.05]) add(new THREE.BoxGeometry(0.18, 1.15, 0.35), hullMat, sx, 3.3, 1.4, true);
    add(new THREE.BoxGeometry(3.9, 0.25, 1.3), teakMat, 0, 0.35, 7.35);
    // Foredeck sun loungers
    for (const sx of [-0.75, 0.75]) add(new THREE.BoxGeometry(0.85, 0.2, 2.1), seatMat, sx, 1.36, -3.6);
  }

  // Maritime navigation lights (Port = red left, Starboard = green right)
  const navX = spec.beam * 0.46;
  const navZ = -spec.length * 0.28;
  add(new THREE.SphereGeometry(0.06, 6, 6), portLightMat, -navX, spec.id === 'luxury-yacht' ? 1.55 : 0.72, navZ);
  add(new THREE.SphereGeometry(0.06, 6, 6), stbdLightMat, navX, spec.id === 'luxury-yacht' ? 1.55 : 0.72, navZ);

  return { root, updateLights };
}
