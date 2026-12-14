/**
 * Scoring (David, Nov 19 2026, 11:19 PM): type a price; band points by % off (>50% off, empty or timeout = -25); a 10 s clock since Nov 21 (no speed bonus).
 * The correct option scores 100; a wrong option scores its closeness points (by percent error) minus 25; a timeout -25.
 * A run total (and so the lifetime daily-points total) never goes below 0.
 * Ten questions per run (content v2, from the 2026-11-20 daily; earlier dailies keep their original 7), max 1,000
 * points, each point = $1,000 of run wealth (max $1,000,000). Consecutive right picks build a combo that boosts the FORTUNE earned
 * (x1, x1.25, x1.5, x1.75, then x2 max); points stay 100 per right pick so runs remain comparable.
 */
export const QUESTIONS_PER_RUN = 10;
/** Run length of the original (content v1) dailies dated before CONTENT_V2_START. */
export const LEGACY_QUESTIONS_PER_RUN = 7;
export const POINTS_PER_CORRECT = 100;
export const MAX_POINTS = QUESTIONS_PER_RUN * POINTS_PER_CORRECT;
/** Max points for a run with n questions. */
export const maxPointsFor = (n: number) => n * POINTS_PER_CORRECT;
export const DOLLARS_PER_POINT = 1000;
export const COMBO_STEP = 0.25;
export const COMBO_MAX = 2;

/** Fortune multiplier for the n-th right pick in a row (n >= 1). */
export function comboMultiplier(streak: number): number {
  if (streak <= 1) return 1;
  return Math.min(COMBO_MAX, 1 + COMBO_STEP * (streak - 1));
}

/** Seconds on the clock for every question. */
export const QUESTION_SECONDS = 10; // David, Nov 21 8:19 PM: "10 sec timer for daily guess" (was 20 s since Nov 19)
export const QUESTION_MS = QUESTION_SECONDS * 1000;
/** Road to Riches: 15 s per question (David, Nov 25 2026 10:24 PM: "Make the timer 15 sec"; was 25 s). */
export const ROAD_QUESTION_SECONDS = 15;
export const ROAD_QUESTION_MS = ROAD_QUESTION_SECONDS * 1000;
/** The clock length for a run's questions: road runs get 15 s, every other price run 10 s. */
/** Road questions: 15 s plus the ride's Time Boost (+1 s per level, at most +5 s; David, Nov 25 6:31 PM). */
export const ROAD_TIME_BOOST_MAX_MS = 5000;
export function questionMsFor(run: { road?: boolean; roadPerks?: { timeMs?: number } } | null | undefined): number {
  if (!run?.road) return QUESTION_MS;
  const extra = Math.max(0, Math.min(ROAD_TIME_BOOST_MAX_MS, Math.floor(run.roadPerks?.timeMs ?? 0)));
  return ROAD_QUESTION_MS + extra;
}
/** A pick that reaches the device just after the ring empties (tap latency) still counts. */
export const TIMER_GRACE_MS = 750;

/** |pick - actual| / actual x 100 (percent off). */
export function percentError(pick: number, actual: number): number {
  if (!(actual > 0) || !isFinite(pick)) return Infinity;
  return (Math.abs(pick - actual) / actual) * 100;
}
/**
 * Typed-price scoring (David, Nov 19 11:19 PM): points by percent error of the typed guess.
 * 0-1% = 100, >1-5% = 80, >5-10% = 60, >10-20% = 40, >20-35% = 20, >35-50% = 10, >50% off (or empty / timeout) = -25.
 */
export const CLOSENESS_BANDS: { maxPct: number; points: number }[] = [
  { maxPct: 1, points: 100 }, { maxPct: 5, points: 80 }, { maxPct: 10, points: 60 }, { maxPct: 20, points: 40 }, { maxPct: 35, points: 20 }, { maxPct: 50, points: 10 },
];
/** Beyond the last band (more than 50% off) a guess loses WRONG_PENALTY. */
export const PENALTY_OVER_PCT = 50;
export function closenessPoints(pctOff: number): number {
  for (const b of CLOSENESS_BANDS) if (pctOff <= b.maxPct + 1e-9) return b.points;
  return 0;
}
/** A guess within 10% counts as "right" (combo, marks, challenges, accuracy stat). */
export const HIT_PCT = 10;
export const MAX_GUESS = 1e13;
/** Accuracy shown to the player: 100% minus the percent off, floored at 0. */
export function accuracyPct(pctOff: number): number { return Math.max(0, Math.round(100 - pctOff)); }

/** A wrong pick or a timeout costs a quarter of a correct answer's 100. */
export const WRONG_PENALTY_RATE = 0.25;
export const WRONG_PENALTY = Math.round(POINTS_PER_CORRECT * WRONG_PENALTY_RATE);

/**
 * Points for one typed guess (no speed bonus): the band points above; more than 50% off, empty or a timeout = -25.
 * `runTotal` (the run's total before this answer) clips a negative result so the run never drops below 0.
 */
export function pointsForGuess(guess: number | null, actual: number, runTotal = Infinity): { points: number; raw: number; closeness: number; pctOff: number | null; hit: boolean } {
  if (guess == null || !(guess > 0)) { const raw = -WRONG_PENALTY; return { points: clip(raw, runTotal), raw, closeness: 0, pctOff: null, hit: false }; }
  return scorePct(percentError(guess, actual), runTotal);
}
function scorePct(pctOff: number, runTotal: number) {
  const raw = pctOff > PENALTY_OVER_PCT + 1e-9 ? -WRONG_PENALTY : closenessPoints(pctOff);
  return { points: clip(raw, runTotal), raw, closeness: Math.max(0, raw), pctOff, hit: pctOff <= HIT_PCT + 1e-9 };
}
/**
 * WHOLE NUMBERS on the Road (David, Nov 25 2026 1:11 PM: "Only have whole number answers no decimals"): the real price
 * is rounded to whole dollars (never below $1), guesses are whole dollars, and the percent off is a whole number, so
 * the tier you see ("1% off" = Legendary) is exactly the one you got.
 */
export function wholePrice(price: number): number { return Math.max(1, Math.round(price)); }
export function pointsForWholeGuess(guess: number | null, actual: number, runTotal = Infinity) {
  const a = wholePrice(actual); const g = guess == null ? null : Math.round(guess);
  if (g == null || !(g > 0)) return pointsForGuess(null, a, runTotal);
  return scorePct(Math.round(percentError(g, a)), runTotal);
}
/** Legacy name kept for callers/tests: identical to pointsForGuess. */
export const pointsForAnswer = pointsForGuess;

/** Parse what the player typed ("$1,299.5" -> 1299.5). Empty / invalid / <= 0 -> null. */
export function parseGuess(text: string): number | null {
  const t = (text || '').replace(/[$,\s]/g, '');
  if (!/^\d*\.?\d{0,2}$/.test(t) || t === '' || t === '.') return null;
  const v = Number(t);
  return isFinite(v) && v > 0 && v <= MAX_GUESS ? Math.round(v * 100) / 100 : null;
}
/** Live input formatting: digits get thousands commas, one decimal point, at most 2 decimals, max 13 integer digits. */
export function formatGuessInput(text: string): string {
  let t = (text || '').replace(/[^\d.]/g, '');
  const dot = t.indexOf('.');
  let int = dot >= 0 ? t.slice(0, dot) : t; let dec = dot >= 0 ? t.slice(dot + 1).replace(/\./g, '').slice(0, 2) : null;
  int = int.replace(/^0+(?=\d)/, '').slice(0, 13);
  const withCommas = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (dec == null) return withCommas;
  return (withCommas || '0') + '.' + dec;
}
function clip(raw: number, runTotal: number) { if (raw >= 0) return raw; const p = Math.min(-raw, Math.max(0, runTotal)); return p > 0 ? -p : 0; }

import { tk } from '../i18n';
/** Translation keys for the grades (shown with t(grade)). */
export const GRADE_KEYS = [tk('Perfect!'), tk('Spot On!'), tk('Nice!'), tk('Great Guess!'), tk('Not Bad'), tk('Too Far'), tk('Way Off'), tk("Time's Up!")];
export type Grade = 'Perfect!' | 'Spot On!' | 'Nice!' | 'Great Guess!' | 'Not Bad' | 'Too Far' | 'Way Off' | "Time's Up!";
/** Result headline by band (David, Nov 19 11:50 PM): raw = the guess's band points (100/80/60/40/20/0/-25). Empty = Way Off. */
export function gradeFor(raw: number, timedOut = false, typed = true): Grade {
  if (timedOut && typed) return "Time's Up!"; // a typed guess that arrived too late
  if (raw >= 100) return 'Perfect!';
  if (raw >= 80) return 'Spot On!';
  if (raw >= 60) return 'Nice!'; // 6–10% hit; the gold "SO CLOSE!" reaction is the separate ≤5% near-miss (soClose())
  if (raw >= 40) return 'Great Guess!';
  if (raw >= 20) return 'Not Bad';
  if (raw >= 0) return 'Too Far';
  return 'Way Off';
}
/** Headline colour family: good (<=20% off), meh (<=50%), bad (>50% / empty). */
export function gradeTone(raw: number): 'good' | 'meh' | 'bad' { return raw >= 40 ? 'good' : raw >= 0 ? 'meh' : 'bad'; }

/** Run milestones by run wealth, for a full 10-question run (max $1,000,000); a 7-question legacy run scales them by 0.7. */
export const RUN_MILESTONES = [
  { level: 1, name: 'Broke', threshold: 0, ride: 'Walking' },
  { level: 2, name: 'Getting By', threshold: 70_000, ride: 'Bicycle' },
  { level: 3, name: 'Comfortable', threshold: 180_000, ride: 'Compact car' },
  { level: 4, name: 'Doing Well', threshold: 350_000, ride: 'Sports car' },
  { level: 5, name: 'Rich', threshold: 550_000, ride: 'Stretch limo' },
  { level: 6, name: 'Elite', threshold: 780_000, ride: 'Helicopter' },
  { level: 7, name: 'Billionaire Energy', threshold: 1_000_000, ride: 'Private jet' },
] as const;

export function runMilestone(runWealth: number, questions: number = QUESTIONS_PER_RUN) {
  const k = questions / QUESTIONS_PER_RUN;
  let m: (typeof RUN_MILESTONES)[number] = RUN_MILESTONES[0];
  for (const x of RUN_MILESTONES) if (runWealth >= Math.round(x.threshold * k)) m = x;
  return m;
}

/** Practice payouts live in payouts.ts (practice now always pays something; shared daily pot with archive + High/Low). */
export { PRACTICE_PAID_RUNS, PRACTICE_PAYOUT } from './payouts';
