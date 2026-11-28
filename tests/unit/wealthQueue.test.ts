// Server wealth sync queue (src/leaderboard/wealthQueue.ts): once per id, seed drops what local wealth already includes.
import { emptyWealth, enqueue, afterSeed, runEvent, shouldAdopt, shouldDropEvent, pruneQueued, MAX_PENDING } from '../../src/leaderboard/wealthQueue';

test('events queue once per id and the oldest drop past the limit', () => {
  let s = emptyWealth();
  s = enqueue(s, { kind: 'match', id: 'm1', at: 1 });
  s = enqueue(s, { kind: 'match', id: 'm1', at: 2 });
  expect(s.pending).toHaveLength(1);
  for (let i = 0; i < MAX_PENDING + 5; i++) s = enqueue(s, { kind: 'match', id: `x${i}`, at: 10 + i });
  expect(s.pending).toHaveLength(MAX_PENDING);
  expect(s.pending[0].id).toBe('x5');
});
test('the one-time seed drops events the local wealth already includes', () => {
  let s = emptyWealth();
  s = enqueue(s, { kind: 'match', id: 'old', at: 100 });
  s = enqueue(s, { kind: 'match', id: 'new', at: 300 });
  s = afterSeed(s, 200);
  expect(s.seeded).toBe(true);
  expect(s.pending.map((e) => e.id)).toEqual(['new']);
});
test('finished practice / archive runs become server events (picks, or per-question points)', () => {
  const g = (itemId: string, pick: number | null, points: number, timedOut = false) => ({ itemId, pick, points, timedOut });
  const p = runEvent({ finished: true, rid: 'r1', mode: 'practice', date: '2026-11-22', guesses: [g('a', 10, 100), g('b', null, -25, true)] }, 5)!;
  expect(p).toEqual({ kind: 'practice', id: 'r1', at: 5, items: ['a', 'b'], picks: [10, null] });
  const a = runEvent({ finished: true, rid: 'r2', mode: 'archive', date: '2026-11-20', guesses: [g('a', 10, 100), g('b', 3, 0)] }, 6)!;
  expect(a).toEqual({ kind: 'archive', id: 'r2', at: 6, day: '2026-11-20', points: [100, 0] });
  expect(runEvent({ finished: true, rid: 'r3', mode: 'daily', guesses: [] }, 1)).toBeNull(); // the Daily goes through lb_submit
  expect(runEvent({ finished: false, rid: 'r4', mode: 'practice', guesses: [] }, 1)).toBeNull();
  expect(runEvent({ finished: true, mode: 'practice', guesses: [] }, 1)).toBeNull();
});
test('the server wealth is adopted only when nothing is on its way and no run is in progress', () => {
  const s = { ...afterSeed(emptyWealth(), 1), server: { wealth: 500, today: 0, week: 0, all: 0, day: 'd', at: 1 } };
  expect(shouldAdopt(s, 400, false)).toBe(true);
  expect(shouldAdopt(s, 500, false)).toBe(false);
  expect(shouldAdopt(s, 400, true)).toBe(false);
  expect(shouldAdopt(enqueue(s, { kind: 'match', id: 'm', at: 2 }), 400, false)).toBe(false);
  expect(shouldAdopt({ ...s, seeded: false }, 400, false)).toBe(false);
});
test('dedupe ids are kept for 14 days', () => {
  const s = pruneQueued({ ...emptyWealth(), queued: { a: 0, b: 13 * 86_400_000 } }, 14 * 86_400_000 + 1);
  expect(Object.keys(s.queued)).toEqual(['b']);
});
test('first seed: a finished run with known earnings is taken out of the seed and still sent (Today / This Week)', () => {
  const { seedAmount, preSeedEarned } = require('../../src/leaderboard/wealthQueue');
  const g = (itemId: string, pick: number | null, earned: number) => ({ itemId, pick, points: 10, earned });
  const run = { finished: true, rid: 'r1', mode: 'practice', road: true, guesses: [g('a', 10, 3000), g('b', 5, 4560)], rightBonus: { earned: 0 } };
  const e = runEvent(run, 100)!;
  expect((e as any).earned).toBe(7560);
  let s = enqueue(emptyWealth(), e);
  s = enqueue(s, { kind: 'match', id: 'm-old', at: 50 }); // no known earnings: stays folded into the seed
  expect(preSeedEarned(s)).toBe(7560);
  expect(seedAmount(s, 7560)).toBe(0);
  expect(seedAmount(s, 10000)).toBe(2440);
  expect(seedAmount(s, 100)).toBe(0); // never negative
  s = afterSeed(s, 200);
  expect(s.pending.map((x) => x.id)).toEqual(['r1']);
});

test('road coin wealth is included in the run event so the seed and lb_road_submit stay in sync', () => {
  const g = (itemId: string, pick: number | null, earned: number) => ({ itemId, pick, points: 10, earned });
  const run = {
    finished: true, rid: 'r-coins', mode: 'practice', road: true,
    guesses: [g('a', 10, 3000), g('b', 5, 4560)],
    rightBonus: { earned: 0 },
    roadCoins: 12,
    roadCoinEarned: 276,
    roadPerks: { ride: 'moped', boostPct: 0, timeMs: 0 },
  };
  const e = runEvent(run, 100)!;
  expect(e.kind).toBe('practice');
  expect((e as any).coins).toBe(12);
  expect((e as any).ride).toBe('moped');
  expect((e as any).earned).toBe(7560 + 276);
  const { seedAmount, preSeedEarned, enqueue, emptyWealth } = require('../../src/leaderboard/wealthQueue');
  let s = enqueue(emptyWealth(), e);
  expect(preSeedEarned(s)).toBe(7836);
  expect(seedAmount(s, 7836)).toBe(0);
});


describe('shouldDropEvent', () => {
  const road = { kind: 'practice' as const, id: 'run-1', at: 1, items: ['v3-a'], picks: [1], road: true as const, ride: 'moped', coins: 3 };
  const practice = { kind: 'practice' as const, id: 'run-2', at: 1, items: ['v3-a'], picks: [1] };
  it('keeps a Road run queued when the server catalog is missing an item', () => {
    expect(shouldDropEvent(true, 'bad_items', road)).toBe(false);
  });
  it('still drops a non-Road practice run that fails bad_items', () => {
    expect(shouldDropEvent(true, 'bad_items', practice)).toBe(true);
  });
  it('still drops other permanent road errors', () => {
    expect(shouldDropEvent(true, 'bad_run', road)).toBe(true);
  });
  it('never drops a retryable error', () => {
    expect(shouldDropEvent(false, 'server', road)).toBe(false);
  });
});
