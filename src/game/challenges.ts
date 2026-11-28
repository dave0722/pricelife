/**
 * Daily Challenges (David, Nov 21 12:06 AM: "the daily challenges need to change everyday too").
 *
 * Every New York day (same `nyDateKey` as the Daily) shows three challenges: one easy, one medium,
 * one hard, each dealt from its own seeded 12-card deck. Everyone sees the same set on a date. A
 * challenge never comes back within 4 days, and each deck cycles through all 12 before repeating,
 * so the whole 36-challenge pool rotates every 12 days. Progress is tracked per *metric* (rounds
 * played, prices right, best run, 1v1s, shares…) for the current day only and resets at New York
 * midnight; claimed challenge ids are stored with the day key, so each pays once per day.
 */
import { hashString, mulberry32, seededShuffle } from './rng';
import { dayNumber } from './time';
import { t as tx } from '../i18n';

export type ChallengeTier = 'easy' | 'medium' | 'hard';
export type ChallengeIcon = 'target' | 'link' | 'crosshair' | 'calendar' | 'star' | 'trophy' | 'bolt' | 'dice' | 'chevron' | 'share' | 'user' | 'home' | 'chart';

/**
 * What a challenge counts today. `bestRun` and `streak` are maxima (best single run / longest
 * right-in-a-row); everything else is a running count. `cat:*` = prices right in that category.
 */
export type ChallengeMetric =
  | 'rounds' | 'right' | 'streak' | 'quick' | 'easy' | 'medium' | 'hard'
  | 'cat:everyday' | 'cat:home' | 'cat:tech' | 'cat:fashion' | 'cat:vehicles' | 'cat:luxury' | 'cat:wild' | 'cat:records'
  | 'runs' | 'practice' | 'dailyDone' | 'bestRun' | 'aces' | 'sdPlayed' | 'sdWins' | 'shares';

/** Kept as an alias so older imports keep compiling: a challenge id is now any pool id string. */
export type ChallengeKind = string;

export interface ChallengeDef {
  id: string;
  tier: ChallengeTier;
  metric: ChallengeMetric;
  title: string;
  target: number;
  reward: number; // legacy base dollars (unused for payout; claim uses challengePayout(tier, fortune))
  icon: ChallengeIcon;
}

/** "Right" everywhere below = a price within 10% (the game's hit rule). Quick = right in under 3 s. */
export const QUICK_MS = 3_000;

const E = 25_000, M = 60_000, H = 120_000;
const def = (tier: ChallengeTier, id: string, metric: ChallengeMetric, target: number, title: string, reward: number, icon: ChallengeIcon): ChallengeDef => ({ id, tier, metric, target, title, reward, icon });

export const CHALLENGE_POOL: ChallengeDef[] = [
  // easy: show up and play
  def('easy', 'rounds5', 'rounds', 5, tx('Play 5 Rounds'), E, 'target'),
  def('easy', 'rounds10', 'rounds', 10, tx('Play 10 Rounds'), 30_000, 'target'),
  def('easy', 'practice1', 'practice', 1, tx('Finish a Road to Riches run'), E, 'dice'),
  def('easy', 'daily1', 'dailyDone', 1, tx("Finish Today's Daily"), 40_000, 'calendar'),
  def('easy', 'share1', 'shares', 1, tx('Share a Result'), E, 'share'),
  def('easy', 'sd1', 'sdPlayed', 1, tx('Play a 1v1 Showdown'), 40_000, 'user'),
  def('easy', 'right3', 'right', 3, tx('Get 3 Prices Right'), 30_000, 'crosshair'),
  def('easy', 'easy3', 'easy', 3, tx('Get 3 Easy Items Right'), E, 'crosshair'),
  def('easy', 'everyday3', 'cat:everyday', 3, tx('Get 3 Everyday Prices Right'), 30_000, 'target'),
  def('easy', 'home2', 'cat:home', 2, tx('Get 2 Home Prices Right'), 30_000, 'home'),
  def('easy', 'runs2', 'runs', 2, tx('Finish 2 Runs'), 35_000, 'dice'),
  def('easy', 'quick1', 'quick', 1, tx('Get a Price Right in Under 3s'), 30_000, 'bolt'),
  // medium: accuracy and variety
  def('medium', 'right8', 'right', 8, tx('Get 8 Prices Right'), M, 'crosshair'),
  def('medium', 'streak3', 'streak', 3, tx('3 Prices Right in a Row'), 50_000, 'link'),
  def('medium', 'medium3', 'medium', 3, tx('Get 3 Medium Items Right'), M, 'crosshair'),
  def('medium', 'hard2', 'hard', 2, tx('Get 2 Hard Items Right'), 75_000, 'bolt'),
  def('medium', 'tech1', 'cat:tech', 1, tx('Get a Tech Price Right'), 50_000, 'chart'),
  def('medium', 'fashion1', 'cat:fashion', 1, tx('Get a Fashion Price Right'), 50_000, 'star'),
  def('medium', 'vehicles1', 'cat:vehicles', 1, tx('Get a Vehicle Price Right'), M, 'chevron'),
  def('medium', 'wild2', 'cat:wild', 2, tx('Get 2 Wild Prices Right'), 70_000, 'star'),
  def('medium', 'practice2', 'practice', 2, tx('Finish 2 Road to Riches runs'), 50_000, 'dice'),
  def('medium', 'score400', 'bestRun', 400, tx('Score 400+ in One Run'), 70_000, 'star'),
  def('medium', 'quick3', 'quick', 3, tx('Get 3 Prices Right in Under 3s'), 70_000, 'bolt'),
  def('medium', 'rounds20', 'rounds', 20, tx('Play 20 Rounds'), M, 'target'),
  // hard: big runs and rare finds
  def('hard', 'score600', 'bestRun', 600, tx('Score 600+ in One Run'), H, 'star'),
  def('hard', 'score800', 'bestRun', 800, tx('Score 800+ in One Run'), 150_000, 'trophy'),
  def('hard', 'ace', 'aces', 1, tx('Ace a Run (Every Price Right)'), 150_000, 'trophy'),
  def('hard', 'streak5', 'streak', 5, tx('5 Prices Right in a Row'), 100_000, 'link'),
  def('hard', 'streak7', 'streak', 7, tx('7 Prices Right in a Row'), 140_000, 'link'),
  def('hard', 'hard4', 'hard', 4, tx('Get 4 Hard Items Right'), H, 'bolt'),
  def('hard', 'luxury1', 'cat:luxury', 1, tx('Get a Luxury Price Right'), 100_000, 'trophy'),
  def('hard', 'records1', 'cat:records', 1, tx('Get a Record Sale Right'), 100_000, 'trophy'),
  def('hard', 'right15', 'right', 15, tx('Get 15 Prices Right'), H, 'crosshair'),
  def('hard', 'sdWin1', 'sdWins', 1, tx('Win a 1v1 Showdown'), H, 'user'),
  def('hard', 'sd3', 'sdPlayed', 3, tx('Play 3 1v1 Showdowns'), 100_000, 'user'),
  def('hard', 'vehicles2', 'cat:vehicles', 2, tx('Get 2 Vehicle Prices Right'), H, 'chevron'),
];

export const CHALLENGE_BY_ID: Record<string, ChallengeDef> = Object.fromEntries(CHALLENGE_POOL.map((c) => [c.id, c]));
export const CHALLENGE_TIERS: ChallengeTier[] = ['easy', 'medium', 'hard'];
const TIER_POOL: Record<ChallengeTier, ChallengeDef[]> = {
  easy: CHALLENGE_POOL.filter((c) => c.tier === 'easy'),
  medium: CHALLENGE_POOL.filter((c) => c.tier === 'medium'),
  hard: CHALLENGE_POOL.filter((c) => c.tier === 'hard'),
};

const EPOCH = dayNumber('2026-01-01');
/** Leading slots of a deck that may not reuse the previous deck's trailing slots (seam guard). */
const SEAM = 3;

function rawDeck(tier: ChallengeTier, deckNo: number): ChallengeDef[] {
  return seededShuffle(TIER_POOL[tier], mulberry32(hashString(`pricelife-challenges-v2-${tier}-${deckNo}`)));
}

/**
 * Deck `deckNo` for a tier. Its first SEAM cards never repeat the previous deck's last SEAM cards
 * (conflicts swap with mid-deck cards). The swap never touches the tail, so the previous deck's
 * tail is just its raw shuffle: no recursion, O(1) per date.
 */
function deck(tier: ChallengeTier, deckNo: number): ChallengeDef[] {
  const d = rawDeck(tier, deckNo);
  const prevTail = new Set(rawDeck(tier, deckNo - 1).slice(-SEAM).map((c) => c.id));
  for (let i = 0; i < SEAM; i++) {
    if (!prevTail.has(d[i].id)) continue;
    for (let j = SEAM; j < d.length - SEAM; j++) {
      if (!prevTail.has(d[j].id)) { [d[i], d[j]] = [d[j], d[i]]; break; }
    }
  }
  return d;
}

/** Three challenges for a New York date: easy, medium, hard. Same for everyone; changes every day. */
export function challengesForDate(dateKey: string): ChallengeDef[] {
  const day = dayNumber(dateKey) - EPOCH;
  return CHALLENGE_TIERS.map((tier) => {
    const size = TIER_POOL[tier].length;
    const deckNo = Math.floor(day / size);
    return deck(tier, deckNo)[day - deckNo * size];
  });
}

export interface ChallengeState {
  date: string;
  /** Today's metric values (keys = ChallengeMetric). Older saves stored per-challenge keys; see normalizeChallengeState. */
  progress: Partial<Record<string, number>>;
  /** Challenge ids already paid out today. */
  claimed: string[];
  combo: number; // current consecutive right picks today
  /** 2 = metric-based progress (rotation, Nov 21 2026). Missing = legacy fixed-pool save. */
  v?: number;
}

export function freshChallenges(date: string): ChallengeState {
  return { date, progress: {}, claimed: [], combo: 0, v: 2 };
}

const LEGACY_METRIC: Record<string, ChallengeMetric> = {
  rounds: 'rounds', correct5: 'right', streak3: 'streak', dailyDone: 'dailyDone', practiceRun: 'practice',
  hardHit: 'hard', vehicleHits: 'cat:vehicles', aceRun: 'aces',
};

/**
 * Upgrades a legacy (pre-rotation) day state in place of the same date: per-challenge progress maps
 * onto metrics, and each legacy claim uses up one of today's new challenges, so nobody is paid more
 * than three challenges on the switch-over day.
 */
export function normalizeChallengeState(cs: ChallengeState): ChallengeState {
  if (cs.v === 2) return cs;
  const old = cs.progress ?? {};
  const progress: Partial<Record<string, number>> = {};
  for (const [k, v] of Object.entries(old)) {
    if (typeof v !== 'number') continue;
    const m = LEGACY_METRIC[k];
    if (m) progress[m] = Math.max(progress[m] ?? 0, v);
    else if (k === 'score500' && v >= 1) progress.bestRun = Math.max(progress.bestRun ?? 0, 500);
  }
  const legacyClaims = (cs.claimed ?? []).filter((id) => !CHALLENGE_BY_ID[id]).length;
  const today = challengesForDate(cs.date).map((c) => c.id);
  const claimed = [...(cs.claimed ?? []).filter((id) => CHALLENGE_BY_ID[id]), ...today.slice(0, legacyClaims)];
  return { date: cs.date, progress, claimed: Array.from(new Set(claimed)), combo: cs.combo ?? 0, v: 2 };
}

/** Today's state for `dateKey`: same day keeps progress; a new day starts fresh. */
export function challengeStateFor(cs: ChallengeState, dateKey: string): ChallengeState {
  if (cs.date !== dateKey) return freshChallenges(dateKey);
  return normalizeChallengeState(cs);
}

export interface GuessEvent { type: 'guess'; correct: boolean; difficulty: string; category: string; ms?: number }
export interface RunEvent { type: 'run'; mode: 'daily' | 'practice' | 'archive'; points: number; correctCount: number; questions?: number }
export interface ShowdownEvent { type: 'showdown'; win: boolean }
export interface ShareEvent { type: 'share' }
export type ChallengeEvent = GuessEvent | RunEvent | ShowdownEvent | ShareEvent;

export function applyChallengeEvent(cs0: ChallengeState, ev: ChallengeEvent): ChallengeState {
  const cs = normalizeChallengeState(cs0);
  const p = { ...cs.progress };
  const bump = (k: ChallengeMetric, by = 1) => { p[k] = (p[k] ?? 0) + by; };
  const max = (k: ChallengeMetric, v: number) => { p[k] = Math.max(p[k] ?? 0, v); };
  let combo = cs.combo ?? 0;
  if (ev.type === 'guess') {
    bump('rounds');
    combo = ev.correct ? combo + 1 : 0;
    max('streak', combo);
    if (ev.correct) {
      bump('right');
      if (ev.difficulty === 'easy' || ev.difficulty === 'medium' || ev.difficulty === 'hard') bump(ev.difficulty);
      bump(('cat:' + ev.category) as ChallengeMetric);
      if (ev.ms != null && ev.ms < QUICK_MS) bump('quick');
    }
  } else if (ev.type === 'run') {
    bump('runs');
    if (ev.mode === 'daily') bump('dailyDone');
    if (ev.mode === 'practice') bump('practice');
    max('bestRun', ev.points);
    if (ev.correctCount >= (ev.questions ?? 10)) bump('aces');
  } else if (ev.type === 'showdown') {
    bump('sdPlayed');
    if (ev.win) bump('sdWins');
  } else {
    bump('shares');
  }
  return { ...cs, progress: p, combo };
}

/** Progress toward a challenge, clamped to its target (for the bar and the "x/y" label). */
export function challengeProgress(cs: ChallengeState, c: ChallengeDef): number {
  const v = cs.v === 2 ? cs.progress[c.metric] ?? 0 : normalizeChallengeState(cs).progress[c.metric] ?? 0;
  return Math.min(c.target, Math.max(0, v));
}

export function isComplete(cs: ChallengeState, c: ChallengeDef) {
  return challengeProgress(cs, c) >= c.target;
}
