/**
 * Road to Riches driving-phase coins (David, Nov 26 2026 10:38 PM).
 *
 * After a correct answer the player gets a 6s interactive drive: gold coins start far down the
 * road (from the horizon) and approach. Faster vehicles and a higher Power (engine) level cover
 * more distance and therefore meet more coins (spacing grows much slower than speed, and never
 * inverts so a slower ride would collect more). Pickups use swept proximity (so a fast frame
 * cannot skip a coin). Each coin credits a small amount of real wealth (leaderboard, via the
 * existing server-checked path). Local / no tracking, no PII.
 */
import { MAX_LEVEL, MPH_RANGE, cruiseMps, niceRound, typicalAnswerAt, type RideId } from './road';

/** Interactive driving reward after a correct answer (ms). */
export const DRIVE_PHASE_MS = 6000;
/** After the timer ends, let nearby pickups finish before the next question. */
export const DRIVE_GRACE_MS = 400;
/** Reused coin meshes in the scene (hard cap). */
export const COIN_POOL = 24;
/** Collect radius in metres (generous, accounts for vehicle width). */
export const COIN_RADIUS = 1.85;
/** How far ahead of the vehicle we keep coins spawned (seconds of travel) — near the visible horizon. */
export const SPAWN_HORIZON_S = 5.4;
/** Coins a stock walk collects in a 6s drive; each faster ride, and each Power level, adds at least one more. */
export const TARGET_BASE_COINS = 10;
/** Extra drive-phase speed per Power level: L5 travels 2× as far as L0. */
export const ENGINE_DRIVE_PER_LEVEL = 0.2;
/** All vehicles are faster than cruise during the coin phase; engine scaling stacks on top. */
export const DRIVE_BASE_MUL = 1.4;
/** First coin group starts this many seconds of travel ahead, so coins approach from down the road. */
export const COIN_START_AHEAD_S = 2.4;
/** Fallback if speed is unknown: first group starts this many spacings ahead. */
export const COIN_START_AHEAD_SPACINGS = 4;

/** Lane centres (m) on the playable road; stay well inside the asphalt. */
export const COIN_LANES = [-3, 0, 3] as const;
/** Max lateral offset (m) from the travel-lane centre: stays on the asphalt and fully on-screen. */
export const STEER_X_MAX = 3.2;
/** Coins use the same clamp as the vehicle so trails stay in reach and on the road. */
export const COIN_X_MAX = STEER_X_MAX;

export type CoinPattern = 'line' | 'curve' | 'cluster';
export interface CoinSpot { id: number; /** absolute road travel (m) when the coin is at the vehicle */ travel: number; x: number }

export function clampSteer(v: number): number {
  return Math.max(-1, Math.min(1, v));
}
/** Keep a world-x on the playable lanes (vehicle and coins share this). */
export function clampLaneX(x: number): number {
  return Math.max(-STEER_X_MAX, Math.min(STEER_X_MAX, x));
}
export function steerToX(steer: number): number {
  return clampLaneX(clampSteer(steer) * STEER_X_MAX);
}

/** Driving-phase speed multiplier from the existing Power / engine upgrade (no boost button). */
export function driveSpeedMul(engineLevel = 0): number {
  const L = Math.max(0, Math.min(MAX_LEVEL, Math.floor(engineLevel || 0)));
  return 1 + ENGINE_DRIVE_PER_LEVEL * L;
}
/** Forward speed (m/s) during the 6s drive: a faster-than-cruise base for every ride, then Power on top. */
export function driveMps(mode: RideId, engineLevel = 0): number {
  return cruiseMps(mode, engineLevel) * DRIVE_BASE_MUL * driveSpeedMul(engineLevel);
}

/** Ladder index (walk = 0 … rocket = last); MPH_RANGE is already in strictly increasing stock-speed order. */
export function rideSpeedIndex(mode: RideId): number {
  const i = (Object.keys(MPH_RANGE) as RideId[]).indexOf(mode);
  return Math.max(0, i);
}

/**
 * Coins a clean 6s drive can meet at this ride + Power level. Strictly increases with vehicle
 * tier and with engine: spacing is set so a faster ride never collects fewer coins.
 */
export function coinsInPhase(mode: RideId, engineLevel = 0): number {
  const L = Math.max(0, Math.min(MAX_LEVEL, Math.floor(engineLevel || 0)));
  return TARGET_BASE_COINS + rideSpeedIndex(mode) + L;
}

/**
 * World gap between coins (m). Derived from this ride's current drive speed and coinsInPhase
 * so spacing stays comfortable, grows much slower than speed, and counts stay monotonic.
 */
export function coinSpacing(mode: RideId, engineLevel = 0): number {
  const metres = driveMps(mode, engineLevel) * (DRIVE_PHASE_MS / 1000);
  return Math.max(2.4, metres / coinsInPhase(mode, engineLevel));
}

export function coinStartAhead(spacing: number, speedMps?: number): number {
  if (speedMps && speedMps > 0) return Math.max(spacing * 2, speedMps * COIN_START_AHEAD_S);
  return spacing * COIN_START_AHEAD_SPACINGS;
}

/** How far ahead we pre-lay / keep spawning coins, in metres. */
export function spawnHorizonMetres(spacing: number, speedMps?: number): number {
  const fromSpeed = speedMps && speedMps > 0 ? speedMps * SPAWN_HORIZON_S : 0;
  const fromSpacing = spacing * TARGET_BASE_COINS * (SPAWN_HORIZON_S / (DRIVE_PHASE_MS / 1000));
  return Math.max(spacing * 3, fromSpeed, fromSpacing);
}

/** Fraction of a typical Road answer each coin is worth (0.3% — a full run of coins is a modest % of answer earnings). */
export const COIN_VALUE_FRAC = 0.003;
/** Wealth (and the Road Cash tally) per coin: 0.3% of a typical answer at this fortune, floor $10. */
export function coinValue(fortune: number): number {
  return niceRound(Math.max(10, typicalAnswerAt(Math.max(0, fortune)) * COIN_VALUE_FRAC));
}
/** Honest cap the server also enforces: L5 coins/phase × 10 questions. */
export function maxCoinsPerRun(mode: RideId): number {
  return coinsInPhase(mode, MAX_LEVEL) * 10;
}

export function expectedCash(mode: RideId, engineLevel: number, fortune: number, answers = 10): number {
  return coinsInPhase(mode, engineLevel) * coinValue(fortune) * answers;
}

/** Closest distance from point C to segment AB (2D). */
export function distToSegment(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): number {
  const abx = bx - ax, aby = by - ay;
  const len2 = abx * abx + aby * aby;
  const t = len2 <= 1e-12 ? 0 : Math.max(0, Math.min(1, ((cx - ax) * abx + (cy - ay) * aby) / len2));
  const px = ax + abx * t, py = ay + aby * t;
  return Math.hypot(cx - px, cy - py);
}

/**
 * Swept proximity: the vehicle moved from (x0, travel0) to (x1, travel1). True if that path
 * comes within `radius` of the coin (so a large frame step cannot skip it).
 */
export function sweptHit(x0: number, travel0: number, x1: number, travel1: number, coinX: number, coinTravel: number, radius = COIN_RADIUS): boolean {
  return distToSegment(x0, travel0, x1, travel1, coinX, coinTravel) <= radius;
}

function laneAt(i: number, lanes: readonly number[] = COIN_LANES): number {
  const n = lanes.length;
  return lanes[((i % n) + n) % n];
}

/**
 * One intentional group starting at `fromTravel`, coins spaced by `spacing`.
 * line = same lane; curve = ease to a neighbour lane; cluster = a tight 3-pack in one lane.
 */
export function spawnPattern(
  fromTravel: number,
  spacing: number,
  kind: CoinPattern,
  rand: () => number,
  id0: number,
): CoinSpot[] {
  // most lines stay near the centre so a casual steer still collects several; curves/clusters may leave the middle
  const mid = kind === 'line' && rand() < 0.65 ? 0 : (COIN_LANES[Math.floor(rand() * COIN_LANES.length)] ?? 0);
  const out: CoinSpot[] = [];
  if (kind === 'cluster') {
    const n = 3;
    const tight = spacing * 0.45;
    for (let i = 0; i < n; i++) out.push({ id: id0 + i, travel: fromTravel + i * tight, x: mid });
    return out;
  }
  const n = kind === 'curve' ? 5 : 4;
  const end = kind === 'curve' ? laneAt(COIN_LANES.indexOf(mid as typeof COIN_LANES[number]) + (rand() < 0.5 ? 1 : -1)) : mid;
  for (let i = 0; i < n; i++) {
    const u = n <= 1 ? 0 : i / (n - 1);
    const ease = u * u * (3 - 2 * u);
    const x = mid + (end - mid) * ease;
    out.push({ id: id0 + i, travel: fromTravel + i * spacing, x: clampLaneX(x) });
  }
  return out;
}

export function pickPattern(rand: () => number): CoinPattern {
  const r = rand();
  return r < 0.45 ? 'line' : r < 0.8 ? 'curve' : 'cluster';
}

export interface CoinPhaseState {
  startTravel: number;
  travel: number;
  x: number;
  elapsedMs: number;
  spawning: boolean;
  ended: boolean;
  nextSpawnAt: number;
  nextId: number;
  coins: CoinSpot[];
  collectedIds: number[];
  spacing: number;
  value: number;
  collectedValue: number;
}

export function spawnCenterLine(fromTravel: number, spacing: number, id0: number, n = 4): CoinSpot[] {
  return Array.from({ length: n }, (_, i) => ({ id: id0 + i, travel: fromTravel + i * spacing, x: 0 }));
}

export function createPhase(opts: { travel: number; spacing: number; value: number; rand?: () => number; speedMps?: number }): CoinPhaseState {
  const rand = opts.rand ?? Math.random;
  const startAhead = coinStartAhead(opts.spacing, opts.speedMps);
  const first = spawnCenterLine(opts.travel + startAhead, opts.spacing, 1);
  const last = first[first.length - 1]?.travel ?? opts.travel + startAhead;
  const s: CoinPhaseState = {
    startTravel: opts.travel,
    travel: opts.travel,
    x: 0,
    elapsedMs: 0,
    spawning: true,
    ended: false,
    nextSpawnAt: last + opts.spacing * 1.15,
    nextId: first.length + 1,
    coins: first,
    collectedIds: [],
    spacing: opts.spacing,
    value: opts.value,
    collectedValue: 0,
  };
  // Pre-lay groups out to the horizon so coins are already visible in the distance at t=0.
  const horizon = opts.travel + spawnHorizonMetres(opts.spacing, opts.speedMps);
  let guard = 0;
  while (s.nextSpawnAt < horizon && s.coins.length < COIN_POOL && guard++ < 16) {
    const group = spawnPattern(s.nextSpawnAt, s.spacing, pickPattern(rand), rand, s.nextId);
    const room = COIN_POOL - s.coins.length;
    const add = group.slice(0, Math.max(0, room));
    s.coins.push(...add);
    s.nextId += group.length;
    const tail = add[add.length - 1]?.travel ?? s.nextSpawnAt;
    s.nextSpawnAt = tail + s.spacing * (1.05 + rand() * 0.4);
  }
  return s;
}

export interface PhaseStep {
  collected: CoinSpot[];
  /** Wealth just awarded (sum of collected this step). */
  cash: number;
  ended: boolean;
}

/**
 * Advance the phase: move the vehicle, spawn up to the horizon while the 6s window is open,
 * collect with swept collision, despawn coins behind the vehicle, and finish after the grace period.
 */
export function stepPhase(
  s: CoinPhaseState,
  dtMs: number,
  speedMps: number,
  steerX: number,
  opts: { paused?: boolean; rand?: () => number } = {},
): PhaseStep {
  if (s.ended) return { collected: [], cash: 0, ended: true };
  if (opts.paused) return { collected: [], cash: 0, ended: false };
  const rand = opts.rand ?? Math.random;
  const dt = Math.max(0, dtMs) / 1000;
  const prevT = s.travel;
  const prevX = s.x;
  s.travel += Math.max(0, speedMps) * dt;
  s.x = clampLaneX(steerX);
  s.elapsedMs += Math.max(0, dtMs);

  if (s.spawning && s.elapsedMs >= DRIVE_PHASE_MS) s.spawning = false;

  if (s.spawning) {
    const horizon = s.travel + Math.max(s.spacing * 3, speedMps * SPAWN_HORIZON_S);
    let guard = 0;
    while (s.nextSpawnAt < horizon && s.coins.length < COIN_POOL && guard++ < 16) {
      const group = spawnPattern(s.nextSpawnAt, s.spacing, pickPattern(rand), rand, s.nextId);
      const room = COIN_POOL - s.coins.length;
      const add = group.slice(0, Math.max(0, room));
      s.coins.push(...add);
      s.nextId += group.length;
      const last = add[add.length - 1]?.travel ?? s.nextSpawnAt;
      s.nextSpawnAt = last + s.spacing * (1.05 + rand() * 0.4);
    }
  }

  const collected: CoinSpot[] = [];
  const keep: CoinSpot[] = [];
  for (const c of s.coins) {
    if (c.travel < s.travel - 4) continue; // despawn behind
    if (sweptHit(prevX, prevT, s.x, s.travel, c.x, c.travel)) collected.push(c);
    else keep.push(c);
  }
  s.coins = keep;
  if (collected.length) {
    s.collectedIds.push(...collected.map((c) => c.id));
    s.collectedValue += collected.length * s.value;
  }

  if (!s.spawning && s.elapsedMs >= DRIVE_PHASE_MS + DRIVE_GRACE_MS) s.ended = true;
  return { collected, cash: collected.length * s.value, ended: s.ended };
}
