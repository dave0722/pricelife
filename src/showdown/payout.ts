/**
 * Showdown fortune payout (David, Nov 20 7:40 PM): a finished 1v1 credits the player's own points
 * to their local save at the same per-tier $/pt rate as other runs (no Daily x2, no combo — Showdown
 * has no combo). Paid once per match id (refresh / rejoin / reopen cannot farm it). Abandoned,
 * expired or cancelled matches credit nothing; a match that actually finished (`status === 'done'`)
 * pays the final score, timeouts included. Cap: 5 paid Showdown matches per New York day, so a
 * second device of your own cannot grind the road; further 1v1s still count for the win.
 */
import { earningsFor } from '../game/tiers';
import { nyDateKey } from '../game/time';
import { applyRightBonus, SaveState, ShowdownPayoutRecord, applyFortuneGain } from '../game/state';

/** Paid Showdown matches per NY day. Generous for real friend play (a few rematches); stops second-device farming. */
export const SHOWDOWN_PAID_PER_DAY = 5;
export const SHOWDOWN_CAP_LINE = "Daily cap reached (5 Showdown payouts). More 1v1s still count, but cash waits until tomorrow.";
const RECORDS_MAX = 400;

export type ShowdownPayoutReason = ShowdownPayoutRecord['reason'] | 'already' | 'unfinished';
export interface ShowdownPayoutResult {
  state: SaveState;
  /** Cash added by this call (0 if already credited, capped, unfinished, or 0 points). */
  earned: number;
  points: number;
  reason: ShowdownPayoutReason;
  record: ShowdownPayoutRecord | null;
}

export function showdownRecordFor(s: SaveState, matchId: string): ShowdownPayoutRecord | null {
  const list = s.showdown?.records;
  if (!list) return null;
  for (let i = list.length - 1; i >= 0; i--) if (list[i].id === matchId) return list[i];
  return null;
}

/**
 * Credit this player's own Showdown points as fortune. Idempotent per match id. Never reads the opponent.
 * `daily=false`, combo=1: the published $/pt rates ($21/pt floor since the hashtag road, …) with the one-ride gain cap.
 */
export function creditShowdownPayout(s0: SaveState, input: { matchId: string; status: string; points: number; /** the server's count of my right answers (5 right = 2x cash) */ correct?: number }, now: number): ShowdownPayoutResult {
  const id = String(input.matchId || '');
  const points = Number.isFinite(input.points) ? Math.max(0, Math.round(input.points)) : 0;
  const unfinished = { state: s0, earned: 0, points, reason: 'unfinished' as const, record: null };
  if (!id) return unfinished;
  if (input.status !== 'done') return unfinished;

  const existing = showdownRecordFor(s0, id);
  if (existing) return { state: s0, earned: 0, points: existing.points, reason: 'already', record: existing };

  const today = nyDateKey(now);
  const prev = s0.showdown ?? { records: [], paidDate: null, paidCount: 0 };
  const paidCount = prev.paidDate === today ? prev.paidCount : 0;
  const capped = paidCount >= SHOWDOWN_PAID_PER_DAY;

  let earned = 0;
  let state = s0;
  let reason: ShowdownPayoutRecord['reason'];
  let rightBonus: ShowdownPayoutRecord['rightBonus'];
  if (capped) {
    reason = 'capped';
  } else if (points <= 0) {
    reason = 'zero';
  } else {
    const raw = earningsFor(points, s0.fortune, false, 1);
    const applied = applyFortuneGain(s0, raw, now);
    state = applied.state;
    earned = applied.earned;
    reason = earned > 0 ? 'paid' : 'zero';
    if (reason === 'paid') { const rb = applyRightBonus(state, earned, input.correct ?? 0, now); state = rb.state; earned += rb.bonus.earned; if (rb.bonus.mult > 1) rightBonus = rb.bonus; }
  }

  const record: ShowdownPayoutRecord = { id, earned, points, reason, at: now, ...(rightBonus ? { rightBonus } : {}) };
  const records = [...(state.showdown?.records ?? prev.records), record].slice(-RECORDS_MAX);
  state = {
    ...state,
    showdown: {
      records,
      paidDate: today,
      paidCount: reason === 'paid' ? paidCount + 1 : paidCount,
    },
  };
  return { state, earned, points, reason, record };
}


export type ShowdownRewardReason = 'ok' | 'already' | 'unfinished' | 'zero';
export interface ShowdownRewardResult {
  state: SaveState;
  applied: boolean;
  bonusPoints: number;
  bonusEarned: number;
  reason: ShowdownRewardReason;
  record: ShowdownPayoutRecord | null;
}

/**
 * Double this player's Showdown points for local fortune and lifetime totals, once per match.
 * Does not change the official match score on the server: the winner is already decided, and
 * rewriting showdown.match_players.score would unfairly change the result for the opponent.
 * The 2x is extra fortune (same cash the first payout granted, subject to the one-ride cap)
 * plus local totalPoints. Idempotent on the payout record.
 */
export function applyShowdownRewardDouble(s0: SaveState, matchId: string, now: number): ShowdownRewardResult {
  void now;
  const rec = showdownRecordFor(s0, matchId);
  if (!rec) return { state: s0, applied: false, bonusPoints: 0, bonusEarned: 0, reason: 'unfinished', record: null };
  if (rec.rewardClaimed) {
    return { state: s0, applied: false, bonusPoints: rec.rewardBonusPoints ?? 0, bonusEarned: rec.rewardBonusEarned ?? 0, reason: 'already', record: rec };
  }
  const bonusPoints = rec.points;
  if (bonusPoints <= 0) return { state: s0, applied: false, bonusPoints: 0, bonusEarned: 0, reason: 'zero', record: rec };

  let s = s0;
  let bonusEarned = 0;
  if (rec.reason === 'paid' && rec.earned > 0) {
    const applied = applyFortuneGain(s, rec.earned, now);
    s = applied.state;
    bonusEarned = applied.earned;
  }
  const next: ShowdownPayoutRecord = { ...rec, rewardClaimed: true, rewardBonusPoints: bonusPoints, rewardBonusEarned: bonusEarned };
  const records = (s.showdown?.records ?? []).map((r) => (r.id === rec.id ? next : r));
  s = {
    ...s,
    stats: { ...s.stats, totalPoints: Math.max(0, s.stats.totalPoints + bonusPoints) },
    showdown: { ...(s.showdown ?? { records: [], paidDate: null, paidCount: 0 }), records },
  };
  return { state: s, applied: true, bonusPoints, bonusEarned, reason: 'ok', record: next };
}
