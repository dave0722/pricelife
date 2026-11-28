/**
 * Daily Run submission rules, mirrored by leaderboard.submit_daily() on the server (the authority).
 * A run is the list of per-question points the game already stores (DailyRecord.log[].points): each answer is one of
 * the closeness bands 100/80/60/40/20/0 or a miss (-25, clipped so the run never drops below 0).
 */
import { CONTENT_V2_START } from '../game/daily';
import { dayNumber, addDays } from '../game/time';
import { DOLLARS_PER_POINT } from '../game/scoring';

export const BAND_POINTS = [100, 80, 60, 40, 20, 0] as const;
export const MISS_POINTS = 25;
/** The fastest believable answer: a run must take at least this long per question from its server-side start. */
export const MIN_SECONDS_PER_QUESTION = 2;
/** The server keeps the first submission per player per date and accepts only today or yesterday (New York). */
export const SUBMIT_WINDOW_DAYS = 1;

export function questionsFor(dateKey: string): number { return dayNumber(dateKey) < dayNumber(CONTENT_V2_START) ? 7 : 10; }
export function maxDailyPoints(dateKey: string, doubled = false): number { return questionsFor(dateKey) * 100 * (doubled ? 2 : 1); }

/** Server-identical total: band points add, a miss subtracts 25 but the total never goes below 0. null = invalid run. */
export function runTotal(dateKey: string, perQ: readonly number[]): number | null {
  if (!Array.isArray(perQ) || perQ.length !== questionsFor(dateKey)) return null;
  let t = 0;
  for (const p of perQ) {
    if (!Number.isInteger(p)) return null;
    if (p < 0) { if (p < -MISS_POINTS) return null; t = Math.max(0, t - MISS_POINTS); }
    else if ((BAND_POINTS as readonly number[]).includes(p)) t += p;
    else return null;
  }
  return t;
}

/** True when dateKey may still be submitted on server day todayKey. */
export function inSubmitWindow(dateKey: string, todayKey: string): boolean {
  return dateKey === todayKey || dateKey === addDays(todayKey, -SUBMIT_WINDOW_DAYS);
}

/** Board values are shown as Daily Run wealth (1 point = $1,000), the same unit as the run summary. */
export const pointsToWealth = (points: number) => points * DOLLARS_PER_POINT;
