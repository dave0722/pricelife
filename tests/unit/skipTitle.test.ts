import { shouldInstantStartRoad } from '../../src/game/firstVisit';

test('a brand-new device on the plain site URL starts Road to Riches immediately', () => {
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '', pathname: '/' })).toBe(true);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?', pathname: '/' })).toBe(true);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, pathname: '/' })).toBe(true);
});

test('a returning player with a save or a device identity still sees the Title', () => {
  expect(shouldInstantStartRoad({ hasSave: true, hasIdentity: false, search: '', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: true, search: '', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: true, hasIdentity: true, search: '', pathname: '/' })).toBe(false);
});

test('challenge links and any URL with parameters still open on the Title', () => {
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?d=2026-12-01&s=900', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?r=abc', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?play=ladder', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?utm_source=x', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?fbclid=1', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '', pathname: '/challenge' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '', pathname: '/challenge.html' })).toBe(false);
});
