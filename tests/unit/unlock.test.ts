import { autoRide, activeRide, ridesUnlocked, newRoadSave, RIDE, RARITY, ROAD_PAY_MULT, upgradeCost } from '../../src/road/road';
test('a ride stays unlocked for good once reached, even after wealth drops below its threshold', () => {
  const rich = autoRide(newRoadSave(), RIDE.bike.threshold + 10).road;
  const reached = autoRide(rich, RIDE.moped.threshold + 10).road;
  expect(reached.maxRide).toBe('moped');
  expect(ridesUnlocked(1000, undefined, reached.maxRide).map((r) => r.id)).toContain('moped');
  const after = autoRide(reached, 1000).road; // wealth dropped
  expect(after.maxRide).toBe('moped');
  expect(activeRide(after, 1000, 'walk')).toBe('moped');
  expect(autoRide(after, 1000).newRide).toBeNull();
});
test("tier 'common' reads 'CLOSE'", () => { expect(RARITY.find((r) => r.id === 'common')!.label).toBe('CLOSE'); });
test('road pay multiplier is 1 since the daily cap was removed; upgrade prices are 1-5% of current wealth', () => {
  expect(ROAD_PAY_MULT).toBe(1);
  expect(upgradeCost('walk', 'engine', 0, 1_000_000)).toBe(10_000);
  expect(upgradeCost('walk', 'engine', 4, 1_000_000)).toBe(50_000);
  expect(upgradeCost('walk', 'engine', 0, 15_000_000)).toBe(150_000);
});
