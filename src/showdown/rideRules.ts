/**
 * Road to Riches 1v1 (Showdown mode 'ride'): same 10 items in the same order for both players,
 * typed price guesses (no 6-choice buttons), 15 s per question, 3 lives (a miss of more than 50%
 * or a timeout costs a life). Winner is still highest closeness points, then more exact answers.
 * Road Cash / garage upgrades do not apply (they would make the match unfair).
 * Mirrored by supabase/pending/20261126200000_showdown_road_ride.sql (not applied yet).
 */
import { ROAD_LIVES, ROAD_QUESTIONS, isWayOff } from '../road/road';
import { ROAD_QUESTION_MS, ROAD_QUESTION_SECONDS, percentError } from '../game/scoring';
import { pickPoints, decideWinner, ITEMS_PER_MATCH, SERVER_PAUSE_MS } from './logic';

export { ROAD_LIVES, ROAD_QUESTIONS, ROAD_QUESTION_MS, ROAD_QUESTION_SECONDS, ITEMS_PER_MATCH, decideWinner, isWayOff, SERVER_PAUSE_MS };

/** Safety cap on a live ride match (same 10-minute cap as Higher or Lower 1v1). */
export const RIDE_MATCH_SECONDS = 600;
/** Client timer grace, same idea as the Daily / Road clock: a tap just after empty still counts. */
export const RIDE_TIMER_GRACE_MS = 1500;

export function rideLivesLeft(guesses: { pctOff?: number | null; timedOut?: boolean; pick?: number | null }[]): number {
  return Math.max(0, ROAD_LIVES - guesses.filter(isWayOff).length);
}

/** Typed pick: exact only when the dollar amount matches the real price. Score uses the Daily / price-1v1 bands. */
export function ridePickPoints(picked: number, price: number, scoreBefore: number): { points: number; exact: boolean; pctOff: number; wayOff: boolean } {
  const pctOff = Math.round(percentError(picked, price) * 1e4) / 1e4;
  const exact = picked === price;
  const points = pickPoints(picked, price, exact, scoreBefore);
  return { points, exact, pctOff, wayOff: isWayOff({ pctOff, pick: picked }) };
}

export function rideTimeoutPoints(scoreBefore: number): number {
  return pickPoints(0, 1, false, scoreBefore); // 100% off → -25, clipped so the running score never drops below 0
}

export function rideFinished(answered: number, livesLeft: number, itemCount = ITEMS_PER_MATCH): boolean {
  return livesLeft <= 0 || answered >= itemCount;
}
