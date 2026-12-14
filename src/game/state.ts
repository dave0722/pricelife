import { ThemeId, isThemeId, DEFAULT_THEME } from '../ui/themes';
/**
 * Pure game-state transitions (no React, no storage) so they can be unit tested.
 * Everything time-dependent takes `now` (UTC ms) explicitly.
 */
import { ITEM_BY_ID } from './items';
import { outfitForPoints } from '../ui/neon/player';
import { QUESTIONS_PER_RUN, DOLLARS_PER_POINT, pointsForGuess, pointsForWholeGuess, MAX_GUESS, comboMultiplier, QUESTION_MS, questionMsFor, TIMER_GRACE_MS, PRACTICE_PAID_RUNS, PRACTICE_PAYOUT } from './scoring';
import { LAUNCH_DATE, Mark } from './share';
import { dayNumber } from './time';
import { tierFor, earningsFor, TIERS, capFortuneGain, capDayGain, challengePayout, legacyTravelIndexFor, v2TravelIndexFor, RIDE_REV, TIER_REV, remapLegacyTierIndex } from './tiers';
import { nyDateKey, daysBetween, addDays } from './time';
import { dailyItemIds, dealPractice } from './daily';
import { rightBonusMult, practiceFactor, takeBonus, holPaidPoints, applyHolGuess, BonusPot } from './payouts';
import { generateChoices, choiceSeed, Choices } from './choices';
import { dailyLadder, isLadderDay, scoreLadder, checkAttempts, ladderTimeLeft, ladderRungMarks, LADDER_GRACE_MS, LADDER_PAY, LADDER_MS, LADDER_START, LadderScore, LadderRungMark } from './ladderRules';
import { rememberHolRecent } from './holRules';
import type { PausedModes } from './resume';
import { clearStalePaused, resumeRunClock, stashActiveRun } from './resume';
import { ChallengeState, ChallengeEvent, ChallengeTier, freshChallenges, applyChallengeEvent, challengesForDate, isComplete, challengeStateFor, normalizeChallengeState } from './challenges';

import { normalizeRoad, roadLivesLeft, roadPayMult, type RoadSave } from '../road/road';
import { dealRoadRun } from '../road/items';
import { dealPracticeItems } from './practiceBag';
import { t as tx } from '../i18n';
export const SAVE_VERSION = 2; // v2: pick-only rounds (v1 saves are migrated in hydrate)

/** One answered question. `pick` is the price the player chose from `options` (null = the clock ran out). */
export interface GuessRecord { itemId: string; pick: number | null; options: number[]; correct: boolean; /** after clipping (run never < 0) */ points: number; combo: number; earned: number; timedOut?: boolean; ms?: number;
  /** index of the picked option (multiple choice) */ pickIndex?: number;
  /** closeness points of the pick (100 when correct, 0 on a timeout) */ closeness?: number; /** percent off (null on a timeout) */ pctOff?: number | null; /** points before clipping: closeness - 25 for a wrong pick, -25 on a timeout */ raw?: number }
export type RunMode = 'daily' | 'practice' | 'archive';
export interface RunState {
  mode: RunMode; // archive = a past (or friend-challenged) daily set: same items/options, no streak/daily credit
  date: string; // for daily/archive: the set's New York date
  qStartedAt?: number | null; // when the current question's 10 s clock started (persisted: reloading doesn't reset it)
  /** Frozen ms left on the current question; set while the player is away so the clock does not run. */
  qPausedLeftMs?: number | null;
  vs?: { name: string; points: number } | null; // friend's score from a challenge link
  itemIds: string[];
  index: number; // current question index
  guesses: GuessRecord[];
  startedAt: number;
  finished: boolean;
  /** false for practice runs past the day's paid allowance: they score points but earn no fortune */
  paid?: boolean;
  /** fortune pay factor of this run (practice: 0.5 for the day's first 3 runs, 0.15 after; payouts.ts) */
  payFactor?: number;
  /** Server run id (practice / archive): the wealth ledger books each run once (src/leaderboard/wealthSync.ts). */
  rid?: string;
  /** Rewarded-ad 2x claim for this finished run (idempotent across refresh / repeat taps). */
  rewardClaimed?: boolean;
  rewardBonusPoints?: number;
  rewardBonusEarned?: number;
  /** 5 right = 2x cash (payouts.ts rightBonusMult): paid once when the game ends */
  rightBonus?: RightBonus;
  /** Daily Price Ladder (ladder days): itemIds = the answer (cheapest first); every Submit is kept (server replays it). */
  ladder?: LadderRun;
  /** Road to Riches run (a practice run played on the road screen: same items, pay and server ledger) */
  road?: boolean;
  /** Road run that ended before question 10 because all 3 lives were lost (the server books the rest as unanswered) */
  endedEarly?: boolean;
  /** Road completion bonus paid once at the end (Road Cash; src/road/road.ts roadCompletionBonus) */
  roadBonus?: { kind: 'complete' | 'flawless'; cash: number };
  /** the ride's run perks (road.ts ridePerks): Time Boost ms on every question's clock, Cash Boost % on the run's earnings */
  roadPerks?: { boostPct: number; timeMs: number; ride?: string };
  /** Cash Boost paid once at the end (Road Cash, like the completion bonus): pct of the run's earnings */
  roadBoost?: { pct: number; cash: number };
  /** Coins collected on the driving phases this run (count the server re-checks). */
  roadCoins?: number;
  /** Seed of this road run's drives (coin layout + boost roll per drive); a friend challenge replays it (game/roadChallenge.ts). */
  roadSeed?: number;
  /** Friend challenge: the challenger's ride + Power / Time levels lent for this run, their score and name. */
  roadLend?: { ride: string; engine: number; time: number };
  roadVs?: { points: number | null; name: string | null };
  /** Challenge score inputs: coins collected / coins reached over all drives (all road runs). */
  roadDrive?: { coins: number; passed: number };
  /** Wealth actually applied from those coins (after day / ride caps). */
  roadCoinEarned?: number;
}
export interface LadderRun {
  /** each Submit: what is on steps 1..6 (bottom to top), null = empty step (only placed items are checked) */
  attempts: (string | null)[][];
  /** ms since the start at each Submit (clock check) */
  at: number[];
  /** perfect-first-try bonus once finished (100 or 0) */
  bonus?: number;
  bonusEarned?: number;
  /** finished because the clock ran out */
  timedOut?: boolean;
  /** Frozen ms left on the 2:00 clock while the player is away. */
  pausedLeftMs?: number | null;
}
export interface DailyRecord { points: number; wealth: number; completedAt: number; /** per-question log (since the neon build) */ log?: { itemId: string; correct: boolean; earned: number; points?: number; timedOut?: boolean }[]; /** Daily Price Ladder: the submits, for the server (lb_ladder_submit) */ ladder?: { attempts: (string | null)[][] } }
export interface Settings { sound: boolean; haptics: boolean; reducedMotion: boolean; quality: 'auto' | 'ultra' | 'high' | 'medium' | 'low' | 'off'; /** Road to Riches camera rumble on boost / coin pickups (default on) */ cameraShake?: boolean; theme: ThemeId; /** set once the player picks a theme in Settings */ themeChosen?: boolean; /** in-game reminder prompt already shown (or accepted / dismissed) */ pushPrompted?: boolean }
export interface PracticeSave {
  date: string | null;
  runs: number;
  /** Remaining shuffle-bag of practice item ids (persisted across sessions / reloads). */
  bag?: string[];
  /** Last practice item dealt; the next cycle will not start with this id. */
  last?: string | null;
  /** Pool revision the bag was shuffled for; a mismatch starts a fresh cycle. */
  bagRev?: string;
  /** Road to Riches luxury shuffle-bag (1-2 famous luxury items per run; src/road/items.ts) */
  lux?: string[];
  luxLast?: string | null;
  luxRev?: string;
}
export interface SaveState {
  version: number;
  createdAt: number;
  profile: { characterId: string | null; nickname: string; onboarded: boolean };
  fortune: number;
  stats: { rounds: number; runs: number; correct: number; bestCombo: number; aces: number; bestRun: number; bestDaily: number; totalPoints: number; earnedFromChallenges: number; /** lifetime points from DAILY runs only (after penalties, never < 0): XP, level and outfit unlocks */ dailyPoints: number; /** outfit already earned before the Nov 20 threshold raise; never taken away */ outfitFloor?: number; /** outfits unlock by wealth (Nov 21 8:01 PM); points-earned outfits were folded into outfitFloor once */ outfitByWealth?: boolean };
  /** practice runs started per NY day: the first PRACTICE_PAID_RUNS pay 0.5x, later ones 0.15x (payouts.ts) */
  practice: PracticeSave;
  daily: { history: Record<string, DailyRecord>; streak: number; bestStreak: number; lastDate: string | null };
  challenges: ChallengeState;
  run: RunState | null;
  highestTierSeen: number;
  /** tiers.ts TIER_REV highestTierSeen is indexed against (10 levels since Nov 22 10:38 PM; older saves used LEGACY_TIERS). */
  tierRev?: number;
  /** Rides were respaced (Nov 22 2026 9:25 PM): an older save never drops below the ride it had (tiers.ts rideIndexFor). */
  rideFloor?: number;
  /** tiers.ts RIDE_REV the ride floor was last raised for (rides respaced again Nov 22 10:18 PM). */
  rideRev?: number;
  /** 1 = highestTierSeen was reconciled to the server wealth once (Nov 27 2026). */
  tierFixRev?: number;
  pendingUpgrade: { from: number; to: number } | null;
  settings: Settings;
  archive: Record<string, { best: number; plays: number }>;
  /** Finished Showdown matches already paid out on this device (once per match id). */
  showdown: ShowdownSave;
  /** Higher or Lower (solo): personal bests on this device. Optional so older saves load unchanged. */
  hol?: HolSave;
  /** In-progress modes the player backed out of, keyed per mode (and NY date). Clock is frozen. */
  pausedModes?: PausedModes;
  /** Paid points drawn today from the practice + archive + solo High/Low pot (payouts.ts BONUS_PLAY_CAP_POINTS). */
  bonusPot?: BonusPot;
  /** Fortune at the first NY-day wealth gain (tiers.ts dayWealthCeil). Older saves omit this and start a new day on the next gain. challengeEarned is today's claimed challenge cash, which sits on top of the day cap. */
  wealthDay?: { date: string; start: number; challengeEarned?: number };
  /** Road to Riches: Road Cash, garage upgrades, rarity tally (src/road/road.ts). Optional so older saves load unchanged. */
  road?: RoadSave;
}

export interface HolSave { best: number; bestStreak: number; plays: number; /** Newest-first ids seen in recent solo runs (avoided in the next game when the pool allows). */ recent?: string[] }
/** Record a finished solo Higher or Lower run. No fortune / XP: a pure score mode. */
function normalizePot(x: unknown): BonusPot | undefined {
  const p = x as BonusPot | undefined;
  return p && typeof p.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && Number.isFinite(p.pts) && p.pts >= 0 ? { date: p.date, pts: p.pts } : undefined;
}
function normalizeWealthDay(x: unknown): SaveState['wealthDay'] {
  const d = x as SaveState['wealthDay'];
  if (!d || typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date) || !Number.isFinite(d.start) || d.start < 0) return undefined;
  const challengeEarned = Math.max(0, Math.floor(Number(d.challengeEarned) || 0));
  return { date: d.date, start: Math.floor(d.start), ...(challengeEarned > 0 ? { challengeEarned } : {}) };
}
/** Fortune used as the day's cap base: already recorded, or this gain's starting fortune. */
export function wealthDayStart(s: SaveState, now: number, before = s.fortune): number {
  const today = nyDateKey(now);
  return s.wealthDay?.date === today ? s.wealthDay.start : Math.max(0, before);
}
export function wealthDayChallengeEarned(s: SaveState, now: number): number {
  const today = nyDateKey(now);
  return s.wealthDay?.date === today ? Math.max(0, Math.floor(Number(s.wealthDay.challengeEarned) || 0)) : 0;
}
function withWealthDay(s: SaveState, now: number, before = s.fortune): SaveState {
  const today = nyDateKey(now);
  if (s.wealthDay?.date === today) return s;
  return { ...s, wealthDay: { date: today, start: Math.max(0, before) } };
}

/**
 * A right solo Higher-or-Lower guess earns wealth (David, Nov 21 10:37 PM / Nov 23 8:37 PM): holPaidPoints(streak)
 * from the shared daily pot, then scaled cash (HOL_CASH_SCALE) at the tier rate so 2 rights pay at least $12K.
 * Ride cap still applies; the day ceiling cannot push a fresh guess below the ~$6K/right floor. Returns the cash added.
 */
export function creditHolRight(s: SaveState, streak: number, now: number): { state: SaveState; earned: number } {
  const t = takeBonus(s.bonusPot, holPaidPoints(streak), now);
  if (t.pts <= 0) return { state: { ...s, bonusPot: t.pot }, earned: 0 };
  const s1 = withWealthDay({ ...s, bonusPot: t.pot }, now, s.fortune);
  const before = tierFor(s.fortune).index;
  const fortune = applyHolGuess(s.fortune, t.pts, wealthDayStart(s1, now, s.fortune), wealthDayChallengeEarned(s1, now));
  const after = tierFor(fortune).index;
  return { state: { ...s1, fortune, highestTierSeen: Math.max(s1.highestTierSeen, after), pendingUpgrade: mergeUpgrade(s1, before, after) }, earned: fortune - s.fortune };
}

/** The server's wealth is the official one (wealthSync.ts): adopt it once nothing is still on its way. No upgrade popup. */
/** One time per device (Nov 27 2026): a solo Higher or Lower game's unbooked gains once set a milestone the server never confirmed
 *  ($40M Rich shown, server $27.7M). Once the device is in sync with the server, drop a milestone above the server's tier. */
export function reconcileMilestone(s: SaveState, serverWealth: number): SaveState {
  if (s.tierFixRev === 1) return s;
  const at = tierFor(Math.max(serverWealth, s.fortune)).index;
  return s.highestTierSeen > at ? { ...s, tierFixRev: 1, highestTierSeen: at, pendingUpgrade: null } : { ...s, tierFixRev: 1 };
}

export function adoptServerWealth(s: SaveState, wealth: number): SaveState {
  const w = Math.max(0, Math.floor(Number(wealth) || 0));
  if (w === s.fortune) return s;
  // Rolling back to a lower server wealth (unbooked local gains are gone) also takes back a milestone only those gains reached,
  // so Profile "Top milestone", the ride and the outfit all follow the server number.
  const at = tierFor(w).index;
  return { ...s, fortune: w, highestTierSeen: w < s.fortune ? at : Math.max(s.highestTierSeen, at) };
}

/**
 * Apply a save-code snapshot, then official server wealth (the snapshot fortune is never trusted above the server).
 * Mid-run state is dropped so a restore never resumes a live timer.
 */
export function applySaveSnapshot(snap: unknown, wealth: number | null, now: number): SaveState {
  let s = hydrate(snap, now);
  s = { ...s, run: null, pendingUpgrade: null, profile: { ...s.profile, onboarded: true } };
  if (wealth != null && Number.isFinite(Number(wealth))) s = adoptServerWealth(s, Number(wealth));
  return s;
}

export function recordHol(s: SaveState, score: number, bestStreak: number, seenIds?: readonly string[]): { state: SaveState; newBest: boolean } {
  const prev = s.hol ?? { best: 0, bestStreak: 0, plays: 0 };
  const sc = Math.max(0, Math.floor(Number(score) || 0)); const bs = Math.max(0, Math.floor(Number(bestStreak) || 0));
  const newBest = sc > prev.best;
  const recent = rememberHolRecent(prev.recent, seenIds);
  return { state: { ...s, hol: { best: Math.max(prev.best, sc), bestStreak: Math.max(prev.bestStreak, bs), plays: prev.plays + 1, ...(recent.length ? { recent } : {}) } }, newBest };
}

export interface ShowdownPayoutRecord {
  id: string;
  earned: number;
  points: number;
  reason: 'paid' | 'capped' | 'zero';
  at: number;
  /** Rewarded-ad 2x claim for this match, stored on the local payout record only. */
  rewardClaimed?: boolean;
  rewardBonusPoints?: number;
  rewardBonusEarned?: number;
  /** 5 right = 2x cash, included in earned */
  rightBonus?: RightBonus;
}
export interface ShowdownSave {
  records: ShowdownPayoutRecord[];
  paidDate: string | null;
  /** Paid (cash-granting) Showdown matches on paidDate (NY). */
  paidCount: number;
}

export function newSave(now: number): SaveState {
  return {
    version: SAVE_VERSION,
    createdAt: now,
    profile: { characterId: null, nickname: 'You', onboarded: false },
    fortune: 0,
    stats: { rounds: 0, runs: 0, correct: 0, bestCombo: 0, aces: 0, bestRun: 0, bestDaily: 0, totalPoints: 0, earnedFromChallenges: 0, dailyPoints: 0, outfitFloor: 0, outfitByWealth: true },
    practice: { date: null, runs: 0 },
    daily: { history: {}, streak: 0, bestStreak: 0, lastDate: null },
    challenges: freshChallenges(nyDateKey(now)),
    run: null,
    highestTierSeen: 0,
    tierRev: TIER_REV,
    rideFloor: 0,
    rideRev: RIDE_REV,
    pendingUpgrade: null,
    settings: { sound: true, haptics: true, reducedMotion: false, quality: 'auto', theme: DEFAULT_THEME },
    archive: {},
    showdown: { records: [], paidDate: null, paidCount: 0 },
  };
}

export class GameError extends Error {}

function mergeUpgrade(s: SaveState, before: number, after: number): SaveState['pendingUpgrade'] {
  const seen = Math.max(before, s.highestTierSeen);
  if (after <= seen) return s.pendingUpgrade;
  return { from: s.pendingUpgrade ? s.pendingUpgrade.from : seen, to: after };
}

function normalizePractice(raw: PracticeSave): PracticeSave {
  const date = typeof raw.date === 'string' || raw.date === null ? raw.date : null;
  const runs = typeof raw.runs === 'number' && raw.runs >= 0 ? Math.floor(raw.runs) : 0;
  const out: PracticeSave = { date, runs };
  if (Array.isArray(raw.bag)) out.bag = raw.bag.filter((id) => typeof id === 'string' && id);
  if (typeof raw.last === 'string' && raw.last) out.last = raw.last;
  if (typeof raw.bagRev === 'string' && raw.bagRev) out.bagRev = raw.bagRev;
  if (Array.isArray(raw.lux)) out.lux = raw.lux.filter((id) => typeof id === 'string' && id);
  if (typeof raw.luxLast === 'string' && raw.luxLast) out.luxLast = raw.luxLast;
  if (typeof raw.luxRev === 'string' && raw.luxRev) out.luxRev = raw.luxRev;
  return out;
}

/** Validates/migrates a loaded save; returns a fresh save if it is unusable. */
export function hydrate(raw: unknown, now: number): SaveState {
  const base = newSave(now);
  if (!raw || typeof raw !== 'object') return base;
  let r = raw as Partial<SaveState>;
  if (r.version === 1) r = migrateV1(r as any);
  if (r.version !== SAVE_VERSION) return base;
  const s: SaveState = {
    ...base,
    ...r,
    profile: { ...base.profile, ...(r.profile ?? {}) },
    stats: { ...base.stats, ...(r.stats ?? {}) },
    daily: { ...base.daily, ...(r.daily ?? {}), history: { ...((r.daily && r.daily.history) || {}) } },
    challenges: r.challenges && typeof r.challenges.date === 'string' ? normalizeChallengeState({ ...freshChallenges(r.challenges.date), ...r.challenges, v: (r.challenges as any).v }) : base.challenges,
    settings: (() => { const st = { ...base.settings, ...(r.settings ?? {}) }; if (!isThemeId(st.theme) || !st.themeChosen) st.theme = DEFAULT_THEME; /* never picked → default (Neon); a theme the player chose is kept */ return st; })(),
    archive: r.archive && typeof r.archive === 'object' ? { ...r.archive } : {},
    showdown: normalizeShowdown((r as any).showdown),
    hol: normalizeHol((r as any).hol),
    bonusPot: normalizePot((r as any).bonusPot),
    wealthDay: normalizeWealthDay((r as any).wealthDay),
    road: normalizeRoad((r as any).road),
  } as SaveState;
  if (!isFinite(s.fortune) || s.fortune < 0) s.fortune = 0;
  // lifetime daily points (added with the outfit rules): back-fill from the daily history of older saves
  if (!(r.stats && typeof (r.stats as any).dailyPoints === 'number' && isFinite((r.stats as any).dailyPoints))) s.stats = { ...s.stats, dailyPoints: Object.values(s.daily.history).reduce((a, d) => a + Math.max(0, Number(d?.points) || 0), 0) };
  // Outfit thresholds rose 7K/21K/63K -> 9K/27K/82K (Nov 20 2026): a save from before keeps every outfit it had earned.
  if (!(r.stats && typeof (r.stats as any).outfitFloor === 'number')) {
    const pts = s.stats.dailyPoints; s.stats = { ...s.stats, outfitFloor: r.stats ? [7_000, 21_000, 63_000].filter((t) => pts >= t).length : 0 };
  }
  // Outfits now unlock with wealth (David, Nov 21 2026 8:01 PM). Every outfit a save had unlocked with Daily points stays.
  if (!(r.stats && (r.stats as any).outfitByWealth === true)) {
    s.stats = { ...s.stats, outfitFloor: Math.max(s.stats.outfitFloor ?? 0, r.stats ? outfitForPoints(s.stats.dailyPoints) : 0), outfitByWealth: true };
  }
  if (!s.practice || typeof s.practice.runs !== 'number') s.practice = { date: null, runs: 0 };
  else s.practice = normalizePractice(s.practice);
  if (s.run && (!Array.isArray(s.run.itemIds) || s.run.itemIds.some((id) => !ITEM_BY_ID[id]) || !Array.isArray(s.run.guesses) || s.run.guesses.some((g) => !g || !Array.isArray(g.options) || (typeof g.pick !== 'number' && g.pick !== null)))) s.run = null;
  if (s.run && !['daily', 'practice', 'archive'].includes(s.run.mode)) s.run = null;
  if (s.run && s.run.ladder && (!Array.isArray(s.run.ladder.attempts) || !Array.isArray(s.run.ladder.at))) s.run = null;
  s.pausedModes = normalizePausedModes((r as any).pausedModes, now, !!s.daily.history[nyDateKey(now)]);
  // Old saves (and partial ones) can have fortune ahead of highestTierSeen, so Profile "Top milestone"
  // would say Broke while Home already shows Starter + a bike. Raise the floor to the current fortune's tier;
  // never lower it (milestones already earned stay earned, same rule as outfits).
  // 10 levels since Nov 22 10:38 PM: an older save's milestone index points into LEGACY_TIERS; keep the same title
  if (!((r as any).tierRev >= TIER_REV) && Number.isInteger(s.highestTierSeen)) s.highestTierSeen = remapLegacyTierIndex(s.highestTierSeen);
  if (!((r as any).tierRev >= TIER_REV) && s.pendingUpgrade) s.pendingUpgrade = { from: remapLegacyTierIndex(s.pendingUpgrade.from), to: remapLegacyTierIndex(s.pendingUpgrade.to) };
  s.tierRev = TIER_REV;
  const at = tierFor(s.fortune).index;
  if (!Number.isInteger(s.highestTierSeen) || s.highestTierSeen < at) s.highestTierSeen = at;
  if (s.highestTierSeen > TIERS.length - 1) s.highestTierSeen = TIERS.length - 1;
  // rides respaced: a save from before keeps the ride the old thresholds gave it
  const rf = (r as any).rideFloor;
  s.rideFloor = typeof rf === 'number' && isFinite(rf) ? Math.max(0, Math.min(9, Math.floor(rf))) : r.stats ? legacyTravelIndexFor(s.fortune) : 0;
  // rides respaced again (3-month road, Nov 22 10:18 PM): a save from the 8-month road keeps the ride it had there
  if (!((r as any).rideRev >= RIDE_REV)) s.rideFloor = Math.max(s.rideFloor, r.stats ? v2TravelIndexFor(s.fortune) : 0);
  s.rideRev = RIDE_REV;
  if ((r as any).tierFixRev === 1) s.tierFixRev = 1;
  return ensureDay(s, now);
}

function validPausedRun(run: any): run is RunState {
  return !!run && Array.isArray(run.itemIds) && run.itemIds.every((id: string) => ITEM_BY_ID[id])
    && Array.isArray(run.guesses) && ['daily', 'practice', 'archive'].includes(run.mode)
    && !run.finished
    && (!run.ladder || (Array.isArray(run.ladder.attempts) && Array.isArray(run.ladder.at)));
}
function normalizePausedModes(raw: any, now: number, dailyDoneToday: boolean): PausedModes | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const src: PausedModes = {};
  if (validPausedRun(raw.daily)) src.daily = raw.daily;
  if (validPausedRun(raw.practice)) src.practice = raw.practice;
  if (validPausedRun(raw.archive)) src.archive = raw.archive;
  const h = raw.hol;
  if (h && typeof h === 'object' && h.run && Array.isArray(h.run.ids) && h.run.ids.every((id: string) => typeof id === 'string') && !h.run.over && typeof h.date === 'string') {
    src.hol = {
      date: h.date,
      run: h.run,
      shown: Math.max(0, Math.floor(Number(h.shown) || 0)),
      remainingMs: Number.isFinite(h.remainingMs) ? Math.max(0, Math.floor(h.remainingMs)) : null,
      runCash: Math.max(0, Math.floor(Number(h.runCash) || 0)),
      rid: typeof h.rid === 'string' ? h.rid : '',
      dirs: Array.isArray(h.dirs) ? h.dirs : [],
    };
  }
  const out = clearStalePaused(src, now, dailyDoneToday);
  return out.daily || out.practice || out.archive || out.hol ? out : undefined;
}

function normalizeHol(h: any): HolSave | undefined {
  if (!h || typeof h !== 'object') return undefined;
  const n = (v: any) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
  const recent = rememberHolRecent(undefined, Array.isArray(h.recent) ? h.recent.filter((id: unknown) => typeof id === 'string') : undefined);
  return { best: n(h.best), bestStreak: n(h.bestStreak), plays: n(h.plays), ...(recent.length ? { recent } : {}) };
}

/** v1 (exact-guess era) -> v2: keep profile, fortune, daily history/streak and settings; drop the in-flight run and today's challenge progress. */
function migrateV1(r: any): any {
  const { perfects, bestPct, quickPicks, quickPickHits, ...stats } = r.stats ?? {};
  return { ...r, version: 2, run: null, challenges: undefined, pendingUpgrade: null, stats };
}

/** Rolls daily challenges over at New York midnight (fresh set + zero progress); upgrades a legacy same-day state. */
export function ensureDay(s: SaveState, now: number): SaveState {
  const next = challengeStateFor(s.challenges, nyDateKey(now));
  return next === s.challenges ? s : { ...s, challenges: next };
}

/** Today's challenge state with `ev` applied. Rolls the day first, so play after midnight (app left open) counts for the new day. */
function challengesAfter(s: SaveState, now: number, ev: ChallengeEvent): ChallengeState {
  return applyChallengeEvent(challengeStateFor(s.challenges, nyDateKey(now)), ev);
}

/** Count a non-run event (finished 1v1, share) toward today's challenges. */
export function noteChallengeEvent(s: SaveState, ev: ChallengeEvent, now: number): SaveState {
  return { ...s, challenges: challengesAfter(s, now, ev) };
}

/** Streak shown to the player: still alive if they played today or yesterday (NY dates). */
export function displayedStreak(s: SaveState, now: number): number {
  if (!s.daily.lastDate) return 0;
  const gap = daysBetween(s.daily.lastDate, nyDateKey(now));
  return gap <= 1 ? s.daily.streak : 0;
}

/** Consecutive completed Daily Ladder days, ending today or yesterday. Pre-ladder Daily Runs do not count. */
export function ladderStreak(s: SaveState, now: number): number {
  const today = nyDateKey(now);
  const has = (d: string) => d >= LADDER_START && !!s.daily.history[d]?.ladder;
  let start = today;
  if (!has(today)) {
    const y = addDays(today, -1);
    if (!has(y)) return 0;
    start = y;
  }
  let n = 0;
  let d = start;
  while (has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

/** Elapsed ladder play time: last submit's clock, or the full 2:00 when the buzzer ended the run. */
export function ladderElapsedMs(run: RunState & { ladder: LadderRun }): number {
  if (run.ladder.timedOut) return LADDER_MS;
  const at = run.ladder.at;
  if (at.length) return Math.max(0, at[at.length - 1]);
  return 0;
}

/** Spoiler-free rung marks for a finished (or in-progress) ladder run. */
export function ladderRunMarks(run: RunState & { ladder: LadderRun }): LadderRungMark[] {
  return ladderRungMarks(run.itemIds, run.ladder.attempts);
}

/** Today's finished-ladder marks from daily history, or null if today is not a completed ladder. */
export function todayLadderMarks(s: SaveState, now: number): LadderRungMark[] | null {
  const today = nyDateKey(now);
  const rec = s.daily.history[today];
  if (!rec?.ladder?.attempts) return null;
  return ladderRungMarks(dailyLadder(today).ids, rec.ladder.attempts);
}

export function dailyStatus(s: SaveState, now: number): 'available' | 'in-progress' | 'done' {
  const today = nyDateKey(now);
  if (s.daily.history[today]) return 'done';
  if (s.run && s.run.mode === 'daily' && s.run.date === today && !s.run.finished) return 'in-progress';
  const parked = s.pausedModes?.daily;
  if (parked && parked.mode === 'daily' && parked.date === today && !parked.finished) return 'in-progress';
  return 'available';
}

export function startRun(s0: SaveState, mode: RunMode, now: number, rand: () => number = Math.random, opts: { date?: string; vs?: { name: string; points: number } | null; road?: boolean; roadChallenge?: { seed: number; items: string[]; ride: string; engine: number; time: number; points: number | null; name: string | null }; replay?: boolean; /** t1099u: recently dealt item ids (device-local list) held back like today's Daily while the pool has fresh items */ avoid?: readonly string[] } = {}): SaveState {
  const sDay = ensureDay(s0, now);
  const today = nyDateKey(now);
  const dailyDone = !!sDay.daily.history[today];
  let s: SaveState = { ...sDay, pausedModes: clearStalePaused(sDay.pausedModes, now, dailyDone) };
  if (mode === 'daily') {
    if (s.daily.history[today]) throw new GameError(isLadderDay(today) ? tx('Daily Ladder already played today') : tx('Daily Run already played today'));
    if (s.run && s.run.mode === 'daily' && s.run.date === today && !s.run.finished) return { ...s, run: resumeRunClock(s.run, now) };
    const parked = s.pausedModes?.daily;
    if (parked && parked.mode === 'daily' && parked.date === today && !parked.finished) {
      return { ...s, run: resumeRunClock(parked, now), pausedModes: { ...s.pausedModes, daily: undefined } };
    }
  }
  if (mode === 'practice') {
    if (s.run && s.run.mode === 'practice' && !s.run.finished) return { ...s, run: resumeRunClock(s.run, now) };
    const parked = s.pausedModes?.practice;
    if (parked && !parked.finished) {
      return { ...s, run: resumeRunClock(parked, now), pausedModes: { ...s.pausedModes, practice: undefined } };
    }
  }
  if (mode === 'archive') {
    const date = opts.date ?? '';
    if (s.run && s.run.mode === 'archive' && s.run.date === date && !s.run.finished) return { ...s, run: resumeRunClock(s.run, now) };
    const parked = s.pausedModes?.archive;
    if (parked && parked.date === date && !parked.finished) {
      return { ...s, run: resumeRunClock(parked, now), pausedModes: { ...s.pausedModes, archive: undefined } };
    }
  }
  // Another mode is mid-run: freeze and park it so this start does not overwrite it.
  if (s.run && !s.run.finished && s.run.mode !== mode) s = stashActiveRun(s, now);
  let date = today;
  if (mode === 'archive') {
    date = opts.date ?? '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || dayNumber(date) < dayNumber(LAUNCH_DATE)) throw new GameError(tx('That day is not in the archive'));
    if (dayNumber(date) > dayNumber(today)) throw new GameError(tx('That day has not happened yet'));
    if (date === today && !s.daily.history[today]) throw new GameError(tx("Play today's Daily Run first"));
  }
  let practice = s.practice;
  let paid = mode !== 'practice';
  let payFactor = 1;
  let itemIds: string[];
  if (mode === 'practice') {
    const runs = practice.date === today ? practice.runs : 0;
    paid = true; // practice always earns some wealth now (payouts.ts); the daily pot caps it
    payFactor = practiceFactor(runs);
    const exclude = [...dailyItemIds(today), ...(opts.avoid ?? [])];
    const bag = { remaining: practice.bag ?? [], last: practice.last ?? null, rev: practice.bagRev ?? '' };
    if (opts.road && opts.roadChallenge) {
      // friend challenge: the challenger's 10 items, in order; the player's own deal bag is left alone
      itemIds = opts.roadChallenge.items.slice(0, 10);
      practice = { ...practice, date: today, runs: runs + 1 };
    } else if (opts.road) {
      // Road to Riches: mostly everyday + 1-2 famous luxury (David, Nov 25 11:30 AM).
      // One combined cycle (David, Nov 26 10:22 PM): luxury is not reshuffled until the whole
      // remaining deck is exhausted, so memorable items do not repeat early.
      const dealt = dealRoadRun(practice, rand, exclude);
      itemIds = dealt.itemIds;
      practice = { ...practice, date: today, runs: runs + 1, bag: dealt.bag.remaining, last: dealt.bag.last, bagRev: dealt.bag.rev, lux: dealt.lux.remaining, luxLast: dealt.lux.last, luxRev: dealt.lux.rev };
    } else {
      const dealt = dealPractice(bag, rand, exclude);
      itemIds = dealt.itemIds;
      practice = { date: today, runs: runs + 1, bag: dealt.bag.remaining, last: dealt.bag.last, bagRev: dealt.bag.rev };
    }
  } else if (mode === 'daily' && isLadderDay(date)) {
    // From LADDER_START the Daily is the Daily Price Ladder (David, Nov 22 2026): same once-a-day slot, streak and 1000-point day.
    return { ...s, run: { mode, date, itemIds: dailyLadder(date).ids, index: 0, guesses: [], startedAt: now, finished: false, qStartedAt: null, vs: null, paid: true, payFactor: 1, ladder: { attempts: [], at: [] } }, practice };
  } else {
    itemIds = dailyItemIds(date);
  }
  const rc = opts.road && mode === 'practice' ? opts.roadChallenge : undefined;
  if (rc && opts.replay) paid = false; // a challenge link this device already finished: replay for fun, no wealth
  const road = opts.road && mode === 'practice'
    ? { road: true as const, roadSeed: rc ? rc.seed >>> 0 : Math.floor(rand() * 4294967296) >>> 0, roadDrive: { coins: 0, passed: 0 }, ...(rc ? { roadLend: { ride: rc.ride, engine: rc.engine, time: rc.time }, roadVs: { points: rc.points, name: rc.name } } : {}) }
    : {};
  const run: RunState = { mode, date, itemIds, index: 0, guesses: [], startedAt: now, finished: false, qStartedAt: null, vs: opts.vs ?? null, paid, payFactor, ...road };
  return { ...s, run, practice };
}

function questionElapsedPast(run: RunState, now: number, threshold: number): boolean {
  if (run.qPausedLeftMs != null) return questionMsFor(run) - run.qPausedLeftMs >= threshold;
  if (run.qStartedAt == null) return false;
  return now - run.qStartedAt >= threshold;
}

/** Starts the 10 s clock for the current question (idempotent: a reload or a frozen pause keeps the original start). */
export function startQuestion(s: SaveState, now: number): SaveState {
  const run = s.run;
  if (!run || run.finished || awaitingNext(s) || run.qStartedAt != null || run.qPausedLeftMs != null) return s;
  return { ...s, run: { ...run, qStartedAt: now } };
}

/** Milliseconds left on the current question's clock. */
export function timeLeftMs(s: SaveState, now: number): number {
  const run = s.run;
  if (!run || run.finished || awaitingNext(s)) return 0;
  if (run.qPausedLeftMs != null) return run.qPausedLeftMs;
  const Q = questionMsFor(run);
  if (run.qStartedAt == null) return Q;
  return Math.max(0, Q - (now - run.qStartedAt));
}

export function currentItem(s: SaveState) {
  if (!s.run || s.run.finished) return null;
  const id = s.run.itemIds[s.run.index];
  return id ? ITEM_BY_ID[id] : null;
}

/** True when the current question has been answered and the result is showing. */
export function awaitingNext(s: SaveState): boolean {
  return !!s.run && !s.run.finished && s.run.guesses.length === s.run.index + 1;
}

/** The 6 price options for the current question (deterministic; same for every player on the daily). */
export function currentChoices(s: SaveState): Choices | null {
  const run = s.run;
  const item = currentItem(s);
  if (!run || !item) return null;
  return generateChoices(item.price, choiceSeed(run, item.id));
}

/** Right picks in a row at the end of the run so far. */
export function runCombo(run: RunState): number {
  let n = 0;
  for (let i = run.guesses.length - 1; i >= 0 && run.guesses[i].correct; i--) n++;
  return n;
}

function record(s: SaveState, guess: number | null, now: number, timedOut: boolean, pickIndex: number | null = null): SaveState {
  const run = s.run!;
  const item = ITEM_BY_ID[run.itemIds[run.index]];
  const options = currentChoices(s)?.options ?? [];
  const ms = run.qStartedAt == null ? 0 : Math.max(0, now - run.qStartedAt);
  if (run.road && guess != null) guess = Math.round(guess); // Road answers are whole dollars
  const ans = (run.road ? pointsForWholeGuess : pointsForGuess)(timedOut ? null : guess, item.price, runPoints(run));
  const points = ans.points;
  const correct = ans.hit; // within 10%: keeps the combo, counts as a right answer for stats / challenges / share marks
  const combo = correct ? runCombo(run) + 1 : 0;
  const pay = run.paid === false ? 0 : run.mode === 'practice' ? (run.payFactor ?? PRACTICE_PAYOUT) : 1;
  // practice + archive draw on the shared daily pot (payouts.ts); the Daily is once a day and pays in full
  let paidPts = Math.max(0, points) * pay; let bonusPot = s.bonusPot;
  if (run.mode !== 'daily' && paidPts > 0) { const t = takeBonus(s.bonusPot, paidPts, now); paidPts = t.pts; bonusPot = t.pot; }
  const sDay = withWealthDay({ ...s, bonusPot }, now, s.fortune);
  const fortune = capDayGain(s.fortune, Math.round(earningsFor(paidPts, s.fortune, run.mode === 'daily', comboMultiplier(combo)) * (run.road ? roadPayMult() : 1)), wealthDayStart(sDay, now, s.fortune), wealthDayChallengeEarned(sDay, now));
  const earned = fortune - s.fortune;
  s = sDay;
  const rec: GuessRecord = { itemId: item.id, pick: timedOut ? null : guess, options, ...(pickIndex != null && !timedOut ? { pickIndex } : {}), correct, points, combo, earned, timedOut, ms: Math.min(ms, questionMsFor(run)), closeness: ans.closeness, pctOff: ans.pctOff == null ? null : Math.round(ans.pctOff * 10) / 10, raw: ans.raw };
  const before = tierFor(s.fortune).index;
  const after = tierFor(fortune).index;
  return {
    ...s,
    fortune,
    bonusPot,
    run: { ...run, guesses: [...run.guesses, rec] },
    stats: {
      ...s.stats,
      rounds: s.stats.rounds + 1,
      correct: s.stats.correct + (correct ? 1 : 0),
      bestCombo: Math.max(s.stats.bestCombo, combo),
      totalPoints: Math.max(0, s.stats.totalPoints + points),
      dailyPoints: run.mode === 'daily' ? Math.max(0, s.stats.dailyPoints + points) : s.stats.dailyPoints,
    },
    challenges: challengesAfter(s, now, { type: 'guess', correct, difficulty: item.difficulty, category: item.category, ms: timedOut || run.qStartedAt == null ? undefined : ms }),
    highestTierSeen: Math.max(s.highestTierSeen, after),
    pendingUpgrade: mergeUpgrade(s, before, after),
  };
}

/**
 * Submit a typed price guess (any positive amount up to $10T, cents allowed). A guess that arrives after the buzzer
 * (beyond a small latency grace) counts as a timeout. The round screen submits whatever is typed when the clock runs out.
 */
export function submitGuess(s0: SaveState, guess: number, now: number, opts: { atBuzzer?: boolean } = {}): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!run || run.finished) throw new GameError('No active run');
  if (run.guesses.length > run.index) throw new GameError('Already answered this question');
  if (typeof guess !== 'number' || !isFinite(guess) || guess <= 0) throw new GameError(tx('Type a price first'));
  if (guess > MAX_GUESS) throw new GameError(tx('That price is too big'));
  // atBuzzer: the clock ran out with this already typed (the UI fires once at 0, possibly late in a throttled tab): it counts.
  if (opts.atBuzzer && !questionElapsedPast(run, now, questionMsFor(run))) throw new GameError('Time is not up yet');
  const late = !opts.atBuzzer && questionElapsedPast(run, now, questionMsFor(run) + TIMER_GRACE_MS);
  return record(s, Math.round(guess * 100) / 100, now, late);
}
/**
 * Pick one of the 6 price options (David, Nov 20 10:51 AM: multiple choice instead of typing). Scored with the same
 * closeness bands as a typed guess. A pick that arrives after the buzzer (beyond the latency grace) is a timeout.
 */
export function submitChoice(s0: SaveState, index: number, now: number): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!run || run.finished) throw new GameError('No active run');
  if (run.guesses.length > run.index) throw new GameError('Already answered this question');
  const ch = currentChoices(s);
  if (!ch || !Number.isInteger(index) || index < 0 || index >= ch.options.length) throw new GameError(tx('Pick a price'));
  const late = questionElapsedPast(run, now, questionMsFor(run) + TIMER_GRACE_MS);
  return record(s, ch.options[index], now, late, index);
}
/** Legacy name (tests, old callers): pick an option by its price value (falls back to a typed-style guess). */
export function submitPick(s: SaveState, value: number, now: number): SaveState {
  const ch = currentChoices(s);
  const i = ch ? ch.options.findIndex((o) => o === value) : -1;
  return i >= 0 ? submitChoice(s, i, now) : submitGuess(s, value, now);
}

/** The clock ran out: records a timeout (0 points, combo reset). Throws if time is not actually up. */
export function timeoutQuestion(s0: SaveState, now: number): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!run || run.finished) throw new GameError('No active run');
  if (run.guesses.length > run.index) throw new GameError('Already answered this question');
  if (!questionElapsedPast(run, now, questionMsFor(run))) throw new GameError('Time is not up yet');
  return record(s, null, now, true);
}

/** Spoiler-free marks for the share card. */
export function runMarks(run: RunState): Mark[] {
  if (run.ladder) return run.guesses.map((g) => (g.points > 0 ? 'right' : g.timedOut ? 'timeout' : 'wrong')); // ladder: a step locked on any submit is right
  return run.guesses.map((g) => (g.timedOut ? 'timeout' : g.correct ? 'right' : 'wrong'));
}

/** Run total after penalties (never below 0: each penalty is clipped when it is recorded). */
export function runPoints(run: RunState) {
  return Math.max(0, run.guesses.reduce((a, g) => a + g.points, 0)) + (run.ladder?.bonus ?? 0);
}
/** Points shown and stored after an optional 2x reward (original total + bonus). */
export function runScore(run: RunState) {
  return runPoints(run) + Math.max(0, run.rewardBonusPoints ?? 0);
}
/** Points lost to wrong picks / timeouts this run (a positive number). */
export function runPenalty(run: RunState) {
  // points actually lost to the -25 rule (after the never-below-0 clip): closeness - counted points, per miss
  return run.guesses.reduce((a, g) => a + (g.correct ? 0 : Math.max(0, (g.closeness ?? 0) - g.points)), 0);
}
export function runEarned(run: RunState) {
  return run.guesses.reduce((a, g) => a + g.earned, 0) + (run.ladder?.bonusEarned ?? 0) + (run.rightBonus?.earned ?? 0);
}
export interface RightBonus { rights: number; mult: number; earned: number }
/**
 * 5 right = 2x cash (David 8:54 PM): the game's cash x (mult - 1) more, once, at the end, through the one-ride cap. The
 * server pays the same (leaderboard.right_bonus) from its own count of right answers and its own credit for the game.
 */
export function applyRightBonus(s: SaveState, baseEarned: number, rights: number, now?: number): { state: SaveState; bonus: RightBonus } {
  const mult = rightBonusMult(rights);
  if (mult <= 1 || !(baseEarned > 0)) return { state: s, bonus: { rights, mult, earned: 0 } };
  const r = applyFortuneGain(s, Math.round(baseEarned * (mult - 1)), now);
  return { state: r.state, bonus: { rights, mult, earned: r.earned } };
}

/** Advance to the next question, or finish the run after question 7. */
export function nextQuestion(s0: SaveState, now: number): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!run || run.finished) throw new GameError('No active run');
  if (run.guesses.length !== run.index + 1) throw new GameError('Answer the current question first');
  if (run.index + 1 < run.itemIds.length) {
    // Road to Riches: 3 lives; the run ends early once they are gone (src/road/road.ts ROAD_LIVES)
    if (run.road && roadLivesLeft(run) <= 0) return finishRun(s, run, now);
    return { ...s, run: { ...run, index: run.index + 1, qStartedAt: null } };
  }
  return finishRun(s, run, now);
}

/** Finish a run (after its last question, or a Road run that ran out of lives): stats, daily, 5-right bonus. */
function finishRun(s: SaveState, run: RunState, now: number): SaveState {
  const points = runPoints(run);
  const wealth = points * DOLLARS_PER_POINT;
  let daily = s.daily;
  const correctCount = run.guesses.filter((g) => g.correct).length;
  let stats = { ...s.stats, runs: s.stats.runs + 1, bestRun: Math.max(s.stats.bestRun, points), aces: s.stats.aces + (correctCount === run.itemIds.length ? 1 : 0) };
  const ended = run.guesses.length < run.itemIds.length; // Road run that lost all 3 lives
  if (run.mode === 'daily' && !s.daily.history[run.date]) {
    const gap = s.daily.lastDate ? daysBetween(s.daily.lastDate, run.date) : Infinity;
    const streak = gap === 1 ? s.daily.streak + 1 : gap === 0 ? s.daily.streak : 1;
    daily = { history: { ...s.daily.history, [run.date]: { points, wealth, completedAt: now, log: run.guesses.map((g) => ({ itemId: g.itemId, correct: g.correct, earned: g.earned, points: g.points, ...(g.timedOut ? { timedOut: true } : {}) })) } }, streak, bestStreak: Math.max(s.daily.bestStreak, streak), lastDate: run.date };
    stats = { ...stats, bestDaily: Math.max(stats.bestDaily, points) };
  }
  let archive = s.archive;
  if (run.mode === 'archive') {
    const prev = archive[run.date];
    archive = { ...archive, [run.date]: { best: Math.max(prev?.best ?? 0, points), plays: (prev?.plays ?? 0) + 1 } };
  }
  const done: SaveState = {
    ...s,
    daily,
    stats,
    archive,
    run: { ...run, finished: true, ...(ended ? { endedEarly: true } : {}) },
    challenges: challengesAfter(s, now, { type: 'run', mode: run.mode, points, correctCount, questions: run.itemIds.length }),
  };
  // 5 right = 2x cash: right = within 10% (>= 60 pts), the server's rule for per_q
  if (run.paid === false) return done;
  const rb = applyRightBonus(done, run.guesses.reduce((a, g) => a + g.earned, 0), correctCount, now);
  let out: SaveState = { ...rb.state, run: { ...(rb.state.run as RunState), rightBonus: rb.bonus } };
  if (run.mode === 'daily' && rb.bonus.earned > 0 && out.daily.history[run.date] && !s.daily.history[run.date]) {
    const rec = out.daily.history[run.date];
    out = { ...out, daily: { ...out.daily, history: { ...out.daily.history, [run.date]: { ...rec, wealth: rec.wealth + rb.bonus.earned } } } };
  }
  return out;
}

export function abandonPractice(s: SaveState): SaveState {
  if (s.run && s.run.mode !== 'daily') return { ...s, run: null };
  return s;
}

export function clearFinishedRun(s: SaveState): SaveState {
  return s.run && s.run.finished ? { ...s, run: null } : s;
}

/** Dollar payout for a challenge at this fortune: a full day's set (easy+medium+hard) ≈ one typical 5-min session. */
export function challengeReward(c: { tier: ChallengeTier } | ChallengeTier, fortune: number) {
  const tier = typeof c === 'string' ? c : c.tier;
  return challengePayout(tier, fortune);
}

export function claimableChallenges(s: SaveState, now: number) {
  const st = ensureDay(s, now);
  return challengesForDate(st.challenges.date).filter((c) => isComplete(st.challenges, c) && !st.challenges.claimed.includes(c.id));
}

export function claimChallenges(s0: SaveState, now: number): { state: SaveState; total: number } {
  const s = ensureDay(s0, now);
  const list = claimableChallenges(s, now);
  if (!list.length) return { state: s, total: 0 };
  const sDay = withWealthDay(s, now, s.fortune);
  // Pay at the day's starting fortune (not post-session wealth) so play-then-claim and claim-then-play match the screen.
  const startFortune = s.fortune; // pay at current wealth (no day start any more)
  let fortune = s.fortune;
  let total = 0;
  for (const c of list) {
    const next = capFortuneGain(fortune, challengeReward(c, startFortune));
    total += next - fortune;
    fortune = next;
  }
  const challengeEarned = wealthDayChallengeEarned(sDay, now) + total;
  const before = tierFor(s.fortune).index;
  const after = tierFor(fortune).index;
  const pendingUpgrade = mergeUpgrade(sDay, before, after);
  return {
    state: {
      ...sDay,
      fortune,
      wealthDay: { ...(sDay.wealthDay as { date: string; start: number }), challengeEarned },
      challenges: { ...s.challenges, claimed: [...s.challenges.claimed, ...list.map((c) => c.id)] },
      stats: { ...s.stats, earnedFromChallenges: s.stats.earnedFromChallenges + total },
      highestTierSeen: Math.max(s.highestTierSeen, after),
      pendingUpgrade,
    },
    total,
  };
}

const SHOWDOWN_RECORDS_MAX = 400;
function normalizeShowdown(raw: unknown): ShowdownSave {
  const empty: ShowdownSave = { records: [], paidDate: null, paidCount: 0 };
  if (!raw || typeof raw !== 'object') return empty;
  const r = raw as any;
  const records: ShowdownPayoutRecord[] = [];
  if (Array.isArray(r.records)) {
    for (const x of r.records) {
      if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id) continue;
      if (x.reason !== 'paid' && x.reason !== 'capped' && x.reason !== 'zero') continue;
      if (!Number.isFinite(x.earned) || x.earned < 0) continue;
      if (!Number.isFinite(x.points) || x.points < 0) continue;
      const rec: ShowdownPayoutRecord = { id: x.id, earned: Math.round(x.earned), points: Math.round(x.points), reason: x.reason, at: Number.isFinite(x.at) ? x.at : 0 };
      if (x.rewardClaimed) {
        rec.rewardClaimed = true;
        rec.rewardBonusPoints = Number.isFinite(x.rewardBonusPoints) ? Math.max(0, Math.round(x.rewardBonusPoints)) : 0;
        rec.rewardBonusEarned = Number.isFinite(x.rewardBonusEarned) ? Math.max(0, Math.round(x.rewardBonusEarned)) : 0;
      }
      records.push(rec);
    }
  }
  return {
    records: records.slice(-SHOWDOWN_RECORDS_MAX),
    paidDate: typeof r.paidDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.paidDate) ? r.paidDate : null,
    paidCount: Number.isFinite(r.paidCount) && r.paidCount > 0 ? Math.min(1000, Math.floor(r.paidCount)) : 0,
  };
}

/** Apply a dollar fortune gain: one-ride cap + the NY-day wealth ceiling, raise highestTierSeen, queue the milestone celebration. */
export function applyFortuneGain(s: SaveState, earned: number, now: number = Date.now()): { state: SaveState; earned: number } {
  const sDay = withWealthDay(s, now, s.fortune);
  const fortune = capDayGain(s.fortune, Math.max(0, Math.round(earned)), wealthDayStart(sDay, now, s.fortune), wealthDayChallengeEarned(sDay, now));
  const actual = fortune - s.fortune;
  if (actual <= 0) return { state: sDay, earned: 0 };
  const before = tierFor(s.fortune).index;
  const after = tierFor(fortune).index;
  return {
    state: {
      ...sDay,
      fortune,
      highestTierSeen: Math.max(sDay.highestTierSeen, after),
      pendingUpgrade: mergeUpgrade(sDay, before, after),
    },
    earned: actual,
  };
}

export function dismissUpgrade(s: SaveState): SaveState {
  return { ...s, pendingUpgrade: null };
}

export function selectCharacter(s: SaveState, id: string, nickname?: string): SaveState {
  const nick = (nickname ?? s.profile.nickname).replace(/[^A-Za-z0-9 _.\-]/g, '').trim().slice(0, 16) || 'You';
  return { ...s, profile: { characterId: id, nickname: nick, onboarded: true } };
}

export function updateSettings(s: SaveState, patch: Partial<Settings>): SaveState {
  return { ...s, settings: { ...s.settings, ...patch, ...(patch.theme ? { themeChosen: true } : {}) } };
}

/** "Reset progress" = full local data deletion (keeps nothing). */
export function resetAll(now: number): SaveState {
  return newSave(now);
}


export type RewardApplyReason = 'ok' | 'already' | 'no_run' | 'zero';
export interface RewardApplyResult {
  state: SaveState;
  applied: boolean;
  bonusPoints: number;
  bonusEarned: number;
  reason: RewardApplyReason;
}

/**
 * Double the finished run's points exactly once and credit the same fortune the run already paid
 * (subject to the one-ride cap). Updates daily history, archive best, and lifetime totals so the
 * local leaderboard and outfits see the new score. Idempotent: a second call is a no-op.
 */
export function applyRunRewardDouble(s0: SaveState, now: number): RewardApplyResult {
  void now;
  const run = s0.run;
  if (!run || !run.finished) return { state: s0, applied: false, bonusPoints: 0, bonusEarned: 0, reason: 'no_run' };
  if (run.rewardClaimed) {
    return { state: s0, applied: false, bonusPoints: run.rewardBonusPoints ?? 0, bonusEarned: run.rewardBonusEarned ?? 0, reason: 'already' };
  }
  const bonusPoints = runPoints(run);
  if (bonusPoints <= 0) return { state: s0, applied: false, bonusPoints: 0, bonusEarned: 0, reason: 'zero' };

  let s = s0;
  let bonusEarned = 0;
  if (run.paid !== false) {
    const applied = applyFortuneGain(s, runEarned(run), now);
    s = applied.state;
    bonusEarned = applied.earned;
  }
  const doubled = bonusPoints * 2;
  const stats = {
    ...s.stats,
    totalPoints: Math.max(0, s.stats.totalPoints + bonusPoints),
    dailyPoints: run.mode === 'daily' ? Math.max(0, s.stats.dailyPoints + bonusPoints) : s.stats.dailyPoints,
    bestRun: Math.max(s.stats.bestRun, doubled),
    bestDaily: run.mode === 'daily' ? Math.max(s.stats.bestDaily, doubled) : s.stats.bestDaily,
  };
  let daily = s.daily;
  if (run.mode === 'daily' && daily.history[run.date]) {
    const rec = daily.history[run.date];
    daily = { ...daily, history: { ...daily.history, [run.date]: { ...rec, points: rec.points + bonusPoints, wealth: rec.wealth + bonusEarned } } };
  }
  let archive = s.archive;
  if (run.mode === 'archive') {
    const prev = archive[run.date];
    archive = { ...archive, [run.date]: { best: Math.max(prev?.best ?? 0, doubled), plays: prev?.plays ?? 1 } };
  }
  return {
    state: { ...s, stats, daily, archive, run: { ...run, rewardClaimed: true, rewardBonusPoints: bonusPoints, rewardBonusEarned: bonusEarned } },
    applied: true,
    bonusPoints,
    bonusEarned,
    reason: 'ok',
  };
}

export const TIER_COUNT = TIERS.length;

// ---------------------------------------------------------------- Daily Price Ladder
export const isLadderRun = (run: RunState | null | undefined): run is RunState & { ladder: LadderRun } => !!run && !!run.ladder;
/** Score so far of the ladder run (same rules as the server's leaderboard.ladder_steps). */
export function ladderScore(run: RunState & { ladder: LadderRun }): LadderScore {
  return scoreLadder(run.itemIds, run.ladder.attempts);
}
export function ladderTimeLeftMs(run: RunState & { ladder: LadderRun }, now: number): number {
  if (run.ladder.pausedLeftMs != null) return run.ladder.pausedLeftMs;
  return ladderTimeLeft(run.startedAt, run.ladder.attempts.length, now);
}
/**
 * Submit what is on the 6 steps (bottom to top, null = empty; at least 1 new item placed). Items on their exact step lock,
 * a submit with any placed item wrong costs a heart. Finishes the run when
 * every step is locked or the hearts are gone. A submit after the buzzer (beyond the grace) is refused: call ladderTimeout.
 */
export function submitLadder(s0: SaveState, order: readonly (string | null)[], now: number): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!isLadderRun(run) || run.finished) throw new GameError('No ladder in play');
  if (ladderTimeLeftMs(run, now - LADDER_GRACE_MS) <= 0) throw new GameError(tx('Time is up'));
  const attempts = [...run.ladder.attempts, [...order]];
  try { checkAttempts(run.itemIds, attempts); } catch { throw new GameError(tx('Place an item first')); }
  const at = [...run.ladder.at, Math.max(0, now - run.startedAt)];
  const next: SaveState = { ...s, run: { ...run, ladder: { ...run.ladder, attempts, at } } };
  return scoreLadder(run.itemIds, attempts).over ? finishLadder(next, now, false) : next;
}
/** The 2:00 clock ran out: the steps locked so far count, the rest score 0. */
export function ladderTimeout(s0: SaveState, now: number): SaveState {
  const s = ensureDay(s0, now);
  const run = s.run;
  if (!isLadderRun(run) || run.finished) throw new GameError('No ladder in play');
  if (ladderTimeLeftMs(run, now) > 0) throw new GameError('Time is not up yet');
  return finishLadder(s, now, true);
}
/**
 * Book the finished ladder like a Daily Run: one GuessRecord per step (points 150 / 100 / 50 / 0), wealth step by step at
 * the Daily rate with the combo of steps locked on submit 1 or 2 (>= 60 points, the server's rule), then the perfect bonus
 * as one more paid answer (the server's on_daily_wealth replays exactly this). Writes the daily history, streak, stats and
 * challenge events.
 */
function finishLadder(s: SaveState, now: number, timedOut: boolean): SaveState {
  const run = s.run as RunState & { ladder: LadderRun };
  const sc = scoreLadder(run.itemIds, run.ladder.attempts);
  const sDay = withWealthDay(s, now, s.fortune);
  const dayStart = wealthDayStart(sDay, now, s.fortune);
  s = sDay;
  let fortune = s.fortune; let combo = 0; let challenges = s.challenges; let stats = { ...s.stats };
  const before = tierFor(s.fortune).index;
  const pay = (pts: number) => {
    combo = pts >= 60 ? combo + 1 : 0;
    const f = pts > 0 ? capDayGain(fortune, Math.round(earningsFor(pts * LADDER_PAY, fortune, true, comboMultiplier(combo))), dayStart, wealthDayChallengeEarned(sDay, now)) : fortune;
    const e = f - fortune; fortune = f; return e;
  };
  const guesses: GuessRecord[] = run.itemIds.map((id, i) => {
    const points = sc.steps[i];
    const earned = pay(points);
    const correct = points >= 60;
    const item = ITEM_BY_ID[id];
    challenges = applyChallengeEvent(challengeStateFor(challenges, nyDateKey(now)), { type: 'guess', correct, difficulty: item.difficulty, category: item.category });
    stats = { ...stats, rounds: stats.rounds + 1, correct: stats.correct + (correct ? 1 : 0), bestCombo: Math.max(stats.bestCombo, combo) };
    return { itemId: id, pick: null, options: [], correct, points, combo, earned, ...(sc.lockedOn[i] == null && timedOut ? { timedOut: true } : {}) };
  });
  const bonusEarned = sc.bonus > 0 ? pay(sc.bonus) : 0;
  const points = sc.total;
  const correctCount = guesses.filter((g) => g.correct).length;
  stats = { ...stats, runs: stats.runs + 1, bestRun: Math.max(stats.bestRun, points), aces: stats.aces + (correctCount === run.itemIds.length ? 1 : 0), totalPoints: Math.max(0, stats.totalPoints + points), dailyPoints: Math.max(0, stats.dailyPoints + points), bestDaily: Math.max(stats.bestDaily, points) };
  let daily = s.daily;
  if (!daily.history[run.date]) {
    const gap = daily.lastDate ? daysBetween(daily.lastDate, run.date) : Infinity;
    const streak = gap === 1 ? daily.streak + 1 : gap === 0 ? daily.streak : 1;
    const wealth = fortune - s.fortune;
    daily = { history: { ...daily.history, [run.date]: { points, wealth, completedAt: now, log: guesses.map((g) => ({ itemId: g.itemId, correct: g.correct, earned: g.earned, points: g.points, ...(g.timedOut ? { timedOut: true } : {}) })), ladder: { attempts: run.ladder.attempts } } }, streak, bestStreak: Math.max(daily.bestStreak, streak), lastDate: run.date };
  }
  challenges = applyChallengeEvent(challengeStateFor(challenges, nyDateKey(now)), { type: 'run', mode: 'daily', points, correctCount, questions: run.itemIds.length });
  const after = tierFor(fortune).index;
  const done: SaveState = {
    ...s, fortune, stats, daily, challenges,
    run: { ...run, guesses, index: run.itemIds.length - 1, finished: true, ladder: { ...run.ladder, bonus: sc.bonus, bonusEarned, timedOut } },
    highestTierSeen: Math.max(s.highestTierSeen, after),
    pendingUpgrade: mergeUpgrade(s, before, after),
  };
  // 5 right = 2x cash on the ladder: right = a locked step (any submit); base = the steps + the perfect bonus
  const rb = applyRightBonus(done, fortune - s.fortune, sc.lockedOn.filter((k) => k != null).length, now);
  let out: SaveState = { ...rb.state, run: { ...(rb.state.run as RunState), rightBonus: rb.bonus } };
  if (rb.bonus.earned > 0 && out.daily.history[run.date] && !s.daily.history[run.date]) {
    const rec = out.daily.history[run.date];
    out = { ...out, daily: { ...out.daily, history: { ...out.daily.history, [run.date]: { ...rec, wealth: rec.wealth + rb.bonus.earned } } } };
  }
  return out;
}

