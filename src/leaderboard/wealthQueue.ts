/**
 * Pure parts of the server-wealth sync (no React Native imports, so unit tests can load them).
 * Every payout the app makes is ALSO sent to the server, which recomputes and books it with the same caps
 * (supabase/migrations/20261122000000_wealth_ledger.sql). The Daily goes through the existing lb_submit (a trigger pays it).
 */
/**
 * `earned` (optional, finished runs only): the wealth this event already added on the device. Used once, at the first
 * seed: the seed sends local wealth MINUS these, and the events are then sent normally, so the server re-scores them and
 * books them to Today / This Week (a seed only adds to All Time). Without it a new player's first game was folded into
 * the seed and never showed on the Today / This Week boards (Nov 26 2026).
 */
export type WealthEvent =
  | { kind: 'practice'; id: string; at: number; items: string[]; picks: (number | null)[]; /** Road to Riches run (typed answers: also logged for rarity) */ road?: true; /** the ride it was driven on (road economy) */ ride?: string; earned?: number; /** coins collected on driving phases (server recomputes their wealth) */ coins?: number }
  | { kind: 'archive'; id: string; at: number; day: string; points: number[]; earned?: number }
  | { kind: 'hol'; id: string; at: number; items: string[]; dirs: ('higher' | 'lower' | null)[] }
  | { kind: 'match'; id: string; at: number }
  | { kind: 'challenge'; id: string; at: number; day: string; ids: string[] }
  /** Road to Riches upgrade bought with wealth (server: lb_road_buy; only queued once ROAD_ECONOMY_READY) */
  | { kind: 'road_buy'; id: string; at: number; ride: string; stat: string };

export interface WealthServer { wealth: number; today: number; week: number; all: number; day: string; at: number }
export interface WealthSyncState {
  /** The one-time seed of this device's local wealth is done (server clamps it). */
  seeded: boolean;
  seededAt?: number;
  pending: WealthEvent[];
  /** Last server wealth we saw. */
  server: WealthServer | null;
  /** Ids already queued (practice / archive / hol runs, matches, challenge claims), so nothing is queued twice. */
  queued: Record<string, number>;
}
export const emptyWealth = (): WealthSyncState => ({ seeded: false, pending: [], server: null, queued: {} });
export const MAX_PENDING = 200;

/** Add an event once (by id). Oldest events drop first past MAX_PENDING (the server caps would not pay them all anyway). */
export function enqueue(s: WealthSyncState, e: WealthEvent): WealthSyncState {
  if (s.queued[e.id]) return s;
  const pending = [...s.pending, e].slice(-MAX_PENDING);
  return { ...s, pending, queued: { ...s.queued, [e.id]: e.at } };
}
/** Wealth already earned by queued events that carry their own `earned` (taken out of the seed and sent as events). */
export function preSeedEarned(s: WealthSyncState): number {
  return s.pending.reduce((a, e) => a + (typeof (e as any).earned === 'number' && (e as any).earned > 0 ? Math.floor((e as any).earned) : 0), 0);
}
/** What the one-time seed sends: local wealth minus the queued runs that will be sent (and booked to Today / Week) themselves. */
export function seedAmount(s: WealthSyncState, localFortune: number): number {
  return Math.max(0, Math.floor(localFortune) - preSeedEarned(s));
}
/**
 * At the seed, local wealth already includes every gain made so far: those events are dropped, not sent again, EXCEPT the
 * ones with a known `earned` (seedAmount took them out of the seed), which are still sent so the server books them per day.
 */
export function afterSeed(s: WealthSyncState, seededAt: number): WealthSyncState {
  return { ...s, seeded: true, seededAt, pending: s.pending.filter((e) => e.at > seededAt || (typeof (e as any).earned === 'number' && (e as any).earned > 0)) };
}
/** Keep the dedupe map small (14 days). */
export function pruneQueued(s: WealthSyncState, now: number): WealthSyncState {
  const keep: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.queued)) if (now - v < 14 * 86_400_000) keep[k] = v;
  return { ...s, queued: keep };
}
/** The practice / archive run event for a finished run (null when the run has no server id or is not paid by the server). */
/** Wealth a finished run added on the device (same sum as game/state.ts runEarned); null when the run has no earnings log. */
export function runEarnedLocal(run: any): number | null {
  if (!Array.isArray(run?.guesses) || !run.guesses.length || run.guesses.some((g: any) => typeof g?.earned !== 'number')) return null;
  const n = run.guesses.reduce((a: number, g: any) => a + g.earned, 0) + (Number(run.ladder?.bonusEarned) || 0) + (Number(run.rightBonus?.earned) || 0) + (Number(run.roadCoinEarned) || 0);
  return Number.isFinite(n) ? Math.max(0, Math.round(n)) : null;
}
export function runEvent(run: any, at: number): WealthEvent | null {
  if (!run?.finished || !run.rid) return null;
  const earned = runEarnedLocal(run);
  const e = runEventBase(run, at);
  return e && earned != null && earned > 0 ? ({ ...e, earned } as WealthEvent) : e;
}
function runEventBase(run: any, at: number): WealthEvent | null {
  if (run.mode === 'practice') {
    const picks = run.guesses.map((g: any) => (g.timedOut || g.pick == null ? null : g.pick));
    // A Road run that lost all 3 lives ends early: the questions it never reached are booked as unanswered (null), so the
    // server still gets its 10 items and pays exactly what the client paid (unanswered = no pay, like a timeout).
    const items = run.endedEarly && Array.isArray(run.itemIds) ? run.itemIds.slice(0, Math.max(run.itemIds.length, picks.length)) : run.guesses.map((g: any) => g.itemId);
    while (picks.length < items.length) picks.push(null);
    const coins = run.road && Number(run.roadCoins) > 0 ? Math.max(0, Math.floor(Number(run.roadCoins))) : undefined;
    return { kind: 'practice', id: run.rid, at, items, picks, ...(run.road ? { road: true as const, ...(run.roadPerks?.ride ? { ride: run.roadPerks.ride } : {}), ...(coins ? { coins } : {}) } : {}) };
  }
  if (run.mode === 'archive') return { kind: 'archive', id: run.rid, at, day: run.date, points: run.guesses.map((g: any) => g.points) };
  return null;
}
/** Adopt the server wealth only when nothing is still on its way (otherwise local is ahead and the server catches up). */
export function shouldAdopt(s: WealthSyncState, localFortune: number, runActive: boolean): boolean {
  return !!s.server && s.seeded && s.pending.length === 0 && !runActive && s.server.wealth !== localFortune;
}
/**
 * Permanent API errors are dropped from the wealth queue, EXCEPT a Road run that failed `bad_items`.
 * That means the server catalog is missing an item the client dealt (Nov 27 2026 1:27 AM ET): dropping
 * the event lets shouldAdopt overwrite a just-earned fortune with the last booked wealth. Keep it queued
 * so it can book once the catalog is updated.
 */
export function shouldDropEvent(permanent: boolean, code: string, e: WealthEvent): boolean {
  if (code === 'bad_items' && e.kind === 'practice' && e.road) return false;
  return permanent;
}
