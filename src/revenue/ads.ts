/**
 * AdSense H5 Games Ads: interstitials (Ad Placement API) plus a reserved
 * in-layout bottom anchor slot above the tab bar, an interstitial after every
 * three completed games (David, Nov 21 2026 8:45 PM: Daily Run / price runs,
 * solo Higher or Lower and 1v1, one combined count), and an optional rewarded
 * 2x-points offer. Breaks only happen between games (leaving a result screen
 * or starting the next game), never mid-round.
 *
 * The master flag stays OFF. Even if it is flipped on later, ads still never
 * load on *.netlify.app, localhost, or any host that is not a custom domain,
 * and the script is never injected until adsLive() is true.
 *
 * The bottom anchor is a reserved display unit in the layout, immediately
 * above the tab bar — not an AdSense auto-anchor overlay. Auto anchors pin
 * to the viewport edge and would cover the navigation buttons, which
 * AdSense policy forbids. This slot only appears on menu/home screens,
 * never during a round, a timer, or a 1v1 match. A ?adsMock=anchor (or
 * localStorage pricelife.ads.mock=1) flag renders a labeled placeholder
 * for screenshots while the master flag is off.
 *
 * Update docs/PRIVACY.md, the in-game privacy policy, and add a CMP before
 * enabling this on a custom domain.
 */
import { IS_E2E } from '../store/clock';

export const ADSENSE_ENABLED = false;
export const ADSENSE_PUBLISHER_ID = 'pub-5714506265295616';
/** Google's published ads.txt certification authority ID for AdSense. */
export const ADSENSE_CERT_AUTHORITY = 'f08c47fec0942fa0';
export const ADSENSE_COOLDOWN_MS = 120_000;
/** Short gap after a no-fill so we do not hammer the API. */
export const ADSENSE_NOFILL_GAP_MS = 15_000;
/** Last-resort hang protection; adBreakDone usually fires much sooner. */
export const ADSENSE_SAFETY_TIMEOUT_MS = 15_000;

export type AdBreakType = 'next' | 'reward';
export type InterstitialPlacement = 'daily_score' | 'showdown_result' | 'hol_result';
export type AdBreakStatus =
  | 'viewed' | 'dismissed' | 'noAd' | 'frequencyCapped' | 'timeout'
  | 'error' | 'notReady' | 'ignored' | 'other' | 'disabled' | 'blocked_host'
  | 'busy' | 'cooldown' | 'unavailable' | 'cadence' | 'skipped_reward';

export type AdBreakInfo = { breakStatus?: string; [k: string]: unknown };
export type AdBreakConfig = {
  type: AdBreakType;
  name: string;
  beforeAd?: () => void;
  afterAd?: () => void;
  adBreakDone?: (info: AdBreakInfo) => void;
  beforeReward?: (showAdFn: () => void) => void;
  adViewed?: () => void;
  adDismissed?: () => void;
};

export type AdsTestEnv = {
  enabled?: boolean;
  hostname?: string;
  publisherId?: string;
  now?: () => number;
  adBreak?: (cfg: AdBreakConfig) => void;
  /** Render the anchor placeholder even when the master flag is off. */
  mockAnchor?: boolean;
  /** Enable mock interstitials / rewarded ads while the master flag is off. */
  mockAds?: boolean;
  /** Skip the first-show menu-dwell delay (screenshot / mock hook). */
  skipAnchorDelay?: boolean;
  /** Override the display-unit slot id (empty in source until the unit is created). */
  anchorSlotId?: string;
  storage?: { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem?(k: string): void };
};

let testEnv: AdsTestEnv | null = null;
let inFlight = false;
let nextAllowedAt = 0;
let scriptInjected = false;

export function resetAdsForTests(env: AdsTestEnv | null = null) {
  testEnv = env;
  inFlight = false;
  nextAllowedAt = 0;
  scriptInjected = false;
  resetAnchorState();
  resetCadenceState();
}

export function adsEnabledFlag(): boolean {
  return testEnv?.enabled ?? ADSENSE_ENABLED;
}

export function isBlockedHost(hostname: string): boolean {
  const h = (hostname || '').toLowerCase().split(':')[0].trim();
  if (!h) return true;
  if (h === 'localhost' || h === '127.0.0.1' || h === '0.0.0.0' || h === '::1') return true;
  if (h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h.endsWith('.netlify.app') || h.endsWith('.netlify.com')) return true;
  if (h.endsWith('.exp.direct') || h.endsWith('.expo.dev') || h.endsWith('.ngrok.io') || h.endsWith('.ngrok-free.app')) return true;
  // A custom domain has at least one dot (example.com). Bare hostnames are blocked.
  if (!h.includes('.')) return true;
  return false;
}

function hostname(): string {
  if (testEnv?.hostname != null) return testEnv.hostname;
  if (typeof window !== 'undefined' && window.location?.hostname) return window.location.hostname;
  return '';
}

function publisherId(): string {
  return testEnv?.publisherId ?? ADSENSE_PUBLISHER_ID;
}

/** True only when the flag is on, the publisher id is set, and the page is on a custom domain. */
export function adsLive(host = hostname()): boolean {
  if (!adsEnabledFlag()) return false;
  if (IS_E2E && testEnv == null) return false; // Playwright / E2E builds never wait on an ad
  if (!publisherId()) return false;
  if (isBlockedHost(host)) return false;
  return true;
}

function now(): number {
  return testEnv?.now ? testEnv.now() : Date.now();
}

function getAdBreak(): ((cfg: AdBreakConfig) => void) | null {
  if (testEnv?.adBreak) return testEnv.adBreak;
  if (typeof window === 'undefined') return null;
  const w = window as Window & { adBreak?: (cfg: AdBreakConfig) => void };
  return typeof w.adBreak === 'function' ? w.adBreak : null;
}

/** Inject the AdSense tag + Ad Placement API stubs. No-op unless adsLive(). */
export function initAds(): void {
  if (!adsLive()) return;
  if (scriptInjected) return;
  if (typeof document === 'undefined') return;
  if (document.getElementById('pricelife-adsense')) { scriptInjected = true; return; }
  const pub = 'ca-' + publisherId();
  const s = document.createElement('script');
  s.id = 'pricelife-adsense';
  s.async = true;
  s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(pub);
  s.setAttribute('crossorigin', 'anonymous');
  s.setAttribute('data-ad-client', pub);
  document.head.appendChild(s);
  const w = window as Window & { adsbygoogle?: unknown[]; adBreak?: (o: AdBreakConfig) => void; adConfig?: (o: unknown) => void };
  w.adsbygoogle = w.adsbygoogle || [];
  if (typeof w.adBreak !== 'function') {
    const push = (o: unknown) => { w.adsbygoogle!.push(o); };
    w.adBreak = push as (o: AdBreakConfig) => void;
    w.adConfig = push;
  }
  scriptInjected = true;
}

export function adsScriptInjected(): boolean {
  return scriptInjected;
}

function wasShown(status: string): boolean {
  return status === 'viewed' || status === 'dismissed';
}

/**
 * Ask for an interstitial at a natural break (`adBreak` type `next`).
 * Always resolves: no-fill, errors, cooldown, and a disabled flag all continue the game.
 * At most one call runs at a time. After a shown ad, further breaks wait out the cooldown.
 */
let lastInterstitialStatus: AdBreakStatus | null = null;

export function adsDebugSnapshot() {
  ensureCadence();
  return {
    mock: isAdsMock(),
    live: adsLive(),
    due: isInterstitialDue(),
    rounds: roundsSinceBreak,
    skipNext: skipNextInterstitial,
    inFlight,
    nextAllowedAt,
    lastStatus: lastInterstitialStatus,
  };
}

export function showInterstitial(placement: InterstitialPlacement): Promise<AdBreakStatus> {
  return new Promise((resolve) => {
    const finish = (status: AdBreakStatus) => { lastInterstitialStatus = status; resolve(status); };
    const live = adsLive();
    const mock = isAdsMock();
    if (!live && !mock) { finish(isBlockedHost(hostname()) && adsEnabledFlag() ? 'blocked_host' : 'disabled'); return; }
    if (takeSkipNextInterstitial()) { finish('skipped_reward'); return; }
    if (!isInterstitialDue()) { finish('cadence'); return; }
    if (inFlight) { finish('busy'); return; }
    if (now() < nextAllowedAt) { finish('cooldown'); return; }

    const done = settleBreak((status) => {
      if (wasShown(status)) consumeInterstitialDue();
      finish(status);
    });

    if (mock && !live) {
      openMockInterstitial(placement, done);
      return;
    }

    initAds();
    const adBreak = getAdBreak();
    if (!adBreak) { done('unavailable'); return; }

    const timer = setTimeout(() => done('timeout'), ADSENSE_SAFETY_TIMEOUT_MS);
    const handle = timer as unknown as { unref?: () => void };
    handle.unref?.();
    try {
      adBreak({
        type: 'next',
        name: placement,
        // pause the game while the ad plays (sound off; the result screen has no running clock), resume after
        beforeAd: () => setAdPlaying(true),
        afterAd: () => setAdPlaying(false),
        adBreakDone: (info) => {
          clearTimeout(timer);
          setAdPlaying(false);
          done(normalizeBreakStatus(info));
        },
      });
    } catch {
      clearTimeout(timer);
      setAdPlaying(false);
      done('error');
    }
  });
}

/** beforeAd / afterAd: listeners pause and resume the game (feedback.ts mutes sound). */
let adPlaying = false;
const adPauseSubs = new Set<(playing: boolean) => void>();
function setAdPlaying(v: boolean) {
  if (adPlaying === v) return;
  adPlaying = v;
  adPauseSubs.forEach((f) => { try { f(v); } catch { /* never block the ad flow */ } });
}
export function isAdPlaying(): boolean { return adPlaying; }
export function onAdPause(f: (playing: boolean) => void): () => void { adPauseSubs.add(f); return () => { adPauseSubs.delete(f); }; }

export const adsTxtLine = `google.com, ${ADSENSE_PUBLISHER_ID}, DIRECT, ${ADSENSE_CERT_AUTHORITY}`;


/* -------------------------------------------------------------------------- */
/* Bottom anchor (reserved in-layout display slot above the tab bar)           */
/* -------------------------------------------------------------------------- */

/**
 * Slot id for the horizontal display unit that fills the reserved anchor.
 * Left empty until the unit is created in AdSense; fillAnchorAdSlot() is a
 * no-op until this is set. We do not enable AdSense auto-anchor overlays.
 */
export const ADSENSE_ANCHOR_SLOT_ID = '';
/** Layout height of the reserved slot (standard mobile banner + padding). */
export const ANCHOR_AD_HEIGHT = 56;
/** Minimum tap target for the close control. */
export const ANCHOR_CLOSE_HIT = 44;
/** Accumulated time on menu screens before the first show (not on first open). */
export const ANCHOR_FIRST_SHOW_DELAY_MS = 45_000;
/** After an impression starts, do not start a new one for this long. */
export const ANCHOR_RESHOW_INTERVAL_MS = 3 * 60_000;
/** After the player taps close, keep the slot hidden for this long. */
export const ANCHOR_CLOSE_COOLDOWN_MS = 10 * 60_000;
/** Screens with the bottom tab bar. The anchor never appears anywhere else. */
export const ANCHOR_MENU_SCREENS = ['map', 'journey', 'challenges', 'leaderboard', 'settings'] as const;
const ANCHOR_DISMISS_KEY = 'pricelife.ads.anchor.dismissedUntil';

let anchorMenuMs = 0;
let anchorLastMenuAt: number | null = null;
let anchorOpen = false;
let anchorOpenedAt = 0;
let anchorDismissedUntil = 0;

function resetAnchorState() {
  anchorMenuMs = 0;
  anchorLastMenuAt = null;
  anchorOpen = false;
  anchorOpenedAt = 0;
  anchorDismissedUntil = 0;
}

function anchorStorage() {
  if (testEnv?.storage) return testEnv.storage;
  if (typeof sessionStorage !== 'undefined') return sessionStorage;
  return null;
}

function persistDismissed(until: number) {
  try { anchorStorage()?.setItem(ANCHOR_DISMISS_KEY, String(until)); } catch { /* ignore quota / private mode */ }
}

/** Re-read a mid-session close so a refresh does not immediately re-show the ad. */
export function hydrateAnchorFromStorage() {
  try {
    const v = Number(anchorStorage()?.getItem(ANCHOR_DISMISS_KEY) || 0);
    if (Number.isFinite(v) && v > 0) anchorDismissedUntil = v;
  } catch { /* ignore */ }
}

export function isAnchorMenuScreen(screen: string): boolean {
  return (ANCHOR_MENU_SCREENS as readonly string[]).includes(screen);
}

function isMockValue(v: string | null): boolean {
  const s = (v || '').toLowerCase();
  return s === '1' || s === 'anchor';
}

/** Copy ?adsMock= into sessionStorage before boot() strips consumed query params. */
function captureAnchorMockFromUrl() {
  if (typeof window === 'undefined') return;
  try {
    if (isMockValue(new URLSearchParams(window.location.search).get('adsMock'))) {
      sessionStorage.setItem('pricelife.ads.mock', '1');
    }
  } catch { /* ignore */ }
}
if (typeof window !== 'undefined') captureAnchorMockFromUrl();

function readMock(): { mock: boolean; immediate: boolean } {
  if (testEnv?.mockAnchor || testEnv?.mockAds) return { mock: true, immediate: !!testEnv.skipAnchorDelay || !!testEnv.mockAds };
  if (typeof window === 'undefined') return { mock: false, immediate: false };
  try {
    captureAnchorMockFromUrl();
    if (isMockValue(new URLSearchParams(window.location.search).get('adsMock'))) return { mock: true, immediate: true };
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('pricelife.ads.mock') === '1') {
      return { mock: true, immediate: true };
    }
    if (typeof localStorage !== 'undefined' && localStorage.getItem('pricelife.ads.mock') === '1') {
      return { mock: true, immediate: true };
    }
  } catch { /* ignore */ }
  return { mock: false, immediate: false };
}

/** True when the labeled placeholder should render (flag off, for screenshots). Never replaces a live ad. */
export function isAnchorMock(): boolean {
  if (adsLive()) return false;
  return readMock().mock;
}

/** Same mock hook as the anchor: ?adsMock= or testEnv.mockAds, never overrides a live ad. */
export function isAdsMock(): boolean {
  return isAnchorMock();
}

function skipAnchorDelay(): boolean {
  return readMock().immediate;
}

/** Live ads or screenshot mock — the only times the slot may appear. */
function anchorSlotId(): string {
  return testEnv?.anchorSlotId ?? ADSENSE_ANCHOR_SLOT_ID;
}

export function anchorEnabled(): boolean {
  return isAnchorMock() || (adsLive() && !!anchorSlotId());
}

function canOpenAnchor(t: number): boolean {
  if (!anchorEnabled()) return false;
  if (t < anchorDismissedUntil) return false;
  if (!skipAnchorDelay() && anchorMenuMs < ANCHOR_FIRST_SHOW_DELAY_MS) return false;
  if (anchorOpenedAt && t < anchorOpenedAt + ANCHOR_RESHOW_INTERVAL_MS) return false;
  return true;
}

/**
 * Advance menu-dwell time and maybe open an impression. Time spent on a round,
 * a timer, or a 1v1 screen does not count. Safe to call from more than one hook:
 * a second call at the same timestamp adds zero.
 */
export function tickAnchor(screen: string, t = now()): void {
  if (!anchorEnabled()) { anchorLastMenuAt = null; return; }
  if (isAnchorMenuScreen(screen)) {
    if (anchorLastMenuAt != null && t >= anchorLastMenuAt) anchorMenuMs += t - anchorLastMenuAt;
    anchorLastMenuAt = t;
    if (!anchorOpen && canOpenAnchor(t)) {
      anchorOpen = true;
      anchorOpenedAt = t;
    }
  } else {
    anchorLastMenuAt = null;
  }
}

/** Whether the reserved slot should render on this screen at time `t`. */
export function isAnchorVisible(screen: string, t = now()): boolean {
  tickAnchor(screen, t);
  return !!(anchorOpen && isAnchorMenuScreen(screen) && anchorEnabled() && t >= anchorDismissedUntil);
}

/** Hide the slot for ANCHOR_CLOSE_COOLDOWN_MS (and the rest of the session if they leave sooner). */
export function closeAnchor(t = now()): void {
  anchorOpen = false;
  anchorDismissedUntil = t + ANCHOR_CLOSE_COOLDOWN_MS;
  persistDismissed(anchorDismissedUntil);
}

export function anchorMenuAccumulatedMs(): number { return anchorMenuMs; }

/**
 * Push a horizontal AdSense display unit into the reserved slot. No-op until
 * ads are live and ADSENSE_ANCHOR_SLOT_ID is set. Call from the slot mount.
 */
export function fillAnchorAdSlot(container: HTMLElement): void {
  if (!adsLive() || isAnchorMock()) return;
  const slot = anchorSlotId();
  if (!slot) return;
  if (typeof document === 'undefined') return;
  if (container.querySelector('ins.adsbygoogle')) return;
  initAds();
  const ins = document.createElement('ins');
  ins.className = 'adsbygoogle';
  ins.style.display = 'block';
  ins.style.width = '100%';
  ins.style.height = ANCHOR_AD_HEIGHT + 'px';
  ins.setAttribute('data-ad-client', 'ca-' + publisherId());
  ins.setAttribute('data-ad-slot', slot);
  ins.setAttribute('data-ad-format', 'horizontal');
  ins.setAttribute('data-full-width-responsive', 'false');
  container.appendChild(ins);
  try {
    const w = window as Window & { adsbygoogle?: unknown[] };
    (w.adsbygoogle = w.adsbygoogle || []).push({});
  } catch { /* no-fill / blocked script must not break the menu */ }
}


/* -------------------------------------------------------------------------- */
/* Interstitial cadence (every 3 completed games, all modes combined) + rewards */
/* -------------------------------------------------------------------------- */

/** David, Nov 21 2026 8:45 PM: "Have ads pop up after high low completes 3 rounds. Daily guess and 1v1 3 rounds as well."
 *  One combined count of finished games (a price run of any mode, a solo Higher or Lower run, a 1v1 of either mode). */
export const INTERSTITIAL_EVERY_GAMES = 3;
/** @deprecated the cadence counts games now; kept as an alias for older callers. */
export const INTERSTITIAL_EVERY_ROUNDS = INTERSTITIAL_EVERY_GAMES;
export type GameKind = 'price' | 'hol' | 'showdown';
const ROUNDS_KEY = 'pricelife.ads.gamesSinceBreak';
const MATCHES_KEY = 'pricelife.ads.countedMatches';

let roundsSinceBreak = 0;
let skipNextInterstitial = false;
let countedMatches: string[] = [];
let cadenceLoaded = false;
let mockInterstitial: { placement: InterstitialPlacement; resolve: (s: AdBreakStatus) => void } | null = null;
const mockSubs = new Set<() => void>();

function cadenceStorage() {
  if (testEnv?.storage) return testEnv.storage;
  if (typeof localStorage !== 'undefined') return localStorage;
  return null;
}

function persistCadence() {
  try {
    const st = cadenceStorage();
    if (!st) return;
    st.setItem(ROUNDS_KEY, String(roundsSinceBreak));
    st.setItem(MATCHES_KEY, JSON.stringify(countedMatches.slice(-80)));
  } catch { /* ignore quota / private mode */ }
}

function loadCadence() {
  try {
    const st = cadenceStorage();
    if (!st) return;
    const n = Number(st.getItem(ROUNDS_KEY) || 0);
    if (Number.isFinite(n) && n >= 0) roundsSinceBreak = Math.floor(n);
    const raw = st.getItem(MATCHES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) countedMatches = parsed.filter((x: unknown) => typeof x === 'string');
    }
  } catch { /* ignore */ }
}

function ensureCadence() {
  if (cadenceLoaded) return;
  cadenceLoaded = true;
  loadCadence();
}

function resetCadenceState() {
  if (mockInterstitial) {
    const m = mockInterstitial;
    mockInterstitial = null;
    m.resolve('ignored');
  }
  roundsSinceBreak = 0;
  skipNextInterstitial = false;
  countedMatches = [];
  cadenceLoaded = false;
  mockSubs.forEach((f) => f());
  if (testEnv?.storage) { cadenceLoaded = true; loadCadence(); }
}

export function hydrateAdsCadence() { cadenceLoaded = false; ensureCadence(); }

/** Count a finished game (a price run of any mode, a solo Higher or Lower run). Persists across refresh. */
export function noteCompletedGame(_kind: GameKind = 'price'): number { return noteCompletedRound(1); }

/** Low-level counter bump (games). */
export function noteCompletedRound(count = 1): number {
  const n = Math.max(0, Math.floor(count));
  if (!n) { ensureCadence(); return roundsSinceBreak; }
  ensureCadence();
  roundsSinceBreak += n;
  persistCadence();
  return roundsSinceBreak;
}

/** A finished 1v1 (price or Higher or Lower) counts as one game, exactly once per match (a refresh can't double-count). */
export function noteFinishedMatch(matchId: string): number { return noteFinishedMatchRounds(matchId, 1); }

/** Count `questions` games for a finished match once (internal; use noteFinishedMatch). */
export function noteFinishedMatchRounds(matchId: string, questions: number): number {
  const id = String(matchId || '');
  if (!id) return roundsSinceBreak;
  ensureCadence();
  if (countedMatches.includes(id)) return roundsSinceBreak;
  countedMatches.push(id);
  if (countedMatches.length > 80) countedMatches = countedMatches.slice(-80);
  const n = Math.max(0, Math.floor(questions));
  if (n) roundsSinceBreak += n;
  persistCadence();
  return roundsSinceBreak;
}

export function roundsSinceInterstitial(): number { ensureCadence(); return roundsSinceBreak; }

export function isInterstitialDue(): boolean {
  ensureCadence();
  return roundsSinceBreak >= INTERSTITIAL_EVERY_GAMES;
}

function consumeInterstitialDue() {
  if (roundsSinceBreak >= INTERSTITIAL_EVERY_GAMES) {
    roundsSinceBreak = 0; // a break resets the count: the next one is 3 games later
    persistCadence();
  }
}

/** After a rewarded ad is earned on this result, the leave-break interstitial is skipped once. */
export function armSkipNextInterstitial() { skipNextInterstitial = true; }

function takeSkipNextInterstitial(): boolean {
  if (!skipNextInterstitial) return false;
  skipNextInterstitial = false;
  return true;
}

function normalizeBreakStatus(info: AdBreakInfo | undefined): AdBreakStatus {
  const raw = String(info?.breakStatus || 'other');
  const known: AdBreakStatus[] = ['viewed', 'dismissed', 'noAd', 'frequencyCapped', 'timeout', 'error', 'notReady', 'ignored', 'other'];
  return (known as string[]).includes(raw) ? raw as AdBreakStatus : 'other';
}

function settleBreak(resolve: (status: AdBreakStatus) => void): (status: AdBreakStatus) => void {
  inFlight = true;
  let settled = false;
  return (status: AdBreakStatus) => {
    if (settled) return;
    settled = true;
    inFlight = false;
    const t = now();
    if (wasShown(status)) nextAllowedAt = t + ADSENSE_COOLDOWN_MS;
    else if (status === 'noAd' || status === 'frequencyCapped' || status === 'notReady') nextAllowedAt = t + ADSENSE_NOFILL_GAP_MS;
    resolve(status);
  };
}

export function getMockInterstitial(): { placement: InterstitialPlacement } | null {
  return mockInterstitial ? { placement: mockInterstitial.placement } : null;
}
export function subscribeMockInterstitial(fn: () => void) {
  mockSubs.add(fn);
  return () => { mockSubs.delete(fn); };
}
function openMockInterstitial(placement: InterstitialPlacement, done: (s: AdBreakStatus) => void) {
  if (mockInterstitial) { done('busy'); return; }
  mockInterstitial = { placement, resolve: done };
  mockSubs.forEach((f) => f());
}
export function closeMockInterstitial(status: AdBreakStatus = 'dismissed') {
  const m = mockInterstitial;
  if (!m) return;
  mockInterstitial = null;
  mockSubs.forEach((f) => f());
  m.resolve(status);
}

export type RewardPlacement = 'daily_score' | 'showdown_result';

/**
 * Ask for a rewarded ad (`adBreak` type `reward`). Resolves `viewed` only when the player
 * earned the reward (adViewed). Dismiss / no-fill / errors do not grant a bonus.
 * Mock mode (`?adsMock=`) simulates adViewed immediately so the 2x can be tested.
 */
export function showRewardAd(placement: RewardPlacement): Promise<AdBreakStatus> {
  return new Promise((resolve) => {
    const live = adsLive();
    const mock = isAdsMock();
    if (!live && !mock) { resolve(isBlockedHost(hostname()) && adsEnabledFlag() ? 'blocked_host' : 'disabled'); return; }
    if (inFlight) { resolve('busy'); return; }

    if (mock && !live) {
      resolve('viewed');
      return;
    }

    initAds();
    const adBreak = getAdBreak();
    if (!adBreak) { resolve('unavailable'); return; }

    let viewed = false;
    const done = settleBreak((status) => {
      resolve(viewed ? 'viewed' : (status === 'viewed' ? 'dismissed' : status));
    });
    // If the SDK says viewed but never fired adViewed, still require adViewed for the bonus.
    const timer = setTimeout(() => done(viewed ? 'viewed' : 'timeout'), ADSENSE_SAFETY_TIMEOUT_MS);
    const handle = timer as unknown as { unref?: () => void };
    handle.unref?.();
    try {
      adBreak({
        type: 'reward',
        name: placement,
        beforeReward: (showAdFn) => { try { showAdFn(); } catch { done('error'); } },
        adViewed: () => { viewed = true; },
        adDismissed: () => {},
        adBreakDone: (info) => {
          clearTimeout(timer);
          if (viewed) done('viewed');
          else done(normalizeBreakStatus(info) === 'viewed' ? 'dismissed' : normalizeBreakStatus(info));
        },
      });
    } catch {
      clearTimeout(timer);
      setAdPlaying(false);
      done('error');
    }
  });
}

