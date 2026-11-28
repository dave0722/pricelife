import { scoreLadder, ladderRungMarks } from '../../src/game/ladderRules';
import { ladderShareCard, ladderTodayPercentile, ladderPercentileLine, formatLadderTime, LADDER_PERCENTILE_MIN, SITE_URL } from '../../src/game/share';
import * as G from '../../src/game/state';
import { LADDER_START } from '../../src/game/ladderRules';
import { addDays } from '../../src/game/time';

const A = ['a', 'b', 'c', 'd', 'e', 'f'];

test('rung marks: locked is right, one-step miss is near, else wrong', () => {
  // 4 exact, f placed on e's step (one off), e never placed
  const attempts = [[A[0], A[1], A[2], A[3], A[5], null]];
  expect(scoreLadder(A, attempts).lockedOn).toEqual([1, 1, 1, 1, null, null]);
  expect(ladderRungMarks(A, attempts)).toEqual(['right', 'right', 'right', 'right', 'near', 'near']);
  // nothing placed on the last two: wrong
  expect(ladderRungMarks(A, [[A[0], A[1], A[2], A[3], null, null]])).toEqual(['right', 'right', 'right', 'right', 'wrong', 'wrong']);
  // far miss: f on the bottom step
  expect(ladderRungMarks(A, [[A[5], A[1], A[2], A[3], A[4], null]])).toEqual(['wrong', 'right', 'right', 'right', 'right', 'wrong']);
});

test('share text: title has N and score, squares, time, streak, rank, tag, link; no spoilers', () => {
  const txt = ladderShareCard({
    number: 23,
    marks: ['right', 'right', 'right', 'right', 'right', 'wrong'],
    timeMs: 42_000,
    streak: 4,
    rank: 3,
    tag: 'Milly',
    link: SITE_URL,
  });
  expect(txt).toBe(`PriceLife Ladder #23 🪜 5/6\n🟩🟩🟩🟩🟩🟥\n⏱ 0:42 · 🔥4\n#3 today · #Milly\n${SITE_URL}`);
  expect(txt).not.toMatch(/\$\d|item|Starbucks|Avg retail/i);
  expect(txt).toContain('https://pricelife.app');
});

test('perfect 6/6 adds a trophy; unranked omits the rank line; tag-only still shows', () => {
  expect(ladderShareCard({ number: 1, marks: Array(6).fill('right'), tag: 'Billy' })).toBe(
    `PriceLife Ladder #1 🪜 6/6 🏆\n🟩🟩🟩🟩🟩🟩\n#Billy\n${SITE_URL}`,
  );
  expect(ladderShareCard({ number: 2, marks: ['wrong', 'wrong', 'wrong', 'wrong', 'wrong', 'wrong'] })).toBe(
    `PriceLife Ladder #2 🪜 0/6\n🟥🟥🟥🟥🟥🟥\n${SITE_URL}`,
  );
});

test('formatLadderTime and percentile use real counts only', () => {
  expect(formatLadderTime(0)).toBe('0:00');
  expect(formatLadderTime(42_000)).toBe('0:42');
  expect(formatLadderTime(90_000)).toBe('1:30');
  expect(LADDER_PERCENTILE_MIN).toBe(20);
  expect(ladderTodayPercentile(3, 24)).toBe(87);
  expect(ladderTodayPercentile(1, 20)).toBe(95);
  expect(ladderTodayPercentile(3, 19)).toBeNull(); // fewer than 20 real runs today
  expect(ladderTodayPercentile(null, 40)).toBeNull();
  expect(ladderTodayPercentile(20, 20)).toBeNull(); // 0% hidden
  expect(ladderPercentileLine(87)).toBe('Better than 87% of players today');
});

test('ladder streak counts consecutive completed ladder days only', () => {
  const t0 = Date.UTC(2026, 10, 25, 17); // noon NY 2026-11-25
  const rec = (attempts: (string | null)[][]) => ({ points: 500, wealth: 0, completedAt: t0, ladder: { attempts } });
  const base = G.newSave(t0);
  // no history
  expect(G.ladderStreak(base, t0)).toBe(0);
  const d = (n: number) => addDays(LADDER_START, n); // 0 = 2026-11-22
  const s = {
    ...base,
    daily: {
      ...base.daily,
      history: {
        [d(0)]: rec([[]]),
        [d(1)]: rec([[]]),
        [d(2)]: rec([[]]), // 11-24
        // today 11-25 not yet
      },
      lastDate: d(2),
      streak: 3,
    },
  } as G.SaveState;
  expect(G.ladderStreak(s, t0)).toBe(3); // yesterday and the two days before
  const todayDone = {
    ...s,
    daily: { ...s.daily, history: { ...s.daily.history, [d(3)]: rec([[]]) }, lastDate: d(3), streak: 4 },
  } as G.SaveState;
  expect(G.ladderStreak(todayDone, t0)).toBe(4);
  // a gap breaks it
  const gap = {
    ...base,
    daily: { ...base.daily, history: { [d(0)]: rec([[]]), [d(3)]: rec([[]]) }, lastDate: d(3), streak: 1 },
  } as G.SaveState;
  expect(G.ladderStreak(gap, t0)).toBe(1);
});
