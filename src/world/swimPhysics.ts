/**
 * Universal Depth-Based Wading, Automatic Swimming, 3D Diving & Climb-Out Physics (Phase B / AYE-135).
 * Depth thresholds (character height ~1.75m):
 *   < 0.05m        : dry
 *   0.05m - 0.35m  : ankle (normal walk speed * 0.93, foot splashes & small ripples)
 *   0.35m - 0.75m  : knee  (moderate slowdown * 0.72, leg splashes & medium ripples)
 *   0.75m - 1.15m  : waist (slower wading * 0.50, wading posture & water wakes)
 *   > 1.15m        : swim  (automatic smooth transition to swimming; buoyancy at waterline)
 *   >= 1.60m + DIVE: dive  (3D underwater swimming, oxygen meter with gentle auto-surface)
 */
import type { CarState, DriveInput } from './physics';
import { sampleWaterAt, type WaterSample } from './waterSystem';

export type WaterPosture = 'dry' | 'ankle' | 'knee' | 'waist' | 'tread' | 'swim' | 'fast-swim' | 'dive' | 'climb';

export interface SwimState {
  posture: WaterPosture;
  inWater: boolean;
  swimming: boolean;
  underwater: boolean;
  /** Depth of water at player position (m) */
  depth: number;
  /** Water surface elevation (m) */
  surfaceY: number;
  /** Current submergence below surfaceY (m) when diving */
  submergeDepth: number;
  /** Oxygen 0..1 (1 = full) */
  oxygen: number;
  /** True when near a pool edge or marina dock ladder and able to climb out */
  canClimbOut: boolean;
  /** True when deep enough (>= 1.6m) to dive */
  canDive: boolean;
  /** Active climb-out animation timer */
  climbTimer: number;
  climbStartX: number;
  climbStartY: number;
  climbStartZ: number;
  climbEndX: number;
  climbEndY: number;
  climbEndZ: number;
  sample: WaterSample;
}

export function createSwimState(): SwimState {
  return {
    posture: 'dry',
    inWater: false,
    swimming: false,
    underwater: false,
    depth: 0,
    surfaceY: -1.2,
    submergeDepth: 0,
    oxygen: 1,
    canClimbOut: false,
    canDive: false,
    climbTimer: 0,
    climbStartX: 0, climbStartY: 0, climbStartZ: 0,
    climbEndX: 0, climbEndY: 0, climbEndZ: 0,
    sample: { inWater: false, surfaceY: -1.2, floorY: 0, depth: 0, kind: 'ocean' },
  };
}

export interface SwimInput {
  dive: boolean;
  surface: boolean;
  climb: boolean;
}

/** Speed multiplier when walking/wading on foot in shallow water */
export function wadingSpeedMul(posture: WaterPosture): number {
  if (posture === 'ankle') return 0.92;
  if (posture === 'knee') return 0.72;
  if (posture === 'waist') return 0.50;
  return 1.0;
}

/** Initiate a clean climb-out onto a nearby pool deck or marina pier */
export function triggerClimbOut(cur: CarState, st: SwimState): boolean {
  const s = st.sample;
  if (!st.inWater || s.deckY === undefined || s.exitDirX === undefined || s.exitDirZ === undefined) return false;
  const dist = (s.edgeDist ?? 99);
  if (dist > 2.4) return false;
  st.climbTimer = 0.36;
  st.climbStartX = cur.x;
  st.climbStartY = cur.y;
  st.climbStartZ = cur.z;
  const push = Math.max(0.85, dist + 0.75);
  st.climbEndX = cur.x + s.exitDirX * push;
  st.climbEndY = s.deckY + 0.04;
  st.climbEndZ = cur.z + s.exitDirZ * push;
  st.swimming = false;
  st.underwater = false;
  st.submergeDepth = 0;
  st.posture = 'climb';
  cur.speed = 0;
  cur.vy = 0;
  return true;
}

/**
 * Step water state & swimming/diving movement for on-foot player.
 * Returns true if swimPhysics took full control of cur movement this step (swimming/diving/climbing),
 * or false if regular stepFoot should run (with wadingSpeedMul applied for shallow water).
 */
export function stepSwim(
  cur: CarState,
  inp: DriveInput,
  swimInp: SwimInput,
  st: SwimState,
  dt: number,
  t: number,
): boolean {
  // Handle active climb-out interpolation
  if (st.climbTimer > 0) {
    st.climbTimer = Math.max(0, st.climbTimer - dt);
    const u = 1 - st.climbTimer / 0.36;
    const ease = u * u * (3 - 2 * u);
    cur.x = st.climbStartX + (st.climbEndX - st.climbStartX) * ease;
    cur.z = st.climbStartZ + (st.climbEndZ - st.climbStartZ) * ease;
    // Slight arc over the pool/dock coping so feet never clip the edge
    cur.y = st.climbStartY + (st.climbEndY - st.climbStartY) * ease + Math.sin(u * Math.PI) * 0.28;
    cur.vy = 0;
    st.posture = st.climbTimer > 0 ? 'climb' : 'dry';
    st.inWater = st.climbTimer > 0;
    return true;
  }

  const sample = sampleWaterAt(cur.x, cur.z, cur.y, t);
  st.sample = sample;
  st.surfaceY = sample.surfaceY;
  st.depth = sample.depth;
  st.inWater = sample.inWater;

  if (!sample.inWater || sample.depth < 0.05) {
    st.posture = 'dry';
    st.swimming = false;
    st.underwater = false;
    st.submergeDepth = 0;
    st.canClimbOut = false;
    st.canDive = false;
    st.oxygen = Math.min(1, st.oxygen + dt * 0.45);
    return false;
  }

  // Hysteresis at 1.15m entry / 1.06m exit so shorelines never flicker between wading & swimming
  const swimEnter = 1.15;
  const swimExit = 1.06;
  const shouldSwim = st.swimming ? sample.depth > swimExit : sample.depth > swimEnter;

  st.canClimbOut = sample.deckY !== undefined && (sample.edgeDist ?? 99) < 2.2;
  st.canDive = shouldSwim && sample.depth >= 1.6;

  // Explicit climb-out trigger
  if (swimInp.climb && st.canClimbOut) {
    return triggerClimbOut(cur, st);
  }

  // Shallow water: ankle / knee / waist wading — let stepFoot handle walking with depth slowdown
  if (!shouldSwim) {
    st.swimming = false;
    st.underwater = false;
    st.submergeDepth = 0;
    st.oxygen = Math.min(1, st.oxygen + dt * 0.35);
    if (sample.depth < 0.35) st.posture = 'ankle';
    else if (sample.depth < 0.75) st.posture = 'knee';
    else st.posture = 'waist';
    return false;
  }

  // ---- Deep Water: Swimming & 3D Diving
  st.swimming = true;

  // Auto-climb out onto low pool deck when pushing directly against the pool edge at surface
  const mag = Math.hypot(inp.mx, inp.mz);
  if (!st.underwater && sample.kind === 'pool' && (sample.edgeDist ?? 99) < 0.55 && mag > 0.45 && sample.exitDirX !== undefined && sample.exitDirZ !== undefined) {
    const dot = (inp.mx * sample.exitDirX + inp.mz * sample.exitDirZ) / mag;
    if (dot > 0.55) {
      return triggerClimbOut(cur, st);
    }
  }

  // Diving & surfacing vertical control
  const maxSubmerge = Math.max(0, Math.min(sample.depth - 0.65, 7.5));
  if (swimInp.dive && st.canDive && st.oxygen > 0.08) {
    st.underwater = true;
    st.submergeDepth = Math.min(maxSubmerge, st.submergeDepth + 2.35 * dt);
  } else if (swimInp.surface || inp.jump) {
    st.submergeDepth = Math.max(0, st.submergeDepth - 3.1 * dt);
    if (st.submergeDepth <= 0.15) {
      st.submergeDepth = 0;
      st.underwater = false;
    }
  } else if (st.underwater) {
    // Hold depth gently while underwater; clamp to seabed
    if (st.submergeDepth > maxSubmerge) st.submergeDepth = maxSubmerge;
    if (maxSubmerge < 0.55) {
      st.underwater = false;
      st.submergeDepth = 0;
    }
  }

  // Oxygen / breath management (gentle auto-surface at 0% so player can never die/get trapped)
  if (st.underwater) {
    st.oxygen = Math.max(0, st.oxygen - dt / 36);
    if (st.oxygen <= 0.01) {
      st.submergeDepth = Math.max(0, st.submergeDepth - 3.4 * dt);
      if (st.submergeDepth <= 0.12) {
        st.submergeDepth = 0;
        st.underwater = false;
      }
    }
  } else {
    st.oxygen = Math.min(1, st.oxygen + dt * 0.42);
  }

  // Horizontal swimming movement (camera-relative mx, mz)
  const swimTop = st.underwater ? (inp.boosting ? 5.6 : 3.9) : (inp.boosting ? 6.4 : 4.2);
  const wantSpeed = Math.min(1, mag) * swimTop;

  if (mag > 0.08) {
    const wantH = Math.atan2(-inp.mx, -inp.mz);
    let dh = wantH - cur.heading;
    dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    cur.heading += dh * Math.min(1, dt * 6.5);
  }

  const dragRate = mag > 0.08 ? 4.5 : 3.2;
  cur.speed += (wantSpeed - cur.speed) * Math.min(1, dt * dragRate);
  cur.vLat *= Math.max(0, 1 - dt * 5);

  const fx = -Math.sin(cur.heading);
  const fz = -Math.cos(cur.heading);
  const nx = cur.x + fx * cur.speed * dt;
  const nz = cur.z + fz * cur.speed * dt;

  // Keep swimmer inside pool walls if swimming inside a pool (unless climbing out!)
  if (sample.kind === 'pool') {
    const nextSample = sampleWaterAt(nx, nz, cur.y, t);
    if (nextSample.inWater && nextSample.kind === 'pool') {
      cur.x = nx;
      cur.z = nz;
    } else {
      // Gently stop at pool rim (pushing into it triggers auto-climb above)
      cur.speed *= 0.35;
    }
  } else {
    cur.x = nx;
    cur.z = nz;
  }

  // Buoyancy vertical target:
  // At surface: character height ~1.75m -> place root at surfaceY - 1.18m so head & shoulders float cleanly at waterline!
  // Underwater: descend smoothly by submergeDepth, never clipping below floorY + 0.15m.
  const bob = st.underwater ? 0 : Math.sin(t * 2.45) * 0.055;
  const isStroke = !st.underwater && cur.speed > 0.65;
  const waterlineOffset = st.underwater ? 1.15 + st.submergeDepth : isStroke ? 0.62 : 1.22;
  const targetY = Math.max(sample.floorY + 0.15, sample.surfaceY - waterlineOffset + bob);
  cur.y += (targetY - cur.y) * Math.min(1, dt * 8.5);
  cur.vy = 0;

  if (st.underwater) st.posture = 'dive';
  else if (cur.speed > 0.65) st.posture = 'swim';
  else st.posture = 'tread';

  return true;
}
