import { animRate, ANIM_MAX, cruiseMps, mphAt, MAX_LEVEL, RIDES } from '../../src/road/road';
import { ROAD_QUESTION_MS, questionMsFor } from '../../src/game/scoring';

describe('every Power level animates faster (David, Nov 25 10:23 PM)', () => {
  test('animRate: 1 at L0, strictly faster every level, clamped under ANIM_MAX, tied to the effective mph', () => {
    for (const r of RIDES) {
      expect(animRate(r.id, 0)).toBe(1);
      for (let l = 1; l <= MAX_LEVEL; l++) {
        expect(animRate(r.id, l)).toBeGreaterThan(animRate(r.id, l - 1) + 0.03); // visible step every level
        expect(cruiseMps(r.id, l)).toBeGreaterThan(cruiseMps(r.id, l - 1)); // ground / scenery / rush pace rises too
      }
      expect(animRate(r.id, MAX_LEVEL)).toBeLessThan(ANIM_MAX);
      expect(animRate(r.id, 99)).toBe(animRate(r.id, MAX_LEVEL));
      // never slower than the mph gain it stands for (until the clamp)
      expect(animRate(r.id, MAX_LEVEL)).toBeGreaterThanOrEqual(Math.min(1.3, mphAt(r.id, MAX_LEVEL) / mphAt(r.id, 0)) - 1e-9);
    }
  });
});

test('Price Ride clock: 15 s base, Time Boost +1 s per level (David, Nov 25 10:24 PM)', () => {
  expect(ROAD_QUESTION_MS).toBe(15_000);
  expect(questionMsFor({ road: true, roadPerks: { timeMs: 1000 } } as any)).toBe(16_000);
  expect(questionMsFor({ road: true, roadPerks: { timeMs: 5000 } } as any)).toBe(20_000);
});
