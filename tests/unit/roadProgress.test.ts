// Per-question Road wealth (src/leaderboard/wealthQueue.ts progressEvent / openRoadRun; gate ROAD_PROGRESS_READY).
import { emptyWealth, enqueue, afterSeed, progressEvent, openRoadRun, runEarnedSoFar, runEvent } from '../../src/leaderboard/wealthQueue';

const g = (itemId: string, pick: number | null, earned: number, timedOut = false) => ({ itemId, pick, points: 0, earned, timedOut });
const run = (guesses: any[], extra: any = {}) => ({ mode: 'practice', road: true, rid: 'r1', finished: false, itemIds: ['a', 'b', 'c'], guesses, ...extra });

test('each answer of an unfinished Road run becomes one prefix event; a newer prefix or the finish replaces it', () => {
  expect(progressEvent(run([]), 1)).toBeNull();
  const e1 = progressEvent(run([g('a', 10, 5)]), 1)!;
  expect(e1).toEqual({ kind: 'road_progress', id: 'r1#1', at: 1, run: 'r1', items: ['a'], picks: [10] });
  const e2 = progressEvent(run([g('a', 10, 5), g('b', null, 0, true)]), 2)!;
  expect(e2).toMatchObject({ id: 'r1#2', items: ['a', 'b'], picks: [10, null] });
  let s = enqueue(enqueue(emptyWealth(), e1), e2);
  expect(s.pending.map((e) => e.id)).toEqual(['r1#2']);
  s = enqueue(s, e2);
  expect(s.pending).toHaveLength(1);
  const fin = runEvent(run([g('a', 10, 5), g('b', null, 0, true), g('c', 7, 9)], { finished: true }), 3)!;
  s = enqueue(s, fin);
  expect(s.pending.map((e) => e.id)).toEqual(['r1']);
  expect(progressEvent(run([g('a', 1, 1)], { finished: true }), 1)).toBeNull();
  expect(progressEvent(run([g('a', 1, 1)], { road: false }), 1)).toBeNull();
  expect(progressEvent(run([g('a', 1, 1)], { rid: undefined }), 1)).toBeNull();
});

test('the seed keeps the open run progress (its answers are left out of the seed)', () => {
  const r = run([g('a', 10, 5), g('b', 3, 7)]);
  let s = enqueue(emptyWealth(), progressEvent(r, 100)!);
  s = afterSeed(s, 200);
  expect(s.pending.map((e) => e.id)).toEqual(['r1#2']);
  expect(runEarnedSoFar(r)).toBe(12);
  expect(openRoadRun({ run: r })).toBe(r);
  expect(openRoadRun({ run: null, pausedModes: { practice: r } })).toBe(r);
  expect(openRoadRun({ run: { ...r, finished: true } })).toBeNull();
});

import { holProgressEvent, archiveProgressEvent, enqueue, emptyWealth, runEvent } from '../../src/leaderboard/wealthQueue';
import { pendingWork } from '../../src/leaderboard/queue';
import { LADDER_PROGRESS_READY } from '../../src/leaderboard/progressGates';

test('a newer Higher or Lower prefix replaces the older one; the finish replaces all prefixes', () => {
  const chain = (n: number) => ({ rid: 'h1', ids: ['a', 'b', 'c', 'd'], dirs: Array(n).fill('higher') as ('higher')[] });
  const e1 = holProgressEvent(chain(1), 1)!;
  const e2 = holProgressEvent(chain(2), 2)!;
  expect(e1).toMatchObject({ kind: 'hol_progress', id: 'h1#1', items: ['a', 'b'], dirs: ['higher'] });
  let s = enqueue(enqueue(emptyWealth(), e1), e2);
  expect(s.pending.map((e) => e.id)).toEqual(['h1#2']);
  s = enqueue(s, { kind: 'hol', id: 'h1', at: 3, items: ['a', 'b', 'c'], dirs: ['higher', 'higher'] });
  expect(s.pending.map((e) => e.id)).toEqual(['h1']);
});

test('archive progress is a points prefix and is replaced by the finished run', () => {
  const run = (n: number, extra: any = {}) => ({ mode: 'archive', rid: 'a1', date: '2026-11-30', finished: false, guesses: Array.from({ length: n }, (_, i) => ({ points: 100 - 20 * (i % 3), earned: 1 })), ...extra });
  const e = archiveProgressEvent(run(3), 1)!;
  expect(e).toMatchObject({ kind: 'archive_progress', id: 'a1#3', day: '2026-11-30', points: [100, 80, 60] });
  let s = enqueue(emptyWealth(), e);
  s = enqueue(s, runEvent({ ...run(3, { finished: true }), guesses: run(10).guesses }, 2)!);
  expect(s.pending).toHaveLength(1);
  expect(s.pending[0].kind).toBe('archive');
});
