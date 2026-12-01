import { TRAVEL_ORDER } from '../../src/game/tiers';
import { levelRide } from '../../src/road/road';
import { JOURNEY_THUMB, JOURNEY_ASPECT } from '../../src/ui/neon/journeyThumbs';

test('Journey thumbnails follow each level’s current main ride', () => {
  expect(Object.keys(JOURNEY_THUMB)).toEqual(TRAVEL_ORDER);
  expect(Object.keys(JOURNEY_ASPECT)).toEqual(TRAVEL_ORDER);
  // sports / jet / rocket ids still label Electric GT, fighter and spaceplane
  expect(levelRide('sports')).toBe('egt');
  expect(levelRide('jet')).toBe('fighter');
  expect(levelRide('rocket')).toBe('spaceplane');
  expect(levelRide('heli')).toBe('heli');
  expect(JOURNEY_ASPECT.sports).toBeCloseTo(418 / 180);
  expect(JOURNEY_ASPECT.jet).toBeCloseTo(530 / 180);
  expect(JOURNEY_ASPECT.rocket).toBeCloseTo(384 / 180);
  expect(JOURNEY_ASPECT.heli).toBeCloseTo(332 / 180);
  TRAVEL_ORDER.forEach((m) => {
    expect(JOURNEY_THUMB[m]).toBe('asset-stub');
    expect(JOURNEY_ASPECT[m]).toBeGreaterThan(0);
  });
});
