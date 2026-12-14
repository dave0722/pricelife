/**
 * DAILY PRICE LADDER (David, Nov 22 2026: t256u concept, t264u drag mechanic, t265u approved build). It replaces the
 * 10-item Daily Run from LADDER_START on. One ladder a day, the same for everyone (New York date):
 *  - 6 items from the Higher or Lower pool (its own pictures and prices, never the Guess Game pool), shuffled in a tray.
 *  - The player drags items onto the 6 steps (cheapest at the bottom) and taps Submit as soon as 1 is placed (David
 *    t275u: "check as you're doing it"). Only placed items are checked; prices stay hidden until a step locks. Every
 *    item on its exact step locks (its price counts up); wrong ones fly back to the tray.
 *  - A submit with any wrong step costs 1 heart. 3 hearts: 3 misses (or the 2:00 clock) end the game.
 *  - Points: a step that locks on submit 1 / 2 / 3+ scores 150 / 100 / 50, plus 100 for a perfect first try (all 6 on submit 1). Max 1000, so
 *    the Daily's 1000-point day, the 2x reward, the wealth formula and the pacing stay the same (David: "Points systems
 *    stays the same").
 *  - The clock pauses ~1 s on each reveal.
 * Server copy: supabase/migrations/20261122100000_daily_ladder.sql (leaderboard.ladder_days + leaderboard.ladder_steps).
 */
import { Item } from './items';
import { HOL_BASE_POOL as HOL_POOL } from './holPool'; // frozen Ladder pool: new Higher or Lower items never change a scheduled or fallback ladder
import { hashString, mulberry32, seededShuffle } from './rng';
import frozen from './ladderDays.json';

export const LADDER_RUNGS = 6;
export const LADDER_MS = 120_000;
export const LADDER_LIVES = 3;
/** points for a step that locks on submit 1, 2, 3 */
export const STEP_POINTS = [150, 100, 50] as const;
export const PERFECT_BONUS = 100;
export const LADDER_MAX = LADDER_RUNGS * STEP_POINTS[0] + PERFECT_BONUS; // 1000, same as a perfect Daily Run
/**
 * Wealth per ladder point (David t270u: "Stick with our leveling"): the points stay 150 / 100 / 50 + 100 (max 1000), but
 * each point pays this much of a Daily Run point. A ladder day scores ~40% more than a 10-item Daily Run for the same
 * player (you get three tries), so at 1x the wealth tiers / outfits came weeks early. 0.45 keeps tests/unit/pacing.test.ts
 * on its original targets (strong player: Trillionaire ~day 212, crown ~day 92; 0.5 fails average-vs-strong 1.8x). Server copy: leaderboard.on_daily_wealth (credit_run p_pay for game = 'ladder').
 */
export const LADDER_PAY = 0.45;
/** the clock holds this long on each reveal */
export const REVEAL_PAUSE_MS = 1_000;
/** a late tap still counts if it lands within this of the buzzer (network / throttled tab) */
export const LADDER_GRACE_MS = 1_500;
/** No item (or picture) comes back within this many days (David: 30). 91 wild items, 22 of them $1.3K-$37K so the
 *  $1.5K-$50K steps never run dry: every day through 2027-12-31 fills with >= 2 wild items (tests/unit/ladder.test.ts). */
export const NO_REPEAT_DAYS = 30;

const FROZEN = frozen as unknown as { from: string; days: string[][] };
/**
 * "DAILY LADDER #N" (David, t257u): numbered by NY day, #1 = the launch day of the ladder. ONE source: the `from` of the
 * frozen schedule (src/game/ladderDays.json), which also fills the server's leaderboard.ladder_days. To move launch day,
 * regenerate both before deploying (never after a ladder has been played):
 *   npx tsx scripts/gen-ladder-days.ts --start 2026-11-30 && python3 scripts/gen-ladder-sql.py
 * Everything else (numbering, Map tile, share text, unit / SQL / e2e tests) follows.
 */
export const LADDER_START = FROZEN.from;
const dayMs = (k: string) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
const addDays = (k: string, n: number) => new Date(dayMs(k) + n * 86_400_000).toISOString().slice(0, 10);
export function ladderNumber(date: string): number {
  return Math.max(1, Math.round((dayMs(date) - dayMs(LADDER_START)) / 86_400_000) + 1);
}
/** Ladder days replace the Daily Run (earlier days keep their 10-item run, for old saves / the archive). */
export const isLadderDay = (date: string) => date >= LADDER_START;

/**
 * Selection (David t258u: "enough wild and exotic items mixed in but close enough in price to get people thinking"):
 * every step up is 1.25x..2.2x the one below, so the ladder spans ~3x..50x, never orders of magnitude per step. At least
 * 2 wild / exotic items (wild, records, luxury) and at least 2 everyday ones; 6 distinct pictures; nothing used in the
 * previous 30 days.
 */
export const STEP_MIN = 1.25, STEP_MAX = 2.2, MIN_WILD = 2, MIN_PLAIN = 2;
const WILD = new Set(['wild', 'records', 'luxury']);
export const isWild = (i: Item) => WILD.has(i.category);

export type Ladder = { date: string; /** cheapest -> priciest (the answer) */ ids: string[] };

/**
 * One day's ladder. Hard rules: steps 1.25x..2.2x, >= 2 wild, 6 distinct pictures, nothing in `lastUsed` within the
 * last 30 days. Soft: >= 2 everyday items (then >= 1, then 0 when the 30-day rule leaves no such ladder). Candidates go
 * least-recently-used first (with a seeded jitter) so the whole pool keeps cycling.
 */
function build(date: string, pool: readonly Item[], lastUsed: ReadonlyMap<string, number>, day: number, salt = ''): Ladder | null {
  const rand = mulberry32(hashString('pricelife-ladder-v3-' + date + salt));
  const fresh = (k: string) => !lastUsed.has(k) || day - lastUsed.get(k)! >= NO_REPEAT_DAYS;
  const jitter = new Map(pool.map((i) => [i.id, rand() * 6] as const));
  const age = (i: Item) => (lastUsed.has(i.id) ? day - lastUsed.get(i.id)! : 999) + jitter.get(i.id)!;
  const byPrice = pool.filter((i) => i.price >= 5 && fresh(i.id) && fresh('img:' + i.image)).sort((a, b) => a.price - b.price);
  const stale = (xs: Item[]) => xs.map((i) => [age(i), i] as const).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  for (const minPlain of [MIN_PLAIN, 1, 0]) {
    let budget = 400_000;
    const grow = (chain: Item[]): Item[] | null => {
      if (--budget < 0) return null;
      const wild = chain.filter(isWild).length, left = LADDER_RUNGS - chain.length;
      if (wild + left < MIN_WILD || chain.length - wild + left < minPlain) return null;
      if (!left) return chain;
      const top = chain[chain.length - 1];
      for (const n of stale(byPrice.filter((i) => i.price >= top.price * STEP_MIN && i.price <= top.price * STEP_MAX && !chain.some((c) => c.image === i.image)))) {
        const r = grow([...chain, n]); if (r) return r;
      }
      return null;
    };
    for (const first of stale(byPrice)) {
      const chain = grow([first]);
      if (chain) return { date, ids: chain.map((i) => i.id) };
      if (budget < 0) break;
    }
  }
  return null;
}

/**
 * Generate ladders day by day from `from` (so the 30-day no-repeat holds). Used by scripts/gen-ladder-days.ts to write
 * the frozen table; the app reads the frozen table (src/game/ladderDays.json, same rows as the server's
 * leaderboard.ladder_days), so later pool edits never change a past or scheduled ladder.
 */
export function generateLadders(from: string, to: string, pool: readonly Item[] = HOL_POOL): Ladder[] {
  const byId = new Map(pool.map((i) => [i.id, i] as const));
  const lastUsed = new Map<string, number>();
  const out: Ladder[] = [];
  const total = Math.round((dayMs(to) - dayMs(from)) / 86_400_000) + 1;
  for (let day = 0; day < total; day++) {
    const d = addDays(from, day);
    let l: Ladder | null = null;
    for (let k = 0; k < 4 && !l; k++) l = build(d, pool, lastUsed, day, k ? '#' + k : '');
    if (!l) throw new Error('no ladder for ' + d);
    for (const id of l.ids) { lastUsed.set(id, day); lastUsed.set('img:' + byId.get(id)!.image, day); }
    out.push(l);
  }
  return out;
}

export const LADDER_FROZEN_FROM = FROZEN.from;
export const LADDER_FROZEN_TO = addDays(FROZEN.from, FROZEN.days.length - 1);
const fallback = new Map<string, Ladder>();
/** Today's ladder: the frozen table; past its end (or before it, for tests) a generated one. */
export function dailyLadder(date: string): Ladder {
  const i = Math.round((dayMs(date) - dayMs(FROZEN.from)) / 86_400_000);
  if (i >= 0 && i < FROZEN.days.length) return { date, ids: FROZEN.days[i] };
  let l = fallback.get(date);
  if (!l) { l = build(date, HOL_POOL, new Map(), 0) as Ladder; fallback.set(date, l); }
  return l;
}
/** The tray order (same for everyone that day, never already sorted). */
export function trayOrder(l: Ladder): string[] {
  const rand = mulberry32(hashString('pricelife-ladder-tray-' + l.date));
  for (let k = 0; k < 20; k++) {
    const t = seededShuffle(l.ids, rand);
    if (t.some((id, i) => id !== l.ids[i]) && t.some((id, i) => id !== l.ids[LADDER_RUNGS - 1 - i])) return t;
  }
  return [...l.ids].reverse();
}

/**
 * One submit: what is on steps 1..6 (bottom to top), null = an empty step. Since David's t275u ("a submit button, so
 * you can check as you're doing it") a submit may leave steps empty: only the placed items are checked.
 */
export type LadderAttempt = readonly (string | null)[];
/** At most this many submits: each one locks a step or costs a heart (6 steps + 3 hearts). */
export const MAX_SUBMITS = LADDER_RUNGS + LADDER_LIVES;
/** Points for a step that locks on submit k (1-based): 150 / 100 / 50, and 50 for any later submit. */
export const stepPoints = (k: number) => STEP_POINTS[Math.min(k, STEP_POINTS.length) - 1];

/** Result of scoring a list of submits. Same rules as the server (leaderboard.ladder_score). */
export type LadderScore = {
  /** points per step, bottom -> top (150 / 100 / 50 / 0 = never locked) */
  steps: number[];
  /** submit number (1..) each step locked on, null = not locked */
  lockedOn: (number | null)[];
  bonus: number;
  total: number;
  lives: number;
  /** all 6 locked, or out of hearts */
  over: boolean;
};
/**
 * A placed item is right when it is on its exact step of the answer (cheapest first): it locks with its price shown.
 * A submit with any placed item wrong costs 1 heart (one per submit, not per wrong item). Empty steps are not checked.
 * Perfect-first-try bonus only when all 6 locked on submit 1.
 */
export function scoreLadder(answer: readonly string[], attempts: readonly LadderAttempt[]): LadderScore {
  const lockedOn: (number | null)[] = Array(LADDER_RUNGS).fill(null);
  let lives = LADDER_LIVES;
  attempts.forEach((a, k) => {
    let wrong = false;
    for (let i = 0; i < LADDER_RUNGS; i++) {
      if (lockedOn[i] != null || a[i] == null) continue;
      if (a[i] === answer[i]) lockedOn[i] = k + 1; else wrong = true;
    }
    if (wrong) lives--;
  });
  const steps: number[] = lockedOn.map((k) => (k == null ? 0 : stepPoints(k)));
  const bonus = lockedOn.every((k) => k === 1) ? PERFECT_BONUS : 0;
  return { steps, lockedOn, bonus, total: steps.reduce((x, y) => x + y, 0) + bonus, lives, over: lives <= 0 || lockedOn.every((k) => k != null) };
}
/** Throws unless `attempts` is a legal game: 1..9 submits, each 6 steps holding distinct ids of the day (or null),
 *  locked steps kept in place, at least one item placed on an unlocked step, nothing after the game ended. */
export function checkAttempts(answer: readonly string[], attempts: readonly LadderAttempt[]): void {
  if (!Array.isArray(attempts) || attempts.length < 1 || attempts.length > MAX_SUBMITS) throw new Error('bad_run');
  const ids = new Set(answer);
  for (let k = 0; k < attempts.length; k++) {
    const a = attempts[k];
    if (!Array.isArray(a) || a.length !== LADDER_RUNGS) throw new Error('bad_run');
    const placed = a.filter((x) => x != null);
    if (placed.some((x) => typeof x !== 'string' || !ids.has(x)) || new Set(placed).size !== placed.length) throw new Error('bad_run');
    const before = scoreLadder(answer, attempts.slice(0, k));
    if (before.over) throw new Error('bad_run');
    before.lockedOn.forEach((l, i) => { if (l != null && a[i] !== answer[i]) throw new Error('bad_run'); });
    if (!a.some((x, i) => x != null && before.lockedOn[i] == null)) throw new Error('bad_run');
  }
}
/**
 * Share / results marks, one per rung (bottom/cheapest first). A locked step is 🟩 (right spot).
 * An unlocked step is 🟨 when the correct item (or the last item placed here) was one step away,
 * otherwise 🟥. Pure and spoiler-free: no names or prices.
 */
export type LadderRungMark = 'right' | 'near' | 'wrong';
export function ladderRungMarks(answer: readonly string[], attempts: readonly LadderAttempt[]): LadderRungMark[] {
  const lockedOn = scoreLadder(answer, attempts).lockedOn;
  return answer.map((id, i) => {
    if (lockedOn[i] != null) return 'right';
    let lastPos: number | null = null;
    for (const a of attempts) {
      const j = a.indexOf(id);
      if (j >= 0) lastPos = j;
    }
    if (lastPos != null && Math.abs(lastPos - i) === 1) return 'near';
    let lastHere: string | null = null;
    for (const a of attempts) {
      if (a[i] != null) lastHere = a[i] as string;
    }
    if (lastHere != null) {
      const home = answer.indexOf(lastHere);
      if (home >= 0 && Math.abs(home - i) === 1) return 'near';
    }
    return 'wrong';
  });
}

/** One rung on the end-of-run "View results" breakdown (bottom/cheapest first). Names and prices are looked up in the UI. */
export type LadderRungRecap = {
  index: number;
  itemId: string;
  right: boolean;
  lockedOn: number | null;
  mark: LadderRungMark;
  /** Last item the player placed on this rung; null if they never put anything here. */
  pickId: string | null;
};
export function ladderRungRecap(answer: readonly string[], attempts: readonly LadderAttempt[]): LadderRungRecap[] {
  const scored = scoreLadder(answer, attempts);
  const marks = ladderRungMarks(answer, attempts);
  return answer.map((itemId, index) => {
    let pickId: string | null = null;
    for (const a of attempts) if (a[index] != null) pickId = a[index] as string;
    return { index, itemId, right: scored.lockedOn[index] != null, lockedOn: scored.lockedOn[index], mark: marks[index], pickId };
  });
}

/** Ms left on the clock: 120 s from the start, + 1 s per reveal already shown. */
export function ladderTimeLeft(startedAt: number, submits: number, now: number): number {
  return Math.max(0, startedAt + LADDER_MS + submits * REVEAL_PAUSE_MS - now);
}
