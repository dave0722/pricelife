import { canSwipeBack, NO_BACK_SCREENS } from '../../src/store/backPolicy';

test('swipe back is allowed on timed questions, results, ladder and 1v1, but not on Home or upgrade', () => {
  expect(canSwipeBack('title')).toBe(false);
  expect(canSwipeBack('map')).toBe(false);
  expect(canSwipeBack('upgrade')).toBe(false);
  expect(canSwipeBack('challenge')).toBe(false);
  expect(NO_BACK_SCREENS).toEqual(['upgrade', 'challenge']);
  expect(canSwipeBack('round')).toBe(true);
  expect(canSwipeBack('ladder')).toBe(true);
  expect(canSwipeBack('result')).toBe(true);
  expect(canSwipeBack('hol')).toBe(true);
  expect(canSwipeBack('sdPlay')).toBe(true);
  expect(canSwipeBack('settings')).toBe(true);
  expect(canSwipeBack('summary')).toBe(true);
});
