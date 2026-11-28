// 5 RIGHT = 2x CASH (David, Nov 22 2026 8:54 PM): every 5 right in one game adds +1x of that game's cash, once at the end.
// Additive and capped at 3x (5 = 2x, 10 = 3x); the server pays the same (20261123000000_faster_wealth.sql).
import * as G from '../../src/game/state';
import { rightBonusMult } from '../../src/game/payouts';
import { creditShowdownPayout } from '../../src/showdown/payout';
import { capDayGain } from '../../src/game/tiers';

const T = Date.UTC(2026, 10, 22, 17);
test('the multiplier: 0-4 right = 1x, 5 = 2x, 10 = 3x, never more', () => {
  expect([0, 4, 5, 9, 10, 14, 15, 50, -3].map(rightBonusMult)).toEqual([1, 1, 2, 2, 3, 3, 3, 3, 1]);
});
test('applyRightBonus pays the game cash x (mult - 1) once, through the day and ride caps', () => {
  const s = { ...G.newSave(T), fortune: 50_000 };
  expect(G.applyRightBonus(s, 10_000, 4).bonus.earned).toBe(0);
  const two = G.applyRightBonus(s, 10_000, 7); expect(two.bonus).toEqual({ rights: 7, mult: 2, earned: 10_000 }); expect(two.state.fortune).toBe(60_000);
  const three = G.applyRightBonus(s, 10_000, 10); expect(three.bonus).toEqual({ rights: 10, mult: 3, earned: 20_000 });
  const capped = G.applyRightBonus(s, 900_000, 10, T); expect(capped.state.fortune).toBe(capDayGain(50_000, 1_800_000, 50_000));
});
test('a 1v1 pays the bonus on the server count of right answers, once per match', () => {
  const s = { ...G.newSave(T), fortune: 0 };
  const a = creditShowdownPayout(s, { matchId: 'm1', status: 'done', points: 700, correct: 7 }, T);
  const b = creditShowdownPayout(s, { matchId: 'm2', status: 'done', points: 700, correct: 3 }, T);
  expect(a.earned).toBe(b.earned * 2); expect(a.record?.rightBonus?.mult).toBe(2); expect(b.record?.rightBonus).toBeUndefined();
  expect(creditShowdownPayout(a.state, { matchId: 'm1', status: 'done', points: 700, correct: 7 }, T).earned).toBe(0);
});
