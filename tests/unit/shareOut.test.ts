jest.mock('react-native', () => ({ Platform: { OS: 'web' }, Share: { share: jest.fn() } }));

import { Platform, Share } from 'react-native';
import { shareOrCopy, canUseWebShare } from '../../src/game/shareOut';

beforeEach(() => {
  (Platform as any).OS = 'web';
  delete (globalThis as any).__pricelifeNoWebShare;
  delete (globalThis as any).navigator;
});

test('uses navigator.share when available', async () => {
  const share = jest.fn(async () => {});
  (globalThis as any).navigator = { share };
  expect(canUseWebShare()).toBe(true);
  await expect(shareOrCopy('hello', { title: 'PriceLife' })).resolves.toBe('shared');
  expect(share).toHaveBeenCalled();
  expect(share.mock.calls[0][0].text).toBe('hello');
});

test('copies to the clipboard and reports copied when Web Share is off', async () => {
  const writeText = jest.fn(async () => {});
  (globalThis as any).__pricelifeNoWebShare = true;
  (globalThis as any).navigator = { share: jest.fn(), clipboard: { writeText } };
  expect(canUseWebShare()).toBe(false);
  await expect(shareOrCopy('card text')).resolves.toBe('copied');
  expect(writeText).toHaveBeenCalledWith('card text');
});

test('user cancelling the share sheet is cancelled, not copied', async () => {
  const err = new Error('Share canceled');
  err.name = 'AbortError';
  (globalThis as any).navigator = { share: jest.fn(async () => { throw err; }), clipboard: { writeText: jest.fn() } };
  await expect(shareOrCopy('x')).resolves.toBe('cancelled');
  expect((globalThis as any).navigator.clipboard.writeText).not.toHaveBeenCalled();
});

test('native uses Share.share', async () => {
  (Platform as any).OS = 'ios';
  (Share.share as jest.Mock).mockResolvedValueOnce({});
  await expect(shareOrCopy('native text', { title: 'PriceLife' })).resolves.toBe('shared');
  expect(Share.share).toHaveBeenCalledWith({ message: 'native text', title: 'PriceLife' });
});
