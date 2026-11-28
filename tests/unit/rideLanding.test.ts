jest.mock('react-native', () => ({ Platform: { OS: 'web' }, AppState: { addEventListener: () => {} } }), { virtual: false });
test('ride landing: first visits only (?play=ride, ad click ids, utm); returning players keep the Title', () => {
  const { isRideLanding } = require('../../src/store/game');
  expect(isRideLanding('?play=ride', true)).toBe(true);
  expect(isRideLanding('?play=road', true)).toBe(true);
  expect(isRideLanding('?play=ride', false)).toBe(false);
  expect(isRideLanding('?utm_source=facebook', false)).toBe(false);
  expect(isRideLanding('?fbclid=abc', true)).toBe(true);
  expect(isRideLanding('?utm_source=facebook&utm_campaign=x', true)).toBe(true);
  expect(isRideLanding('?fbclid=abc', false)).toBe(false); // returning players keep the normal Title
  expect(isRideLanding('', true)).toBe(false);
  expect(isRideLanding('?play=ladder&fbclid=1', true)).toBe(false);
});
