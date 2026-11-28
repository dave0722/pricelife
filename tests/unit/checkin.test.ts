import { createHash } from 'crypto';
import { PRIVACY_STATS_NOTE } from '../../src/legal/texts';
import * as fs from 'fs';
import * as path from 'path';

const SECRET = 'a'.repeat(48);

jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => SECRET),
  setItem: jest.fn(async () => {}),
}));

import { sha256hex, detectPlatform, checkin, resetCheckinDebounce, deviceHash } from '../../src/analytics/checkin';
import { Platform } from 'react-native';

const expectedHash = createHash('sha256').update(SECRET, 'utf8').digest('hex');

beforeEach(() => {
  resetCheckinDebounce();
  (Platform as any).OS = 'web';
  delete (globalThis as any).matchMedia;
  delete (globalThis as any).navigator;
  (globalThis as any).fetch = jest.fn(async () => ({ ok: true }));
});

test('sha256hex matches node crypto and deviceHash uses the showdown secret', async () => {
  expect(await sha256hex(SECRET)).toBe(expectedHash);
  expect(await deviceHash()).toBe(expectedHash);
  expect(expectedHash).toMatch(/^[0-9a-f]{64}$/);
});

test('detectPlatform: browser, pwa (standalone / iOS standalone), ios, android', () => {
  expect(detectPlatform()).toBe('browser');
  (globalThis as any).matchMedia = (q: string) => ({ matches: q.includes('standalone') });
  expect(detectPlatform()).toBe('pwa');
  delete (globalThis as any).matchMedia;
  (globalThis as any).navigator = { standalone: true };
  expect(detectPlatform()).toBe('pwa');
  (Platform as any).OS = 'ios';
  expect(detectPlatform()).toBe('ios');
  (Platform as any).OS = 'android';
  expect(detectPlatform()).toBe('android');
});

test('checkin posts pl_checkin with hash, event, and platform; open is debounced', async () => {
  await checkin('open');
  await checkin('open'); // debounced
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  const [url, init] = (globalThis.fetch as jest.Mock).mock.calls[0];
  expect(url).toMatch(/\/rest\/v1\/rpc\/pl_checkin$/);
  expect(init.method).toBe('POST');
  expect(init.headers.apikey).toBeTruthy();
  expect(JSON.parse(init.body)).toEqual({ p_device_hash: expectedHash, p_event: 'open', p_platform: 'browser' });
  await checkin('daily_run');
  await checkin('practice');
  await checkin('showdown');
  await checkin('share');
  expect(globalThis.fetch).toHaveBeenCalledTimes(5);
  const events = (globalThis.fetch as jest.Mock).mock.calls.slice(1).map((c: any[]) => JSON.parse(c[1].body).p_event);
  expect(events).toEqual(['daily_run', 'practice', 'showdown', 'share']);
});

test('checkin fails silently when fetch throws (offline)', async () => {
  (globalThis as any).fetch = jest.fn(async () => { throw new Error('network'); });
  await expect(checkin('open')).resolves.toBeUndefined();
  (globalThis as any).fetch = jest.fn(async () => { throw new TypeError('Failed to fetch'); });
  await expect(checkin('daily_run')).resolves.toBeUndefined();
});

test('Settings shows the anonymous play-stats note', () => {
  expect(PRIVACY_STATS_NOTE).toBe('Anonymous play stats help improve PriceLife');
  const src = fs.readFileSync(path.join(__dirname, '../../src/screens/SettingsScreen.tsx'), 'utf8');
  expect(src).toContain('PRIVACY_STATS_NOTE');
  expect(src).toContain('privacy-stats-note');
});
