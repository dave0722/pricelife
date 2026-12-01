/**
 * Driving-phase coins: spacing, engine scaling, swept collision, 6s timing (David, Nov 26 10:38 PM).
 */
import {
  COIN_POOL,
  COIN_RADIUS,
  COIN_X_MAX,
  COIN_START_AHEAD_SPACINGS,
  DRIVE_BASE_MUL,
  DRIVE_GRACE_MS,
  DRIVE_PHASE_MS,
  STEER_X_MAX,
  TARGET_BASE_COINS,
  coinStartAhead,
  rideSpeedIndex,
  clampLaneX,
  coinSpacing,
  COIN_VALUE_FRAC,
  coinValue,
  coinsInPhase,
  expectedCash,
  maxCoinsPerRun,
  createPhase,
  distToSegment,
  driveMps,
  coinApproachMps,
  driveSpeedMul,
  spawnPattern,
  steerToX,
  stepPhase,
  sweptHit,
} from '../../src/road/coins';

const rng = (seed = 1) => {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 0x100000000; };
};

test('stock walk offers about 10 coins; faster rides and higher Power offer more; spacing stays comfortable', () => {
  expect(coinsInPhase('walk', 0)).toBe(TARGET_BASE_COINS);
  expect(coinsInPhase('moped', 0)).toBeGreaterThan(coinsInPhase('walk', 0));
  expect(coinsInPhase('sports', 0)).toBeGreaterThan(coinsInPhase('moped', 0));
  expect(coinsInPhase('heli', 0)).toBeGreaterThan(coinsInPhase('sports', 0));
  for (const mode of ['walk', 'moped', 'sports', 'heli'] as const) {
    expect(coinSpacing(mode, 0)).toBeGreaterThanOrEqual(2.4);
    expect(coinsInPhase(mode, 5)).toBeGreaterThan(coinsInPhase(mode, 0));
  }
});

test('coins per phase strictly increase with vehicle tier and engine level', () => {
  const { MPH_RANGE } = require('../../src/road/road');
  const modes = Object.keys(MPH_RANGE) as Array<'walk'>;
  expect(modes.length).toBeGreaterThan(4);
  expect(rideSpeedIndex('walk')).toBe(0);
  expect(rideSpeedIndex(modes[modes.length - 1])).toBe(modes.length - 1);
  for (let L = 0; L <= 5; L++) {
    for (let i = 1; i < modes.length; i++) {
      const { AIR_STREAM } = require('../../src/road/road');
      if (AIR_STREAM[modes[i]] && AIR_STREAM[modes[i - 1]]) expect(coinsInPhase(modes[i], L)).toBe(coinsInPhase('spaceplane' as any, L)); // aircraft: the spaceship's coins (Nov 29 1:07 AM)
      else expect(coinsInPhase(modes[i], L)).toBeGreaterThan(coinsInPhase(modes[i - 1], L));
    }
  }
  for (const mode of modes) {
    for (let L = 1; L <= 5; L++) {
      expect(coinsInPhase(mode, L)).toBeGreaterThan(coinsInPhase(mode, L - 1));
    }
  }
  // the reported inversion (faster ride, fewer L5 coins) must not recur
  expect(coinsInPhase('walk', 5)).toBeLessThan(coinsInPhase('moped', 5));
  expect(coinsInPhase('moped', 5)).toBeLessThan(coinsInPhase('sports', 5));
  expect(coinsInPhase('sports', 5)).toBeLessThan(coinsInPhase('heli', 5));
});

test('coin-phase base speed is ~1.4× cruise for every ride; engine scaling still stacks; first coins start far down the road', () => {
  const { cruiseMps } = require('../../src/road/road');
  expect(DRIVE_PHASE_MS).toBe(10000);
  expect(DRIVE_BASE_MUL).toBeGreaterThanOrEqual(1.3);
  expect(DRIVE_BASE_MUL).toBeLessThanOrEqual(1.5);
  for (const mode of ['walk', 'moped', 'sports'] as const) {
    expect(driveMps(mode, 0)).toBeCloseTo(cruiseMps(mode, 0) * DRIVE_BASE_MUL, 5);
    expect(driveMps(mode, 5)).toBeGreaterThan(driveMps(mode, 0) * 1.9);
  }
  const spacing = coinSpacing('moped');
  const start = coinStartAhead(spacing);
  expect(COIN_START_AHEAD_SPACINGS).toBeGreaterThanOrEqual(3);
  expect(start).toBeGreaterThanOrEqual(spacing * 3);
  const s = createPhase({ travel: 0, spacing, value: 10, rand: rng(4) });
  const nearest = Math.min(...s.coins.map((c) => c.travel));
  expect(nearest).toBeGreaterThanOrEqual(start * 0.99);
  expect(s.coins.length).toBeGreaterThanOrEqual(3); // already laid toward the horizon (8s ride: same coins spread over a longer drive, so a little sparser)
});

test('max engine is about twice as fast and still collects more coins, without cramped spacing', () => {
  expect(driveSpeedMul(5)).toBe(2);
  expect(driveMps('moped', 5)).toBeCloseTo(driveMps('moped', 5) / driveSpeedMul(5) * 2, 5);
  expect(coinsInPhase('moped', 5)).toBeGreaterThan(coinsInPhase('moped', 0));
  expect(driveMps('moped', 5)).toBeGreaterThan(driveMps('moped', 0) * 1.9);
  expect(coinSpacing('moped', 5)).toBeGreaterThanOrEqual(2.4);
});

test('swept collision collects a coin skipped between frames; a far-lane coin is missed', () => {
  // coin sits on the path at travel=10; the vehicle jumps from 0 to 20 in one step
  expect(sweptHit(0, 0, 0, 20, 0, 10, COIN_RADIUS)).toBe(true);
  expect(sweptHit(0, 0, 0, 20, 8, 10, COIN_RADIUS)).toBe(false);
  expect(distToSegment(0, 0, 0, 20, 0, 10)).toBeCloseTo(0, 8);
});

test('phase lasts 6s, then stops spawning, then ends after the grace window', () => {
  const spacing = coinSpacing('moped');
  const speed = driveMps('moped', 0);
  const s = createPhase({ travel: 0, spacing, value: 50, rand: rng(7) });
  const first = stepPhase(s, 100, speed, 0, { rand: rng(8) });
  expect(first.ended).toBe(false);
  expect(s.spawning).toBe(true);
  expect(s.coins.length).toBeGreaterThan(0);
  expect(s.coins.length).toBeLessThanOrEqual(COIN_POOL);

  stepPhase(s, DRIVE_PHASE_MS - s.elapsedMs, speed, 0, { rand: rng(9) });
  expect(s.elapsedMs).toBeGreaterThanOrEqual(DRIVE_PHASE_MS);
  expect(s.spawning).toBe(false);
  const midCount = s.coins.length;
  const spawnAt = s.nextSpawnAt;
  stepPhase(s, DRIVE_GRACE_MS / 2, speed, 0, { rand: rng(10) });
  expect(s.nextSpawnAt).toBe(spawnAt); // no new groups
  expect(s.ended).toBe(false);
  const end = stepPhase(s, DRIVE_GRACE_MS, speed, 0, { rand: rng(11) });
  expect(end.ended).toBe(true);
  expect(midCount).toBeLessThanOrEqual(COIN_POOL);
});

test('each coin is a small slice of a typical answer (0.2% since the 10 s / boost drives, floor $10)', () => {
  const { typicalAnswerAt } = require('../../src/road/road');
  expect(COIN_VALUE_FRAC).toBe(0.002);
  expect(COIN_VALUE_FRAC).toBeGreaterThanOrEqual(0.0015);
  expect(COIN_VALUE_FRAC).toBeLessThanOrEqual(0.005);
  expect(coinValue(0)).toBe(10); // $10 floor at $0 (Road pays x1 since the daily cap was removed)
  const typ = typicalAnswerAt(5_000_000);
  const v = coinValue(5_000_000);
  expect(v).toBeGreaterThanOrEqual(10);
  expect(v).toBeLessThanOrEqual(Math.ceil(typ * 0.005));
  expect(v / typ).toBeGreaterThanOrEqual(0.0015);
  expect(v / typ).toBeLessThanOrEqual(0.005);
  // a clean 10-correct run of coins is a modest share of answer earnings
  const answers = typ * 10;
  expect(expectedCash('moped', 0, 0) / answers).toBeLessThan(0.08);
  expect(expectedCash('moped', 5, 0) / answers).toBeLessThan(0.12);
  // top of the ladder at L5 stays modest (~10% of answer earnings)
  expect(expectedCash('rocket', 5, 0) / answers).toBeLessThanOrEqual(0.11);
  // the server clamp sits above 10 Power-5 boost drives (measured ceiling x 1.07), never below a clean run
  for (const m of ['walk', 'moped', 'heli', 'rocket'] as const) expect(maxCoinsPerRun(m)).toBeGreaterThan(coinsInPhase(m, 5) * 10 * 1.5);
});

test('a simulated 6s drive at Power 0 collects several coins and awards wealth via coinValue', () => {
  const spacing = coinSpacing('moped');
  const speed = driveMps('moped', 0);
  const value = coinValue(0);
  expect(value).toBeGreaterThanOrEqual(10);
  const s = createPhase({ travel: 0, spacing, value, rand: rng(3) });
  let steps = 0;
  while (!s.ended && steps++ < 400) stepPhase(s, 50, speed, 0, { rand: rng(3 + steps) });
  expect(s.ended).toBe(true);
  expect(s.collectedIds.length).toBeGreaterThanOrEqual(4);
  expect(s.collectedValue).toBe(s.collectedIds.length * value);
  // patterns stay on the road
  for (const c of spawnPattern(0, spacing, 'curve', rng(2), 1)) expect(Math.abs(c.x)).toBeLessThanOrEqual(STEER_X_MAX);
});

test('paused steps do not advance the 6s clock or collect', () => {
  const s = createPhase({ travel: 0, spacing: 5, value: 50, rand: rng(1) });
  const r = stepPhase(s, 1000, 20, 0, { paused: true });
  expect(s.elapsedMs).toBe(0);
  expect(s.travel).toBe(0);
  expect(r.collected).toHaveLength(0);
});

test('lateral clamp keeps the vehicle and coins on the playable lanes', () => {
  expect(STEER_X_MAX).toBeLessThanOrEqual(3.2);
  expect(COIN_X_MAX).toBe(STEER_X_MAX);
  expect(clampLaneX(99)).toBe(STEER_X_MAX);
  expect(clampLaneX(-99)).toBe(-STEER_X_MAX);
  expect(clampLaneX(0)).toBe(0);
  expect(steerToX(1)).toBe(STEER_X_MAX);
  expect(steerToX(-1)).toBe(-STEER_X_MAX);
  expect(steerToX(4)).toBe(STEER_X_MAX); // input already past full lock
  const s = createPhase({ travel: 0, spacing: 5, value: 50, rand: rng(1) });
  stepPhase(s, 50, 20, 100, { rand: rng(1) });
  expect(s.x).toBe(STEER_X_MAX);
  stepPhase(s, 50, 20, -100, { rand: rng(2) });
  expect(s.x).toBe(-STEER_X_MAX);
  for (const kind of ['line', 'curve', 'cluster'] as const) {
    for (const c of spawnPattern(0, 5, kind, rng(kind.length + 11), 1)) {
      expect(Math.abs(c.x)).toBeLessThanOrEqual(STEER_X_MAX);
    }
  }
});

test('at drive speed coin rows are at least MIN_COIN_GAP_S apart, pairs keep the coins per drive, start still has coins ahead', () => {
  const { coinRows, MIN_COIN_GAP_S } = require('../../src/road/coins');
  for (const mode of ['walk', 'moped', 'sports', 'gwagon', 'jet', 'rocket'] as const) for (const L of [0, 5]) {
    const spacing = coinSpacing(mode, L); const v = coinApproachMps(mode, L); const r = coinRows(spacing, v); // the speed the coins really approach at
    expect(r.gap / v).toBeGreaterThanOrEqual(MIN_COIN_GAP_S - 1e-9);
    if (r.gap / spacing <= 2) expect((1 + r.pair) / r.gap).toBeCloseTo(1 / spacing, 6);
    const s = createPhase({ travel: 0, spacing, value: 10, rand: rng(7), speedMps: v });
    expect(s.coins.length).toBeGreaterThanOrEqual(3);
    const rows = [...new Set(s.coins.map((c: { travel: number }) => c.travel))].sort((a, b) => a - b);
    for (let i = 1; i < rows.length; i++) expect((rows[i] - rows[i - 1]) / v).toBeGreaterThanOrEqual(MIN_COIN_GAP_S * 0.99);
  }
});

test('jet, spaceplane and rocket drive at the helicopter pace and lay the same coins as every aircraft; rows still >= 0.55 s apart', () => {
  const { MIN_COIN_GAP_S, coinRows } = require('../../src/road/coins');
  for (const mode of ['jet', 'spaceplane', 'rocket'] as const) for (const L of [0, 3, 5]) {
    expect(driveMps(mode, L)).toBeCloseTo(driveMps('heli', L), 9);
    expect(coinsInPhase(mode, L)).toBe(TARGET_BASE_COINS + rideSpeedIndex('spaceplane') + L); // every aircraft lays the spaceship's coins (Nov 29 1:07 AM)
    expect(coinsInPhase(mode, L)).toBe(coinsInPhase('heli', L));
    const sp = coinSpacing(mode, L); const v = coinApproachMps(mode, L); const r = coinRows(sp, v);
    expect(r.gap / v).toBeGreaterThanOrEqual(MIN_COIN_GAP_S - 1e-9);
  }
});
