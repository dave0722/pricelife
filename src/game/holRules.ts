/**
 * Higher or Lower (David, Nov 21 2026 4:14-4:19 PM): an item with its price, a second item, tap up (costs more) or down
 * (costs less). Solo and 1v1 share these rules; the 1v1 server mirrors them (supabase/migrations/*_showdown_higher_lower.sql).
 *
 * LIVES: "3 tries before you're not allowed to guess anymore" is read as 3 lives per run: each wrong answer costs one,
 * the run ends on the third miss, the score is the run's right answers. Everything about it lives here (HOL_LIVES +
 * livesLeft / isOut) so it is one change if David meant 3 runs per day instead.
 */
import type { Item } from './items';
import exotic from './itemsExotic.json';
import { mulberry32 } from './rng';

/** v3 items that absorbed a duplicate exotic sale (Nov 21 2026 de-dupe): drawn like exotics (weight 4). */
const PROMOTED: ReadonlySet<string> = new Set((exotic as unknown as { promoted?: string[] }).promoted ?? []);

export const HOL_LIVES = 3;
/** 10 s per guess (David, Nov 21 8:19 PM: "On high or low you lose a life if you dont answer in time"): no answer = a miss. */
export const HOL_GUESS_MS = 10_000;
export const HOL_GUESS_SECONDS = HOL_GUESS_MS / 1000;
/**
 * Pair difficulty (David, Nov 21 4:26 PM: "Make the gap between the prices big enough to be reasonably challenging"),
 * on the price ratio (log scale): never closer than 1.3x (no coin flips on near-identical prices), never wider than
 * 10x at the start (no giveaways), and the cap narrows log-linearly to 4x over the first 20 answers so a run ramps up.
 * If no unused item fits the window, the draw relaxes to the 10x cap, then to "any ratio >= 1.3x" (pool exhaustion
 * only). The 1v1 server uses the same numbers (showdown.hol_max_ratio / showdown.hol_ok).
 */
export const HOL_MIN_RATIO = 1.3;
export const HOL_MAX_RATIO_START = 10;
export const HOL_MAX_RATIO_END = 4;
export const HOL_RAMP_STEPS = 20;
/** Widest allowed ratio for pair number `step` (0 = the first question). */
export function maxRatioAt(step: number): number {
  const t = Math.min(1, Math.max(0, step) / HOL_RAMP_STEPS);
  return Math.exp(Math.log(HOL_MAX_RATIO_START) + (Math.log(HOL_MAX_RATIO_END) - Math.log(HOL_MAX_RATIO_START)) * t);
}
/** Streak milestones that get the flourish. */
export const HOL_MILESTONES = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100];
export const isMilestone = (streak: number) => HOL_MILESTONES.includes(streak);

export type HolDir = 'higher' | 'lower';

export function holOk(a: number, b: number, maxRatio = HOL_MAX_RATIO_START): boolean {
  if (!(a > 0) || !(b > 0)) return false;
  const r = Math.max(a, b) / Math.min(a, b);
  return r >= HOL_MIN_RATIO && r <= maxRatio * (1 + 1e-9);
}
export function isRight(dir: HolDir, prev: number, next: number): boolean {
  return dir === 'higher' ? next > prev : next < prev;
}
export function livesLeft(answered: number, correct: number, lives = HOL_LIVES): number {
  return Math.max(0, lives - (answered - correct));
}
export function isOut(answered: number, correct: number, lives = HOL_LIVES): boolean {
  return livesLeft(answered, correct, lives) === 0;
}

/** Draw weight: the Higher or Lower exotic set 4, luxury / wild / records items 3, everyday 1 (same as the server). */
export function holWeight(it: Item): number {
  if (it.id.startsWith('hol-') || PROMOTED.has(it.id)) return 4;
  return it.category === 'luxury' || it.category === 'wild' || it.category === 'records' ? 3 : 1;
}

/** Weighted random pick (Efraimidis-Spirakis) of an unused item answerable against `prev` for pair number `step`. */
export function pickNext(pool: readonly Item[], used: ReadonlySet<string>, prev: Item | null, rng: () => number, step = 0): Item | null {
  const keys = new Map<string, number>(); // one random key per item, reused across the relax tiers
  const key = (it: Item) => { let k = keys.get(it.id); if (k == null) { k = Math.pow(Math.max(1e-12, rng()), 1 / holWeight(it)); keys.set(it.id, k); } return k; };
  for (const cap of prev ? [maxRatioAt(step), HOL_MAX_RATIO_START, Infinity] : [Infinity]) {
    let best: Item | null = null; let bestKey = -1;
    for (const it of pool) {
      if (used.has(it.id) || !(it.price > 0)) continue;
      if (prev && !holOk(prev.price, it.price, cap)) continue;
      const k = key(it);
      if (k > bestKey) { bestKey = k; best = it; }
    }
    if (best) return best;
  }
  return null;
}

export interface HolRun {
  ids: string[]; // ids[idx] is the known item, ids[idx + 1] the mystery one
  idx: number;
  score: number; // right answers this run
  answered: number;
  streak: number; // right answers in a row (live)
  bestStreak: number;
  over: boolean;
  /** Seeded chain (friend challenges, Nov 29 2026): pair k is drawn with holStepRng(seed, k), so the same seed gives the same items. */
  seed?: number;
}

export function newHolRun(pool: readonly Item[], rng: () => number): HolRun {
  const a = pickNext(pool, new Set(), null, rng);
  if (!a) throw new Error('No items');
  const b = pickNext(pool, new Set([a.id]), a, rng, 0);
  if (!b) throw new Error('No items');
  return { ids: [a.id, b.id], idx: 0, score: 0, answered: 0, streak: 0, bestStreak: 0, over: false };
}

/** Fresh 32-bit seed for a new solo run. */
export function newHolSeed(rand: () => number = Math.random): number { return Math.floor(rand() * 0x100000000) >>> 0; }
/** Stateless per-draw RNG: draw number `k` (0 = first known item, 1 = first mystery item, ...) of chain `seed`. */
export function holStepRng(seed: number, k: number): () => number {
  return mulberry32((Math.imul((seed >>> 0) ^ 0x9e3779b9, 0x85ebca6b) + Math.imul(k + 1, 0xc2b2ae35)) >>> 0);
}
/** A run whose whole item chain follows from `seed` (the answers never change which items come next). */
export function newHolRunSeeded(pool: readonly Item[], seed: number): HolRun {
  const s = seed >>> 0;
  const a = pickNext(pool, new Set(), null, holStepRng(s, 0));
  if (!a) throw new Error('No items');
  const b = pickNext(pool, new Set([a.id]), a, holStepRng(s, 1), 0);
  if (!b) throw new Error('No items');
  return { ids: [a.id, b.id], idx: 0, score: 0, answered: 0, streak: 0, bestStreak: 0, over: false, seed: s };
}
/** RNG for the run's next draw: seeded runs stay on their chain, older (unseeded) saved runs keep Math.random. */
export function holNextRng(run: HolRun, rand: () => number = Math.random): () => number {
  return run.seed != null ? holStepRng(run.seed, run.ids.length) : rand;
}

/** Remember about this many recently seen item ids (several back-to-back games) so a new solo run can avoid them. */
export const HOL_RECENT_MAX = 64;
/** How far along a seeded chain we inspect when picking a fresh solo seed. */
export const HOL_AVOID_LOOKAHEAD = 24;
/** Tries when searching for a seed whose opening chain misses recently seen items. */
export const HOL_SEED_TRIES = 40;

/** The item ids a seed would deal, in order (independent of answers). Friend-challenge links stay a pure function of seed. */
export function holChainIds(pool: readonly Item[], seed: number, limit = HOL_AVOID_LOOKAHEAD): string[] {
  const s = seed >>> 0;
  const ids: string[] = [];
  let prev: Item | null = null;
  for (let k = 0; k < limit; k++) {
    const it = pickNext(pool, new Set(ids), prev, holStepRng(s, k), Math.max(0, ids.length - 1));
    if (!it) break;
    ids.push(it.id);
    prev = it;
  }
  return ids;
}

/**
 * A fresh solo seed whose opening chain avoids `avoid` when the pool allows.
 * Existing friend-challenge seeds are unchanged: this only picks a new seed, then newHolRunSeeded stays deterministic.
 */
export function pickHolSeed(pool: readonly Item[], avoid: ReadonlySet<string>, rand: () => number = Math.random, tries = HOL_SEED_TRIES): number {
  let best = newHolSeed(rand);
  if (avoid.size === 0) return best;
  let bestHits = Infinity;
  for (let i = 0; i < Math.max(1, tries); i++) {
    const seed = i === 0 ? best : newHolSeed(rand);
    const hits = holChainIds(pool, seed).reduce((n, id) => n + (avoid.has(id) ? 1 : 0), 0);
    if (hits < bestHits) { bestHits = hits; best = seed; if (hits === 0) break; }
  }
  return best;
}

/** Newest-first recent list, unique, capped. Used by recordHol so Play again / the next game skip just-seen items. */
export function rememberHolRecent(prev: readonly string[] | undefined, seen: readonly string[] | undefined, max = HOL_RECENT_MAX): string[] {
  const out: string[] = [];
  const add = (id: string) => { if (id && !out.includes(id)) out.push(id); };
  for (const id of seen ?? []) add(id);
  for (const id of prev ?? []) add(id);
  return out.slice(0, Math.max(0, max));
}

export interface HolStep { run: HolRun; right: boolean; prev: number; next: number }
/** Answer the current pair (`dir` null = the 10 s ran out: never right, costs a life). Draws the next mystery item (no repeats in a run); ends the run when the lives are gone. */
export function holAnswer(run: HolRun, dir: HolDir | null, byId: (id: string) => Item | undefined, pool: readonly Item[], rng: () => number): HolStep {
  if (run.over) throw new Error('Run is over');
  const a = byId(run.ids[run.idx]); const b = byId(run.ids[run.idx + 1]);
  if (!a || !b) throw new Error('Unknown item');
  const right = dir != null && isRight(dir, a.price, b.price);
  const score = run.score + (right ? 1 : 0); const answered = run.answered + 1;
  const streak = right ? run.streak + 1 : 0;
  let ids = run.ids; let over = isOut(answered, score);
  if (!over) {
    const nxt = pickNext(pool, new Set(ids), b, rng, ids.length - 1);
    if (nxt) ids = [...ids, nxt.id]; else over = true; // pool exhausted: a (very) perfect run ends here
  }
  return { run: { ...run, ids, idx: over ? run.idx : run.idx + 1, score, answered, streak, bestStreak: Math.max(run.bestStreak, streak), over }, right, prev: a.price, next: b.price };
}

/** Share text for a finished run (no link tracking, no names). */
export function holShareText(score: number, bestStreak: number, best: number, link: string): string {
  const fire = bestStreak >= 5 ? ' 🔥' : '';
  return `PriceLife · Higher or Lower\n⬆️⬇️ ${score} right · best streak ${bestStreak}${fire}\nMy best: ${best}\n${link}`;
}
