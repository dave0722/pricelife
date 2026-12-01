import { previewPowerFromSearch, previewRideFromSearch, seedPreviewRide } from '../../src/config/previewRide';
import { newSave } from '../../src/game/state';
import { activeRide, zoneFor, RIDE } from '../../src/road/road';
import { playerStatus } from '../../src/game/progress';

test('preview ?ride= is ignored unless IS_PREVIEW', () => {
  expect(previewRideFromSearch('?ride=rocket', false)).toBe(null);
  expect(previewRideFromSearch('?ride=jet', false)).toBe(null);
  expect(previewRideFromSearch('?ride=heli', false)).toBe(null);
  expect(previewRideFromSearch('?ride=rocket', true)).toBe('rocket');
  expect(previewRideFromSearch('?ride=jet', true)).toBe('jet');
  expect(previewRideFromSearch('?ride=heli', true)).toBe('heli');
});

test('preview ?ride= aliases and rejects unknown ids', () => {
  expect(previewRideFromSearch('?ride=plane', true)).toBe('jet');
  expect(previewRideFromSearch('?ride=private-jet', true)).toBe('jet');
  expect(previewRideFromSearch('?ride=helicopter', true)).toBe('heli');
  expect(previewRideFromSearch('?ride=ROCKET', true)).toBe('rocket');
  expect(previewRideFromSearch('?ride=spaceplane', true)).toBe('spaceplane');
  expect(previewRideFromSearch('?ride=', true)).toBe(null);
  expect(previewRideFromSearch('?ride=nope', true)).toBe(null);
  expect(previewRideFromSearch('', true)).toBe(null);
});

test('seeded preview ride is equipped and sits in its zone', () => {
  const now = Date.now();
  for (const id of ['rocket', 'jet', 'heli'] as const) {
    const s = seedPreviewRide(newSave(now), id, now);
    expect(s.profile.onboarded).toBe(true);
    expect(s.fortune).toBe(RIDE[id].threshold);
    expect(s.road?.ride).toBe(id);
    expect(s.road?.maxRide).toBe(id);
    expect(activeRide(s.road!, s.fortune, playerStatus(s).mode)).toBe(id);
    expect(zoneFor(s.fortune).tier).toBe(RIDE[id].tier);
  }
});

test('preview ?power= is ignored unless IS_PREVIEW and is clamped 0..5', () => {
  expect(previewPowerFromSearch('?power=5', false)).toBe(0);
  expect(previewPowerFromSearch('?power=5', true)).toBe(5);
  expect(previewPowerFromSearch('?power=0', true)).toBe(0);
  expect(previewPowerFromSearch('?power=9', true)).toBe(5);
  expect(previewPowerFromSearch('?power=-2', true)).toBe(0);
  expect(previewPowerFromSearch('', true)).toBe(0);
});
