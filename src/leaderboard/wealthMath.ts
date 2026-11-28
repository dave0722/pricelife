/**
 * The server wealth ledger's payout math (supabase/migrations/20261122000000_wealth_ledger.sql), written with the app's own
 * functions so tests can pin both sides to the same numbers. The game itself pays through state.ts; this mirrors it.
 */
import { earningsFor, capDayGain, capFortuneGain, challengePayout, type ChallengePayTier } from '../game/tiers';
import { comboMultiplier } from '../game/scoring';
import { takeBonus, BonusPot, holPaidPoints, applyHolGuess, hol1v1Points, rightBonusMult } from '../game/payouts';

export interface Ledger { wealth: number; pot: BonusPot | null; earned: number; /** fortune at the first NY-day gain; defaults to the first `wealth` seen */ dayStart?: number; /** today's claimed challenge cash, sits on top of the day cap */ challengeEarned?: number }
/** A price run answer by answer: combo from right picks (>= 60 pts = within 10%), x pay, pot for non-Daily runs, ride cap. */
/** 5 right = 2x cash, once at the end of a game (leaderboard.right_bonus): the game's cash x (mult - 1), ride cap. */
function withStart(l: Ledger): Ledger { return l.dayStart == null ? { ...l, dayStart: l.wealth } : l; }
function clip(l: Ledger, earnedRaw: number): number {
  const s = withStart(l);
  return capDayGain(s.wealth, earnedRaw, s.dayStart!, s.challengeEarned ?? 0);
}
export function rightBonus(l: Ledger, base: number, rights: number): Ledger {
  const s = withStart(l);
  const m = rightBonusMult(rights);
  if (m <= 1 || base <= 0) return s;
  const nw = clip(s, Math.round(base * (m - 1)));
  return { ...s, wealth: nw, earned: s.earned + nw - s.wealth };
}
/** `rights` defaults to the picks within 10% (>= 60); a ladder passes its locked steps. */
export function creditRun(l: Ledger, perQ: number[], daily: boolean, pay: number, now: number, rights = perQ.filter((v) => v >= 60).length): Ledger {
  const out = creditRunBase(l, perQ, daily, pay, now);
  return rightBonus(out, out.earned - l.earned, rights);
}
function creditRunBase(l: Ledger, perQ: number[], daily: boolean, pay: number, now: number): Ledger {
  const start = withStart(l);
  let { wealth, pot, earned, dayStart, challengeEarned } = start; let combo = 0;
  for (const v of perQ) {
    combo = v >= 60 ? combo + 1 : 0;
    let paid = Math.max(0, v) * pay;
    if (!daily && paid > 0) { const t = takeBonus(pot, paid, now); paid = t.pts; pot = t.pot; }
    if (paid > 0) { const nw = capDayGain(wealth, Math.round(earningsFor(paid, wealth, daily, comboMultiplier(combo))), dayStart!, challengeEarned ?? 0); earned += nw - wealth; wealth = nw; }
  }
  return { wealth, pot, earned, dayStart, challengeEarned };
}
/** Solo Higher or Lower: `rights` = the right/wrong sequence. */
export function creditHol(l: Ledger, rights: boolean[], now: number): Ledger {
  const start = withStart(l);
  let { wealth, pot, earned, dayStart, challengeEarned } = start; let streak = 0;
  for (const r of rights) {
    if (!r) { streak = 0; continue; }
    streak++;
    const t = takeBonus(pot, holPaidPoints(streak), now); pot = t.pot;
    if (t.pts > 0) { const nw = applyHolGuess(wealth, t.pts, dayStart!, challengeEarned ?? 0); earned += nw - wealth; wealth = nw; }
  }
  return rightBonus({ wealth, pot, earned, dayStart, challengeEarned }, earned - start.earned, rights.filter(Boolean).length);
}
/** `correct` = the server's count of my right answers (for hol, scoreOrCorrect already is). */
export function creditMatch(l: Ledger, mode: 'price' | 'hol', scoreOrCorrect: number, correct = mode === 'hol' ? scoreOrCorrect : 0): Ledger {
  const s = withStart(l);
  const pts = mode === 'hol' ? hol1v1Points(scoreOrCorrect) : Math.max(0, scoreOrCorrect);
  const nw = capDayGain(s.wealth, earningsFor(pts, s.wealth, false, 1), s.dayStart!, s.challengeEarned ?? 0);
  return rightBonus({ ...s, wealth: nw, earned: s.earned + nw - s.wealth }, nw - s.wealth, correct);
}
/** Challenge cash uses the session-pot formula and the ride cap only (not the day ceiling). */
export function creditChallenge(l: Ledger, tier: ChallengePayTier, startFortune = l.wealth): Ledger {
  const s = withStart(l);
  const nw = capFortuneGain(s.wealth, challengePayout(tier, startFortune));
  const d = nw - s.wealth;
  return { ...s, wealth: nw, earned: s.earned + d, challengeEarned: (s.challengeEarned ?? 0) + d };
}
