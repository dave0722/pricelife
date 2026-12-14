/**
 * Pacing simulation that drives the REAL game code (state.ts: startRun / submitGuess / nextQuestion / claimChallenges),
 * so 6-choice band scoring (>50% off = -25), combos, the daily bonus, practice payouts, the one-ride-per-gain cap and
 * challenge rewards are all exactly what players get. Used by tests/unit/pacing.test.ts and `npm run sim`.
 */
import { ITEM_BY_ID } from '../../src/game/items';
import * as G from '../../src/game/state';
import { HOL_LIVES } from '../../src/game/holRules';
import { hol1v1Points } from '../../src/game/payouts';
import { creditShowdownPayout } from '../../src/showdown/payout';
import { mulberry32 } from '../../src/game/rng';
import { TIERS, TRAVEL_MODES, travelIndexFor, tierFor } from '../../src/game/tiers';
import { challengesForDate } from '../../src/game/challenges';
import { outfitForWealth, OUTFIT_WEALTH } from '../../src/ui/neon/player';

/**
 * Typed guesses: |% error| is log-normal with median `errMed` (%) and spread `errSigma`, the sign is a coin flip, and the
 * typed number is rounded to 2 significant figures (people type "250", "1,300", "45,000"). `timeout` = no guess at all.
 * strong ~ median 9% off (about 55% of guesses within 10%, 3% more than 50% off); average ~ 20% off; grinder ~ 6% off.
 */
// fastMs: answer time per question. 10 s clock since Nov 21 8:19 PM, so everyone answers inside it; `timeout` models the misses.
import { coinsInPhase, coinValue } from '../../src/road/coins';
/**
 * Road coins (drive phase after each Road answer): ~9 drives a run, each laying ~1.91x coinsInPhase coins on average (10 s drives, 4 in 10
 * with the boost coin; measured over every ride, qa/econ), all collected, worth coinValue(fortune) each. Off: SIM_COINS.on = false.
 */
export const SIM_COINS = { on: true, k: 1.91, drives: 9 };
export function creditRoadCoins(s: G.SaveState): G.SaveState {
  if (!SIM_COINS.on) return s;
  const ride = TRAVEL_MODES[travelIndexFor(s.fortune)].mode as any;
  const n = Math.round(SIM_COINS.drives * coinsInPhase(ride, 0) * SIM_COINS.k);
  return G.applyFortuneGain(s, n * coinValue(s.fortune)).state;
}
/** PriceLife World add-on (t926u pacing): World points a play day, paid through src/world/economy.ts payFor (its rate + caps). */
export const SIM_WORLD = { points: 0, rate: 1, cap: 1500 };
import { payFor as worldPayFor } from '../../src/world/economy';
export function creditWorld(s: G.SaveState): G.SaveState { if (!SIM_WORLD.points) return s; return G.applyFortuneGain(s, worldPayFor(Math.min(SIM_WORLD.points, SIM_WORLD.cap), s.fortune, SIM_WORLD.rate)).state; }
export interface Player { name: string; errMed: number; errSigma: number; fastMs: [number, number]; timeout: number; practice: number; playEvery?: number; /** plays only every Nth day (2 = every other day) */ everyNth?: number;
  /** Higher or Lower (Nov 21 10:37 PM: it pays now): solo runs and 1v1 HOL matches a play day, chance each guess is right. */
  hol: number; hol1v1: number; holAcc: number;
  /** default true: complete and claim that day's challenge set (the official pacing brief). Set false to model a player who rarely claims them. */
  challenges?: boolean }
export const PLAYERS: Player[] = [
  { name: 'strong (median 9% off, daily + 3 practice + 2 High/Low + 1 HL 1v1)', errMed: 9, errSigma: 0.9, fastMs: [3000, 9000], timeout: 0.02, practice: 3, hol: 2, hol1v1: 1, holAcc: 0.8 },
  { name: 'average (median 20% off, daily + 1 practice + 1 High/Low)', errMed: 20, errSigma: 0.9, fastMs: [4000, 9500], timeout: 0.05, practice: 1, hol: 1, hol1v1: 0, holAcc: 0.72 },
  { name: 'casual (median 20% off, daily only, 5 days a week)', errMed: 20, errSigma: 0.9, fastMs: [4000, 9500], timeout: 0.05, practice: 0, playEvery: 5 / 7, hol: 0, hol1v1: 0, holAcc: 0.72 },
  { name: 'grinder (median 6% off, daily + 15 practice + 10 High/Low + 5 HL 1v1)', errMed: 6, errSigma: 0.8, fastMs: [2000, 6000], timeout: 0, practice: 15, hol: 10, hol1v1: 5, holAcc: 0.85 },
  // David, Nov 22 9:23 PM: a strong player playing every other day should need ~60 days (~30 sessions) for Trillionaire
  { name: 'strong every other day (same mix as strong)', errMed: 9, errSigma: 0.9, fastMs: [3000, 9000], timeout: 0.02, practice: 3, hol: 2, hol1v1: 1, holAcc: 0.8, everyNth: 2 },
  // David, Nov 23 2:27 PM: the hashtag-road pacing targets
  { name: '5-min every other day (median 20% off, Daily Ladder only)', errMed: 20, errSigma: 0.9, fastMs: [4000, 9500], timeout: 0.05, practice: 0, hol: 0, hol1v1: 0, holAcc: 0.72, everyNth: 2 },
  { name: '15-min daily (median 20% off, Daily Ladder + 2 Guess Game + 1 High/Low)', errMed: 20, errSigma: 0.9, fastMs: [4000, 9500], timeout: 0.05, practice: 2, hol: 1, hol1v1: 0, holAcc: 0.72 },
  // David, Nov 29 1:33 AM: "Need to make strong player 60 days" (to the rocket, $1T). His pace: Daily + 3 Road + 1 Higher or Lower, most days no challenge set.
  { name: 'david strong (median 9% off, daily + 3 Road + 1 High/Low, no challenge set)', errMed: 9, errSigma: 0.9, fastMs: [3000, 9000], timeout: 0.02, practice: 3, hol: 1, hol1v1: 0, holAcc: 0.8, challenges: false },
  { name: 'david average (median 20% off, same mix)', errMed: 20, errSigma: 0.9, fastMs: [4000, 9500], timeout: 0.05, practice: 3, hol: 1, hol1v1: 0, holAcc: 0.72, challenges: false },
];
function gauss(r: () => number) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
function sig2(x: number) { if (x <= 0) return 0.01; const e = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.max(0.01, Math.round(x / e) * e); }
export function typedGuess(price: number, pl: Player, r: () => number) {
  const e = (pl.errMed / 100) * Math.exp(pl.errSigma * gauss(r));
  const g = r() < 0.5 ? price * (1 + e) : price / (1 + e); // symmetric in ratio: never 0 or negative
  return Math.round(sig2(g) * 100) / 100;
}

export const NOON = (day: number) => Date.UTC(2026, 10, 20, 17) + day * 86_400_000; // NY noon, from the first v2 daily

/**
 * The Daily Price Ladder (from LADDER_START), with the same player model as the price rounds: each submit the player
 * estimates every unlocked item's price (typedGuess: same error spread) and puts them in that order on the unlocked steps.
 */
function playLadder(s: G.SaveState, t: number, r: () => number, pl: Player, modes?: Set<number>) {
  for (let k = 0; k < 3 && s.run && !s.run.finished; k++) {
    const ans = s.run.itemIds; const sc = G.ladderScore(s.run as any);
    const open = ans.map((_, i) => i).filter((i) => sc.lockedOn[i] == null);
    const est = open.map((i) => ({ id: ans[i], v: typedGuess(ITEM_BY_ID[ans[i]].price, pl, r) })).sort((x, y) => x.v - y.v);
    const order = [...ans]; open.forEach((i, j) => { order[i] = est[j].id; });
    s = G.submitLadder(s, order, t + (k + 1) * pl.fastMs[1] * 2);
  }
  modes?.add(travelIndexFor(s.fortune));
  return G.clearFinishedRun({ ...s, pendingUpgrade: null });
}

export function playRun(s: G.SaveState, mode: 'daily' | 'practice', t: number, r: () => number, pl: Player, modes?: Set<number>) {
  s = G.startRun(s, mode, t, r);
  if (s.run?.ladder) return playLadder(s, t, r, pl, modes);
  for (let q = 0, n = s.run!.itemIds.length; q < n; q++) {
    const t0 = t + q * 30_000;
    s = G.startQuestion(s, t0);
    if (r() < pl.timeout) s = G.timeoutQuestion(s, t0 + 20_001);
    else {
      // 6-choice rounds (David, Nov 20 10:51 AM): the player forms the same estimate as before, then taps the option
      // closest to it (in ratio terms).
      const price = G.currentItem(s)!.price;
      const est = typedGuess(price, pl, r);
      const opts = G.currentChoices(s)!.options;
      let best = 0; for (let i = 1; i < opts.length; i++) if (Math.abs(Math.log(opts[i] / est)) < Math.abs(Math.log(opts[best] / est))) best = i;
      s = G.submitChoice(s, best, t0 + pl.fastMs[0] + r() * (pl.fastMs[1] - pl.fastMs[0]));
    }
    modes?.add(travelIndexFor(s.fortune));
    s = G.nextQuestion(s, t0 + 25_000);
    modes?.add(travelIndexFor(s.fortune)); // the 5 right = 2x cash bonus lands on the last question
  }
  return G.clearFinishedRun({ ...s, pendingUpgrade: null });
}

/** A Higher or Lower game: 3 lives, a wrong guess costs a life and resets the streak. Returns right answers. */
function holGame(r: () => number, pl: Player, onRight: (streak: number) => void) {
  let lives = HOL_LIVES, streak = 0, right = 0;
  for (let i = 0; lives > 0 && i < 200; i++) { if (r() < pl.holAcc) { streak++; right++; onRight(streak); } else { lives--; streak = 0; } }
  return right;
}
let matchSeq = 0;
export function playHol(s: G.SaveState, t: number, r: () => number, pl: Player, modes?: Set<number>) {
  for (let k = 0; k < pl.hol; k++) { let cash = 0; const right = holGame(r, pl, (streak) => { const c = G.creditHolRight(s, streak, t + k * 60_000); s = c.state; cash += c.earned; modes?.add(travelIndexFor(s.fortune)); }); s = G.applyRightBonus(s, cash, right, t + k * 60_000).state; modes?.add(travelIndexFor(s.fortune)); }
  // 1v1: the server's count of my right answers (opponent not modeled: the payout never reads it)
  for (let k = 0; k < pl.hol1v1; k++) { const right = holGame(r, pl, () => {}); s = creditShowdownPayout(s, { matchId: `sim-${++matchSeq}`, status: 'done', points: hol1v1Points(right), correct: right }, t + 3_600_000 + k * 60_000).state; modes?.add(travelIndexFor(s.fortune)); }
  return { ...s, pendingUpgrade: null };
}


/** The EOD ladder-only player often misses a challenge; the pacing brief is "completing that day's set". */
function completeTodaysChallenges(s: G.SaveState, t: number): G.SaveState {
  s = G.ensureDay(s, t);
  const progress = { ...s.challenges.progress };
  for (const c of challengesForDate(s.challenges.date)) {
    if ((progress[c.metric] ?? 0) < c.target) progress[c.metric] = c.target;
  }
  return { ...s, challenges: { ...s.challenges, progress } };
}
export interface SimResult { outfitDay: number[]; tierDay: number[]; modeDay: number[]; modesSeen: number; dailyPointsAt: Record<number, number>; fortuneAt: Record<number, number> }
export function simulate(pl: Player, seed = 1, maxDays = 1100): SimResult {
  const r = mulberry32(seed);
  let s = G.newSave(NOON(0) - 3_600_000);
  s = { ...s, profile: { ...s.profile, onboarded: true } };
  const outfitDay = OUTFIT_WEALTH.map((p) => (p === 0 ? 0 : -1));
  const tierDay = TIERS.map((t) => (t.threshold === 0 ? 0 : -1));
  const modeDay = TRAVEL_MODES.map((m) => (m.threshold === 0 ? 0 : -1));
  const modes = new Set<number>([0]);
  const dailyPointsAt: Record<number, number> = {}; const fortuneAt: Record<number, number> = {};
  for (let d = 1; d <= maxDays; d++) {
    const t = NOON(d - 1);
    if ((pl.everyNth == null || (d - 1) % pl.everyNth === 0) && (pl.playEvery == null || r() < pl.playEvery)) {
      s = playRun(s, 'daily', t, r, pl, modes);
      for (let k = 0; k < pl.practice; k++) { s = playRun(s, 'practice', t + 600_000 * (k + 1), r, pl, modes); s = creditRoadCoins(s); }
      s = playHol(s, t + 1_200_000, r, pl, modes);
      s = creditWorld(s);
      if (pl.challenges !== false) {
        s = completeTodaysChallenges(s, t + 9_000_000);
        s = G.claimChallenges(s, t + 9_000_000).state;
      }
      modes.add(travelIndexFor(s.fortune));
    }
    const o = outfitForWealth(s.fortune); // outfits unlock with wealth (Nov 21 8:01 PM)
    for (let i = 0; i <= o; i++) if (outfitDay[i] < 0) outfitDay[i] = d;
    for (let i = 0; i <= tierFor(s.fortune).index; i++) if (tierDay[i] < 0) tierDay[i] = d;
    for (let i = 0; i <= travelIndexFor(s.fortune); i++) if (modeDay[i] < 0) modeDay[i] = d;
    dailyPointsAt[d] = s.stats.dailyPoints; fortuneAt[d] = s.fortune;
    if (outfitDay.every((x) => x >= 0) && tierDay.every((x) => x >= 0) && d >= 60) break; // hashtag road (Nov 23 2:27 PM): #Trilly lands in weeks, leave room for every-other-day
  }
  return { outfitDay, tierDay, modeDay, modesSeen: modes.size, dailyPointsAt, fortuneAt };
}

export function firstDayAt(fortuneAt: Record<number, number>, dollars: number) {
  const days = Object.keys(fortuneAt).map(Number).sort((a, b) => a - b);
  for (const d of days) if ((fortuneAt[d] ?? 0) >= dollars) return d;
  return -1;
}
export function median(xs: number[]) { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; }
export function medianTagDay(pl: Player, dollars: number, seeds = 5) {
  return median(Array.from({ length: seeds }, (_, i) => firstDayAt(simulate(pl, i + 1).fortuneAt, dollars)));
}
export function medianRun(pl: Player, seeds = 9) {
  const rs = Array.from({ length: seeds }, (_, i) => simulate(pl, i + 1));
  const col = (f: (r: SimResult) => number[]) => f(rs[0]).map((_, j) => median(rs.map((r) => (f(r)[j] < 0 ? 99999 : f(r)[j]))));
  return { outfitDay: col((r) => r.outfitDay), tierDay: col((r) => r.tierDay), modeDay: col((r) => r.modeDay), allModes: rs.every((r) => r.modesSeen === TRAVEL_MODES.length), minModes: Math.min(...rs.map((r) => r.modesSeen)), dp: rs[0].dailyPointsAt, fortune: rs[0].fortuneAt };
}
