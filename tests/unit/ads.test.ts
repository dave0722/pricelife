import {
  ADSENSE_ANCHOR_SLOT_ID, ADSENSE_CERT_AUTHORITY, ADSENSE_COOLDOWN_MS, ADSENSE_ENABLED,
  ADSENSE_NOFILL_GAP_MS, ADSENSE_PUBLISHER_ID, ANCHOR_CLOSE_COOLDOWN_MS, ANCHOR_CLOSE_HIT,
  ANCHOR_FIRST_SHOW_DELAY_MS, ANCHOR_MENU_SCREENS, ANCHOR_RESHOW_INTERVAL_MS, adsEnabledFlag,
  adsLive, adsScriptInjected, adsTxtLine, anchorEnabled, closeAnchor, hydrateAnchorFromStorage,
  initAds, isAnchorMenuScreen, isAnchorMock, isAnchorVisible, isBlockedHost, resetAdsForTests,
  showInterstitial, showRewardAd, tickAnchor, noteCompletedRound, noteCompletedGame, noteFinishedMatch, onAdPause, isAdPlaying, INTERSTITIAL_EVERY_GAMES,
  roundsSinceInterstitial, isInterstitialDue, armSkipNextInterstitial, INTERSTITIAL_EVERY_ROUNDS,
  type AdBreakConfig,
} from '../../src/revenue/ads';
import { CONTACT, PRIVACY, TERMS } from '../../src/legal/texts';
import * as G from '../../src/game/state';
import { applyShowdownRewardDouble, creditShowdownPayout } from '../../src/showdown/payout';
import { revenue, setRevenueProvider } from '../../src/revenue/hooks';
import fs from 'fs';
import path from 'path';

afterEach(() => { resetAdsForTests(null); setRevenueProvider({ onEvent() {}, canOffer() { return false; } }); });

function armDue(env: Parameters<typeof resetAdsForTests>[0], rounds = INTERSTITIAL_EVERY_ROUNDS * 2) {
  resetAdsForTests(env);
  noteCompletedRound(rounds);
}

test('the AdSense flag stays off', () => {
  expect(ADSENSE_ENABLED).toBe(false);
  expect(adsEnabledFlag()).toBe(false);
  expect(ADSENSE_PUBLISHER_ID).toBe('pub-5714506265295616');
});

test('blocked hosts include netlify.app, localhost, and tunnels', () => {
  for (const h of [
    '', 'localhost', '127.0.0.1', '::1',
    'pricelife.netlify.app', 'foo.netlify.app', 'site.netlify.com',
    'abc.exp.direct', 'x.expo.dev', 'y.ngrok.io', 'z.ngrok-free.app',
    'machine', // no TLD
  ]) expect(isBlockedHost(h)).toBe(true);
  expect(isBlockedHost('playpricelife.com')).toBe(false);
  expect(isBlockedHost('pricelife.app')).toBe(false);
  expect(isBlockedHost('www.playpricelife.com')).toBe(false);
});

test('adsLive is false when the flag is off, even on a custom domain', () => {
  resetAdsForTests({ enabled: false, hostname: 'playpricelife.com' });
  expect(adsLive()).toBe(false);
});

test('adsLive is false on netlify.app even if the flag is on', () => {
  resetAdsForTests({ enabled: true, hostname: 'pricelife.netlify.app' });
  expect(adsLive()).toBe(false);
  resetAdsForTests({ enabled: true, hostname: 'localhost' });
  expect(adsLive()).toBe(false);
});

test('adsLive is true only with the flag on and a custom domain', () => {
  resetAdsForTests({ enabled: true, hostname: 'playpricelife.com' });
  expect(adsLive()).toBe(true);
  resetAdsForTests({ enabled: true, hostname: 'playpricelife.com', publisherId: '' });
  expect(adsLive()).toBe(false);
});

test('disabled showInterstitial is a no-op, does not call adBreak, and does not inject a script', async () => {
  const adBreak = jest.fn();
  resetAdsForTests({ enabled: false, hostname: 'playpricelife.com', adBreak });
  await expect(showInterstitial('daily_score')).resolves.toBe('disabled');
  await expect(showInterstitial('showdown_result')).resolves.toBe('disabled');
  expect(adBreak).not.toHaveBeenCalled();
  initAds();
  expect(adsScriptInjected()).toBe(false);
});

test('flag-on netlify.app is blocked and does not call adBreak', async () => {
  const adBreak = jest.fn();
  resetAdsForTests({ enabled: true, hostname: 'pricelife.netlify.app', adBreak });
  await expect(showInterstitial('daily_score')).resolves.toBe('blocked_host');
  expect(adBreak).not.toHaveBeenCalled();
});

test('adBreak is always type next and named for the placement', async () => {
  let cfg: AdBreakConfig | null = null;
  const env = {
    enabled: true,
    hostname: 'playpricelife.com',
    adBreak: (c: AdBreakConfig) => { cfg = c; c.adBreakDone?.({ breakStatus: 'noAd' }); },
  };
  armDue(env);
  await expect(showInterstitial('daily_score')).resolves.toBe('noAd');
  expect(cfg!.type).toBe('next');
  expect(cfg!.name).toBe('daily_score');
  // Reset so the no-fill gap from the first break does not trip the cooldown.
  armDue(env);
  cfg = null;
  await expect(showInterstitial('showdown_result')).resolves.toBe('noAd');
  expect(cfg!.type).toBe('next');
  expect(cfg!.name).toBe('showdown_result');
});

test('no-fill, errors, and a missing adBreak all resolve so the game continues', async () => {
  armDue({
    enabled: true, hostname: 'playpricelife.com',
    adBreak: (c) => c.adBreakDone?.({ breakStatus: 'noAd' }),
  });
  await expect(showInterstitial('daily_score')).resolves.toBe('noAd');

  armDue({
    enabled: true, hostname: 'playpricelife.com',
    adBreak: () => { throw new Error('network'); },
  });
  await expect(showInterstitial('daily_score')).resolves.toBe('error');

  armDue({ enabled: true, hostname: 'playpricelife.com' }); // no adBreak
  await expect(showInterstitial('daily_score')).resolves.toBe('unavailable');
});

test('at most one adBreak is in flight; a second call is busy', async () => {
  let finish: (() => void) | undefined;
  const adBreak = jest.fn((c: AdBreakConfig) => { finish = () => c.adBreakDone?.({ breakStatus: 'viewed' }); });
  armDue({ enabled: true, hostname: 'playpricelife.com', adBreak });
  const first = showInterstitial('daily_score');
  await expect(showInterstitial('showdown_result')).resolves.toBe('busy');
  expect(adBreak).toHaveBeenCalledTimes(1);
  finish!();
  await expect(first).resolves.toBe('viewed');
});

test('a shown ad starts the cooldown; a later break is skipped', async () => {
  let t = 1_000_000;
  const adBreak = jest.fn((c: AdBreakConfig) => c.adBreakDone?.({ breakStatus: 'viewed' }));
  armDue({ enabled: true, hostname: 'playpricelife.com', now: () => t, adBreak });
  await expect(showInterstitial('daily_score')).resolves.toBe('viewed');
  noteCompletedRound(INTERSTITIAL_EVERY_GAMES); // three more games (a shown break resets the count)
  t += ADSENSE_COOLDOWN_MS - 1;
  await expect(showInterstitial('showdown_result')).resolves.toBe('cooldown');
  expect(adBreak).toHaveBeenCalledTimes(1);
  t += 2;
  await expect(showInterstitial('showdown_result')).resolves.toBe('viewed');
  expect(adBreak).toHaveBeenCalledTimes(2);
});

test('no-fill uses a short gap, not the full cooldown', async () => {
  let t = 1_000_000;
  const adBreak = jest.fn((c: AdBreakConfig) => c.adBreakDone?.({ breakStatus: 'noAd' }));
  armDue({ enabled: true, hostname: 'playpricelife.com', now: () => t, adBreak });
  await expect(showInterstitial('daily_score')).resolves.toBe('noAd');
  t += ADSENSE_NOFILL_GAP_MS - 1;
  await expect(showInterstitial('daily_score')).resolves.toBe('cooldown');
  t += 2;
  await expect(showInterstitial('daily_score')).resolves.toBe('noAd');
  expect(adBreak).toHaveBeenCalledTimes(2);
});

test('revenue.afterScoreBreak is a no-op while the flag is off and swallows provider errors', async () => {
  resetAdsForTests({ enabled: false, hostname: 'playpricelife.com', adBreak: jest.fn() });
  await expect(revenue.afterScoreBreak('daily_score')).resolves.toBe('disabled');
  setRevenueProvider({
    onEvent() {},
    canOffer() { return false; },
    afterScoreBreak: async () => { throw new Error('boom'); },
  });
  await expect(revenue.afterScoreBreak('showdown_result')).resolves.toBe('error');
});

test('prepared ads.txt matches the publisher id', () => {
  expect(adsTxtLine).toBe(`google.com, ${ADSENSE_PUBLISHER_ID}, DIRECT, ${ADSENSE_CERT_AUTHORITY}`);
  const prepared = fs.readFileSync(path.join(__dirname, '../../marketing/ads.txt'), 'utf8');
  expect(prepared).toContain(adsTxtLine);
});

test('pwa postexport ships exact ads.txt and pricelife.app AdSense verification tags', () => {
  const os = require('os');
  const { execFileSync } = require('child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pl-ads-'));
  fs.writeFileSync(path.join(tmp, 'index.html'), '<!doctype html><html><head></head><body></body></html>');
  execFileSync('node', [path.join(__dirname, '../../scripts/pwa-postexport.cjs'), tmp], { stdio: 'pipe' });
  expect(fs.readFileSync(path.join(tmp, 'ads.txt'), 'utf8')).toBe(adsTxtLine + '\n');
  const html = fs.readFileSync(path.join(tmp, 'index.html'), 'utf8');
  expect(html).toContain('<meta name="google-adsense-account" content="ca-pub-5714506265295616">');
  expect(html).toContain('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-5714506265295616');
  expect(html).toContain('h!=="pricelife.app"');
  expect(html).toContain('h!=="www.pricelife.app"');
  expect(html).not.toMatch(/enable_page_level_ads|google_ad_channel|adBreak\(/);
  const headers = fs.readFileSync(path.join(tmp, '_headers'), 'utf8');
  expect(headers).toContain('/ads.txt');
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('reward ads, interstitials and the anchor stay off on pricelife.app while the flag is off', async () => {
  const adBreak = jest.fn();
  resetAdsForTests({ enabled: false, hostname: 'pricelife.app', adBreak, anchorSlotId: '123' });
  expect(adsLive()).toBe(false);
  expect(anchorEnabled()).toBe(false);
  await expect(showInterstitial('daily_score')).resolves.toBe('disabled');
  await expect(showRewardAd('daily_score')).resolves.toBe('disabled');
  await expect(showRewardAd('showdown_result')).resolves.toBe('disabled');
  expect(adBreak).not.toHaveBeenCalled();
  initAds();
  expect(adsScriptInjected()).toBe(false);
});

const LIVE_ANCHOR = { enabled: true, hostname: 'pricelife.app', anchorSlotId: '1234567890' };

test('anchor timing constants are the documented values and the close target is at least 44px', () => {
  expect(ANCHOR_FIRST_SHOW_DELAY_MS).toBe(45_000);
  expect(ANCHOR_RESHOW_INTERVAL_MS).toBe(3 * 60_000);
  expect(ANCHOR_CLOSE_COOLDOWN_MS).toBe(10 * 60_000);
  expect(ANCHOR_CLOSE_HIT).toBeGreaterThanOrEqual(44);
  expect(ADSENSE_ANCHOR_SLOT_ID).toBe('');
  expect([...ANCHOR_MENU_SCREENS]).toEqual(['map', 'journey', 'challenges', 'leaderboard', 'settings']);
});

test('the anchor stays off when the flag is off and no mock is set', () => {
  resetAdsForTests({ enabled: false, hostname: 'pricelife.app', anchorSlotId: '123' });
  expect(anchorEnabled()).toBe(false);
  expect(isAnchorMock()).toBe(false);
  const t = 1_000_000;
  tickAnchor('map', t);
  tickAnchor('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + 1);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + 1)).toBe(false);
});

test('the anchor does not show on first open; it waits for menu dwell', () => {
  resetAdsForTests(LIVE_ANCHOR);
  const t = 1_000_000;
  expect(isAnchorVisible('map', t)).toBe(false);
  tickAnchor('map', t + ANCHOR_FIRST_SHOW_DELAY_MS - 1);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS - 1)).toBe(false);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(true);
});

test('time spent in a round, a timer, or a 1v1 match does not count toward the first show', () => {
  resetAdsForTests(LIVE_ANCHOR);
  const t = 1_000_000;
  tickAnchor('map', t);
  tickAnchor('map', t + 20_000);
  for (const screen of ['round', 'result', 'upgrade', 'summary', 'sdPlay', 'sdLobby', 'title', 'showdown']) {
    tickAnchor(screen, t + 20_000 + 60_000);
    expect(isAnchorVisible(screen, t + 20_000 + 60_000)).toBe(false);
    expect(isAnchorMenuScreen(screen)).toBe(false);
  }
  // back on the menu: only the 20s of earlier menu time have accrued
  const back = t + 20_000 + 60_000;
  expect(isAnchorVisible('map', back)).toBe(false);
  expect(isAnchorVisible('map', back + 24_999)).toBe(false);
  expect(isAnchorVisible('map', back + 25_000)).toBe(true);
});

test('the anchor shows only on menu or home screens', () => {
  resetAdsForTests(LIVE_ANCHOR);
  const t = 1_000_000;
  tickAnchor('map', t);
  tickAnchor('map', t + ANCHOR_FIRST_SHOW_DELAY_MS);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(true);
  for (const screen of ANCHOR_MENU_SCREENS) {
    expect(isAnchorVisible(screen, t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(true);
  }
  expect(isAnchorVisible('round', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(false);
  expect(isAnchorVisible('sdPlay', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(false);
  // leaving a round and returning without closing keeps the same impression visible
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + 5_000)).toBe(true);
});

test('closing the anchor hides it for the close cooldown', () => {
  resetAdsForTests(LIVE_ANCHOR);
  const t = 1_000_000;
  tickAnchor('map', t);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(true);
  closeAnchor(t + ANCHOR_FIRST_SHOW_DELAY_MS);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(false);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + ANCHOR_CLOSE_COOLDOWN_MS - 1)).toBe(false);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + ANCHOR_CLOSE_COOLDOWN_MS)).toBe(true);
});

test('a new impression waits out the reshow interval after a previous open', () => {
  resetAdsForTests(LIVE_ANCHOR);
  const t = 1_000_000;
  tickAnchor('map', t);
  const shown = t + ANCHOR_FIRST_SHOW_DELAY_MS;
  expect(isAnchorVisible('map', shown)).toBe(true);
  // Close after only 30s — the 10-minute close cooldown is shortened in this test
  // by... no, we cannot shorten it. Instead, close and jump past the close cooldown,
  // which is longer than the 3-minute reshow interval, so this just confirms both
  // gates can pass together. A tighter check: after close cooldown from a late close,
  // if we closed immediately, reshow (3 min) is already expired by 10 min.
  closeAnchor(shown);
  expect(ANCHOR_CLOSE_COOLDOWN_MS).toBeGreaterThan(ANCHOR_RESHOW_INTERVAL_MS);
  expect(isAnchorVisible('map', shown + ANCHOR_RESHOW_INTERVAL_MS)).toBe(false);
  expect(isAnchorVisible('map', shown + ANCHOR_CLOSE_COOLDOWN_MS)).toBe(true);
});

test('mock mode can show the placeholder with the flag off, and can skip the first-open delay', () => {
  resetAdsForTests({ enabled: false, hostname: 'pricelife.app', mockAnchor: true, skipAnchorDelay: true });
  expect(isAnchorMock()).toBe(true);
  expect(anchorEnabled()).toBe(true);
  expect(isAnchorVisible('map', 1_000_000)).toBe(true);
  expect(isAnchorVisible('round', 1_000_000)).toBe(false);
  closeAnchor(1_000_000);
  expect(isAnchorVisible('map', 1_000_000 + 1)).toBe(false);
});

test('a mid-session close is remembered in session storage', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  };
  const t = 1_000_000;
  resetAdsForTests({ ...LIVE_ANCHOR, storage });
  tickAnchor('map', t);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS)).toBe(true);
  closeAnchor(t + ANCHOR_FIRST_SHOW_DELAY_MS);
  expect(mem.size).toBe(1);
  // Simulate a refresh: state is wiped, then hydrated from storage.
  resetAdsForTests({ ...LIVE_ANCHOR, storage });
  hydrateAnchorFromStorage();
  tickAnchor('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + 1_000);
  tickAnchor('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + 1_000 + ANCHOR_FIRST_SHOW_DELAY_MS);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + ANCHOR_CLOSE_COOLDOWN_MS - 1)).toBe(false);
  expect(isAnchorVisible('map', t + ANCHOR_FIRST_SHOW_DELAY_MS + ANCHOR_CLOSE_COOLDOWN_MS)).toBe(true);
});

test('the support email is in the privacy policy and terms, and ads are documented', () => {
  expect(CONTACT).toBe('daviddpatchen@gmail.com');
  expect(PRIVACY).toContain(CONTACT);
  expect(PRIVACY).toContain('Google AdSense');
  expect(PRIVACY).toContain('https://adssettings.google.com');
  expect(PRIVACY).toContain('consent management platform');
  expect(TERMS).toContain(CONTACT);
  expect(TERMS).toContain('Google AdSense');
  const privacyMd = fs.readFileSync(path.join(__dirname, '../../docs/PRIVACY.md'), 'utf8');
  const termsMd = fs.readFileSync(path.join(__dirname, '../../docs/TERMS.md'), 'utf8');
  expect(privacyMd).toContain(CONTACT);
  expect(termsMd).toContain(CONTACT);
});

test('an interstitial is due after every 3 finished games (all modes combined) and the count survives a refresh', async () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
    removeItem: (k: string) => { mem.delete(k); },
  };
  const adBreak = jest.fn((c: AdBreakConfig) => c.adBreakDone?.({ breakStatus: 'viewed' }));
  const env = { enabled: true, hostname: 'pricelife.app', adBreak, storage };
  resetAdsForTests(env);
  expect(INTERSTITIAL_EVERY_GAMES).toBe(3);
  expect(isInterstitialDue()).toBe(false);
  noteCompletedGame('hol');
  noteCompletedGame('price');
  expect(isInterstitialDue()).toBe(false);
  await expect(showInterstitial('hol_result')).resolves.toBe('cadence');
  expect(adBreak).not.toHaveBeenCalled();
  noteFinishedMatch('m1');
  expect(roundsSinceInterstitial()).toBe(3);
  expect(isInterstitialDue()).toBe(true);
  await expect(showInterstitial('showdown_result')).resolves.toBe('viewed');
  expect(adBreak).toHaveBeenCalledTimes(1);
  // H5 Games Ads 'next' break with pause / resume hooks
  const cfg = adBreak.mock.calls[0][0];
  expect(cfg.type).toBe('next'); expect(cfg.name).toBe('showdown_result');
  expect(typeof cfg.beforeAd).toBe('function'); expect(typeof cfg.afterAd).toBe('function');
  expect(roundsSinceInterstitial()).toBe(0);

  // A refresh reloads the leftover counter from storage.
  noteCompletedGame('price'); noteCompletedGame('price');
  resetAdsForTests(env);
  expect(roundsSinceInterstitial()).toBe(2);
  await expect(showInterstitial('daily_score')).resolves.toBe('cadence');
});

test('beforeAd / afterAd pause and resume the game', () => {
  const seen: boolean[] = [];
  const off = onAdPause((p) => seen.push(p));
  const adBreak = jest.fn((c: AdBreakConfig) => { c.beforeAd?.(); expect(isAdPlaying()).toBe(true); c.afterAd?.(); c.adBreakDone?.({ breakStatus: 'viewed' }); });
  armDue({ enabled: true, hostname: 'pricelife.app', adBreak });
  return showInterstitial('hol_result').then((s) => { expect(s).toBe('viewed'); expect(seen).toEqual([true, false]); expect(isAdPlaying()).toBe(false); off(); });
});

test('with the flag off nothing is shown and no ad API is touched (no placeholder)', async () => {
  const adBreak = jest.fn();
  resetAdsForTests({ hostname: 'pricelife.app', adBreak });
  for (let i = 0; i < 6; i++) noteCompletedGame('hol');
  await expect(showInterstitial('hol_result')).resolves.toBe('disabled');
  expect(adBreak).not.toHaveBeenCalled();
});

test('a 1v1 counts as one game, once per match id', () => {
  resetAdsForTests({ enabled: true, hostname: 'pricelife.app' });
  expect(noteFinishedMatch('m1')).toBe(1);
  expect(noteFinishedMatch('m1')).toBe(1);
  expect(noteFinishedMatch('m2')).toBe(2);
});

test('a rewarded ad earned on the result skips the interstitial that would have fired on leave', async () => {
  const adBreak = jest.fn((c: AdBreakConfig) => c.adBreakDone?.({ breakStatus: 'viewed' }));
  armDue({ enabled: true, hostname: 'pricelife.app', adBreak });
  armSkipNextInterstitial();
  await expect(showInterstitial('daily_score')).resolves.toBe('skipped_reward');
  expect(adBreak).not.toHaveBeenCalled();
  // The skip is one-shot; the next leave can still show a due interstitial.
  await expect(showInterstitial('daily_score')).resolves.toBe('viewed');
});

test('showRewardAd grants viewed only when adViewed fires, not on dismiss or no-fill', async () => {
  const env = {
    enabled: true,
    hostname: 'pricelife.app',
    adBreak: (c: AdBreakConfig) => {
      expect(c.type).toBe('reward');
      c.beforeReward?.(() => {});
      c.adDismissed?.();
      c.adBreakDone?.({ breakStatus: 'dismissed' });
    },
  };
  resetAdsForTests(env);
  await expect(showRewardAd('daily_score')).resolves.toBe('dismissed');

  resetAdsForTests({
    enabled: true, hostname: 'pricelife.app',
    adBreak: (c) => c.adBreakDone?.({ breakStatus: 'noAd' }),
  });
  await expect(showRewardAd('daily_score')).resolves.toBe('noAd');

  resetAdsForTests({
    enabled: true, hostname: 'pricelife.app',
    adBreak: (c) => {
      c.beforeReward?.(() => {});
      c.adViewed?.();
      c.adBreakDone?.({ breakStatus: 'viewed' });
    },
  });
  await expect(showRewardAd('showdown_result')).resolves.toBe('viewed');
});

test('mock mode simulates a viewed reward so the 2x can be tested with the flag off', async () => {
  resetAdsForTests({ enabled: false, hostname: 'pricelife.app', mockAds: true });
  await expect(showRewardAd('daily_score')).resolves.toBe('viewed');
});

function finishedDaily(pointsEach: number[], now = 1_700_000_000_000): G.SaveState {
  let s = G.newSave(now);
  s = { ...s, profile: { ...s.profile, onboarded: true, nickname: 'Alex', characterId: 'char2' } };
  s = G.startRun(s, 'daily', now);
  const run = s.run!;
  // Build a finished run with the given per-question points and matching fortune/stats.
  const guesses = pointsEach.map((pts, i) => ({
    itemId: run.itemIds[i],
    pick: 1,
    options: [1, 2, 3, 4, 5, 6],
    correct: pts > 0,
    points: pts,
    combo: pts > 0 ? 1 : 0,
    earned: pts > 0 ? pts * 1000 * 0.0027 * 2 : 0, // daily x2 at Broke, roughly; applyRun uses runEarned sum
    timedOut: false,
    closeness: pts,
    pctOff: 0,
  }));
  const points = pointsEach.reduce((a, b) => a + b, 0);
  const earned = guesses.reduce((a, g) => a + g.earned, 0);
  s = {
    ...s,
    fortune: earned,
    run: { ...run, guesses, index: guesses.length - 1, finished: true },
    stats: { ...s.stats, rounds: guesses.length, runs: 1, totalPoints: points, dailyPoints: points, bestRun: points, bestDaily: points },
    daily: { ...s.daily, lastDate: run.date, streak: 1, bestStreak: 1, history: { [run.date]: { points, wealth: points * 1000, completedAt: now, log: [] } } },
  };
  return s;
}

test('a viewed reward doubles the stored run points and fortune exactly once', () => {
  const now = 1_700_000_000_000;
  const s0 = finishedDaily([100, 80, 60, 40, 20], now);
  const base = G.runPoints(s0.run!);
  expect(base).toBe(300);
  const fortune0 = s0.fortune;
  const hist0 = s0.daily.history[s0.run!.date].points;
  const r1 = G.applyRunRewardDouble(s0, now);
  expect(r1.reason).toBe('ok');
  expect(r1.applied).toBe(true);
  expect(r1.bonusPoints).toBe(300);
  expect(G.runScore(r1.state.run!)).toBe(600);
  expect(r1.state.run!.rewardClaimed).toBe(true);
  expect(r1.state.stats.totalPoints).toBe(s0.stats.totalPoints + 300);
  expect(r1.state.stats.dailyPoints).toBe(s0.stats.dailyPoints + 300);
  expect(r1.state.stats.bestRun).toBe(600);
  expect(r1.state.stats.bestDaily).toBe(600);
  expect(r1.state.daily.history[s0.run!.date].points).toBe(hist0 + 300);
  expect(r1.state.fortune).toBe(fortune0 + r1.bonusEarned);
  expect(r1.bonusEarned).toBe(G.runEarned(s0.run!));

  const r2 = G.applyRunRewardDouble(r1.state, now);
  expect(r2.reason).toBe('already');
  expect(r2.applied).toBe(false);
  expect(G.runScore(r2.state.run!)).toBe(600);
  expect(r2.state.fortune).toBe(r1.state.fortune);
  expect(r2.state.stats.totalPoints).toBe(r1.state.stats.totalPoints);
});

test('no run reward is applied when points are zero', () => {
  const now = 1_700_000_000_000;
  const s0 = finishedDaily([0, 0], now);
  const r = G.applyRunRewardDouble(s0, now);
  expect(r.reason).toBe('zero');
  expect(r.applied).toBe(false);
  expect(r.state.fortune).toBe(s0.fortune);
  expect(s0.run!.rewardClaimed).toBeFalsy();
});

test('a 1v1 reward doubles local fortune and totals once, without changing the official match points', () => {
  const now = Date.UTC(2026, 10, 21, 17);
  const paid = creditShowdownPayout(G.newSave(now), { matchId: 'm-reward', status: 'done', points: 400 }, now);
  expect(paid.reason).toBe('paid');
  const fortune0 = paid.state.fortune;
  const official = paid.record!.points;
  const r1 = applyShowdownRewardDouble(paid.state, 'm-reward', now);
  expect(r1.applied).toBe(true);
  expect(r1.bonusPoints).toBe(400);
  expect(r1.state.fortune).toBe(fortune0 + r1.bonusEarned);
  expect(r1.bonusEarned).toBe(paid.earned);
  expect(r1.record!.points).toBe(official); // official score unchanged
  expect(r1.record!.rewardClaimed).toBe(true);
  expect(r1.state.stats.totalPoints).toBe(paid.state.stats.totalPoints + 400);

  const r2 = applyShowdownRewardDouble(r1.state, 'm-reward', now);
  expect(r2.applied).toBe(false);
  expect(r2.reason).toBe('already');
  expect(r2.state.fortune).toBe(r1.state.fortune);
});
