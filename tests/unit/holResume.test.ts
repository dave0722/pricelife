import { holPauseSnapshot, clearStalePaused } from '../../src/game/resume';
import * as G from '../../src/game/state';
import type { HolRun } from '../../src/game/holRules';

const T = Date.UTC(2026, 10, 25, 17);
const run = (o: Partial<HolRun> = {}): HolRun => ({ ids: ['a', 'b', 'c'], idx: 1, score: 3, answered: 3, streak: 3, bestStreak: 3, over: false, ...o });
const base = { date: '2026-11-25', shown: 1, askLeftMs: 6200, runCash: 900, rid: 'r1', dirs: ['higher', 'lower', 'higher'] as ('higher' | 'lower' | null)[] };

test('High/Low pause keeps streak, pair, cash and time left', () => {
  const s = holPauseSnapshot({ ...base, run: run(), pending: null });
  expect(s.finished).toBe(false);
  expect(s.pause).toMatchObject({ shown: 1, remainingMs: 6200, runCash: 900, rid: 'r1' });
  expect(s.pause!.run.streak).toBe(3);
  // survives a save reload the same day
  const g = G.hydrate(JSON.parse(JSON.stringify({ ...G.newSave(T), pausedModes: { hol: s.pause } })), T + 60_000);
  expect(g.pausedModes?.hol?.run.streak).toBe(3);
  expect(g.pausedModes?.hol?.remainingMs).toBe(6200);
});

test('leaving mid-reveal settles the answer once: next pair, cash owed, or game over', () => {
  const next = run({ ids: ['a', 'b', 'c', 'd'], idx: 2, score: 4, answered: 4, streak: 4, bestStreak: 4 });
  const right = holPauseSnapshot({ ...base, run: run(), pending: { run: next, right: true, credited: false } });
  expect(right.pause!.shown).toBe(2);
  expect(right.pause!.remainingMs).toBeNull(); // fresh clock on the new pair
  expect(right.creditStreak).toBe(4);
  expect(holPauseSnapshot({ ...base, run: run(), pending: { run: next, right: true, credited: true } }).creditStreak).toBeNull();
  const over = holPauseSnapshot({ ...base, run: run(), pending: { run: run({ over: true }), right: false, credited: false } });
  expect(over).toMatchObject({ pause: null, finished: true });
  expect(clearStalePaused({ hol: right.pause! }, T + 86_400_000 * 2, false).hol).toBeUndefined(); // today-only, like the other modes
});
