/**
 * PRICELIFE WORLD physics: arcade bicycle model (cars) + on-foot walk/run/jump, fixed 120 Hz, no per-frame allocation.
 * Flying vehicles climb in open airspace; ground props do not collide above FLY_CLEAR, but district gates and the map
 * edge always do (locked districts stay closed in the air as well as on the ground).
 */
import type { WorldVehicle } from './vehicles';
import { FLY_CLEAR, WORLD_CEILING, WORLD_EXTENT } from './bounds';
import { stepFlight } from './flight';
import type { SurfaceType } from './mountainData';

/** Terrain height under (x, z); the scene installs the city's surface function (tunnel / bridge / freeway aware). Flat 0 in unit tests. */
export let groundAt: (x: number, z: number, y?: number) => number = () => 0;
export function setGround(f: (x: number, z: number, y?: number) => number): void { groundAt = f; }

/** Terrain driving surface under (x, z, y); installed by scene.ts for mountain/off-road physics. */
export let surfaceAt: (x: number, z: number, y?: number) => SurfaceType = () => 'asphalt';
export function setSurfaceAt(f: (x: number, z: number, y?: number) => SurfaceType): void { surfaceAt = f; }

export const SURFACE_PHYSICS: Record<SurfaceType, { grip: number; brake: number; accel: number; drag: number; topMul: number }> = {
  asphalt: { grip: 1.00, brake: 1.00, accel: 1.00, drag: 1.00, topMul: 1.00 },
  gravel:  { grip: 0.78, brake: 0.84, accel: 0.90, drag: 1.35, topMul: 0.88 },
  dirt:    { grip: 0.74, brake: 0.82, accel: 0.88, drag: 1.45, topMul: 0.86 },
  grass:   { grip: 0.70, brake: 0.78, accel: 0.84, drag: 1.60, topMul: 0.82 },
  rock:    { grip: 0.68, brake: 0.80, accel: 0.82, drag: 1.55, topMul: 0.76 },
  mud:     { grip: 0.52, brake: 0.68, accel: 0.66, drag: 2.35, topMul: 0.65 },
  snow:    { grip: 0.56, brake: 0.64, accel: 0.74, drag: 1.75, topMul: 0.74 },
};

/** Off-road capability 0..1: SUVs, pickups, 4x4s, police SUVs & trucks gain meaningful traction on rough terrain */
export function offroadScore(v: WorldVehicle): number {
  const id = (v.id || '').toLowerCase();
  if (/offroad|jeep|4x4|monster|buggy|pickup|rally|hummer/.test(id)) return 1.0;
  if (/suv|truck|range|escalade|g-wagon|ambulance|fire/.test(id)) return 0.72;
  if (/van|bus|police/.test(id)) return 0.35;
  return 0.12;
}

export const STEP = 1 / 120;
export const BOOST_MUL = 1.35;
export const BOOST_S = 2.5;
export const BOOST_COOL_S = 5;
/** Lamborfeeties on-foot caps (World only). t1057u: doubled from 4.6 / 7.2; sprint stays ~1.565× walk. */
export const WALK_SPEED = 9.2;
export const SPRINT_SPEED = 14.4;
export const JUMP_VY = 5.4;
export const GRAVITY = 18;
export const ENTER_R = 3.8;

export interface CarState { x: number; z: number; y: number; heading: number; speed: number; vLat: number; steer: number; yawRate: number; accel: number; vy: number; /** t967u flight: rotor spool 0..1, visual bank / pitch (rad) */ spool?: number; roll?: number; pitch?: number; /** t1181u 4-wheel bump suspension & airborne fall physics */ airborne?: boolean; airTime?: number; suspY?: number; suspVy?: number; suspPitch?: number; suspRoll?: number; landImpact?: number; /** t1168u flight wall-slide memory: chosen tangent sign, contact time, anchor */ airSlideDir?: number; airTouchT?: number; airAx?: number; airAz?: number; airStuck?: number; airFreeT?: number; airTx?: number; airTz?: number; airTv?: number; airHold?: number }
export interface DriveInput {
  throttle: number; steer: number; brake: boolean;
  climb: number; boost: boolean; jump: boolean;
  /** world-space desired foot motion (-1..1), set by the scene from the stick + camera */
  mx: number; mz: number;
  /** scene-managed: true while a boost burst is active (vehicles) or Run is held (on foot, unlimited) */
  boosting: boolean;
  /** Phase B swimming/diving controls */
  dive?: boolean;
  surface?: boolean;
  climbWater?: boolean;
}
export type Collider = (
  { kind: 'box'; minX: number; maxX: number; minZ: number; maxZ: number } |
  { kind: 'circle'; x: number; z: number; r: number } |
  /** t948u oriented box (cars): centre, half WIDTH hx, half LENGTH hz along the heading h (forward = (-sin h, -cos h)) */
  { kind: 'obb'; x: number; z: number; hx: number; hz: number; h: number }
) & { id?: string; /** only collides when the mover's world Y is at/above minY (elevated rails) or at/below maxY (pillars) */ minY?: number; maxY?: number; /** 'all' = blocks ground and air (gates, map edge). default 'ground' = skipped when flying above FLY_CLEAR */ layer?: 'ground' | 'all'; /** t1041u: a building wall that also blocks aircraft flying lower than its maxY (the roof) */ air?: boolean };

export function newInput(): DriveInput { return { throttle: 0, steer: 0, brake: false, climb: 0, boost: false, jump: false, mx: 0, mz: 0, boosting: false }; }

/** Shared World boost/run state. On foot, Run is unlimited (no drain, no cooldown; meter stays full while held).
 *  Vehicles keep the 2.5 s burst + 5 s cooldown. Callers must reset `st` when switching mode so a filled foot meter
 *  does not become a free vehicle burst. Returns whether `boosting` is active this tick. */
export function tickWorldBoost(mode: 'foot' | 'drive', want: boolean, st: { boostLeft: number; coolLeft: number; boostHeld: boolean }, dt: number): boolean {
  if (mode === 'foot') {
    st.boostLeft = want ? 1 : 0;
    st.coolLeft = 0;
    st.boostHeld = want;
    return want;
  }
  if (want && !st.boostHeld && st.boostLeft <= 0 && st.coolLeft <= 0) st.boostLeft = BOOST_S;
  st.boostHeld = want;
  if (st.boostLeft > 0) {
    st.boostLeft = Math.max(0, st.boostLeft - dt);
    if (st.boostLeft <= 0) st.coolLeft = BOOST_COOL_S;
    return true;
  }
  if (st.coolLeft > 0) st.coolLeft = Math.max(0, st.coolLeft - dt);
  return false;
}
export function newCar(x = 0, z = 0, heading = 0): CarState { return { x, z, y: 0, heading, speed: 0, vLat: 0, steer: 0, yawRate: 0, accel: 0, vy: 0 }; }
export function copyCar(dst: CarState, src: CarState): CarState {
  dst.x = src.x; dst.z = src.z; dst.y = src.y; dst.heading = src.heading; dst.speed = src.speed; dst.vLat = src.vLat; dst.steer = src.steer; dst.yawRate = src.yawRate; dst.accel = src.accel; dst.vy = src.vy; dst.spool = src.spool; dst.roll = src.roll; dst.pitch = src.pitch; dst.airborne = src.airborne; dst.airTime = src.airTime; dst.suspY = src.suspY; dst.suspVy = src.suspVy; dst.suspPitch = src.suspPitch; dst.suspRoll = src.suspRoll; dst.landImpact = src.landImpact; return dst;
}
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function flies(v: WorldVehicle): boolean { return !!v.hover || !!v.fly; }

/**
 * One fixed vehicle step. Heading 0 faces -Z; +heading turns left. `v.hover` / `v.fly` climb with inp.climb and ignore
 * gravity (open airspace up to WORLD_CEILING). Boosting raises the top-speed cap (and a bit of accel).
 */
export function stepCar(s: CarState, v: WorldVehicle, inp: DriveInput, dt = STEP): void {
  const cdt = Math.min(dt, 0.05);
  if (flies(v)) { stepFlight(s, v, { throttle: inp.throttle, steer: inp.steer, climb: inp.climb ?? 0, boosting: inp.boosting }, cdt, groundAt(s.x, s.z, s.y) + 0.04, WORLD_CEILING); return; }
  const thr = clamp(inp.throttle, -1, 1); const st = clamp(inp.steer, -1, 1);
  const mul = inp.boosting ? BOOST_MUL : 1;

  // Terrain surface & off-road capability scaling (asphalt / dirt / gravel / mud / rock / grass / snow)
  const surf = surfaceAt(s.x, s.z, s.y);
  const sp = SURFACE_PHYSICS[surf] ?? SURFACE_PHYSICS.asphalt;
  const off = offroadScore(v);
  // Off-road vehicles recover up to 65% of the rough-terrain penalty on non-asphalt surfaces
  const blendOff = (val: number) => (surf === 'asphalt' ? 1 : val + (1 - val) * off * 0.65);
  const gripMul = blendOff(sp.grip);
  const brakeMul = blendOff(sp.brake);
  const accelMul = blendOff(sp.accel);
  const topMul = blendOff(sp.topMul);
  const dragMul = surf === 'asphalt' ? 1 : 1 + (sp.drag - 1) * (1 - off * 0.55);

  const gyNow = groundAt(s.x, s.z, s.y);
  const onGround = s.y <= gyNow + 0.16;

  // Estimate forward ground slope for realistic mountain climbing & downhill gravity
  const fx0 = -Math.sin(s.heading), fz0 = -Math.cos(s.heading);
  let slopeSin = 0;
  if (onGround) {
    const gFwd = groundAt(s.x + fx0 * 2.0, s.z + fz0 * 2.0, s.y);
    slopeSin = clamp((gFwd - gyNow) / 2.0, -0.45, 0.45);
  }

  const top = v.top * mul * topMul;
  const acc0 = v.accel * (inp.boosting ? 1.25 : 1) * accelMul;
  // Smooth speed-sensitive steering (t1161u / t1188u: deadzone + non-linear curve + planted high-speed attenuation)
  const rawSt = Math.abs(st) <= 0.06 ? 0 : Math.sign(st) * Math.pow((Math.abs(st) - 0.06) / 0.94, 1.65);
  const wbScale = Math.max(1, v.wheelbase / 3.0);
  const spdAbs = Math.abs(s.speed);
  const fastAtten = v.top > 32 && spdAbs > 12 ? 1 - 0.62 * clamp((spdAbs - 12) / Math.max(18, v.top - 12), 0, 1) : 1;
  const lock = (v.steer / (1 + spdAbs / (26 * wbScale))) * fastAtten;
  s.steer += (rawSt * lock - s.steer) * (1 - Math.exp(-cdt * 7.5));

  const v0 = s.speed; let a = 0;
  const braking = inp.brake || (thr < 0 && s.speed > 0.5) || (thr > 0 && s.speed < -0.5);
  if (onGround) {
    if (braking) a = s.speed === 0 ? 0 : -Math.sign(s.speed) * v.brake * brakeMul;
    else if (thr > 0) a = acc0 * thr * Math.max(0.18, 1 - (s.speed / top) * (s.speed / top));
    else if (thr < 0) a = acc0 * 0.62 * thr * Math.max(0.15, 1 + s.speed / (top * 0.28));
    // Slope gravity (gentle enough that all cars can climb Mount Price Highway, while feeling authentic)
    a -= slopeSin * GRAVITY * (0.28 - off * 0.08);
    a -= s.speed * 0.02 * dragMul + Math.sign(s.speed) * 0.2 * dragMul;
  } else {
    a = -s.speed * 0.008;
  }
  s.speed += a * cdt;
  if ((braking || thr === 0) && Math.abs(slopeSin) < 0.06 && v0 !== 0 && Math.sign(s.speed) !== Math.sign(v0)) s.speed = 0;
  if (Math.abs(s.speed) < 0.03 && thr === 0 && Math.abs(slopeSin) < 0.08) s.speed = 0;
  s.accel = (s.speed - v0) / Math.max(1e-4, cdt);

  const effGrip = clamp(v.grip * gripMul, 0.35, 0.99);
  s.yawRate = (s.speed * Math.tan(s.steer)) / Math.max(2.2, v.wheelbase);
  const latDemand = s.yawRate * Math.abs(s.speed);
  s.vLat += latDemand * (1 - effGrip) * 0.30 * cdt;
  s.vLat *= Math.exp(-cdt * (2.6 + effGrip * 8.5));
  s.vLat = clamp(s.vLat, -12, 12);
  s.heading += s.yawRate * (onGround ? 1 : 0.25) * cdt;

  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  const rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
  const prevY = s.y;
  s.x += (fx * s.speed + rx * s.vLat) * cdt;
  s.z += (fz * s.speed + rz * s.vLat) * cdt;

  // t1181u: Sample ground/deck height at all 4 wheel contact points (FL, FR, RL, RR)
  const hwLen = Math.max(1.15, v.wheelbase * 0.5);
  const hwWid = Math.max(0.82, v.wheelbase * 0.34);
  const gFL = groundAt(s.x + fx * hwLen - rx * hwWid, s.z + fz * hwLen - rz * hwWid, s.y);
  const gFR = groundAt(s.x + fx * hwLen + rx * hwWid, s.z + fz * hwLen + rz * hwWid, s.y);
  const gRL = groundAt(s.x - fx * hwLen - rx * hwWid, s.z - fz * hwLen - rz * hwWid, s.y);
  const gRR = groundAt(s.x - fx * hwLen + rx * hwWid, s.z - fz * hwLen + rz * hwWid, s.y);
  const gCenter = groundAt(s.x, s.z, s.y);
  const gMean = (gFL + gFR + gRL + gRR) * 0.25;
  const gy = Math.max(gCenter, gMean);
  const wheelPitch = Math.atan2(((gFL + gFR) - (gRL + gRR)) * 0.5, hwLen * 2);
  const wheelRoll = Math.atan2(((gFR + gRR) - (gFL + gRL)) * 0.5, hwWid * 2);

  // Real airborne launch off crests, ramps, cliffs & elevated decks + gravity fall
  const dropRate = prevY - gy;
  const launchThresh = Math.max(0.08, Math.abs(s.speed) * cdt * 0.28);
  if (onGround && dropRate > launchThresh && Math.abs(s.speed) > 7.5) {
    const rampBoost = Math.max(0, slopeSin) * Math.abs(s.speed) * 0.92;
    s.vy = Math.max(s.vy, clamp(rampBoost + (dropRate > 0.28 ? 1.2 : 0), -1.2, 13.5));
    s.airborne = true;
  }

  let suspY = s.suspY ?? 0;
  let suspVy = s.suspVy ?? 0;
  let suspPitch = s.suspPitch ?? wheelPitch;
  let suspRoll = s.suspRoll ?? wheelRoll;

  if (!onGround || s.airborne || s.vy > 0.08) {
    s.vy -= GRAVITY * cdt;
    s.y += s.vy * cdt;
    s.airborne = true;
    s.airTime = (s.airTime ?? 0) + cdt;
    // Natural mid-air pitch & roll with auto-stabilization (never flips or traps upside down)
    const airPitchTgt = clamp(s.vy * 0.032, -0.34, 0.34);
    const airRollTgt = clamp(-s.steer * 0.14, -0.22, 0.22);
    suspPitch += (airPitchTgt - suspPitch) * (1 - Math.exp(-cdt * 4.5));
    suspRoll += (airRollTgt - suspRoll) * (1 - Math.exp(-cdt * 5.0));
    if (s.y <= gy) {
      const impactVy = Math.abs(s.vy);
      if ((s.airTime ?? 0) > 0.16 && impactVy > 2.0) {
        // Spring compression dip + nose pitch on touchdown + feedback flag for dust/sparks
        suspVy -= clamp(impactVy * 0.44, 0.7, 4.4);
        suspPitch -= clamp(impactVy * 0.015, 0.02, 0.12);
        s.landImpact = Math.max(s.landImpact ?? 0, impactVy);
      }
      s.y = gy;
      s.vy = 0;
      s.airborne = false;
      s.airTime = 0;
    }
  } else {
    // Smooth bump absorption when wheels hit curbs, crests, or sloped parking-garage ramps
    const bumpDelta = gy - prevY;
    if (Math.abs(bumpDelta) > 0.035 && Math.abs(s.speed) > 2) {
      suspVy -= clamp(bumpDelta * 14, -2.4, 2.4);
    }
    s.y = gy;
    s.vy = 0;
    s.airborne = false;
    s.airTime = 0;
    // Smooth 4-wheel pitch & roll + dynamic accel squat / cornering body roll
    const squat = clamp(-s.accel * 0.006, -0.06, 0.06);
    const bodyRoll = clamp(s.yawRate * Math.abs(s.speed) * 0.0038, -0.10, 0.10);
    suspPitch += (clamp(wheelPitch + squat, -0.44, 0.44) - suspPitch) * (1 - Math.exp(-cdt * 11.5));
    suspRoll += (clamp(wheelRoll + bodyRoll, -0.36, 0.36) - suspRoll) * (1 - Math.exp(-cdt * 11.5));
  }

  // Spring-damper vertical suspension rebound (k=68, c=11.5)
  const springA = -68 * suspY - 11.5 * suspVy;
  suspVy += springA * cdt;
  suspY = clamp(suspY + suspVy * cdt, -0.38, 0.24);
  s.suspY = suspY;
  s.suspVy = suspVy;
  // Auto-stabilize clamp so vehicle can never flip upside down
  s.suspPitch = clamp(suspPitch, -0.46, 0.46);
  s.suspRoll = clamp(suspRoll, -0.38, 0.38);
}

/** On foot: stick in world space (inp.mx / inp.mz), sprint, jump. Heading faces the move.
 * `turnMul` (default 1) scales the heading-turn rate; FPV Lamborfeeties passes 0.5 so the view is less twitchy. */
export function stepFoot(s: CarState, inp: DriveInput, dt = STEP, turnMul = 1, speedMul = 1): void {
  const mx = clamp(inp.mx, -1, 1), mz = clamp(inp.mz, -1, 1);
  const mag = Math.hypot(mx, mz);
  const cap = (inp.boosting ? SPRINT_SPEED : WALK_SPEED) * speedMul;
  const want = mag > 1e-3 ? cap * Math.min(1, mag) : 0;
  const g0 = groundAt(s.x, s.z, s.y);
  const wasGrounded = s.y <= g0 + 0.08 && s.vy <= 0.1;
  s.speed += (want - s.speed) * (1 - Math.exp(-dt * (wasGrounded ? 10 : 2.5))); // air control: steer, not stop
  if (want < 0.05 && Math.abs(s.speed) < 0.08) s.speed = 0;
  if (mag > 0.08) { const tgt = Math.atan2(-mx, -mz); let d = tgt - s.heading; d = Math.atan2(Math.sin(d), Math.cos(d)); const mr = (wasGrounded ? 11 : 5) * turnMul * dt; s.heading += Math.max(-mr, Math.min(mr, d)); }
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading);
  const moveDist = Math.abs(s.speed) * dt;
  s.x += fx * s.speed * dt; s.z += fz * s.speed * dt;
  const gy = groundAt(s.x, s.z, s.y);
  // t1179u downhill slope hugging: stay smoothly grounded when walking/running down hills & trails
  const slopeTol = Math.max(0.55, moveDist * 1.6);
  const grounded = s.y <= gy + 0.02 || (wasGrounded && !inp.jump && s.vy <= 0.1 && s.y > gy && s.y - gy <= slopeTol);
  if (grounded) {
    s.y = gy;
    s.vy = 0;
    if (inp.jump) { s.vy = JUMP_VY; s.y += s.vy * dt; }
  } else {
    s.vy -= GRAVITY * dt;
    s.y += s.vy * dt;
    if (s.y <= gy) { s.y = gy; s.vy = 0; }
  }
}

/** Push a circle of radius r out of colliders. When `air` is true, only layer:'all' colliders (gates, map edge) apply. */
/** the strongest contact of the last collide() call: normal (obstacle -> car) and the speed INTO the obstacle along it */
export const contact = { nx: 0, nz: 0, impact: 0, id: '' as string };
/** mover shape: a circle of radius r, or (cars, t948u) an oriented box hw x hl that turns with s.heading */
export interface MoverBox { hw: number; hl: number }
const SAT = { nx: 0, nz: 0, pen: 0 };
// project an oriented box (axes f, r; half sizes hl, hw) on axis (ax, az)
const projR = (fx: number, fz: number, rx: number, rz: number, hw: number, hl: number, ax: number, az: number) => hw * Math.abs(rx * ax + rz * az) + hl * Math.abs(fx * ax + fz * az);
/** mover OBB vs collider: min-penetration axis (SAT), normal points collider -> mover. false if apart */
function boxPen(s: CarState, m: MoverBox, c: Collider): boolean {
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = -fz, rz = fx; // r = (cos h, -sin h)
  if (c.kind === 'circle') { // closest point of the mover box to the circle centre
    const dx = c.x - s.x, dz = c.z - s.z; const lr = clamp(dx * rx + dz * rz, -m.hw, m.hw), lf = clamp(dx * fx + dz * fz, -m.hl, m.hl);
    const px = s.x + rx * lr + fx * lf, pz = s.z + rz * lr + fz * lf; let vx = px - c.x, vz = pz - c.z; let d = Math.hypot(vx, vz);
    if (d >= c.r) return false; if (d < 1e-5) { vx = s.x - c.x; vz = s.z - c.z; d = Math.hypot(vx, vz) || 1; SAT.nx = vx / d; SAT.nz = vz / d; SAT.pen = c.r + Math.min(m.hw, m.hl); return true; }
    SAT.nx = vx / d; SAT.nz = vz / d; SAT.pen = c.r - d; return true; }
  let cx: number, cz: number, cfx: number, cfz: number, chw: number, chl: number;
  if (c.kind === 'box') { cx = (c.minX + c.maxX) / 2; cz = (c.minZ + c.maxZ) / 2; cfx = 0; cfz = 1; chl = (c.maxZ - c.minZ) / 2; chw = (c.maxX - c.minX) / 2; }
  else { cx = c.x; cz = c.z; cfx = -Math.sin(c.h); cfz = -Math.cos(c.h); chl = c.hz; chw = c.hx; }
  const crx = -cfz, crz = cfx; const tx = s.x - cx, tz = s.z - cz; let best = 1e9, bx = 0, bz = 0;
  const axes = [fx, fz, rx, rz, cfx, cfz, crx, crz];
  for (let i = 0; i < 8; i += 2) { const ax = axes[i], az = axes[i + 1]; const dist = tx * ax + tz * az;
    const ov = projR(fx, fz, rx, rz, m.hw, m.hl, ax, az) + projR(cfx, cfz, crx, crz, chw, chl, ax, az) - Math.abs(dist); if (ov <= 0) return false;
    if (ov < best) { best = ov; const sg = dist >= 0 ? 1 : -1; bx = ax * sg; bz = az * sg; } }
  SAT.nx = bx; SAT.nz = bz; SAT.pen = best; return true;
}
/** t1032u arcade contacts: while true (a Speedway race) collide() glances off walls and nudges other cars instead of bleeding speed every step. The scene flips it with setRaceSafe. */
export let softContacts = false;
export function setSoftContacts(on: boolean): void { softContacts = on; }
/** t1032u: speed kept by a wall scrape ~ cos(angle) (the tangential part), minus a small friction in proportion to the hit; the car also turns along the wall.
 *  A cars-vs-car touch is a nudge: only a quarter of the closing speed is taken off, no scrape friction. Everything else (World walls, traffic) keeps the old hard model. */
function softResponse(s: CarState, id: string | undefined, nx: number, nz: number, vn: number, fx: number, fz: number, rx: number, rz: number, vx: number, vz: number): void {
  const isCar = id !== undefined && id.startsWith('car');
  const imp = -vn; let wx: number, wz: number;
  if (isCar) { const k = 1.25; wx = vx - nx * vn * k; wz = vz - nz * vn * k; } // take 25 % of the closing speed, add a soft shove away
  else { const tf = 1 - Math.min(0.25, 0.003 * imp); wx = (vx - nx * vn * 1.05) * tf; wz = (vz - nz * vn * 1.05) * tf; } // slide: lose only the part into the wall + a little friction
  if (!isCar) { // turn the nose along the wall (a few degrees per step) so the next step does not hit again
    const sp = Math.hypot(wx, wz); if (sp > 2) { let dh = Math.atan2(-wx, -wz) - s.heading; if (s.speed < 0) dh = Math.atan2(wx, wz) - s.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); s.heading += Math.max(-0.05, Math.min(0.05, dh * 0.25)); fx = -Math.sin(s.heading); fz = -Math.cos(s.heading); rx = Math.cos(s.heading); rz = -Math.sin(s.heading); } }
  if (isCar) { s.speed = wx * fx + wz * fz; s.vLat = (wx * rx + wz * rz) * 0.85; return; }
  // the speed that is left is the speed ALONG the wall: the nose follows it over the next few steps, so it must not be projected onto the not-yet-turned heading (that cos^2 loss compounded every step and stalled the car)
  const sp = Math.hypot(wx, wz); if (sp < 0.5) { s.speed = 0; s.vLat = 0; return; }
  const cd = Math.abs(wx * fx + wz * fz) / sp; // how well the (partly turned) nose lines up with the wall: divide it out so the along-the-wall speed is conserved step to step
  s.speed = Math.sign(s.speed || 1) * sp / Math.max(0.6, cd); s.vLat = 0;
}
export function collide(s: CarState, r: number, cs: readonly Collider[], air = false, box?: MoverBox, soft = softContacts): string | null {
  let hit: string | null = null; contact.impact = 0;
  const passes = box ? 2 : 1;
  for (let pass = 0; pass < passes; pass++) {
  let anyHit = false;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    if (air && c.layer !== 'all' && !c.air) continue;
    if (c.minY !== undefined && s.y < c.minY) continue;
    if (c.maxY !== undefined && s.y > c.maxY) continue;
    let nx = 0, nz = 0, pen = 0;
    if (box) { if (!boxPen(s, box, c)) continue; nx = SAT.nx; nz = SAT.nz; pen = SAT.pen; }
    else if (c.kind === 'obb') { const m = { hw: r, hl: r }; if (!boxPen(s, m, c)) continue; nx = SAT.nx; nz = SAT.nz; pen = SAT.pen; } // walker vs car: small box
    else { let dx = 0, dz = 0, d = 0;
      if (c.kind === 'circle') { dx = s.x - c.x; dz = s.z - c.z; d = Math.hypot(dx, dz); pen = c.r + r - d; }
      else { const px = clamp(s.x, c.minX, c.maxX), pz = clamp(s.z, c.minZ, c.maxZ); dx = s.x - px; dz = s.z - pz; d = Math.hypot(dx, dz); pen = r - d;
        if (d < 1e-6) {
          const l = s.x - c.minX, rr = c.maxX - s.x, t = s.z - c.minZ, b = c.maxZ - s.z; const m = Math.min(l, rr, t, b);
          dx = m === l ? -1 : m === rr ? 1 : 0; dz = m === t ? -1 : m === b ? 1 : 0; d = 1; pen = m + r; } }
      if (pen <= 0) continue; nx = dx / (d || 1); nz = dz / (d || 1); }
    const sep = pen + (box ? 0.02 : 0); s.x += nx * sep; s.z += nz * sep;
    // t948u: SLIDE, don't stick: remove only the velocity INTO the surface (+10 % bounce), keep the tangential part (light scrape friction)
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
    let vx = fx * s.speed + rx * s.vLat, vz = fz * s.speed + rz * s.vLat; const vn = vx * nx + vz * nz; const imp = Math.max(0, -vn);
    if (imp >= contact.impact) { contact.impact = imp; contact.nx = nx; contact.nz = nz; contact.id = c.id ?? 'wall'; }
    // Smooth sliding response for all vehicles (t1161u): prevents buses & vans from snagging/sticking in walls at 0 km/h
    if (vn < 0 && box) {
      if (soft || imp < 12) softResponse(s, c.id, nx, nz, vn, fx, fz, rx, rz, vx, vz);
      else { vx -= nx * vn * 1.05; vz -= nz * vn * 1.05; vx *= 0.86; vz *= 0.86; s.speed = vx * fx + vz * fz; s.vLat = (vx * rx + vz * rz) * 0.45; }
    } else if (vn < 0) {
      vx -= nx * vn * 1.08; vz -= nz * vn * 1.08; const tf = imp > 6 ? 0.84 : 0.97; vx *= tf; vz *= tf; s.speed = vx * fx + vz * fz; s.vLat = (vx * rx + vz * rz) * 0.5;
    }
    if (!hit) hit = c.id ?? 'wall';
    anyHit = true;
  }
  if (!anyHit) break;
  }
  return hit;
}

/** t1168u: true circle (radius r) vs an oriented box / axis box. Normal points obstacle -> aircraft, so at a building CORNER it points
 *  straight away from the corner (the old square mover picked a flat face axis there and kept sliding back into the corner). */
function circleObbPen(px: number, pz: number, r: number, c: Collider): boolean {
  let cx: number, cz: number, ch: number, hx: number, hz: number;
  if (c.kind === 'box') { cx = (c.minX + c.maxX) / 2; cz = (c.minZ + c.maxZ) / 2; ch = 0; hx = (c.maxX - c.minX) / 2; hz = (c.maxZ - c.minZ) / 2; }
  else if (c.kind === 'obb') { cx = c.x; cz = c.z; ch = c.h; hx = c.hx; hz = c.hz; }
  else return false;
  const fx = -Math.sin(ch), fz = -Math.cos(ch), rx = Math.cos(ch), rz = -Math.sin(ch);
  const dx = px - cx, dz = pz - cz; const lf = dx * fx + dz * fz, lr = dx * rx + dz * rz;
  const qf = clamp(lf, -hz, hz), qr = clamp(lr, -hx, hx);
  if (qf === lf && qr === lr) { // centre inside the box: leave through the nearest face
    const pf = hz - Math.abs(lf), pr = hx - Math.abs(lr);
    let nf: number, nr: number;
    if (pf < pr) { nf = (lf >= 0 ? 1 : -1); nr = 0; SAT.pen = pf + r; } else { nf = 0; nr = (lr >= 0 ? 1 : -1); SAT.pen = pr + r; }
    SAT.nx = fx * nf + rx * nr; SAT.nz = fz * nf + rz * nr; return true;
  }
  const cf = lf - qf, cr = lr - qr; const d = Math.hypot(cf, cr);
  if (d >= r) return false;
  const wx = fx * cf + rx * cr, wz = fz * cf + rz * cr;
  SAT.nx = wx / d; SAT.nz = wz / d; SAT.pen = r - d; return true;
}
/** t1168u: an aircraft whose belly is more than this far above the ground flies OVER traffic cars, parked cars, trees, lamps,
 *  bins, rails, guardrails and other ground props: only buildings / towers (3D height checked) and the map edge still block it. */
export const AIR_PROP_CLEAR = 3.5;
/** vertical reach above its base of a ground prop whose collider carries no maxY (trees, lamps, bins, parked deco cars, rails...) */
const PROP_TOP: Record<string, number> = { tree: 14, lamp: 9, sign: 3.5, rail: 1.4, guardrail: 1.4, bin: 1.8, car: 2.2, parked: 2.6, traffic: 3.2 };
export function isAirSolid(c: Collider): boolean { return c.layer === 'all' || !!c.air || /^(house|landmark|station|podium|cabin|summit-tower|tower|airport)/.test(c.id ?? ''); }
/** top of a collider in world Y (Infinity when unknown and tall) */
function colliderTop(c: Collider, groundY: number): number {
  if (c.maxY !== undefined) return c.maxY;
  if (c.layer === 'all' || c.id === 'edge' || (c.id?.startsWith('gate:') ?? false)) return Infinity;
  if (isAirSolid(c)) return groundY + 18;
  return groundY + (PROP_TOP[c.id ?? ''] ?? 4.5);
}
/**
 * t1168u flight collision for helicopters / planes above AIR_PROP_CLEAR.
 *  - 3D: a collider only blocks while the aircraft's y is between its minY and its top (+0.3 m margin), so flying above a roof,
 *    a traffic car or a tree never collides, and tall towers still do.
 *  - ground props never block an aircraft that is above AIR_PROP_CLEAR.
 *  - overlap is pushed out along the wall normal + 0.06 m clearance; the velocity INTO the wall is removed and the tangential
 *    part is kept in full (stored as speed + vLat so the flight model does not throw it away). Pressing straight into a wall with
 *    the stick held keeps a gentle slide along it (steer picks the side), so the aircraft never pins at 0 km/h.
 */
export function collideAir(s: CarState, r: number, cs: readonly Collider[], groundY: number, inp?: { throttle: number; steer: number }, dt = STEP): string | null {
  let hit: string | null = null; contact.impact = 0;
  const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
  let vx = fx * s.speed + rx * s.vLat, vz = fz * s.speed + rz * s.vLat;
  let hitNx = 0, hitNz = 0, touched = false;
  const nxs: number[] = [], nzs: number[] = [];
  for (let pass = 0; pass < 3; pass++) {
    let any = false;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (c.minY !== undefined && s.y < c.minY) continue;
      const solid = isAirSolid(c);
      if (!solid && s.y - groundY > AIR_PROP_CLEAR) continue;
      if (s.y > colliderTop(c, groundY) + 0.3) continue;
      let nx = 0, nz = 0, pen = 0;
      if (c.kind === 'obb') { if (!circleObbPen(s.x, s.z, r, c)) continue; nx = SAT.nx; nz = SAT.nz; pen = SAT.pen; }
      else { let dx = 0, dz = 0, d = 0;
        if (c.kind === 'circle') { dx = s.x - c.x; dz = s.z - c.z; d = Math.hypot(dx, dz); pen = c.r + r - d; }
        else { const px = clamp(s.x, c.minX, c.maxX), pz = clamp(s.z, c.minZ, c.maxZ); dx = s.x - px; dz = s.z - pz; d = Math.hypot(dx, dz); pen = r - d;
          if (d < 1e-6) { const l = s.x - c.minX, rr = c.maxX - s.x, t = s.z - c.minZ, b = c.maxZ - s.z; const m = Math.min(l, rr, t, b);
            dx = m === l ? -1 : m === rr ? 1 : 0; dz = m === t ? -1 : m === b ? 1 : 0; d = 1; pen = m + r; } }
        if (pen <= 0) continue; nx = dx / (d || 1); nz = dz / (d || 1); }
      s.x += nx * (pen + 0.06); s.z += nz * (pen + 0.06);
      const vn = vx * nx + vz * nz;
      if (vn < 0) { vx -= nx * vn; vz -= nz * vn; if (-vn > contact.impact) { contact.impact = -vn; contact.nx = nx; contact.nz = nz; contact.id = c.id ?? 'wall'; } }
      hitNx = nx; hitNz = nz; touched = true; any = true;
      if (!nxs.some((x, k) => x * nx + nzs[k] * nz > 0.985)) { nxs.push(nx); nzs.push(nz); }
      if (!hit) hit = c.id ?? 'wall';
    }
    if (!any) break;
  }
  if (touched) {
    const push = inp ? Math.max(Math.abs(inp.throttle), 0) : 0;
    const steering = !!inp && Math.abs(inp.steer) > 0.2;
    // progress check: while touching a wall, remember where the slide started; if 0.45 s of contact moved us < 0.6 m, the slide runs into
    // another wall (corner) -> flip the slide direction so the aircraft backs out along the wall instead of pinning.
    s.airTouchT = (s.airTouchT ?? 0) + dt; s.airFreeT = 0;
    if (s.airAx === undefined || s.airAz === undefined || (s.airTouchT ?? 0) <= dt * 1.5) { s.airAx = s.x; s.airAz = s.z; }
    if ((s.airTouchT ?? 0) > 0.45) { const moved = Math.hypot(s.x - (s.airAx ?? s.x), s.z - (s.airAz ?? s.z));
      if (moved < 0.6) { s.airSlideDir = -(s.airSlideDir ?? 1) || 1; s.airStuck = (s.airStuck ?? 0) + 1; } else s.airStuck = 0;
      s.airTouchT = dt; s.airAx = s.x; s.airAz = s.z; }
    const tx = -hitNz, tz = hitNx;
    if ((push > 0.15 || steering) && nxs.length < 2) {
      const fwdT = fx * tx + fz * tz;
      let dir: number;
      if (steering) { const lh_x = -Math.sin(s.heading + 0.3) + Math.sin(s.heading), lh_z = -Math.cos(s.heading + 0.3) + Math.cos(s.heading); const leftT = lh_x * tx + lh_z * tz; dir = Math.sign(leftT || 1) * (inp!.steer > 0 ? 1 : -1); s.airSlideDir = dir; }
      else { if (!s.airSlideDir) s.airSlideDir = Math.sign(fwdT || 1); dir = s.airSlideDir; }
      const want = dir * (6 * Math.max(push, steering ? 0.6 : 0));
      // set the along-wall speed directly (never below the slide speed in the chosen direction) and drop anything into the wall
      let vt = vx * tx + vz * tz; if (Math.sign(vt) !== dir || Math.abs(vt) < Math.abs(want)) vt = want;
      const vn = vx * hitNx + vz * hitNz;
      vx = tx * vt + hitNx * Math.max(0, vn); vz = tz * vt + hitNz * Math.max(0, vn);
      s.airTx = tx * dir; s.airTz = tz * dir; s.airTv = Math.abs(vt); s.airHold = 0.3;
    }
    if (nxs.length >= 2) { // touching two walls at once: ease out along the combined outward normal
      let sx = 0, sz = 0; for (let k = 0; k < nxs.length; k++) { sx += nxs[k]; sz += nzs[k]; }
      const sl = Math.hypot(sx, sz);
      if (sl > 0.2) { sx /= sl; sz /= sl; const vo = vx * sx + vz * sz; const want = push > 0.15 || steering ? 6 : 2; if (vo < want) { vx += sx * (want - vo); vz += sz * (want - vo); } s.airTx = sx; s.airTz = sz; s.airTv = want; s.airHold = 0.35; }
    }
    if ((s.airStuck ?? 0) >= 2) { // still pinned after flipping: drift straight off the wall(s) along the outward normal
      let sx = hitNx, sz = hitNz; if (nxs.length >= 2) { sx = 0; sz = 0; for (let k = 0; k < nxs.length; k++) { sx += nxs[k]; sz += nzs[k]; } }
      const sl = Math.hypot(sx, sz) || 1; sx /= sl; sz /= sl; vx = sx * 6; vz = sz * 6;
      s.airTx = sx; s.airTz = sz; s.airTv = 6; s.airHold = 0.35;
      if ((s.airStuck ?? 0) >= 4) s.airStuck = 0;
    }
    s.speed = vx * fx + vz * fz; s.vLat = vx * rx + vz * rz;
  } else if (s.airTouchT) { s.airFreeT = (s.airFreeT ?? 0) + dt; if (s.airFreeT > 0.35) { s.airTouchT = 0; s.airSlideDir = 0; s.airStuck = 0; s.airFreeT = 0; s.airAx = undefined; s.airAz = undefined; } }
  return hit;
}

/** 32 m spatial hash so a large city grid does not test every collider every step. */
export function indexColliders(cs: readonly Collider[]) {
  const CELL = 32;
  const map = new Map<number, Collider[]>();
  const key = (cx: number, cz: number) => cx * 104857 + cz;
  const add = (c: Collider, x0: number, x1: number, z0: number, z1: number) => {
    for (let cx = Math.floor(x0 / CELL); cx <= Math.floor(x1 / CELL); cx++)
      for (let cz = Math.floor(z0 / CELL); cz <= Math.floor(z1 / CELL); cz++) {
        const k = key(cx, cz); const a = map.get(k); if (a) a.push(c); else map.set(k, [c]);
      }
  };
  for (const c of cs) {
    if (c.kind === 'box') add(c, c.minX, c.maxX, c.minZ, c.maxZ);
    else if (c.kind === 'circle') add(c, c.x - c.r, c.x + c.r, c.z - c.r, c.z + c.r);
    else { const e = Math.hypot(c.hx, c.hz); add(c, c.x - e, c.x + e, c.z - e, c.z + e); }
  }
  // reused scratch (perf: the query runs every physics step; callers must not retain the result across the next query)
  const out: Collider[] = []; const seen = new Set<Collider>();
  return (x: number, z: number, r: number): Collider[] => {
    out.length = 0; seen.clear();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const a = map.get(key(cx, cz)); if (!a) continue;
        for (const c of a) if (!seen.has(c)) { seen.add(c); out.push(c); }
      }
    return out;
  };
}

export function inBounds(x: number, z: number): boolean {
  return x >= WORLD_EXTENT.minX && x <= WORLD_EXTENT.maxX && z >= WORLD_EXTENT.minZ && z <= WORLD_EXTENT.maxZ;
}
export function airborne(s: CarState, v?: WorldVehicle): boolean {
  return (s.y || 0) - groundAt(s.x, s.z, s.y) > FLY_CLEAR && (!v || flies(v));
}

/** t1168u: called right after stepFlight while airborne: keeps the wall-slide velocity for a short time after leaving contact,
 *  otherwise the flight model steers the speed back along the nose (into the wall / back into the corner) and the aircraft jitters in place. */
export function holdAirSlide(s: CarState, dt = STEP): void {
  if (!s.airHold || s.airHold <= 0 || s.airTx === undefined || s.airTz === undefined) return;
  s.airHold -= dt;
  const tx = s.airTx, tz = s.airTz; const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading);
  let vx = fx * s.speed + rx * s.vLat, vz = fz * s.speed + rz * s.vLat;
  const vt = vx * tx + vz * tz; const want = s.airTv ?? 0;
  if (vt < want) { vx += tx * (want - vt); vz += tz * (want - vt); s.speed = vx * fx + vz * fz; s.vLat = vx * rx + vz * rz; }
}
