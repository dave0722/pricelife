import { stabilizeViewport, VIEWPORT_TOOLBAR_SLACK } from '../../src/ui/viewportMath';

const phone = { width: 390, height: 844 };

test('toolbar hide/show does not change the stable size', () => {
  expect(stabilizeViewport(phone, { width: 390, height: 760 })).toEqual(phone);
  expect(stabilizeViewport(phone, { width: 390, height: 900 })).toEqual(phone);
  expect(stabilizeViewport(phone, { width: 390, height: 844 - VIEWPORT_TOOLBAR_SLACK })).toEqual(phone);
});

test('rotation and large height changes do update', () => {
  expect(stabilizeViewport(phone, { width: 844, height: 390 })).toEqual({ width: 844, height: 390 });
  expect(stabilizeViewport(phone, { width: 390, height: 844 - VIEWPORT_TOOLBAR_SLACK - 1 })).toEqual({ width: 390, height: 844 - VIEWPORT_TOOLBAR_SLACK - 1 });
  expect(stabilizeViewport(phone, { width: 390, height: 500 })).toEqual({ width: 390, height: 500 });
});

test('identical size is a no-op', () => {
  expect(stabilizeViewport(phone, { width: 390, height: 844 })).toBe(phone);
});
