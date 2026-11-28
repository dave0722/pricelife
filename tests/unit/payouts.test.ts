// Wealth from every mode (David, Nov 21 2026 10:37 PM): practice + Higher or Lower pay, with an anti-farm daily pot.
import * as G from '../../src/game/state';
import { practiceFactor, holPointsForRight, hol1v1Points, takeBonus, bonusRoom, BONUS_PLAY_CAP_POINTS, PRACTICE_PAYOUT, PRACTICE_LATE_PAYOUT } from '../../src/game/payouts';
import { creditShowdownPayout, SHOWDOWN_PAID_PER_DAY } from '../../src/showdown/payout';

const T = Date.UTC(2026, 10, 22, 17); // NY noon
test('practice never pays $0: 0.5x for the first 3 runs of the day, 0.15x after', () => {
  expect([0, 1, 2, 3, 9].map(practiceFactor)).toEqual([PRACTICE_PAYOUT, PRACTICE_PAYOUT, PRACTICE_PAYOUT, PRACTICE_LATE_PAYOUT, PRACTICE_LATE_PAYOUT]);
});
test('High/Low points per right answer grow with the streak, 10..30', () => {
  expect([1, 2, 5, 11, 50].map(holPointsForRight)).toEqual([10, 12, 18, 30, 30]);
  expect(hol1v1Points(8)).toBe(60); expect(hol1v1Points(-3)).toBe(0); expect(hol1v1Points(NaN as any)).toBe(0);
});
test('bonus pot: capped per NY day, refills the next day', () => {
  let p = takeBonus(null, 1000, T); expect(p.pts).toBe(1000);
  p = takeBonus(p.pot, 1000, T); expect(p.pts).toBe(BONUS_PLAY_CAP_POINTS - 1000);
  expect(bonusRoom(p.pot, T)).toBe(0);
  expect(takeBonus(p.pot, 50, T).pts).toBe(0);
  expect(takeBonus(p.pot, 50, T + 86_400_000).pts).toBe(50);
});
test('solo High/Low credits wealth per right guess until the pot is empty', () => {
  let s = G.newSave(T);
  const a = G.creditHolRight(s, 1, T); expect(a.earned).toBeGreaterThan(0); s = a.state;
  for (let i = 0; i < 400; i++) s = G.creditHolRight(s, 30, T).state;
  expect(bonusRoom(s.bonusPot, T)).toBe(0);
  expect(G.creditHolRight(s, 30, T).earned).toBe(0);
  expect(G.creditHolRight(s, 30, T + 86_400_000).earned).toBeGreaterThan(0);
});
test('1v1 High/Low pays from server-scored right answers, capped by the shared 5 paid 1v1s a day', () => {
  let s = G.newSave(T); let paid = 0;
  for (let i = 0; i < SHOWDOWN_PAID_PER_DAY + 2; i++) { const r = creditShowdownPayout(s, { matchId: `m${i}`, status: 'done', points: hol1v1Points(6) }, T); s = r.state; if (r.earned > 0) paid++; }
  expect(paid).toBe(SHOWDOWN_PAID_PER_DAY);
});
