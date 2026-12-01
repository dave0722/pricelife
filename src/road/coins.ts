/**
 * Road to Riches driving-phase coins (David, Nov 26 2026 10:38 PM).
 *
 * After a correct answer the player gets an 8s interactive drive: gold coins start far down the
 * road (from the horizon) and approach. Faster vehicles and a higher Power (engine) level cover
 * more distance and therefore meet more coins (spacing grows much slower than speed, and never
 * inverts so a slower ride would collect more). Pickups use swept proximity (so a fast frame
 * cannot skip a coin). Each coin credits a small amount of real wealth (leaderboard, via the
 * existing server-checked path). Local / no tracking, no PII.
 */
import { AIR_PACE_RIDE, AIR_STREAM, MAX_LEVEL, MPH_RANGE, niceRound, streamMps, typicalAnswerAt, type RideId } from './road';
import { airHalfSpan } from './vehicles';

/** Interactive driving reward after a correct answer (ms). */
export const DRIVE_PHASE_MS = 10000; // 10s per drive, every vehicle (David, Nov 28 9:56 PM; was 8s, 6s before). Coin spacing is NOT rescaled: the longer drive simply meets more coins (he asked for it)
/** After the timer ends, let nearby pickups finish before the next question. */
export const DRIVE_GRACE_MS = 400;

/** wall-clock drive failsafe (slow devices): the extra real time after the drive + grace before the scene ends a drive itself */
export const DRIVE_WALL_SLACK_MS = 2500;
/** a frame gap longer than this (tab hidden, a debugger, a long stall) is not drive time: the failsafe never fires on a resume */
export const DRIVE_WALL_STALL_MS = 1000;
/** Wall clock for one drive. `start` is stamped on the first frame the drive actually runs (not at reveal / warm-up); paused
 * time and stalls do not count. Due only once real time passes start + the drive's current length (10 s, 20 s after the
 * boost coin) + grace + 2.5 s, so it can never cut a drive short; the sim's own clock normally ends it first. */
export interface DriveWall { start: number; last: number; held: number }
export function newDriveWall(): DriveWall { return { start: -1, last: -1, held: 0 }; }
export function tickDriveWall(w: DriveWall, now: number, paused: boolean): void {
  if (w.start < 0) { w.start = now; w.last = now; return; }
  const gap = now - w.last; w.last = now;
  if (paused) w.held += gap; else if (gap > DRIVE_WALL_STALL_MS) w.held += gap - DRIVE_WALL_STALL_MS;
}
export function driveWallMs(w: DriveWall): number { return w.start < 0 ? 0 : w.last - w.start - w.held; }
export function driveWallDue(w: DriveWall, phaseMs: number): boolean { return driveWallMs(w) > phaseMs + DRIVE_GRACE_MS + DRIVE_WALL_SLACK_MS; }
/** Reused coin meshes in the scene (hard cap). */
export const COIN_POOL = 24;
/** Collect radius in metres (generous, accounts for vehicle width). */
export const COIN_RADIUS = 2.4; // was 1.85: coins are easier to grab (David, Nov 28 1:41 PM)
/**
 * Minimum aircraft pickup radius (David, Nov 29 2:00 AM: "Some coins arent collecting at higher speeds"). Air coins are drawn 1.45x
 * bigger (AIR_COIN_SCALE: body 0.81 m, not 0.56 m) and a fast ride's rows are pairs 2.3 m apart (AIR_PAIR_DX), so at 2.4 m the mate of
 * a pair was only taken when the ride sat within ~0.1 m of its row mate. This floor grows by the coin's extra drawn size
 * (0.558 x 0.45 = 0.25 m). Wide-wing aircraft then use their visible half-span (airPickupRadius) so a coin under a wingtip is taken;
 * a coin far outside the wing is not. Coin values, layout and the per-drive caps are unchanged.
 */
export const AIR_COIN_RADIUS = 2.65;
/** the boost coin is drawn ~1.6x a gold coin (scene: disc 0.5 m x 1.9), so its pickup reaches that much further (+0.35 m) */
export const BOOST_COIN_EXTRA = 0.35;
/** pickup radius for this aircraft: at least AIR_COIN_RADIUS, and at least the visible wingtip / Chinook rotor-tip half-span */
export function airPickupRadius(ride?: RideId): number {
  return Math.max(AIR_COIN_RADIUS, ride ? airHalfSpan(ride) : 0);
}
/** pickup radius for one coin on this ride (ground / air), matching the coin's drawn size or the aircraft's wing reach */
export function pickupRadius(air: boolean | undefined, boost?: boolean, ride?: RideId): number {
  return (air ? airPickupRadius(ride) : COIN_RADIUS) + (boost ? BOOST_COIN_EXTRA : 0);
}
/** How far ahead of the vehicle we keep coins spawned (seconds of travel) — near the visible horizon. */
export const SPAWN_HORIZON_S = 5.4;
/** Coins a stock walk collects in one drive; each faster ride, and each Power level, adds at least one more. */
export const TARGET_BASE_COINS = 10;
/** Extra drive-phase speed per Power level: L5 travels 2× as far as L0. */
export const ENGINE_DRIVE_PER_LEVEL = 0.2;
/** All vehicles are faster than cruise during the coin phase; engine scaling stacks on top. */
export const DRIVE_BASE_MUL = 1.4;
/** First coin group starts this many seconds of travel ahead, so coins approach from down the road. */
export const COIN_START_AHEAD_S = 2.4;
/** Fallback if speed is unknown: first group starts this many spacings ahead. */
export const COIN_START_AHEAD_SPACINGS = 4;

/**
 * Coin drawing (scene): how far ahead a coin starts to show, and the distance over which it grows to full size.
 * David, Nov 29: coins were tiny until ~0.6 s away at 215 m/s. They now appear 2.4 s out (was 1.8 s) and reach a readable
 * full size at least COIN_CLEAR_S before contact. Layout / values unchanged: this is scale and fade only.
 */
export const COIN_CLEAR_S = 1.2;
/** lathe body radius (m) in scene.ts, before AIR_COIN_SCALE */
export const COIN_BODY_R = 0.558;
/** air coins are drawn this much bigger so they read from the chase camera; one size for every aircraft (pairs must not touch) */
export const AIR_COIN_SCALE = 1.45;
const COIN_SCALE_FULL = 1.05;
/** seconds of travel at which a coin first appears, at speed (was 1.8) */
const COIN_SEE_S = 2.4;
/** at high speed, world scale holds the apparent size of a full coin this many seconds out, capped so a pair keeps a gap */
const COIN_READ_S = 0.85;

/** How far ahead (m) coins start to show, and the grow-in distance, at this speed. */
export function coinSight(speedMps: number): { see: number; grow: number } {
  const v = Math.max(0, speedMps);
  const see = Math.max(160, v * COIN_SEE_S);
  const fullAt = Math.max(80, v * COIN_CLEAR_S);
  return { see, grow: Math.max(50, see - fullAt) };
}

/**
 * World-space scale for a coin `aheadM` metres in front of the ride (0 behind or at the ride). Speed-scales the
 * minimum size so a coin is already at a readable full size COIN_CLEAR_S before contact at 215 m/s, without a
 * pair overlapping (AIR_PAIR_DX / PAIR_DX) and without shrinking as it comes in.
 */
export function coinDrawScale(aheadM: number, speedMps: number, air: boolean): number {
  const { see, grow } = coinSight(speedMps);
  const fade = Math.min(1, Math.max(0, (see - aheadM) / grow));
  if (fade <= 0) return 0;
  const full = COIN_SCALE_FULL * (air ? AIR_COIN_SCALE : 1);
  const v = Math.max(0, speedMps);
  // Constant (speed-based) bump: at 215 m/s a 1.2 s coin matches the apparent size of a natural coin ~0.85 s out,
  // capped so two paired bodies keep a >= 0.25 m gap. The bump holds through contact (no shrink-on-approach).
  const k = v <= 0 ? 1 : Math.min(COIN_CLEAR_S / COIN_READ_S, 1 + Math.max(0, v - 80) / 400);
  const gap = 0.25;
  const pairMax = ((air ? AIR_PAIR_DX : PAIR_DX) - gap) / (2 * COIN_BODY_R);
  const cap = Math.min(pairMax, full * k);
  // ease-out: fatten quickly after appearing so they are not specks for most of the approach
  const ease = 1 - (1 - fade) * (1 - fade);
  return cap * ease;
}

/**
 * Reaction window between coin rows at drive speed (s), David Nov 28 12:14 PM: "make sure the coins are spaced enough
 * with the new speed". Rows along the path are never closer than this many seconds of travel; where the pay spacing
 * would be tighter (faster rides), some rows carry a second coin beside the first (one steer collects both) so the
 * coins per drive, and so the server-booked pay, stay the same. No tight clusters at speed.
 */
export const MIN_COIN_GAP_S = 0.55;
/** a paired coin sits this far beside its row mate (both inside COIN_RADIUS of the point between them) */
export const PAIR_DX = 1.6;
/** in the air the coins are drawn bigger (scene: AIR_COIN_SCALE), so a pair sits further apart: never touching (David, Nov 29 1:06 AM) */
export const AIR_PAIR_DX = 2.3; // one grab: AIR_COIN_RADIUS 2.65 around either coin covers its mate with room to spare; a clear ~0.7 m gap between the two bodies
/** Row gap (m) and the share of rows that carry a pair, for a pay spacing at a drive speed. */
export function coinRows(spacing: number, speedMps?: number): { gap: number; pair: number } {
  const gap = Math.max(spacing, (speedMps ?? 0) * MIN_COIN_GAP_S);
  return { gap, pair: Math.max(0, Math.min(1, gap / spacing - 1)) };
}

/**
 * BOOST COIN (David, Nov 28 2026 8:52 PM): "Have a random coin from 1/10 questions boost speed and double the time. Make sure
 * there are enough coins for the double time." About 1 drive in 10 (a seeded random per drive) lays ONE special coin; taking it
 * speeds the ride up and doubles THAT drive's coin phase (8 s -> 16 s). Rows keep spawning through the extra time with the same
 * spacing rules, scaled by the speed-up so the time between rows (>= 0.55 s) and the coins per second are unchanged.
 */
export const BOOST_CHANCE = 0.4; // David: 4 drives in 10 (was 0.1)
/** David, Nov 28 9:56 PM: every drive lasts 10 s and a boost drive 20 s in total (the boost coin doubles THAT drive), whenever the coin is taken */
export const BOOST_TIME_MUL = 2;
export const BOOST_DRIVE_MS = DRIVE_PHASE_MS * BOOST_TIME_MUL;
/** the drive speeds up by this much once the boost coin is taken */
export const BOOST_SPEED_MUL = 1.25;
/** the boost coin comes by this many seconds into the drive (a window the first pre-laid rows always cover) */
export const BOOST_AT_S: readonly [number, number] = [2.6, 4.4];
/** small seeded RNG (mulberry32): the same seed always rolls the same drives (tests, QA) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** does this drive carry the boost coin? one roll per drive */
export function rollBoostDrive(rand: () => number, chance = BOOST_CHANCE): boolean { return rand() < chance; }

/**
 * RANDOM SIDEWAYS COINS (David, Nov 28 2026 8:52 PM: "make sure coins are spread enough randomly so you have to move to get
 * them"). Rows jump across the whole steerable width, zig-zag and alternate sides, but never farther than the ride can steer in
 * the time between the rows. The steer rate is the hand: a full lane-to-lane swing (6.4 m) takes ~0.8 s.
 */
export const STEER_RATE_MPS = 11; // was 8: road rides follow the finger faster
/** a row moves at least this far sideways (just over the 2.4 m pickup radius) so one spot can't collect two rows */
export const LATERAL_MIN_STEP = 3.5; // was 3.0 (re-tuned for STEER_RATE_MPS 11)
/** the farthest sideways jump (m) the ride can make in `dtS` seconds */
export function lateralReach(dtS: number, air = false): number { return Math.min((air ? AIR_X_MAX : COIN_X_MAX) * 2, (air ? AIR_STEER_RATE_MPS : STEER_RATE_MPS) * Math.max(0, dtS)); }
/**
 * AIRCRAFT CONTROL (David, Nov 28 9:55 PM: "Helicopter needs to be easier to control around the screen"): every aircraft steers wider
 * (+-4.8 m, not the road's +-3.2), follows the finger faster (1/s: 15 vs the road's 8 = ~0.07 s to close most of the gap, no overshoot)
 * and climbs / descends faster (coins.ts AIR_CLIMB). A hand moves ~12 m/s sideways (full width in 0.8 s). Coins use the same width and rate.
 */
export const AIR_X_MAX = 4.8;
export const AIR_STEER_RATE_MPS = 16.5; // was 12: the full ±4.8 m width (9.6 m) takes the ground's 0.58 s (6.4 m at 11 m/s)
export const AIR_STEER_K = 15;
export const GROUND_STEER_K = 14; // was 8
/** aircraft rows jump at least this far sideways (the pickup is 2.4 m, the width is 9.6 m): clear zig-zags */
export const AIR_LATERAL_MIN_STEP = 3.4
/**
 * the next row's x after `prevX` (David, Nov 28 9:57 PM: "a little harder to get, spread side to side and random"): the side is a
 * random draw weighted by the room on each side (so it is not a strict left-right-left), most jumps run 70-100% of what the steer rate
 * covers in the row gap (near, never over, the cap), some are shorter, and it never leaves the road. `dir` forces a side.
 */
export function nextLateral(prevX: number, dtS: number, rand: () => number, minStep = LATERAL_MIN_STEP, dir?: 1 | -1, air = false): number {
  const X = air ? AIR_X_MAX : COIN_X_MAX; if (air && minStep === LATERAL_MIN_STEP) minStep = AIR_LATERAL_MIN_STEP;
  const cap = lateralReach(dtS, air) * 0.97, lo = Math.min(minStep, cap);
  const room = (k: 1 | -1) => (k > 0 ? X - prevX : prevX + X);
  const rp = room(1), rn = room(-1);
  let d: 1 | -1 = dir ?? (rand() < rp / Math.max(1e-9, rp + rn) ? 1 : -1);
  if (room(d) < lo) d = (d > 0 ? -1 : 1);
  const hi = Math.min(cap, room(d));
  let step: number;
  if (hi <= lo) step = hi; else { const big = rand() < 0.72; const from = big ? Math.max(lo, hi * 0.7) : Math.min(lo, 1.8); step = from + rand() * (hi - from); } // now and then a short hop, so the side can repeat
  return clampLaneX(prevX + d * step, air);
}

/** Lane centres (m) on the playable road; stay well inside the asphalt. */
export const COIN_LANES = [-3, 0, 3] as const;
/** Max lateral offset (m) from the travel-lane centre: stays on the asphalt and fully on-screen. */
export const STEER_X_MAX = 3.2;
/** Coins use the same clamp as the vehicle so trails stay in reach and on the road. */
export const COIN_X_MAX = STEER_X_MAX;

export type CoinPattern = 'line' | 'curve' | 'cluster';
export interface CoinSpot { id: number; /** absolute road travel (m) when the coin is at the vehicle */ travel: number; x: number; /** aircraft: height band above the ground (m AGL) the coin floats at; unset on the ground */ y?: number; /** the one special BOOST coin of a boost drive (about 1 in 10): speed up + double the coin time */ boost?: boolean; /** part of the drive's fixed coin set (CoinPhaseState.baseEnd) */ base?: boolean }

/**
 * LOW-ALTITUDE FLIGHT (David, Nov 28 2026 7:08 / 7:09 PM): every aircraft flies 15-40 ft above the ground instead of 560 m,
 * and its coins float in 2-3 height bands above the terrain (skim ~6 ft, cruise ~18 ft, climb ~38 ft since Nov 28 11:38 PM; was 8 / 25 / 50). Heights in metres
 * above the ground under the ride (AGL). `min` is the hard clearance (~5 ft); `max` is how high an active climb can go.
 */
// David, Nov 28 11:38 PM: air coins a little lower: bands 8 / 25 / 50 ft -> 6 / 18 / 38 ft (cruise = the mid band, so mid
// coins line up). At 18 ft every aircraft up to ~4 m tall passes UNDER the neon gantries (10.5 m clear) at cruise: no hop.
// max: just above the top coin band (was 30 m / 98 ft: a diagonal steer drag could lift the ride far above every coin; David, Nov 29 1:06 AM)
// David, Nov 30 11:06 PM ("most of the coins when flying are just above the road, need some higher like before and more
// random"): a fourth band between cruise and climb (~28 ft), the band chain wanders again and leans upward, and each row
// gets a small random height offset (AIR_JITTER, well inside the 2.65 m air pickup)
export const AIR_AGL = { min: 1.5, skim: 1.8, def: 5.5, upper: 8.6, high: 11.6, max: 13 } as const;
/** each air row's random height offset (m, +-): a hash of its travel, so it costs no draws from the seeded stream */
export const AIR_JITTER = 0.6;
/** the coin bands, low to high */
export const AIR_BANDS: readonly number[] = [AIR_AGL.skim, AIR_AGL.def, AIR_AGL.upper, AIR_AGL.high];
/** the aircraft's real vertical performance (m/s, m/s^2) and how hard it homes on the chosen height (1/s): the scene and the coin spacing share it */
export const AIR_CLIMB = { vMax: 20, acc: 90, k: 7 } as const; // David, Nov 28 9:55 PM: quicker, tighter height response (was 14 / 40 / 3.5)
/** climb input (-1 = skim the deck … 0 = cruise … 1 = full climb) to the height it holds (m AGL) */
const CLIMB_KNOTS: readonly [number, number][] = [[-1, AIR_AGL.min], [-0.75, AIR_AGL.skim], [0, AIR_AGL.def], [0.2, AIR_AGL.upper], [0.4, AIR_AGL.high], [1, AIR_AGL.max]];
export function climbToAgl(c: number): number {
  const v = Math.max(-1, Math.min(1, c));
  for (let i = 1; i < CLIMB_KNOTS.length; i++) { const [c0, a0] = CLIMB_KNOTS[i - 1], [c1, a1] = CLIMB_KNOTS[i]; if (v <= c1) return a0 + ((v - c0) / (c1 - c0)) * (a1 - a0); }
  return AIR_AGL.max;
}
/** the keyboard climb steps (W / S, up / down): each press moves one stop */
export const CLIMB_STOPS: readonly number[] = CLIMB_KNOTS.map(([c]) => c);
/** one step of the altitude hold: eases toward `target` within the climb rate and acceleration (no overshoot jitter) */
export function climbStep(h: number, v: number, target: number, dt: number): [number, number] {
  const want = Math.max(-AIR_CLIMB.vMax, Math.min(AIR_CLIMB.vMax, (target - h) * AIR_CLIMB.k));
  const dv = Math.max(-AIR_CLIMB.acc * dt, Math.min(AIR_CLIMB.acc * dt, want - v)); v += dv; h += v * dt;
  return [Math.max(AIR_AGL.min, h), v];
}
const shiftCache = new Map<number, number>();
/** seconds the altitude hold really needs to move `dy` metres and settle within reach of a coin (simulated, cached) */
export function bandShiftS(dy: number): number {
  const key = Math.round(Math.abs(dy) * 100); const hit = shiftCache.get(key); if (hit != null) return hit;
  let h = 0, v = 0, t = 0; const goal = Math.abs(dy), dt = 1 / 120;
  while (Math.abs(goal - h) > 0.6 && t < 10) { [h, v] = climbStep(h + AIR_AGL.min, v, goal + AIR_AGL.min, dt); h -= AIR_AGL.min; t += dt; }
  const s = t + 0.2; shiftCache.set(key, s); return s; // + a beat to read the next row
}

export function clampSteer(v: number): number {
  return Math.max(-1, Math.min(1, v));
}
/** Keep a world-x on the playable lanes (vehicle and coins share this). */
export function clampLaneX(x: number, air = false): number {
  const m = air ? AIR_X_MAX : STEER_X_MAX; return Math.max(-m, Math.min(m, x));
}
export function steerToX(steer: number, air = false): number {
  return clampLaneX(clampSteer(steer) * (air ? AIR_X_MAX : STEER_X_MAX), air);
}

/** Driving-phase speed multiplier from the existing Power / engine upgrade (no boost button). */
export function driveSpeedMul(engineLevel = 0): number {
  const L = Math.max(0, Math.min(MAX_LEVEL, Math.floor(engineLevel || 0)));
  return 1 + ENGINE_DRIVE_PER_LEVEL * L;
}
/** Forward speed (m/s) during the drive: a faster-than-cruise base for every ride, then Power on top. */
export function driveMps(mode: RideId, engineLevel = 0): number {
  return streamMps(mode, engineLevel) * DRIVE_BASE_MUL * driveSpeedMul(engineLevel); // ground: cruise pace; aircraft: how fast the world streams below
}
/** The scene eases a rush of this size in while the coin drive runs (RoadScreen setRush), so the road really moves at driveMps x this. */
export const DRIVE_RUSH = 1.2;
/** metres per second the coins really approach at during the drive (David 1:41 PM: rows spaced by this, not by the pre-rush pace) */
export function coinApproachMps(mode: RideId, engineLevel = 0): number { return driveMps(mode, engineLevel) * DRIVE_RUSH; }

/** Ladder index (walk = 0 … rocket = last); MPH_RANGE is already in strictly increasing stock-speed order. */
export function rideSpeedIndex(mode: RideId): number {
  const i = (Object.keys(MPH_RANGE) as RideId[]).indexOf(mode);
  return Math.max(0, i);
}

/**
 * Coins a clean drive can meet at this ride + Power level. Strictly increases with vehicle
 * tier and with engine: spacing is set so a faster ride never collects fewer coins.
 */
export function coinsInPhase(mode: RideId, engineLevel = 0): number {
  const L = Math.max(0, Math.min(MAX_LEVEL, Math.floor(engineLevel || 0)));
  // David, Nov 29 1:07 AM: every aircraft lays the spaceship's coins (same count, spacing, rows, bands, lateral pattern)
  return TARGET_BASE_COINS + rideSpeedIndex(AIR_STREAM[mode] ? AIR_PACE_RIDE : mode) + L;
}

/**
 * World gap between coins (m). Derived from this ride's current drive speed and coinsInPhase
 * so spacing stays comfortable, grows much slower than speed, and counts stay monotonic.
 */
/**
 * Seconds of travel the coins of one ride are spread over, for the SPACING. It stays at the 8 s basis (9 s of coin travel: coins only
 * reach you between COIN_START_AHEAD_S and the end of the drive + grace, so an 8 s drive held coinsInPhase coins). David, Nov 28 9:56 PM
 * made every drive 10 s and said more coins are fine: the spacing is NOT rescaled, so the same spacing rules now fill the longer drive
 * (about 1.33x the coins; a boost drive, 20 s, about 3x).
 */
export const PAY_BASIS_S = 9;
export function coinSpacing(mode: RideId, engineLevel = 0): number {
  const metres = coinApproachMps(mode, engineLevel) * PAY_BASIS_S;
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

/**
 * Fraction of a typical Road answer each coin is worth. 0.3% until Nov 29 2026; the 10 s drives (was 8 s) + the boost coin (4 in 10
 * drives, 20 s) lay ~1.49x the coins per run of the live 8 s game (measured over every ride, Power 0 and 5), so each coin is worth
 * 0.2% and a run's expected coin wealth (and the 30-day pace) stays where it was (David, Nov 29 12:47 AM). Server: road.coin_value.
 */
export const COIN_VALUE_FRAC = 0.002;
/** Wealth (and the Road Cash tally) per coin: 0.3% of a typical answer at this fortune, floor $10. */
export function coinValue(fortune: number): number {
  return niceRound(Math.max(10, typicalAnswerAt(Math.max(0, fortune)) * COIN_VALUE_FRAC));
}
/**
 * Honest cap the server also enforces (road.max_coins, migration 20261129060000): 10 drives x the most coins a Power-5 BOOST drive
 * lays for this ride (measured, 120 seeds) x 1.07. Expected play collects far fewer (about 4 in 10 drives carry the boost coin).
 */
export const MAX_COINS_PER_RUN: Record<RideId, number> = { walk: 470, kick: 480, skate: 530, longboard: 560, bike: 590, roadbike: 630, moped: 660, sportbike: 680, suv: 690, muscle: 720, egt: 780, sports: 780, limo: 810, gwagon: 810, heli: 870, propplane: 870, fighter: 870, jet: 870, spaceplane: 870, rocket: 870 };
export function maxCoinsPerRun(mode: RideId): number {
  return MAX_COINS_PER_RUN[mode] ?? coinsInPhase(mode, MAX_LEVEL) * 20;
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

/** swept proximity in 3D (x, travel, height AGL): the same pickup radius, now with height for aircraft coins */
export function sweptHit3(x0: number, t0: number, y0: number, x1: number, t1: number, y1: number, cx: number, ct: number, cy: number, radius = COIN_RADIUS): boolean {
  const ax = x1 - x0, at = t1 - t0, ay = y1 - y0; const len2 = ax * ax + at * at + ay * ay;
  const u = len2 <= 1e-12 ? 0 : Math.max(0, Math.min(1, ((cx - x0) * ax + (ct - t0) * at + (cy - y0) * ay) / len2));
  return Math.hypot(cx - (x0 + ax * u), ct - (t0 + at * u), cy - (y0 + ay * u)) <= radius;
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
  /** least metres between a cluster's rows (0.55 s of travel at the drive speed) */
  minRow = 0,
): CoinSpot[] {
  // most lines stay near the centre so a casual steer still collects several; curves/clusters may leave the middle
  const mid = kind === 'line' && rand() < 0.65 ? 0 : (COIN_LANES[Math.floor(rand() * COIN_LANES.length)] ?? 0);
  const out: CoinSpot[] = [];
  if (kind === 'cluster') {
    const n = 3;
    const tight = Math.max(spacing * 0.45, minRow);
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
  /** coins actually laid this drive (friend challenges: the share of coins taken) */
  spawned?: number;
  /** friend challenges: the drive's fixed coin set is every group laid before `baseEnd` m (nominal, i.e. un-stretched by
   *  the boost) from the start. It is fixed by distance from the seed, never by frame timing, so everyone on one link has
   *  the same coins available; `baseSpawned` / `baseGot` = that set's size / the ones taken (the score's coin share) */
  baseEnd?: number;
  baseSpawned?: number;
  baseGot?: number;
  /** a laid-out group waiting for pool room (spawned whole later, never cut: what appears can't depend on pickups or timing) */
  pending?: { group: CoinSpot[]; base: boolean } | null;
  /** travel of every coin laid near the virtual ride (see the pool cap in stepPhase) */
  laid?: number[];
  boostT?: number;
  boostMul?: number;
  coins: CoinSpot[];
  collectedIds: number[];
  spacing: number;
  /** share of rows with a second coin beside the first (fast rides, see coinRows) */
  pair: number;
  /** aircraft: the ride's last height (m AGL) for the swept pickup */
  y?: number;
  value: number;
  collectedValue: number;
  /** aircraft: the coin height bands (m AGL), the band now being laid, and the approach speed (m/s) */
  bands?: readonly number[];
  band?: number;
  /** aircraft: the height (m AGL) of the group being laid: its band plus airJitter */
  yNow?: number;
  /** aircraft: 1 when the last group kept its band (the next one moves: every drive mixes heights) */
  stayed?: number;
  speed?: number;
  /** drive length (ms): DRIVE_PHASE_MS, doubled once the boost coin is taken */
  phaseMs: number;
  /** this drive carries a boost coin; taken = the drive is extended and sped up */
  hasBoost: boolean;
  /** aircraft: wider steer range, faster steer rate */
  air?: boolean;
  /** aircraft: which ride, for wingtip pickup */
  ride?: RideId;
  boosted: boolean;
  boostAtMs?: number;
  /** approach speed (m/s) the rows are timed by, and the last laid row (for the sideways jumps) */
  v: number;
  lastX: number;
  lastT: number;
  /** metres a spread cluster took beyond its nominal length (taken back from the next group gap) */
  credit?: number;
}

export function spawnCenterLine(fromTravel: number, spacing: number, id0: number, n = 4): CoinSpot[] {
  return Array.from({ length: n }, (_, i) => ({ id: id0 + i, travel: fromTravel + i * spacing, x: 0 }));
}

/**
 * Aircraft bands: groups change band only to a neighbour, and a change waits as long as the altitude hold really needs
 * (bandShiftS at the approach speed). Those longer gaps would lay fewer rows in the drive, so the share of paired rows
 * rises by exactly the expected stretch: the same coins per drive, only spread over heights.
 */
// Nov 28 11:47 PM the height mostly held the cruise band (80% of groups at ~18 ft); David, Nov 30 11:06 PM wants them higher
// and more random again: a group keeps its band at most once in a row (stay 1 in 4), otherwise jumps to another band (never skim <-> top at once),
// weighted toward the high ones (BAND_W: skim / cruise / upper / climb); bandStretch prices the longer climbs so
// bandPair keeps coins per drive unchanged.
export const BAND_STAY = 0.25;
const BAND_W: readonly number[] = [0.14, 0.1, 0.4, 0.36];
const BAND_CHANGE_RATE = 1 / (1 + BAND_STAY);
/** measured: the drive window clips the stretch (tests/unit/roadAirCoins: banded vs flat coins per drive over 60 seeds) */
const BAND_CAL = 0.5;
function nextBand(s: CoinPhaseState, rand: () => number): number {
  const n = s.bands!.length, b = s.band ?? 1;
  if ((s.stayed ?? 0) < 1 && rand() < BAND_STAY) { s.stayed = 1; return b; }
  s.stayed = 0;
  const w = (i: number) => (i === b || Math.abs(i - b) > 2 ? 0 : BAND_W[i] ?? 1 / n); /* never skim <-> top in one jump */ let tot = 0; for (let i = 0; i < n; i++) tot += w(i);
  let u = rand() * tot; for (let i = 0; i < n; i++) { u -= w(i); if (u <= 0 && w(i) > 0) return i; }
  return b > 0 ? b - 1 : 1;
}
/** expected extra metres a band change adds to a group gap (gap = max(normal, needed)) averaged over the band chain */
export function bandStretch(gap: number, speed: number, bands: readonly number[]): number {
  if (bands.length < 2 || speed <= 0) return 0;
  let sum = 0, n = 0;
  for (let i = 0; i < bands.length; i++) for (let j = 0; j < bands.length; j++) { // every jump, weighted by how often it is drawn
    if (i === j || Math.abs(i - j) > 2) continue; const wt = (BAND_W[i] ?? 1) * (BAND_W[j] ?? 1); const need = bandShiftS(bands[j] - bands[i]) * speed;
    for (let k = 0; k < 16; k++) { const g = gap * (1.05 + ((k + 0.5) / 16) * 0.4); sum += wt * Math.max(0, need - g); n += wt; }
  }
  return BAND_CHANGE_RATE * BAND_CAL * (sum / Math.max(1, n));
}
/** mean rows per group (line 4 / curve 5; clusters become lines once rows are paired) and mean group span in gaps */
function groupShape(pair: number): { rows: number; span: number } {
  const rows = pair > 0 ? 0.65 * 4 + 0.35 * 5 : 0.45 * 4 + 0.35 * 5 + 0.2 * 3;
  const inner = pair > 0 ? rows - 1 : 0.45 * 3 + 0.35 * 4 + 0.2 * 2 * 0.45;
  return { rows, span: inner + 1.25 };
}
/** the pair share that keeps coins per drive unchanged once band changes stretch the group gaps */
export function bandPair(gap: number, pair: number, speed: number, bands: readonly number[]): number {
  const g = groupShape(pair); const k = (g.span * gap + bandStretch(gap, speed, bands)) / (g.span * gap);
  return Math.max(0, Math.min(1, (1 + pair) * k - 1));
}
function advanceGroup(s: CoinPhaseState, tail: number, rand: () => number) {
  let gap = s.spacing * (1.05 + rand() * 0.4);
  if (s.credit) { gap = Math.max(s.spacing, gap - s.credit); s.credit = 0; }
  if (s.bands && s.bands.length > 1) {
    const b = s.band ?? 1, nb = nextBand(s, rand); const y0 = s.yNow ?? s.bands[b];
    const y1 = Math.max(AIR_AGL.skim, s.bands[nb] + airJitter(s.nextId)); // the group's height: its band plus a small random offset
    if (Math.abs(y1 - y0) > 0.01) gap = Math.max(gap, bandShiftS(y1 - y0) * (s.speed ?? 0)); // the real climb time to the new height
    s.band = nb; s.yNow = y1;
  }
  s.nextSpawnAt = tail + gap;
}

export function createPhase(opts: { travel: number; spacing: number; value: number; rand?: () => number; speedMps?: number; bands?: readonly number[]; /** this drive carries the boost coin (see rollBoostDrive) */ boost?: boolean; /** aircraft: the ride, so pickup reaches its wingtips */ ride?: RideId }): CoinPhaseState {
  const rand = opts.rand ?? Math.random;
  const rows = coinRows(opts.spacing, opts.speedMps);
  const bands = opts.bands && opts.bands.length > 1 && opts.speedMps ? opts.bands : undefined;
  if (bands) rows.pair = bandPair(rows.gap, rows.pair, opts.speedMps!, bands);
  const startAhead = coinStartAhead(rows.gap, opts.speedMps);
  const mid = bands ? (bands.indexOf(AIR_AGL.def) >= 0 ? bands.indexOf(AIR_AGL.def) : Math.floor(bands.length / 2)) : 0; // the first coins line up with the cruise height
  const first = spawnCenterLine(opts.travel + startAhead, rows.gap, 1).map((c) => (bands ? { ...c, y: bands[mid], base: true } : { ...c, base: true }));
  const last = first[first.length - 1]?.travel ?? opts.travel + startAhead;
  const s: CoinPhaseState = {
    startTravel: opts.travel,
    travel: opts.travel,
    x: 0,
    elapsedMs: 0,
    spawning: true,
    ended: false,
    nextSpawnAt: last + rows.gap * 1.15,
    nextId: first.length + 1,
    spawned: first.length,
    coins: first,
    collectedIds: [],
    spacing: rows.gap,
    pair: rows.pair,
    value: opts.value,
    collectedValue: 0,
    baseEnd: opts.speedMps ? Math.max(startAhead + rows.gap * 4, opts.speedMps * ((DRIVE_PHASE_MS + DRIVE_GRACE_MS) / 1000) - 6) : undefined, baseSpawned: first.length, baseGot: 0,
    phaseMs: DRIVE_PHASE_MS, hasBoost: false, air: !!bands, boosted: false, v: opts.speedMps ?? 0, lastX: 0, lastT: last, ride: opts.ride,
    ...(bands ? { bands, band: mid, speed: opts.speedMps } : {}),
  };
  // aircraft: the first group after the cruise-height opening line already leaves for a random band (David, Nov 30 11:06 PM)
  if (bands) { s.stayed = 1; const nb = nextBand(s, rand); const y1 = Math.max(AIR_AGL.skim, bands[nb] + airJitter(s.nextId)); s.nextSpawnAt = Math.max(s.nextSpawnAt, last + bandShiftS(y1 - bands[mid]) * opts.speedMps!); s.band = nb; s.yNow = y1; s.stayed = 0; }
  // Pre-lay groups out to the horizon so coins are already visible in the distance at t=0.
  const horizon = opts.travel + spawnHorizonMetres(rows.gap, opts.speedMps);
  let guard = 0;
  while (s.nextSpawnAt < horizon && s.coins.length < COIN_POOL && guard++ < 16) {
    const group = spawnRows(s, rand);
    const room = COIN_POOL - s.coins.length;
    const add = group.slice(0, Math.max(0, room));
    if (s.baseEnd != null) for (const c of add) if (nominal(s, c.travel) < s.baseEnd) { c.base = true; s.baseSpawned! += 1; }
    (s.laid ??= first.map((c) => c.travel)).push(...add.map((c) => c.travel));
    s.coins.push(...add); s.spawned = (s.spawned ?? 0) + add.length;
    s.nextId += group.length;
    const tail = add[add.length - 1]?.travel ?? s.nextSpawnAt;
    advanceGroup(s, tail, rand);
  }
  if (opts.boost) placeBoost(s, rand);
  return s;
}

/** a group's random height offset (+-AIR_JITTER m) from its first coin id: no draws from the seeded stream */
export function airJitter(id: number): number { const h = Math.sin(id * 12.9898 + 4.1414) * 43758.5453; return (h - Math.floor(h) - 0.5) * 2 * AIR_JITTER; }
/** the next group: a pattern of rows `spacing` apart; at speed no tight clusters, and some rows get a paired coin */
function spawnRows(s: CoinPhaseState, rand: () => number): CoinSpot[] {
  let kind = pickPattern(rand); if (s.pair > 0 && kind === 'cluster') kind = 'line';
  const y = s.bands ? s.yNow ?? s.bands[s.band ?? 1] : undefined; const tag = (c: CoinSpot): CoinSpot => (y == null ? c : { ...c, y });
  const rows = spawnPattern(s.nextSpawnAt, s.spacing, kind, rand, s.nextId, s.v * MIN_COIN_GAP_S);
  // sideways: each group starts with a jump across the road; lines mostly hold or zig-zag, curves sweep, clusters hold one x
  const v = s.v > 0 ? s.v : s.spacing; const air = !!s.air; const holdish = kind === 'cluster' || (!air && rand() < 0.12); // few held lines: nearly every row jumps
  let x = s.lastX, t = s.lastT;
  rows.forEach((r, i) => {
    const dt = (r.travel - t) / v;
    if (i === 0 || !holdish) x = nextLateral(x, dt, rand, LATERAL_MIN_STEP, undefined, air);
    r.x = x; t = r.travel;
  });
  s.lastX = x; s.lastT = t;
  if (kind === 'cluster') s.credit = Math.max(0, 2 * (Math.max(s.spacing * 0.45, s.v * MIN_COIN_GAP_S) - s.spacing * 0.45)); // a cluster spread to keep 0.55 s between rows: the next gap shrinks by that much, so the coin rate is unchanged
  if (s.pair <= 0) return rows.map(tag);
  const out: CoinSpot[] = []; let id = s.nextId;
  for (const r of rows) {
    out.push(tag({ ...r, id: id++ }));
    if (rand() < s.pair) { const dx = air ? AIR_PAIR_DX : PAIR_DX; const side = r.x + dx <= (air ? AIR_X_MAX : COIN_X_MAX) ? 1 : -1; out.push(tag({ id: id++, travel: r.travel, x: clampLaneX(r.x + side * dx, air) })); }
  }
  return out;
}

/** the boost coin: one coin of the first rows, 2.6 - 4.4 s down the road, flagged; it is one of the drive's normal coins */
function placeBoost(s: CoinPhaseState, rand: () => number) {
  const v = s.v > 0 ? s.v : s.spacing;
  let pool = s.coins.filter((c) => (c.travel - s.startTravel) / v >= BOOST_AT_S[0] && (c.travel - s.startTravel) / v <= BOOST_AT_S[1]);
  if (!pool.length) pool = s.coins.slice(Math.min(3, s.coins.length - 1), Math.min(7, s.coins.length));
  const pick = pool[Math.floor(rand() * pool.length)]; if (pick) { pick.boost = true; s.hasBoost = true; }
}
/** the boost coin was taken: the drive doubles, speeds up, and the rows still ahead stretch with the speed (same time between rows) */
export function applyBoost(s: CoinPhaseState, mul = BOOST_SPEED_MUL) {
  if (s.boosted) return;
  s.boosted = true; s.boostAtMs = s.elapsedMs; s.phaseMs = BOOST_DRIVE_MS; s.boostT = s.travel; s.boostMul = mul;
  const T = s.travel; const f = (d: number) => (d > T ? T + (d - T) * mul : d);
  for (const c of s.coins) c.travel = f(c.travel);
  if (s.pending) for (const c of s.pending.group) c.travel = f(c.travel);
  if (s.laid) s.laid = s.laid.map(f);
  s.nextSpawnAt = f(s.nextSpawnAt); s.lastT = f(s.lastT);
  s.spacing *= mul; s.v *= mul; if (s.speed) s.speed *= mul;
}

const NONE: CoinSpot[] = []; // shared empty result (never mutated)
export interface PhaseStep {
  collected: CoinSpot[];
  /** the boost coin was taken in this step */
  boosted?: boolean;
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
  opts: { paused?: boolean; rand?: () => number; /** aircraft: the ride's height above the ground now (m AGL) */ y?: number } = {},
): PhaseStep {
  if (s.ended) return { collected: NONE, cash: 0, ended: true };
  if (opts.paused) return { collected: NONE, cash: 0, ended: false };
  const rand = opts.rand ?? Math.random;
  const dt = Math.max(0, dtMs) / 1000;
  const prevT = s.travel;
  const prevX = s.x;
  const prevY = s.y ?? opts.y ?? 0; if (opts.y != null) s.y = opts.y;
  s.travel += Math.max(0, speedMps) * dt;
  s.x = clampLaneX(steerX, s.air);
  s.elapsedMs += Math.max(0, dtMs);

  // laying runs on the drive clock as before, and never stops before the fixed set (baseEnd, by distance) is all laid
  const baseLeft = s.baseEnd == null ? false : nominal(s, s.nextSpawnAt) < s.baseEnd || !!s.pending?.base;
  if (s.spawning && s.elapsedMs >= s.phaseMs && !baseLeft) s.spawning = false;

  if (s.spawning) {
    const horizon = s.travel + Math.max(s.spacing * 3, speedMps * SPAWN_HORIZON_S);
    let guard = 0;
    // Pool cap, decided on the layout alone: room is counted as if the ride were exactly one horizon behind the group
    // (every coin laid there, taken or not, still counts), so what gets cut never depends on pickups or frame timing.
    // The cut group then waits for real pool room if it has to (spawned whole later, never cut again).
    while ((s.pending || s.nextSpawnAt < horizon) && guard++ < 16) {
      if (!s.pending) {
        const isBase = s.baseEnd != null && nominal(s, s.nextSpawnAt) < s.baseEnd;
        if (!isBase && s.elapsedMs >= s.phaseMs) break;
        const P = s.nextSpawnAt - Math.max(s.spacing * 3, s.v * SPAWN_HORIZON_S) - 4;
        s.laid = (s.laid ?? []).filter((t) => t >= P);
        const group = spawnRows(s, rand);
        const add = group.slice(0, Math.max(0, COIN_POOL - s.laid.length));
        s.nextId += group.length; s.laid.push(...add.map((c) => c.travel));
        advanceGroup(s, add[add.length - 1]?.travel ?? s.nextSpawnAt, rand);
        s.pending = { group: add, base: isBase };
      }
      const pg = s.pending!;
      if (COIN_POOL - s.coins.length < pg.group.length) break;
      if (pg.base) for (const c of pg.group) if (nominal(s, c.travel) < s.baseEnd!) { c.base = true; s.baseSpawned = (s.baseSpawned ?? 0) + 1; }
      s.coins.push(...pg.group); s.spawned = (s.spawned ?? 0) + pg.group.length; s.pending = null;
    }
  }

  let collected: CoinSpot[] = NONE; // no per-step arrays unless a coin is taken (this runs at 60 Hz)
  let w = 0; const cs = s.coins;
  for (let i = 0; i < cs.length; i++) {
    const c = cs[i];
    // the swept test runs before the despawn, so a long frame at speed (> 4 m a frame) can't drop a coin it passed through
    // radius = the coin's drawn size + the ride's reach (air coins are drawn bigger, the boost coin bigger still: pickupRadius)
    const rad = pickupRadius(s.air, c.boost, s.ride);
    const hit = c.y != null && opts.y != null ? sweptHit3(prevX, prevT, prevY, s.x, s.travel, opts.y, c.x, c.travel, c.y, rad) : sweptHit(prevX, prevT, s.x, s.travel, c.x, c.travel, rad);
    if (hit) { if (collected === NONE) collected = []; collected.push(c); }
    else if (c.travel >= s.travel - 4) cs[w++] = c; // despawn behind (compacted in place)
  }
  cs.length = w;
  if (collected.length) {
    s.collectedIds.push(...collected.map((c) => c.id)); s.baseGot = (s.baseGot ?? 0) + collected.filter((c) => c.base).length;
    s.collectedValue += collected.length * s.value;
    if (collected.some((c) => c.boost)) applyBoost(s);
  }

  if (!s.spawning && s.elapsedMs >= s.phaseMs + DRIVE_GRACE_MS && !s.coins.some((c) => c.base && c.travel > s.travel - 4)) s.ended = true;
  return { collected, cash: collected.length * s.value, ended: s.ended, boosted: collected.some((c) => c.boost) || undefined };
}

/** un-stretched distance from the drive start (a taken boost stretches everything ahead of it by boostMul) */
function nominal(s: CoinPhaseState, d: number): number {
  const off = d - s.startTravel; if (s.boostT == null || d <= s.boostT) return off;
  return s.boostT - s.startTravel + (d - s.boostT) / (s.boostMul ?? 1);
}
/** The drive's fixed coin set size (coins available, the share's denominator). If the drive was cut short (the slow-device
 *  wall-clock failsafe), the rest of the set is laid out virtually from the same seed so the count never depends on timing. */
export function coinsPassed(s: CoinPhaseState, rand?: () => number): number {
  if (s.baseEnd == null) return s.collectedIds.length;
  if (s.pending?.base) { for (const c of s.pending.group) if (nominal(s, c.travel) < s.baseEnd) s.baseSpawned = (s.baseSpawned ?? 0) + 1; s.pending = null; }
  if (rand) {
    let guard = 0;
    while (nominal(s, s.nextSpawnAt) < s.baseEnd && guard++ < 400) {
      const P = s.nextSpawnAt - Math.max(s.spacing * 3, s.v * SPAWN_HORIZON_S) - 4; s.laid = (s.laid ?? []).filter((t) => t >= P);
      const g = spawnRows(s, rand); const add = g.slice(0, Math.max(0, COIN_POOL - s.laid.length));
      s.laid.push(...add.map((c) => c.travel)); for (const c of add) if (nominal(s, c.travel) < s.baseEnd) s.baseSpawned = (s.baseSpawned ?? 0) + 1; s.nextId += g.length;
      advanceGroup(s, add[add.length - 1]?.travel ?? s.nextSpawnAt, rand);
    }
  }
  return s.baseSpawned ?? 0;
}
/** coins of the fixed set the player took (boost-extension coins pay wealth but are not part of the challenge score) */
export function coinsTaken(s: CoinPhaseState): number { return s.baseGot ?? 0; }
/** Layout fingerprint of a drive (relative travel + lane of the first coins), for QA / tests: same seed + ride = same list. */
export function coinLayoutKey(s: CoinPhaseState, n = 12): string {
  return s.coins.slice(0, n).map((c) => `${Math.round(c.travel - s.startTravel)}:${c.x.toFixed(2)}${c.boost ? 'B' : ''}`).join(',');
}
