import * as G from '../../src/game/state';
import { creditShowdownPayout, showdownRecordFor, SHOWDOWN_PAID_PER_DAY } from '../../src/showdown/payout';
import { earningsFor, capFortuneGain, capDayGain, tierFor, travelModeFor, FORTUNE_PER_POINT, TIERS, LEGACY_TIERS } from '../../src/game/tiers';
import { nyDateKey } from '../../src/game/time';

const NOON = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d, 17);

function credit(s: G.SaveState, opts: { id?: string; status?: string; points: number; now?: number; outcome?: 'win' | 'loss' | 'tie' }) {
  // outcome is accepted only to prove the payout ignores it
  void opts.outcome;
  return creditShowdownPayout(s, { matchId: opts.id ?? 'm1', status: opts.status ?? 'done', points: opts.points }, opts.now ?? NOON(2026, 11, 20));
}

describe('Showdown fortune payout', () => {
  test('uses the published per-tier $/pt rates (no Daily x2, no combo)', () => {
    expect(SHOWDOWN_PAID_PER_DAY).toBe(5);
    expect(LEGACY_TIERS.map((t) => FORTUNE_PER_POINT * t.multiplier)).toEqual([2.7, 11, 40, 200, 4800, 2_600_000, 2_600_000]); // old record
    const s = G.newSave(NOON(2026, 11, 20));
    const r = credit(s, { points: 655 });
    const expectDollars = earningsFor(655, 0, false, 1);
    expect(expectDollars).toBe(Math.round(655 * 1000 * 0.021 * 0.3)); // $4,127 at the $6.30/pt floor (pace 60 days)
    expect(r.earned).toBe(expectDollars);
    expect(r.state.fortune).toBe(expectDollars);
    expect(r.reason).toBe('paid');
    expect(r.record?.points).toBe(655);
    // Daily Run applies x2 before rounding, so it is about twice as much (not used for Showdown)
    expect(earningsFor(655, 0, true, 1)).toBe(Math.round(655 * 1000 * 0.021 * 0.3 * 2));
    expect(r.earned).toBeLessThan(earningsFor(655, 0, true, 1));
  });

  test('credits the player\'s own points on a win, a loss, or a draw; never the opponent\'s', () => {
    const now = NOON(2026, 11, 20);
    for (const outcome of ['win', 'loss', 'tie'] as const) {
      const r = credit(G.newSave(now), { id: `m-${outcome}`, points: 400, outcome });
      expect(r.earned).toBe(earningsFor(400, 0, false, 1));
      expect(r.state.fortune).toBe(r.earned);
    }
    // 400 of mine vs a hypothetical 900 opponent: still paid for 400
    const mine = credit(G.newSave(now), { id: 'mine', points: 400 });
    const ifOpp = credit(G.newSave(now), { id: 'opp', points: 900 });
    expect(mine.earned).toBe(earningsFor(400, 0, false, 1));
    expect(ifOpp.earned).toBe(earningsFor(900, 0, false, 1));
    expect(mine.earned).not.toBe(ifOpp.earned);
  });

  test('credits a finished match exactly once: refresh, rejoin and reopen do not pay again', () => {
    const now = NOON(2026, 11, 20);
    let s = G.newSave(now);
    const first = credit(s, { id: 'abc', points: 500 });
    expect(first.reason).toBe('paid');
    s = first.state;
    const again = credit(s, { id: 'abc', points: 500 });
    expect(again.reason).toBe('already');
    expect(again.earned).toBe(0);
    expect(again.state.fortune).toBe(first.state.fortune);
    expect(again.state).toBe(s); // no new object churn when already paid
    // even if a later call lies about a higher score
    const spoof = credit(s, { id: 'abc', points: 9999 });
    expect(spoof.earned).toBe(0);
    expect(spoof.state.fortune).toBe(first.state.fortune);
    expect(spoof.record?.points).toBe(500);
    // a different match still pays
    const other = credit(s, { id: 'def', points: 200 });
    expect(other.reason).toBe('paid');
    expect(other.state.fortune).toBe(first.state.fortune + other.earned);
  });

  test('abandoned, expired or cancelled matches credit nothing; a finished match pays the final score', () => {
    const now = NOON(2026, 11, 20);
    const s = G.newSave(now);
    for (const status of ['expired', 'cancelled', 'live', 'waiting', 'ready']) {
      const r = credit(s, { id: `x-${status}`, status, points: 800 });
      expect(r.reason).toBe('unfinished');
      expect(r.earned).toBe(0);
      expect(r.state.fortune).toBe(0);
      expect(showdownRecordFor(r.state, `x-${status}`)).toBeNull(); // not locked, so a later finish can still pay
    }
    // same id, later finalized: pays
    const done = credit(s, { id: 'x-live', status: 'done', points: 800 });
    expect(done.reason).toBe('paid');
    expect(done.earned).toBe(earningsFor(800, 0, false, 1));
    // 0-point finish is recorded, no cash
    const zero = credit(G.newSave(now), { id: 'z', points: 0 });
    expect(zero.reason).toBe('zero');
    expect(zero.earned).toBe(0);
    expect(showdownRecordFor(zero.state, 'z')?.reason).toBe('zero');
  });

  test('daily cap: only 5 Showdown matches pay fortune; a 6th is recorded as capped and never pays later', () => {
    const now = NOON(2026, 11, 20);
    let s = G.newSave(now);
    const gains: number[] = [];
    for (let i = 0; i < SHOWDOWN_PAID_PER_DAY; i++) {
      const r = credit(s, { id: `d${i}`, points: 100, now });
      expect(r.reason).toBe('paid');
      gains.push(r.earned);
      s = r.state;
    }
    expect(s.showdown.paidCount).toBe(5);
    const blocked = credit(s, { id: 'd5', points: 1000, now });
    expect(blocked.reason).toBe('capped');
    expect(blocked.earned).toBe(0);
    expect(blocked.state.fortune).toBe(s.fortune);
    expect(showdownRecordFor(blocked.state, 'd5')?.reason).toBe('capped');
    // reopening the capped match tomorrow still does not pay (once per match id)
    const tomorrow = NOON(2026, 11, 21);
    const reopen = credit(blocked.state, { id: 'd5', points: 1000, now: tomorrow });
    expect(reopen.reason).toBe('already');
    expect(reopen.earned).toBe(0);
    // a new match tomorrow does pay
    const nextDay = credit(blocked.state, { id: 'e1', points: 100, now: tomorrow });
    expect(nextDay.reason).toBe('paid');
    expect(nextDay.state.showdown.paidCount).toBe(1);
    expect(nextDay.state.showdown.paidDate).toBe(nyDateKey(tomorrow));
  });

  test('a payout that crosses a tier queues the same pendingUpgrade celebration as a Daily Run', () => {
    const now = NOON(2026, 11, 20);
    let s = G.newSave(now);
    s = { ...s, fortune: 4_000, highestTierSeen: 0 }; // $1,000 short of Starter ($5K since Nov 22 10:38 PM)
    const r = credit(s, { points: 1000 }); // 1000 * $21 would be $21,000, but the 6x day ceiling from $4,000 stops at $24,000 (still Starter)
    expect(r.state.fortune).toBe(capDayGain(4_000, earningsFor(1000, 4_000, false, 1), 4_000));
    expect(tierFor(r.state.fortune).id).toBe('starter');
    expect(r.state.highestTierSeen).toBe(1);
    expect(r.state.pendingUpgrade).toEqual({ from: 0, to: 1 });
  });

  test('one-ride cap still applies, and +$X is the amount actually added', () => {
    const now = NOON(2026, 11, 20);
    let s = G.newSave(now);
    s = { ...s, fortune: 4_900 }; // almost skate ($5K); a big payout must stop before bike ($600K since Nov 22 10:18 PM)
    const raw = earningsFor(1_000_000, 4_900, false, 1); // huge
    expect(raw).toBeGreaterThan(600_000);
    const r = credit(s, { points: 1_000_000 });
    // No daily cap any more: the one-ride cap (just below Bicycle) is what stops it.
    expect(r.earned).toBe(capDayGain(4_900, raw, 4_900) - 4_900);
    expect(r.state.fortune).toBe(599_999);
    expect(travelModeFor(r.state.fortune)).toBe('skate');
    expect(capFortuneGain(4_900, raw)).toBe(599_999); // ride cap still ready if the day has room
  });

  test('hydrate keeps credited match ids on an old save and defaults a missing field', () => {
    const now = NOON(2026, 11, 20);
    const s0 = credit(G.newSave(now), { id: 'keep-me', points: 200 }).state;
    const s = G.hydrate(JSON.parse(JSON.stringify(s0)), now);
    expect(showdownRecordFor(s, 'keep-me')?.earned).toBe(s0.showdown.records[0].earned);
    expect(s.fortune).toBe(s0.fortune);
    const fresh = G.hydrate({ version: 2, fortune: 50 }, now);
    expect(fresh.showdown).toEqual({ records: [], paidDate: null, paidCount: 0 });
    expect(G.newSave(now).showdown).toEqual({ records: [], paidDate: null, paidCount: 0 });
  });

  test('does not add Showdown points to dailyPoints (outfits stay Daily-only)', () => {
    const now = NOON(2026, 11, 20);
    const s = G.newSave(now);
    const r = credit(s, { points: 700 });
    expect(r.state.stats.dailyPoints).toBe(0);
  });
});
