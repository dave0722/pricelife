import * as G from '../../src/game/state';
import { creditHol } from '../../src/leaderboard/wealthMath';
import { applyHolGuess, holCashFor, holPaidPoints, HOL_CASH_SCALE, HOL_MIN_PER_RIGHT, rightBonusMult } from '../../src/game/payouts';
import { capDayGain, rateFor, FORTUNE_PER_POINT, BASE_RATE, PACE_SCALE } from '../../src/game/tiers';

const T = Date.UTC(2026, 10, 23, 17);

function oldCash(paidPts: number, fortune: number) {
  return Math.round(paidPts * FORTUNE_PER_POINT * rateFor(fortune));
}

/** Play n straight rights from `start`, including the 5-right cash bonus, through the real game code. */
function playRights(start: number, n: number) {
  let s = { ...G.newSave(T), fortune: start, wealthDay: { date: '2026-11-23', start } };
  let earned = 0;
  for (let i = 1; i <= n; i++) {
    const r = G.creditHolRight(s, i, T);
    earned += r.earned;
    s = r.state;
  }
  const rb = G.applyRightBonus(s, earned, n, T);
  return earned + rb.bonus.earned;
}

function oldRights(start: number, n: number) {
  let w = start, earned = 0;
  const dayStart = start;
  for (let i = 1; i <= n; i++) {
    const pts = holPaidPoints(i);
    const nw = capDayGain(w, oldCash(pts, w), dayStart);
    earned += nw - w;
    w = nw;
  }
  const m = rightBonusMult(n);
  if (m > 1 && earned > 0) {
    const nw = capDayGain(w, Math.round(earned * (m - 1)), dayStart);
    earned += nw - w;
  }
  return earned;
}

describe('Higher or Lower solo payout (David, Nov 23 8:37 PM)', () => {
  test('scale is exact: streak-1 at $0 is $6,000 x PACE_SCALE ($1,800) and two rights are $13,200 x PACE_SCALE ($3,960)', () => {
    expect(HOL_CASH_SCALE).toBeCloseTo(400 / 7);
    expect(holCashFor(holPaidPoints(1), 0)).toBe(HOL_MIN_PER_RIGHT);
    expect(playRights(0, 1)).toBe(Math.round(6_000 * PACE_SCALE));
    expect(playRights(0, 2)).toBe(Math.round(13_200 * PACE_SCALE));
    expect(playRights(0, 2)).toBeGreaterThanOrEqual(12_000 * PACE_SCALE);
  });

  test('two rights pay at least $12K x PACE_SCALE at $0, $100K, $10M and $1B', () => {
    for (const f of [0, 100_000, 10_000_000, 1_000_000_000]) {
      expect(playRights(f, 2)).toBeGreaterThanOrEqual(12_000 * PACE_SCALE);
    }
  });

  test('no day cap: a streak-1 right near the old $250K cap still pays its full amount (at least the $6K floor)', () => {
    const start = 0;
    const before = 249_000;
    const next = applyHolGuess(before, holPaidPoints(1), start);
    expect(next - before).toBeGreaterThanOrEqual(HOL_MIN_PER_RIGHT);
    expect(next - before).toBeGreaterThanOrEqual(6_000);
  });

  test('no day cap: a guess at the old cap still pays', () => {
    expect(applyHolGuess(250_000, holPaidPoints(1), 0)).toBeGreaterThan(250_000);
  });

  test('the 1,200-point bonus pot is unchanged: after it is empty, later guesses pay $0', () => {
    let s = G.newSave(T);
    for (let i = 0; i < 400; i++) s = G.creditHolRight(s, 1, T).state;
    expect(G.creditHolRight(s, 1, T).earned).toBe(0);
  });

  test('wealthMath matches state.ts for a 2-right and a 5-right game from $0', () => {
    expect(creditHol({ wealth: 0, pot: null, earned: 0 }, [true, true], T).wealth).toBe(playRights(0, 2));
    expect(creditHol({ wealth: 0, pot: null, earned: 0 }, [true, true, true, true, true], T).wealth).toBe(playRights(0, 5));
  });

  test('old vs new at 1/2/3/5/10 correct (includes the 5-right cash bonus and the day cap)', () => {
    const rows: { fortune: number; n: number; old: number; now: number }[] = [];
    for (const fortune of [0, 100_000, 10_000_000, 1_000_000_000]) {
      for (const n of [1, 2, 3, 5, 10]) {
        const old = oldRights(fortune, n);
        const now = playRights(fortune, n);
        rows.push({ fortune, n, old, now });
        if (n === 2) expect(now).toBeGreaterThanOrEqual(12_000);
        expect(now).toBeGreaterThanOrEqual(old);
      }
    }
    // eslint-disable-next-line no-console
    console.log(rows.map((r) => `$${r.fortune}  ${r.n} right: ${r.old} → ${r.now}`).join('\n'));
    expect(rows.find((r) => r.fortune === 100_000 && r.n === 2)?.old).toBe(771);
  });
});
