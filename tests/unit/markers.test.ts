import { markerLayout } from '../../src/road/markerLayout';
import { markerMi } from '../../src/road/road';

test('mile markers: evenly spaced ahead, labels climb to the earned distance, the last one is the goal', () => {
  const s = markerLayout(1000, 300, 12, 15, (m) => m.toFixed(1));
  expect(s.map((x) => x.at)).toEqual([1100, 1200, 1300]);
  expect(s.map((x) => x.label)).toEqual(['13.0', '14.0', '15.0']);
  expect(s.map((x) => !!x.goal)).toEqual([false, false, true]);
});
test('marker numbers read like road signs', () => {
  expect(markerMi(1)).toBe('0.62');
  expect(markerMi(50)).toBe('31.1');
  expect(markerMi(5000)).toBe('3,107');
});

import { priceHint, nudgeGuess, rarityFor } from '../../src/road/road';
test('price hint always contains the real price, whole dollars, not centred', () => {
  for (const [p, id] of [[3, 'a'], [47, 'b'], [349, 'v3-x'], [1299, 'q'], [2_500_000, 'lux']] as [number, string][]) {
    const [lo, hi] = priceHint(p, id);
    expect(lo).toBeLessThanOrEqual(p); expect(hi).toBeGreaterThanOrEqual(p);
    expect(Number.isInteger(lo) && Number.isInteger(hi)).toBe(true); expect(lo).toBeGreaterThanOrEqual(1);
  }
});
test('nudge buttons step ~5% in whole dollars, never below $1', () => {
  expect(nudgeGuess(100, 1)).toBe(105); expect(nudgeGuess(100, -1)).toBe(95);
  expect(nudgeGuess(1, -1)).toBe(1); expect(nudgeGuess(1000, 1)).toBe(1050);
  expect(Number.isInteger(nudgeGuess(37, 1))).toBe(true);
});
test('widened rarity bands (2 / 7 / 15 / 30 / 50), miss still past 50%', () => {
  expect([2, 2.1, 7, 15, 30, 50, 50.1].map((p) => rarityFor(p).id)).toEqual(['legendary', 'epic', 'epic', 'rare', 'uncommon', 'common', 'miss']);
});
test('no distance in the share text (David 9:04 PM)', () => {
  const { roadShareText } = require('../../src/game/share');
  const t = roadShareText({ answered: 10, total: 10, lives: 2, maxLives: 3, earned: '$1,200', tiers: [], best: null, link: 'x' });
  expect(t).not.toMatch(/\bmi\b|km/); expect(t).toContain('+$1,200');
});
