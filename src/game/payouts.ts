/**
 * Wealth from every mode (David, Nov 21 2026 10:37 PM: "Practice points must now earn wealth" + Higher or Lower solo and
 * 1v1 "earn wealth toward everything"), calibrated so the agreed unlock pacing holds (tests/sim/pacing.ts, qa/results/pacing.txt).
 *
 * All payouts use the same per-tier $/pt rate (tiers.ts earningsFor) and the one-ride-per-gain cap.
 *   Daily      points x rate x combo x2 (unchanged; once a day).
 *   Practice   points x rate x combo x 0.5 for the first 3 runs of a NY day, x 0.15 after that (never $0).
 *   Archive    points x rate x combo (unchanged rate).
 *   High/Low   per right guess: 10 pts + 2 per streak step (max +20, so 10..30 pts) x 0.5, x rate,
 *              then x HOL_CASH_SCALE so 2 rights pay at least $12K at any fortune (David, Nov 23 8:37 PM).
 *   1v1 High/Low  server-scored right answers x 15 pts x 0.5, x rate (5 paid 1v1s a day, shared with the price 1v1).
 * Anti-farm: practice + archive + solo High/Low share one daily pot of BONUS_PLAY_CAP_POINTS paid points (after the
 * factors above). Past it they still score and count for challenges, but pay $0 until the next NY day.
 */
import { nyDateKey } from './time';
import { BASE_RATE_UNPACED, PACE_SCALE, FORTUNE_PER_POINT, earningsFor, capFortuneGain, dayWealthCeil } from './tiers';

export const PRACTICE_PAYOUT = 0.5;
export const PRACTICE_PAID_RUNS = 3;
export const PRACTICE_LATE_PAYOUT = 0.15;
export const HOL_POINTS_PER_RIGHT = 10;
export const HOL_STREAK_STEP = 2;
export const HOL_STREAK_MAX_BONUS = 20;
export const HOL_PAYOUT = 0.5;
/** Dollars at $0 for a streak-1 right. Two rights = $13,200. Scales with rateFor at higher fortunes. */
export const HOL_MIN_PER_RIGHT = Math.round(6_000 * PACE_SCALE);
/** 6,000 / (10 pts x 0.5 x $21/pt) = 400/7 (fixed: the pace knob scales Higher or Lower through rateFor like every other mode). Applied
 *  after the 1,200-point bonus pot, so the pot still lasts as long. */
export const HOL_CASH_SCALE = 6_000 / (HOL_POINTS_PER_RIGHT * HOL_PAYOUT * FORTUNE_PER_POINT * BASE_RATE_UNPACED);
export const HOL_1V1_POINTS_PER_RIGHT = 15;
export const BONUS_PLAY_CAP_POINTS = 1200;
/**
 * 5 RIGHT = 2x CASH (David, Nov 22 2026 8:54 PM): in any game, every 5 right guesses add +1x to the cash the game earned,
 * paid once at the end: 5 right = 2x, 10 right = 3x. Additive (not 2x per 5 compounding, which would make 10 right 4x and a
 * long Higher or Lower run explode), capped at 3x. "Right" = within 10% (a price pick worth >= 60 pts), a locked ladder
 * step, a right Higher or Lower call, a 1v1 answer the server counted right. Server copy: leaderboard.right_bonus_mult.
 */
export const RIGHT_BONUS_EVERY = 5;
export const RIGHT_BONUS_MAX_MULT = 3;
export function rightBonusMult(rights: number): number {
  return Math.min(RIGHT_BONUS_MAX_MULT, 1 + Math.floor(Math.max(0, Math.floor(Number(rights) || 0)) / RIGHT_BONUS_EVERY));
}

/** Practice pay factor for the n-th (0-based) practice run of a NY day. */
export function practiceFactor(runIndexToday: number): number {
  return runIndexToday < PRACTICE_PAID_RUNS ? PRACTICE_PAYOUT : PRACTICE_LATE_PAYOUT;
}
/** Points a right Higher-or-Lower guess is worth, `streak` = the streak including this guess (1, 2, 3, ...). */
export function holPointsForRight(streak: number): number {
  return HOL_POINTS_PER_RIGHT + Math.min(HOL_STREAK_MAX_BONUS, HOL_STREAK_STEP * Math.max(0, Math.floor(streak) - 1));
}
/** Paid points a finished 1v1 Higher or Lower match credits, from the server's count of this player's right answers. */
export function hol1v1Points(correct: number): number {
  return Math.round(Math.max(0, Math.floor(Number(correct) || 0)) * HOL_1V1_POINTS_PER_RIGHT * HOL_PAYOUT);
}

export interface BonusPot { date: string; pts: number }
/** Paid points left in today's practice + archive + solo High/Low pot. */
export function bonusRoom(pot: BonusPot | undefined | null, now: number): number {
  const used = pot && pot.date === nyDateKey(now) ? pot.pts : 0;
  return Math.max(0, BONUS_PLAY_CAP_POINTS - used);
}
/** Take up to `pts` paid points from today's pot. */
export function takeBonus(pot: BonusPot | undefined | null, pts: number, now: number): { pot: BonusPot; pts: number } {
  const today = nyDateKey(now);
  const used = pot && pot.date === today ? pot.pts : 0;
  const got = Math.max(0, Math.min(pts, BONUS_PLAY_CAP_POINTS - used));
  return { pot: { date: today, pts: used + got }, pts: got };
}

/** Paid points taken from the shared bonus pot for one right guess (before HOL_CASH_SCALE). */
export function holPaidPoints(streak: number): number {
  return holPointsForRight(streak) * HOL_PAYOUT;
}
/** Absolute dollar floor for this paid-points slice (~$6K for streak 1). The day cap cannot pay less than this on a fresh guess. */
export function holCashFloor(paidPts: number): number {
  const unit = holPaidPoints(1);
  if (unit <= 0 || paidPts <= 0) return 0;
  return Math.round(HOL_MIN_PER_RIGHT * (paidPts / unit));
}
/** Wealth-scaled cash for a pot-paid Higher or Lower guess (streak shape preserved, dollars scaled). */
export function holCashFor(paidPts: number, fortune: number): number {
  return earningsFor(paidPts * HOL_CASH_SCALE, fortune, false, 1);
}
/** One right-guess payout: scaled cash, ride cap, day cap; never below the absolute floor if the pot paid any points. */
export function applyHolGuess(before: number, paidPts: number, _dayStart?: number, _challengeEarned?: number): number {
  if (paidPts <= 0) return before;
  const raw = holCashFor(paidPts, before);
  return capFortuneGain(before, raw); // no daily cap any more: ride cap only (same as leaderboard.hol_gain)
}

