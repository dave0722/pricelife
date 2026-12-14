import { shouldInstantStartRoad, shouldOpenHome } from '../../src/game/firstVisit';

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

test('?home and ?home=1 skip the Title and open Home for new and returning devices', () => {
  expect(shouldOpenHome({ search: '?home', pathname: '/' })).toBe(true);
  expect(shouldOpenHome({ search: '?home=1', pathname: '/' })).toBe(true);
  expect(shouldOpenHome({ search: 'home', pathname: '/' })).toBe(true);
  expect(shouldOpenHome({ search: '?home=', pathname: '/' })).toBe(true);
  expect(shouldOpenHome({ search: '?home=true', pathname: '/' })).toBe(true);
  // new vs returning does not matter: the gate does not look at the save
  expect(shouldOpenHome({ search: '?home', pathname: '/' })).toBe(true);
});

test('shouldOpenHome is only the home flag, not other params or challenge paths', () => {
  expect(shouldOpenHome({ search: '', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?play=ladder', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?utm_source=x', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?fbclid=1', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?home=0', pathname: '/' })).toBe(false);
  expect(shouldOpenHome({ search: '?home', pathname: '/challenge' })).toBe(false);
  expect(shouldOpenHome({ search: '?home=1', pathname: '/challenge.html' })).toBe(false);
});

test('?home does not instant-start Road to Riches (new devices still go Home, not a question)', () => {
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?home', pathname: '/' })).toBe(false);
  expect(shouldInstantStartRoad({ hasSave: false, hasIdentity: false, search: '?home=1', pathname: '/' })).toBe(false);
});
