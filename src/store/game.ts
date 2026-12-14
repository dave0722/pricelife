import { useSyncExternalStore, useReducer, useRef, useLayoutEffect, startTransition } from 'react';
import { AppState, Platform, Share, Image as RNImage } from 'react-native';
import { parseChallenge, challengeLink, shareCard, ladderShareCard, SITE_URL, APP_SHARE_URL, APP_SHARE_LINE, parseHolChallenge, holChallengeLink, h2hOutcome, dailyNumber, type HolChallenge } from '../game/share';
import { renderCardPng, type CardSpec } from '../game/shareCard';
import { parseRoadChallenge, roadChallengeLink, roadChallengeScore, roadScoreLine, challengeDone, roadDoneKey, type RoadChallenge } from '../game/roadChallenge';
import { ladderCardSpec, dailyCardSpec, h2hCardSpec, holCardSpec, roadCardSpec, cardShareText } from '../game/cardSpecs';
import { downloadBlob, canShareFiles } from '../game/shareOut';
import { ladderNumber, isLadderDay } from '../game/ladderRules';
import { shareOrCopy, blobToFile } from '../game/shareOut';
import { renderLadderCardPng } from '../game/shareImage';
import { lbApi } from '../leaderboard/api';
import { tagForWealth } from '../game/wealthTags';
import { nyDateKey } from '../game/time';
import { ITEM_IMG } from '../ui/itemImages';
import { ITEM_BY_ID } from '../game/items';
import { readRecentItems, rememberRecentItems } from '../game/recentItems';
import * as G from '../game/state';
import { loadRaw, saveRaw, wipe } from './storage';
import { IS_PREVIEW } from '../config/preview';
import { previewRideFromSearch, seedPreviewRide } from '../config/previewRide';
import { now, IS_E2E } from './clock';
import { canSwipeBack, NO_BACK_SCREENS } from './backPolicy';
import { clearStalePaused, holSession, isFinishedResult, parkActiveRun, pauseRunClock, resumeRunClock, sessionFor, stashActiveRun, type PausedHol } from '../game/resume';

export type Screen =
  | 'title' | 'character' | 'map' | 'round' | 'result' | 'upgrade' | 'summary'
  | 'challenges' | 'journey' | 'leaderboard' | 'settings' | 'legal' | 'archive' | 'challenge' | 'profile'
  | 'showdown' | 'sdInvite' | 'sdLobby' | 'sdPlay' | 'sdResult' | 'hol' | 'ladder' | 'road' | 'cityrun' | 'minigames' | 'world';

export interface UiState {
  ready: boolean;
  screen: Screen;
  history: Screen[];
  legalDoc: 'privacy' | 'terms' | 'credits';
  toast: { text: string; id: number } | null;
  runtimeQualityLow: boolean; // set by the FPS governor
  lastClaim: number;
  /** Friend challenge from the URL (?c=date&s=points&n=name), or why it was rejected. */
  challenge: { date: string; points: number | null; name: string | null } | null;
  challengeError: 'invalid' | 'future' | 'too-old' | null;
  /** Higher or Lower friend challenge from the URL (?h=seed&s=score&n=name). */
  holChallenge?: HolChallenge | null;
  /** Accepted Higher or Lower challenge, consumed by HigherLowerScreen when it starts the seeded run. */
  holStart?: HolChallenge | null;
  /** Road to Riches friend challenge from the URL (?r=seed&i=items&v=ride&p=levels&s=score&n=name), and once accepted. */
  roadChallenge?: RoadChallenge | null;
  roadStart?: RoadChallenge | null;
  /** Challenge screen is waiting behind the Title (returning players never skip the Title). */
  challengePending?: boolean;
  /** Head-to-head for a challenge on a Daily Ladder this player already finished today (their real score vs the link's). */
  h2hToday?: { date: string; me: number; them: number; name: string | null } | null;
  /** Ad / direct landing (?play=ride, or a first visit from an ad link): Price Ride starts its first round at once (consumed by RoadScreen). */
  roadAutoStart?: boolean;
  /** After a Showdown-funded milestone, where to go when the celebration closes. */
  afterUpgrade: 'map' | 'showdown' | 'rematch' | 'road' | null;
  /** Same device already has a server nickname; CharacterScreen prefills it. Not a full-progress restore. */
  welcomeBack: { nickname: string; character: string } | null;
  restoreOpen: boolean;
}

interface Store { game: G.SaveState; ui: UiState }

let store: Store = {
  game: G.newSave(Date.now()),
  ui: { ready: false, screen: 'title', history: [], legalDoc: 'privacy', toast: null, runtimeQualityLow: false, lastClaim: 0, challenge: null, challengeError: null, afterUpgrade: null, welcomeBack: null, restoreOpen: false },
};
const listeners = new Set<() => void>();
let saveTimer: any = null;

/**
 * Web renders store changes as a React transition (concurrent, time-sliced in ~5 ms chunks) so a screen change
 * never blocks a frame for the whole mount; the road canvas, timer ring and count-ups run outside React.
 * Native keeps the synchronous useSyncExternalStore path.
 */
const CONCURRENT = Platform.OS === 'web';
function emit() {
  if (CONCURRENT) startTransition(() => { listeners.forEach((l) => l()); });
  else listeners.forEach((l) => l());
}
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { saveTimer = null; saveRaw(store.game); }, 250);
}
export function flushSave() {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  return saveRaw(store.game);
}

// wealthSync imports this store: load it lazily (no import cycle at module init)
function wealth(): typeof import('../leaderboard/wealthSync') { return require('../leaderboard/wealthSync'); }
/** Random v4 uuid (server run ids for the wealth ledger). */
export function newRunId(): string {
  const h = '0123456789abcdef'; let o = '';
  for (let i = 0; i < 36; i++) o += i === 8 || i === 13 || i === 18 || i === 23 ? '-' : i === 14 ? '4' : i === 19 ? h[8 + Math.floor(Math.random() * 4)] : h[Math.floor(Math.random() * 16)];
  return o;
}
export function getStore() { return store; }
export function subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); }
function useStoreConcurrent<T>(sel: (s: Store) => T): T {
  const [, force] = useReducer((x: number) => x + 1, 0);
  const selRef = useRef(sel); selRef.current = sel;
  const val = sel(store);
  const last = useRef(val); last.current = val;
  useLayoutEffect(() => {
    const check = () => { if (!Object.is(selRef.current(store), last.current)) force(); };
    const un = subscribe(check); check(); // catch a change between render and subscribe
    return () => { un(); };
  }, []);
  return val;
}
function useStoreSync<T>(sel: (s: Store) => T): T {
  return useSyncExternalStore(subscribe, () => sel(store), () => sel(store));
}
export const useStore: <T>(sel: (s: Store) => T) => T = CONCURRENT ? useStoreConcurrent : useStoreSync;

export function setGame(fn: (g: G.SaveState) => G.SaveState) {
  const next = fn(store.game);
  if (next === store.game) return;
  store = { ...store, game: next };
  scheduleSave();
  emit();
}
export function setUi(patch: Partial<UiState>) {
  store = { ...store, ui: { ...store.ui, ...patch } };
  emit();
}

import { revenue } from '../revenue/hooks';
import { adsLive, isAdsMock, noteCompletedGame, armSkipNextInterstitial, adsDebugSnapshot } from '../revenue/ads';
import { inviteCodeFromSearch } from '../showdown/logic';
import { setPendingInvite, sd, closeLive, debugSetMatch } from '../showdown/store';
import { applyShowdownRewardDouble } from '../showdown/payout';
import { checkin } from '../analytics/checkin';
import { disablePush, notePushDailyPlayed } from '../push/client';
import { TIERS, type TravelMode } from '../game/tiers';
import { ROAD_ECONOMY_READY } from '../road/gates';
import { buyUpgrade, creditRoadAnswer, newRoadSave, roadKm, pickRide, roadCompletionBonus, roadLivesLeft, roadRunBoost, autoRide, type StatId, type RideId, type RideInfo } from '../road/road';
import { t as tx } from '../i18n';
import { shouldInstantStartRoad, shouldOpenHome } from '../game/firstVisit';
import { hasDeviceIdentity } from '../showdown/api';

/**
 * Ad / direct landing straight into a first Price Ride round (David, Nov 26 2026: 1,140 overnight ad visitors, almost none
 * reached a question). FIRST visits only (no save yet): `?play=ride` (or road), or an ad click id (fbclid / gclid /
 * ttclid) or a utm_ tag. Returning players always see the Title screen. Nothing is recorded or sent: the params are only read here, then
 * stripped from the address bar like the other link params. Pure; exported for tests.
 */
export function isRideLanding(search: string, firstVisit: boolean): boolean {
  let q: URLSearchParams; try { q = new URLSearchParams(search); } catch { return false; }
  const play = (q.get('play') || '').toLowerCase();
  if (!firstVisit) return false; // returning players always get the Title screen (David, Nov 26 8:52 AM)
  if (play === 'ride' || play === 'road') return true;
  if (play) return false;
  for (const k of q.keys()) if (k === 'fbclid' || k === 'gclid' || k === 'ttclid' || k.startsWith('utm_')) return true;
  return false;
}

/** Drop consumed invite/challenge params but keep screenshot hooks such as ?adsMock=anchor. */
function keptWebSearch(): string {
  const q = new URLSearchParams(location.search);
  const keep = new URLSearchParams();
  const mock = q.get('adsMock');
  if (mock) keep.set('adsMock', mock);
  if (IS_PREVIEW) { for (const k of ['ride', 'boostcoin', 'boostseed', 'roadtier', 'roadfps', 'roaddpr', 'perf']) { const v = q.get(k); if (v) keep.set(k, v); } }
  const s = keep.toString();
  const path = /^\/challenge(\.html)?\/?$/.test(location.pathname) ? '/play' : location.pathname; // the OG landing path is just the app (the game lives at /play; '/' is the website)
  return path + (s ? '?' + s : '') + location.hash;
}

export async function boot() {
  const raw = await loadRaw();
  store = { ...store, game: parkActiveRun(G.hydrate(raw, now()), now()) };
  // challenge links (web): read once, then strip the query so a reload doesn't re-trigger it
  let screen: Screen = 'title';
  let openLadder = false;
  let rideLanding = false;
  // t1076u preview QA only: ?runner=1 opens the World and starts the Road to Riches runner (IS_PREVIEW is false in the prod build)
  const runnerQa = IS_PREVIEW && Platform.OS === 'web' && typeof location !== 'undefined' && /[?&]runner=1/.test(location.search);
  // Preview-only (?ride=rocket|jet|heli|…): seed an in-memory run with that ride and skip the Title. Production ignores this.
  const previewRide = IS_PREVIEW && Platform.OS === 'web' && typeof location !== 'undefined' ? previewRideFromSearch(location.search) : null;
  if (previewRide) {
    store = { ...store, game: seedPreviewRide(store.game, previewRide, now()) };
    rideLanding = true;
  }
  const vsCode = !previewRide && Platform.OS === 'web' && typeof location !== 'undefined' ? inviteCodeFromSearch(location.search) : null;
  if (vsCode) { // Showdown invite link (?vs=CODE)
    setPendingInvite(vsCode); screen = 'sdInvite';
    try { history.replaceState(null, '', keptWebSearch()); } catch {}
  } else if (Platform.OS === 'web' && typeof location !== 'undefined' && location.search) {
    if (!previewRide) {
      const play = new URLSearchParams(location.search).get('play');
      const r = parseChallenge(location.search, nyDateKey(now()));
      const h = parseHolChallenge(location.search);
      const rd = parseRoadChallenge(location.search);
      // challenge links open behind the Title (Nov 29 2026): Play on the Title goes to the challenge
      if (rd.ok) { setUi({ roadChallenge: rd.challenge, challengePending: true }); warmRoadForChallenge(rd.challenge.ride); }
      else if (rd.reason !== 'none') { setUi({ challengeError: 'invalid', challengePending: true }); }
      else if (h.ok) { setUi({ holChallenge: h.challenge, challengePending: true }); }
      else if (r.ok) { setUi({ challenge: r.challenge, challengePending: true }); }
      else if (r.reason !== 'none' || h.reason !== 'none') { setUi({ challengeError: r.reason !== 'none' ? r.reason : 'invalid', challengePending: true }); }
      else if (play === 'ladder') { screen = 'map'; openLadder = true; }
      else if (shouldOpenHome({ search: location.search, pathname: location.pathname })) { screen = 'map'; }
      else if (isRideLanding(location.search, !raw)) rideLanding = true;
    }
    try { history.replaceState(null, '', keptWebSearch()); } catch {}
  }
  // Brand-new device, plain pricelife.app URL (no query, no challenge path): skip Title and start Road to Riches
  // at its first price question (default starter ride). Returning players and any link with parameters still open on the Title.
  if (!rideLanding && !openLadder && screen === 'title' && !store.ui.challengePending && Platform.OS === 'web' && typeof location !== 'undefined') {
    const instant = shouldInstantStartRoad({
      hasSave: !!raw,
      hasIdentity: await hasDeviceIdentity(),
      search: location.search,
      pathname: location.pathname,
    });
    if (instant) rideLanding = true;
  }
  // ad landing (David, Nov 26 8:35 AM): skip Title + Home and drop straight into the first Price Ride round; Back goes Home
  if (runnerQa) { (globalThis as any).__rrRunnerStart = true; setUi({ ready: true, screen: 'road', history: ['map'] }); } // t1076u: the runner is Road to Riches' own mode
  else if (rideLanding) setUi({ ready: true, screen: 'road', history: ['map'], roadAutoStart: true });
  else setUi({ ready: true, screen });
  if (openLadder) actions.startRun('daily');
  // pre-decode today's daily set + transition backdrops while the player is still on the title / map
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    // after the page has loaded (+1.5 s) and the main thread is idle, so it never competes with first paint
    const ric = (window as any).requestIdleCallback || ((f: any) => setTimeout(f, 0));
    const idle = (f: any) => { const go = () => setTimeout(() => ric(f, { timeout: 2000 }), 1500); if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true }); };
    idle(() => { try { const { dailyItemIds } = require('../game/daily'); preloadRun({ itemIds: dailyItemIds(nyDateKey(now())) } as any); } catch {} });
  }
  revenue.init();
  revenue.onEvent({ type: 'app_open' });
  if (IS_E2E && typeof window !== 'undefined') {
    const w = window as Window & { __pricelifeGo?: typeof go; __pricelifeGame?: () => G.SaveState; __pricelifeSeedShowdownResult?: (m: unknown) => void; __pricelifeAds?: typeof adsDebugSnapshot; __pricelifeGuess?: (value: number) => boolean; __pricelifeOnboard?: (id: string, name: string) => void };
    w.__pricelifeGo = go;
    w.__pricelifeGame = () => store.game;
    w.__pricelifeSeedShowdownResult = (m) => { debugSetMatch(m as any); go('sdResult', { reset: true }); };
    w.__pricelifeAds = adsDebugSnapshot;
    w.__pricelifeGuess = (value) => actions.guess(value);
    w.__pricelifeOnboard = (id, name) => { actions.selectCharacter(id, name); go('map', { reset: true }); };
  }
  void checkin('open');
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.addEventListener('pagehide', () => { actions.pauseClockIfPlaying(); flushSave(); });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') { actions.pauseClockIfPlaying(); flushSave(); }
      else actions.resumeClockIfPlaying();
    });
  }
  AppState.addEventListener('change', (st) => {
    if (st !== 'active') { actions.pauseClockIfPlaying(); flushSave(); }
    else { actions.resumeClockIfPlaying(); setGame((g) => G.ensureDay(g, now())); void checkin('open'); }
  });
}

// ---------- navigation ----------
export function go(screen: Screen, opts: { replace?: boolean; reset?: boolean } = {}) {
  const ui = store.ui;
  const history = opts.reset ? [] : opts.replace ? ui.history : [...ui.history, ui.screen];
  setUi({ screen, history });
}
export function back(): boolean {
  const ui = store.ui;
  if (!ui.history.length) return false;
  const history = ui.history.slice();
  const screen = history.pop()!;
  setUi({ screen, history });
  return true;
}

/**
 * One in-app "back" for the edge swipe, the browser back button and Android back (David, Nov 20 1:29 PM).
 * 'root'    = Title / Home (map): nothing to go back to (the browser / OS may leave the app)
 * 'blocked' = upgrade interstitials or a challenge landing. Timed questions, mid-run results and 1v1 can be left (solo clocks freeze; 1v1 stays live).
 * 'handled' = navigated back
 */
export type BackResult = 'handled' | 'blocked' | 'root';
/** Price Ride's own back steps (popover, garage, a run -> its menu), registered by RoadScreen. true = handled there. */
let roadBackHook: (() => boolean) | null = null;
export function setRoadBackHook(f: (() => boolean) | null) { roadBackHook = f; }
const NO_BACK: Screen[] = [...NO_BACK_SCREENS]; // sdPlay: a live Showdown (shared 2-minute clock)
/** Showdown sub-screens go back to the Showdown hub (not into a finished / left match). */
const TO_SHOWDOWN: Screen[] = ['sdLobby', 'sdInvite', 'sdResult'];
/** Can the current screen be swiped back? (non-root, not inside a timed question; result goes Home) */
export function canGoBack(): boolean {
  return canSwipeBack(store.ui.screen);
}
export function inAppBack(): BackResult {
  const sc = store.ui.screen;
  if (sc === 'title' || sc === 'map') return 'root';
  if (NO_BACK.includes(sc)) return 'blocked';
  if (sc === 'sdPlay') { go('showdown', { reset: true }); return 'handled'; } // live 1v1 clock keeps running; rejoin from Showdown
  if (sc === 'road' && roadBackHook?.()) return 'handled'; // inside Price Ride back steps to its menu first (David, Nov 26 12:45 AM)
  if (sc === 'round' || sc === 'ladder' || sc === 'result' || sc === 'hol' || sc === 'road') { actions.leaveMode(); return 'handled'; }
  if (sc === 'summary') { actions.finishRun(); return 'handled'; }
  if (TO_SHOWDOWN.includes(sc)) { go('showdown', { reset: true }); return 'handled'; }
  if (sc === 'character' && !store.game.profile.onboarded) { go('title', { reset: true }); return 'handled'; }
  if (!back()) go('map', { reset: true });
  return 'handled';
}

let toastId = 0;
export function toast(text: string) {
  const id = ++toastId;
  setUi({ toast: { text, id } });
  setTimeout(() => { if (store.ui.toast?.id === id) setUi({ toast: null }); }, 2600);
}

// ---------- game actions ----------
const IN_RUN_SCREENS = new Set<Screen>(['round', 'result', 'upgrade', 'summary', 'ladder']);
/** Ad cadence (every 3 finished games, all modes combined): a price run counts once, when its last answer is in. */
function noteRunGame(wasFinished: boolean) {
  if (!wasFinished && store.game.run?.finished) noteCompletedGame('price');
}
function noteDailyDone(wasFinished: boolean) {
  const r = store.game.run;
  if (!wasFinished && r?.finished && r.mode === 'daily') {
    void checkin('daily_run');
    void notePushDailyPlayed(); // skip the evening nudge; only for opted-in push, not analytics
  }
}
/** HOL screen registers these so a tab-hide can freeze its local ask clock. */
let holHideHook: (() => void) | null = null;
let holShowHook: (() => void) | null = null;
export function setHolVisibilityHooks(hide: (() => void) | null, show: (() => void) | null) {
  holHideHook = hide; holShowHook = show;
}

export const actions = {
  selectCharacter(id: string, nickname: string) { setGame((g) => G.selectCharacter(g, id, nickname)); },
  /** After a guest answers a question or finishes a run: mint a Player###### row if they have no board name. */
  /** t1099u: the Road runner deals its 10 items from a private copy of the game; it hands the advanced shuffle bag back here so the next run (runner or Classic) never starts from the same front of the bag. Only the bag fields move: run count, pay factor and everything else stay as saved. */
  saveRoadBag(p: { bag?: string[]; last?: string; bagRev?: string; lux?: string[]; luxLast?: string; luxRev?: string }) {
    setGame((g) => ({ ...g, practice: { ...g.practice, bag: p.bag, last: p.last, bagRev: p.bagRev, lux: p.lux, luxLast: p.luxLast, luxRev: p.luxRev } }));
  },
  noteGuestPlayed() { void wealth().ensureBoardPlaceholder(); },
  // Screen changes render as transitions on web, so a fast second tap can reach the outgoing screen's handler
  // after the store has moved on: every action checks the store's current screen, not the one it was rendered on.
  startRun(mode: G.RunMode, opts: { date?: string; vs?: { name: string; points: number } | null; road?: boolean; roadChallenge?: RoadChallenge; replay?: boolean; avoid?: readonly string[] } = {}) {
    if (IN_RUN_SCREENS.has(store.ui.screen)) return false;
    // David, Nov 25 9:43 AM: the Guess Game is gone; every practice run is a Road to Riches run (same economy, mode id 'practice').
    if (mode === 'practice') opts = { ...opts, road: true, avoid: opts.avoid ?? readRecentItems() };
    try {
      const resuming = !!sessionFor(store.game, mode);
      setGame((g) => G.startRun(G.clearFinishedRun(g), mode, now(), Math.random, opts));
      if (opts.vs && store.game.run && !store.game.run.vs) setGame((g) => ({ ...g, run: { ...g.run!, vs: opts.vs } }));
      // practice / archive runs get a server run id: the wealth ledger scores and books each one once (wealthSync.ts)
      if (!resuming && (mode === 'practice' || mode === 'archive') && store.game.run && store.game.run.paid !== false && !store.game.run.rid && !store.game.run.finished && store.game.run.index === 0) {
        const rid = newRunId(); setGame((g) => ({ ...g, run: { ...g.run!, rid } })); void wealth().noteRunStart(rid, mode);
      }
      const g = store.game;
      if (!resuming && mode === 'practice' && !opts.roadChallenge && g.run && !g.run.finished && g.run.index === 0) rememberRecentItems(g.run.itemIds); // t1099u: device-local recent list (localStorage only)
      preloadRun(g.run);
      if (!resuming && mode === 'practice') void checkin('practice');
      if (opts.road && mode === 'practice' && g.run && !g.run.road) setGame((x) => ({ ...x, run: { ...x.run!, road: true } }));
      if (opts.road) { if (store.ui.screen !== 'road') go('road'); return true; } // Road to Riches drives the run on its own screen
      if (G.isLadderRun(g.run)) { if (!g.run.ladder.attempts.length) flushSave(); go('ladder', { replace: false }); return true; }
      go(G.awaitingNext(g) ? 'result' : 'round', { replace: false });
      return true;
    } catch (e: any) {
      toast(e?.message ?? tx('Could not start'));
      return false;
    }
  },
  /** Back out of a solo mode: freeze the clock, save, go Home. A finished last-question result just goes Home. */
  leaveMode() {
    const sc = store.ui.screen;
    if (sc === 'sdPlay') { go('showdown', { reset: true }); return; }
    if (sc === 'hol') {
      if (store.game.pendingUpgrade) { setUi({ afterUpgrade: 'map' }); go('upgrade'); return; }
      go('map', { reset: true });
      void flushSave();
      return;
    }
    if (sc === 'result' && isFinishedResult(store.game)) {
      try {
        const wasFinished = !!store.game.run?.finished;
        setGame((g) => G.nextQuestion(g, now()));
        noteDailyDone(wasFinished);
      } catch { /* already finished */ }
      const up = store.game.pendingUpgrade;
      setGame((g) => G.clearFinishedRun(g));
      if (up) { go('upgrade', { replace: true }); return; }
      go('map', { reset: true });
      void flushSave();
      return;
    }
    if (sc === 'road') {
      const r = store.game.run;
      if (r && r.finished) { const up = store.game.pendingUpgrade; setGame((g) => G.clearFinishedRun(g)); if (up) { setUi({ afterUpgrade: 'map' }); go('upgrade', { replace: true }); return; } }
      else if (r && r.mode === 'practice') { if (G.awaitingNext(store.game)) { try { setGame((g) => G.nextQuestion(g, now())); } catch {} } if (store.game.run && !store.game.run.finished) setGame((g) => stashActiveRun(g, now())); else setGame((g) => G.clearFinishedRun(g)); }
      go('map', { reset: true });
      void flushSave();
      return;
    }
    if (sc === 'round' || sc === 'ladder' || sc === 'result') {
      setGame((g) => stashActiveRun(g, now()));
      go('map', { reset: true });
      void flushSave();
      return;
    }
    go('map', { reset: true });
  },
  pauseClockIfPlaying() {
    const sc = store.ui.screen;
    if (sc === 'round' || sc === 'ladder' || sc === 'road') setGame((g) => (g.run && !g.run.finished ? { ...g, run: pauseRunClock(g.run, now()) } : g));
    if (sc === 'hol') holHideHook?.();
  },
  resumeClockIfPlaying() {
    const sc = store.ui.screen;
    if (sc === 'round' || sc === 'ladder' || sc === 'road') setGame((g) => (g.run && !g.run.finished ? { ...g, run: resumeRunClock(g.run, now()) } : g));
    if (sc === 'hol') holShowHook?.();
  },
  saveHolPause(snap: PausedHol) {
    setGame((g) => {
      const dailyDone = !!g.daily.history[nyDateKey(now())];
      const hol = snap.run.over ? undefined : snap;
      return { ...g, pausedModes: clearStalePaused({ ...(g.pausedModes ?? {}), hol }, now(), dailyDone) };
    });
  },
  clearHolPause() {
    setGame((g) => ({ ...g, pausedModes: { ...g.pausedModes, hol: undefined } }));
  },
  /** Start the current question's 10 s clock (called when the prompt is on screen). */
  startQuestion() {
    const before = store.game.run?.qStartedAt;
    setGame((g) => G.startQuestion(g, now()));
    if (before == null && store.game.run?.qStartedAt != null) flushSave(); // persist the clock start at once (no free time by reloading)
  },
  /** Clock ran out with no pick: record a timeout (-25). */
  timeout() {
    if (store.ui.screen !== 'round') return false;
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.timeoutQuestion(g, now()));
      noteRunGame(wasFinished);
      noteDailyDone(wasFinished);
      void wealth().ensureBoardPlaceholder();
      go('result', { replace: true }); return true;
    } catch { return false; }
  },
  /** Daily Price Ladder: Submit the steps (bottom to top, null = empty step). Returns the new score, or null if refused. */
  ladderSubmit(order: (string | null)[]) {
    if (store.ui.screen !== 'ladder') return null;
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.submitLadder(g, order, now()));
      noteRunGame(wasFinished);
      noteDailyDone(wasFinished);
      void wealth().ensureBoardPlaceholder();
      flushSave();
      const r = store.game.run;
      return G.isLadderRun(r) ? G.ladderScore(r) : null;
    } catch (e: any) {
      toast(e?.message ?? tx('Try again'));
      return null;
    }
  },
  /** The ladder's 2:00 ran out. */
  ladderTimeout() {
    if (store.ui.screen !== 'ladder') return false;
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.ladderTimeout(g, now()));
      noteRunGame(wasFinished);
      noteDailyDone(wasFinished);
      void wealth().ensureBoardPlaceholder();
      flushSave();
      return true;
    } catch { return false; }
  },
  /** Ladder finished and its reveal played: on to the results (milestone celebration first when one is due). */
  ladderResults() {
    if (store.ui.screen !== 'ladder' || !store.game.run?.finished) return;
    go(store.game.pendingUpgrade ? 'upgrade' : 'summary', { replace: true });
  },
  /** Title "Play Now": a challenge link waits behind the Title, everything else goes Home. */
  titlePlay() {
    if (store.ui.challengePending) { setUi({ challengePending: false }); go('challenge', { reset: true }); return; }
    go('map', { reset: true });
  },
  acceptChallenge() {
    const rc = store.ui.roadChallenge;
    if (rc) { // a fresh run on the challenger's road: any unfinished Road run on this device is set aside (not resumed)
      setGame((g) => ({ ...g, run: g.run && g.run.mode === 'practice' ? null : g.run, pausedModes: g.pausedModes ? { ...g.pausedModes, practice: undefined } : g.pausedModes }));
      setUi({ roadChallenge: null, challenge: null, challengeError: null, roadStart: rc, roadAutoStart: true });
      store = { ...store, ui: { ...store.ui, screen: 'map', history: [] } }; go('road'); return;
    }
    const hc = store.ui.holChallenge;
    if (hc) { setUi({ holChallenge: null, challenge: null, challengeError: null, holStart: hc }); store = { ...store, ui: { ...store.ui, screen: 'map', history: [] } }; actions.clearHolPause(); go('hol'); return; }
    const c = store.ui.challenge; if (!c) { go('map', { reset: true }); return; }
    // today's ladder already done: no replay, straight to the head-to-head with this player's real score
    { const g0 = store.game; const rec = g0.daily.history[c.date];
      if (c.date === nyDateKey(now()) && c.points != null && rec?.ladder && G.dailyStatus(g0, now()) === 'done') {
        setUi({ challenge: null, challengeError: null, h2hToday: { date: c.date, me: rec.points, them: c.points, name: c.name } });
        store = { ...store, ui: { ...store.ui, screen: 'map', history: [] } }; go('summary'); return;
      } }
    const vs = c.points != null ? { name: c.name || tx('Your friend'), points: c.points } : null;
    const g = store.game;
    const today = nyDateKey(now());
    setUi({ challenge: null, challengeError: null });
    store = { ...store, ui: { ...store.ui, screen: 'map', history: [] } };
    if (c.date === today && G.dailyStatus(g, now()) !== 'done') { if (!actions.startRun('daily', { vs })) go('map', { reset: true }); return; }
    if (c.date !== today && isLadderDay(c.date)) { // a past Daily Ladder can't be replayed: today's ladder instead (no head-to-head)
      if (G.dailyStatus(g, now()) !== 'done') { if (!actions.startRun('daily')) go('map', { reset: true }); } else go('map', { reset: true });
      return;
    }
    if (!actions.startRun('archive', { date: c.date, vs })) go('map', { reset: true });
  },
  dismissChallenge() { setUi({ challenge: null, challengeError: null, holChallenge: null, roadChallenge: null, challengePending: false }); go(store.game.profile.onboarded ? 'map' : 'title', { reset: true }); },
  /** Share the finished run: Web Share API, then clipboard, then a visible text fallback. Returns the text. */
  async share(_withLink = true): Promise<string> {
    const g = store.game; const run = g.run; if (!run) return '';
    if (G.isLadderRun(run)) {
      const input = {
        number: ladderNumber(run.date),
        marks: G.ladderRunMarks(run),
        timeMs: G.ladderElapsedMs(run),
        streak: G.ladderStreak(g, now()),
        rank: null as number | null,
        tag: tagForWealth(g.fortune).tag,
        link: SITE_URL,
      };
      try {
        const b = await lbApi.board('today');
        if (b.me?.listed && b.me.rank != null && b.me.rank > 0) input.rank = b.me.rank;
      } catch { /* offline or unranked: omit the rank rather than invent one */ }
      const text = ladderShareCard(input);
      let file: File | null = null;
      try {
        const blob = await renderLadderCardPng(input);
        file = blob ? blobToFile(blob, `pricelife-ladder-${input.number}.png`) : null;
      } catch { /* canvas unavailable: share text only */ }
      const result = await shareOrCopy(text, { title: 'PriceLife Ladder', url: SITE_URL, file });
      if (result === 'copied') toast(tx('Copied!'));
      else if (result === 'shown') toast(tx('Copy the text below'));
      if (result === 'shared' || result === 'copied') { void checkin('share'); setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now())); }
      return text;
    }
    const text = shareCard({ date: run.date, mode: run.mode, marks: G.runMarks(run), points: G.runScore(run), penalty: G.runPenalty(run), streak: G.displayedStreak(g, now()), link: SITE_URL, vs: run.vs ?? null });
    const result = await shareOrCopy(text, { title: 'PriceLife' });
    if (result === 'copied') toast(tx('Copied!'));
    else if (result === 'shown') toast(tx('Copy the text below'));
    if (result === 'shared' || result === 'copied') { void checkin('share'); setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now())); }
    return text;
  },
  /**
   * Share a neon result card (Nov 29 2026): the share sheet with the PNG + text/link when the browser takes files;
   * otherwise copy the text (with the link) and download the PNG. Never throws; no tracking.
   */
  async shareCardOut(spec: CardSpec, text: string, link: string, filename: string): Promise<'shared' | 'copied' | 'shown' | 'cancelled'> {
    let blob: Blob | null = null;
    try { blob = await renderCardPng(spec); } catch {}
    const file = blob ? blobToFile(blob, filename) : null;
    let result: 'shared' | 'copied' | 'shown' | 'cancelled';
    if (Platform.OS !== 'web' || canShareFiles(file)) {
      result = await shareOrCopy(text, { title: 'PriceLife', url: link, file, copy: text });
    } else {
      let copied = false;
      try { const nav: any = (globalThis as any).navigator; if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(text); copied = true; } } catch {}
      if (blob) downloadBlob(blob, filename);
      result = copied ? 'copied' : blob ? 'shown' : await shareOrCopy(text, { title: 'PriceLife', url: link });
      if (copied) toast(blob ? tx('Link copied, card saved') : tx('Link copied!'));
      else if (blob) toast(tx('Card saved'));
      if (result === 'copied' || result === 'shown') return result;
    }
    if (result === 'copied') toast(tx('Link copied!'));
    else if (result === 'shown') toast(tx('Copy the text below'));
    return result;
  },
  /** "Challenge a friend" / "Challenge back" from a finished Daily Ladder, daily or archive run: card + link with this score. */
  async challengeFriend(): Promise<string> {
    const g = store.game; const run = g.run;
    const h2h = store.ui.h2hToday;
    const nick = g.profile.nickname;
    if (h2h && (!run || run.date !== h2h.date || !run.finished)) {
      const link = challengeLinkFor(h2h.date, h2h.me, nick);
      const spec = h2hCardSpec({ tag: tx('Daily Ladder #{n}', { n: ladderNumber(h2h.date) }), outcome: h2hOutcome(h2h.me, h2h.them), me: h2h.me, them: h2h.them, opponent: h2h.name });
      const text = cardShareText(spec, link);
      await actions.shareCardOut(spec, text, link, `pricelife-ladder-${ladderNumber(h2h.date)}.png`);
      return text;
    }
    if (!run) return '';
    const points = G.runScore(run);
    const link = challengeLinkFor(run.date, points, nick);
    let spec: CardSpec; let file: string;
    if (G.isLadderRun(run)) {
      const marks = G.ladderRunMarks(run); const n = ladderNumber(run.date);
      spec = run.vs ? h2hCardSpec({ tag: tx('Daily Ladder #{n}', { n }), outcome: h2hOutcome(points, run.vs.points), me: points, them: run.vs.points, opponent: run.vs.name })
        : ladderCardSpec({ number: n, right: marks.filter((m) => m === 'right').length, total: marks.length || 6, timeMs: G.ladderElapsedMs(run) });
      file = `pricelife-ladder-${n}.png`;
    } else {
      const marks = G.runMarks(run); const n = dailyNumber(run.date);
      const label = run.mode === 'archive' ? tx('Archive #{n}', { n }) : `Daily #${n}`;
      const fast = run.guesses.filter((x) => x.correct && !x.timedOut && typeof x.ms === 'number' && x.ms! > 0).map((x) => x.ms!);
      spec = run.vs ? h2hCardSpec({ tag: label, outcome: h2hOutcome(points, run.vs.points), me: points, them: run.vs.points, opponent: run.vs.name })
        : dailyCardSpec({ label, right: marks.filter((m) => m === 'right').length, total: run.itemIds.length, points, fastestMs: fast.length ? Math.min(...fast) : null });
      file = `pricelife-daily-${n}.png`;
    }
    const text = cardShareText(spec, link);
    const r = await actions.shareCardOut(spec, text, link, file);
    if (r === 'shared' || r === 'copied') { void checkin('share'); setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now())); }
    return text;
  },
  /** One finished drive: coins collected / coins reached (the challenge score's coin share; every road run keeps it). */
  roadNoteDrive(coins: number, passed: number) {
    setGame((g) => (g.run && g.run.road && !g.run.finished ? { ...g, run: { ...g.run, roadDrive: { coins: (g.run.roadDrive?.coins ?? 0) + Math.max(0, coins), passed: (g.run.roadDrive?.passed ?? 0) + Math.max(0, passed) } } } : g));
  },
  /** Road to Riches: card + a link that replays this road (items, seeded coins, this ride lent) against this score. */
  async roadChallengeFriend(): Promise<string> {
    const g = store.game; const run = g.run; if (!run || !run.road) return '';
    const sc = roadChallengeScore(run.guesses, run.itemIds.length || 10, run.roadDrive?.coins ?? 0, run.roadDrive?.passed ?? 0);
    const line = roadScoreLine(sc, tx);
    const perks = run.roadPerks; const lend = run.roadLend;
    const ride = (lend?.ride ?? perks?.ride ?? g.road?.ride ?? 'walk') as any;
    const lv = (stat: 'engine' | 'time') => lend ? lend[stat] : ((g.road as any)?.garage?.[ride]?.[stat] ?? 0);
    const link = run.roadSeed != null ? roadChallengeLink(challengeBase(), { seed: run.roadSeed, items: run.itemIds, ride, engine: lv('engine'), time: lv('time'), points: sc.score, name: g.profile.nickname }) : null;
    const url = link ?? (Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : SITE_URL);
    const vs = run.roadVs;
    const spec = vs && vs.points != null
      ? { ...h2hCardSpec({ tag: 'Road to Riches', outcome: h2hOutcome(sc.score, vs.points), me: sc.score, them: vs.points, opponent: vs.name }) }
      : roadCardSpec({ score: sc.score, line });
    const text = cardShareText(spec, url);
    const r = await actions.shareCardOut(spec, text, url, 'pricelife-road-to-riches.png');
    if (r === 'shared' || r === 'copied') setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now()));
    return text;
  },
  /** Higher or Lower: card + a link that replays this exact item chain (seed) against this score. */
  async holChallengeFriend(score: number, bestStreak: number, seed: number | undefined, vs?: { name: string | null; points: number } | null): Promise<string> {
    const link = seed != null ? holChallengeLinkFor(seed, score, store.game.profile.nickname) : (Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : SITE_URL);
    const spec = vs ? h2hCardSpec({ tag: tx('Higher or Lower'), outcome: h2hOutcome(score, vs.points), me: score, them: vs.points, opponent: vs.name }) : holCardSpec({ score, bestStreak });
    const text = cardShareText(spec, link);
    const r = await actions.shareCardOut(spec, text, link, 'pricelife-higher-or-lower.png');
    if (r === 'shared' || r === 'copied') setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now()));
    return text;
  },
  /** Home Share button (David, Nov 22 9:23 PM): the native share sheet with the game's link, else copy it. No tracking. */
  async shareApp(): Promise<string> {
    const text = `${APP_SHARE_LINE} ${APP_SHARE_URL}`;
    const result = await shareOrCopy(APP_SHARE_LINE, { title: 'PriceLife', url: APP_SHARE_URL, copy: text });
    if (result === 'copied') toast(tx('Link copied!'));
    else if (result === 'shown') toast(text);
    if (result === 'shared' || result === 'copied') setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now()));
    return text;
  },
  async shareChallenge(): Promise<string> {
    const g = store.game; const run = g.run; if (!run) return '';
    const link = challengeLinkFor(run.date, run.mode === 'practice' ? null : G.runPoints(run), g.profile.nickname);
    try {
      const nav: any = (globalThis as any).navigator;
      if (Platform.OS === 'web' && nav?.clipboard?.writeText) { await nav.clipboard.writeText(link); toast(tx('Challenge link copied!')); setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now())); }
      else if (Platform.OS !== 'web') { const r = await Share.share({ message: link }); if ((r as any)?.action !== 'dismissedAction') setGame((g) => G.noteChallengeEvent(g, { type: 'share' }, now())); }
    } catch {}
    return link;
  },
  /** Pick option `index` of the current question's 6 prices. */
  pick(index: number) {
    if (store.ui.screen !== 'round') return false;
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.submitChoice(g, index, now()));
      noteRunGame(wasFinished);
      noteDailyDone(wasFinished);
      void wealth().ensureBoardPlaceholder();
      go('result', { replace: true });
      return true;
    } catch (e: any) {
      toast(e?.message ?? tx('Try again'));
      return false;
    }
  },
  guess(value: number) {
    if (store.ui.screen !== 'round') return false;
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.submitPick(g, value, now()));
      noteRunGame(wasFinished);
      noteDailyDone(wasFinished);
      void wealth().ensureBoardPlaceholder();
      go('result', { replace: true });
      return true;
    } catch (e: any) {
      toast(e?.message ?? tx('Try again'));
      return false;
    }
  },
  next() {
    if (store.ui.screen !== 'result' && store.ui.screen !== 'upgrade') return;
    const g0 = store.game;
    if (g0.pendingUpgrade && store.ui.screen !== 'upgrade') { go('upgrade', { replace: true }); return; }
    try {
      const wasFinished = !!store.game.run?.finished;
      setGame((g) => G.nextQuestion(g, now()));
      noteDailyDone(wasFinished);
      const g = store.game;
      go(g.run?.finished ? 'summary' : 'round', { replace: true });
    } catch (e: any) {
      toast(e?.message ?? tx('Oops'));
      go('map', { reset: true });
    }
  },
  afterUpgrade() {
    if (store.ui.screen !== 'upgrade') return;
    const up = store.game.pendingUpgrade;
    if (up) revenue.onEvent({ type: 'tier_upgrade', tier: TIERS[up.to]?.id ?? String(up.to) });
    const dest = store.ui.afterUpgrade;
    setGame((g) => G.dismissUpgrade(g));
    if (dest) {
      setUi({ afterUpgrade: null });
      if (dest === 'road') { go('road', { replace: true }); return; }
      if (dest === 'rematch') {
        void sd.rematch().then((ok) => { if (ok) go('sdLobby', { replace: true }); else go('sdResult', { replace: true }); });
        return;
      }
      const leave = () => {
        closeLive();
        go(dest === 'showdown' ? 'showdown' : 'map', { reset: true });
      };
      // While ads are off, leave immediately so the celebration does not wait on a microtask.
      if (adsLive() || isAdsMock()) void revenue.afterScoreBreak('showdown_result').then(leave);
      else leave();
      return;
    }
    const g = store.game;
    if (g.run && !g.run.finished && G.awaitingNext(g)) {
      setGame((x) => G.nextQuestion(x, now()));
      go(store.game.run?.finished ? 'summary' : 'round', { replace: true });
    } else if (g.run && g.run.finished && G.isLadderRun(g.run)) {
      go('summary', { replace: true });
    } else if (g.run && !g.run.finished) {
      go('round', { replace: true });
    } else {
      back() || go('map', { reset: true });
    }
  },
  /** Leave the Showdown result: fire a pending milestone celebration first, then Home / History / Rematch. */
  async leaveShowdownResult(dest: 'map' | 'showdown' | 'rematch') {
    if (store.game.pendingUpgrade) {
      setUi({ afterUpgrade: dest });
      go('upgrade');
      return;
    }
    // Rematch skips the interstitial so 1v1 lobby / sync is not held behind an ad.
    if (dest === 'rematch') {
      if (await sd.rematch()) go('sdLobby', { replace: true });
      return;
    }
    revenue.onEvent({ type: 'showdown_finished' });
    if (adsLive() || isAdsMock()) await revenue.afterScoreBreak('showdown_result');
    closeLive();
    go(dest === 'showdown' ? 'showdown' : 'map', { reset: true });
  },
  quitPractice() { actions.leaveMode(); },
  // ---------- Road to Riches (src/road/road.ts, src/screens/RoadScreen.tsx) ----------
  /** Start (or resume) a road run: a practice run played on the road screen. */
  startRoad() {
    const r = store.game.run;
    if (r && r.mode === 'practice' && !r.finished && store.ui.screen === 'road') return true;
    if (r?.finished) setGame((g) => G.clearFinishedRun(g));
    const rc = store.ui.roadStart;
    if (rc) { setUi({ roadStart: null }); return actions.startRun('practice', { road: true, roadChallenge: rc, replay: challengeDone(roadDoneKey(rc.seed)) }); }
    return actions.startRun('practice', { road: true });
  },
  /** Typed price (or null = clock ran out) for the current road question. Returns the record + fortune before/after. */
  roadAnswer(value: number | null, atBuzzer = false): { rec: G.GuessRecord; before: number; after: number } | null {
    if (store.ui.screen !== 'road') return null;
    const run0 = store.game.run; if (!run0 || run0.finished || run0.guesses.length > run0.index) return null;
    const before = store.game.fortune;
    try {
      const wasFinished = !!run0.finished;
      if (value == null) setGame((g) => G.timeoutQuestion(g, now()));
      else setGame((g) => G.submitGuess(g, value, now(), { atBuzzer }));
      noteRunGame(wasFinished);
      void wealth().ensureBoardPlaceholder();
      const rec = store.game.run!.guesses[store.game.run!.guesses.length - 1];
      setGame((g) => ({ ...g, road: creditRoadAnswer(g.road ?? newRoadSave(), rec.earned, rec.pctOff) }));
      flushSave();
      return { rec, before, after: store.game.fortune };
    } catch (e: any) {
      toast(e?.message ?? tx('Try again'));
      return null;
    }
  },
  /** Next road question; on the last one the run finishes (5-right bonus is paid by nextQuestion). Returns the extra $ paid. */
  roadNext(): number {
    if (store.ui.screen !== 'road' || !G.awaitingNext(store.game)) return 0;
    const before = store.game.fortune;
    try { setGame((g) => G.nextQuestion(g, now())); } catch { return 0; }
    const extra = store.game.fortune - before;
    if (extra > 0) setGame((g) => ({ ...g, road: { ...(g.road ?? newRoadSave()), cash: (g.road?.cash ?? 0) + extra } }));
    const r = store.game.run;
    if (r?.finished) {
      const km = roadKm(store.game.fortune);
      // 10/10 completion bonus (David, Nov 25 11:2x AM): Road Cash, paced to the wealth economy (road.ts roadCompletionBonus)
      const bonus = r.road && !r.roadBonus && r.paid !== false ? roadCompletionBonus(store.game.fortune, G.runEarned(r), roadLivesLeft(r), r.guesses.length) : null;
      // Cash Boost (slot 2, David Nov 25 6:32 PM): +pct of everything the run earned, credited as Road Cash like the
      // completion bonus (the server ledger books the fortune itself, so this is the path that really sticks)
      const boost = r.paid === false ? null : roadRunBoost(r, G.runEarned(r));
      setGame((g) => ({ ...g, run: g.run ? { ...g.run, ...(bonus ? { roadBonus: bonus } : {}), ...(boost ? { roadBoost: boost } : {}) } : g.run, road: { ...(g.road ?? newRoadSave()), cash: (g.road?.cash ?? 0) + (bonus?.cash ?? 0) + (boost?.cash ?? 0), runs: (g.road?.runs ?? 0) + 1, bestKm: Math.max(g.road?.bestKm ?? 0, km) } }));
      revenue.onEvent({ type: 'run_finished', mode: 'practice', points: G.runScore(r) });
    }
    flushSave();
    return extra;
  },
  /** Leave the finished road run: milestone celebration first, then back to the road menu. */
  roadDone() {
    const up = store.game.pendingUpgrade;
    setGame((g) => (g.run?.finished ? G.clearFinishedRun(g) : g));
    if (up) { setUi({ afterUpgrade: 'road' }); go('upgrade'); }
    void flushSave();
  },
  /** Drive a different unlocked ride (picked in the garage). */
  /** The active ride's run perks onto the current road run (Time Boost on the clock, Cash Boost at the end). */
  roadSetPerks(perks: { boostPct: number; timeMs: number; ride?: string }) {
    setGame((g) => (g.run && g.run.road && !g.run.finished && (g.run.roadPerks?.boostPct !== perks.boostPct || g.run.roadPerks?.timeMs !== perks.timeMs || g.run.roadPerks?.ride !== perks.ride) ? { ...g, run: { ...g.run, roadPerks: { ...perks } } } : g));
  },
  /** Newest ride reached: apply it and reset every upgrade (road.ts autoRide). Returns the new ride, if any. */
  roadAutoRide(levelMode?: TravelMode): RideInfo | null {
    const r0 = store.game.road ?? newRoadSave(); const { road, newRide } = autoRide(r0, store.game.fortune, levelMode);
    if (road !== r0) { setGame((g) => ({ ...g, road })); flushSave(); }
    return newRide;
  },
  /**
   * Credit driving-phase coins as real wealth (applyFortuneGain / day caps). Also tallies Road Cash
   * the same way answers do. The finished run carries roadCoins + roadCoinEarned so lb_road_submit
   * can book the same amount (pending migration 20261126230500_road_coin_wealth.sql).
   */
  roadCreditCoins(amount: number, count = 0, flush = false) {
    const n = Math.max(0, Math.round(amount));
    const c = Math.max(0, Math.floor(count));
    if (!n && !c) { if (flush) flushSave(); return; }
    if (store.game.run?.paid === false) { if (flush) flushSave(); return; } // replayed challenge: no wealth
    setGame((g) => {
      const applied = n ? G.applyFortuneGain(g, n) : { state: g, earned: 0 };
      const got = applied.earned;
      const run0 = applied.state.run;
      const run = run0 && run0.road && !run0.finished && (got > 0 || c > 0)
        ? { ...run0, roadCoins: (run0.roadCoins ?? 0) + c, roadCoinEarned: (run0.roadCoinEarned ?? 0) + got }
        : run0;
      const road = got > 0 ? { ...(applied.state.road ?? newRoadSave()), cash: (applied.state.road?.cash ?? 0) + got } : applied.state.road;
      return { ...applied.state, run, road };
    });
    if (flush) flushSave();
  },
  roadPickRide(ride: RideId) { setGame((g) => ({ ...g, road: pickRide(g.road ?? newRoadSave(), ride) })); flushSave(); },

  roadBuy(mode: RideId, stat: StatId): boolean {
    const r = buyUpgrade(store.game.road ?? newRoadSave(), mode, stat, store.game.fortune);
    if (!r.ok) { toast(r.reason === 'max' ? tx('Maxed out!') : tx('Not enough wealth yet: keep driving')); return false; }
    // paid from your wealth (David, Nov 25 6:38 PM); the server debits it too once the road economy migration is live
    setGame((g) => ({ ...g, fortune: Math.max(0, g.fortune - r.cost), road: r.road }));
    if (ROAD_ECONOMY_READY) void wealth().queueWealth({ kind: 'road_buy', id: `rb-${mode}-${stat}-${Date.now()}`, at: Date.now(), ride: mode, stat });
    flushSave();
    return true;
  },
  openArchive() { go('archive'); },
  async finishRun(next: Screen = 'map') {
    if (store.ui.h2hToday) { setUi({ h2hToday: null }); if (!store.game.run) { go(next, { reset: true }); return; } }
    const r = store.game.run;
    if (r?.finished) { void wealth().ensureBoardPlaceholder(); revenue.onEvent({ type: 'run_finished', mode: r.mode, points: G.runScore(r) }); }
    if (r?.finished && r.mode === 'daily') void checkin('daily_run');
    // Interstitial at this natural break only when 3 finished games are due (all modes combined). Rematch skips it.
    if (r?.finished && (adsLive() || isAdsMock())) await revenue.afterScoreBreak('daily_score');
    setGame((g) => G.clearFinishedRun(g)); go(next, { reset: true });
  },
  /** Persist a finished Daily/Practice run (if any), then start a Showdown invite: price 1v1, or Higher or Lower 1v1 from its Game Over. */
  async startShowdownInvite(mode: 'price' | 'hol' = 'price') {
    if (store.game.run?.finished) {
      const r = store.game.run;
      revenue.onEvent({ type: 'run_finished', mode: r.mode, points: G.runScore(r) });
      if (r.mode === 'daily') void checkin('daily_run');
      if (adsLive() || isAdsMock()) await revenue.afterScoreBreak('daily_score');
      setGame((g) => G.clearFinishedRun(g));
    }
    go('showdown', { reset: true });
    if (await sd.create(mode)) go('sdLobby', { replace: true });
    else toast(tx('Could not create the invite. Try again from Showdown.'));
  },
  claim() {
    const day = nyDateKey(now());
    const ids = G.claimableChallenges(store.game, now()).map((c) => c.id);
    const r = G.claimChallenges(store.game, now());
    if (r.total > 0) { setGame(() => r.state); setUi({ lastClaim: r.total }); void wealth().queueWealth({ kind: 'challenge', id: `chal:${day}:${ids.join(',')}`, at: Date.now(), day, ids }); }
    return r.total;
  },
  /** Apply a 2x points reward after a rewarded ad was viewed. Idempotent; flushes so a reload keeps the bonus. */
  claimRunReward(): G.RewardApplyResult {
    let result: G.RewardApplyResult = { state: store.game, applied: false, bonusPoints: 0, bonusEarned: 0, reason: 'no_run' };
    setGame((g) => {
      result = G.applyRunRewardDouble(g, now());
      return result.state;
    });
    if (result.applied) { armSkipNextInterstitial(); void flushSave(); }
    return result;
  },
  claimShowdownReward(matchId: string) {
    let result = applyShowdownRewardDouble(store.game, matchId, now());
    setGame(() => result.state);
    // Re-apply inside setGame in case state moved, but result.state was from current store.
    if (result.applied) { armSkipNextInterstitial(); void flushSave(); }
    return result;
  },
  /** A right solo Higher-or-Lower guess: wealth from the shared daily bonus-play pot (payouts.ts). Returns the cash added. */
  holRight(streak: number): number {
    let earned = 0;
    setGame((g) => { const r = G.creditHolRight(g, streak, now()); earned = r.earned; return r.state; });
    return earned;
  },
  /** 5 right = 2x cash for a finished solo Higher or Lower game (call once, before holFinish). */
  holRightBonus(earned: number, rights: number): G.RightBonus {
    let bonus: G.RightBonus = { rights, mult: 1, earned: 0 };
    setGame((g) => { const r = G.applyRightBonus(g, earned, rights); bonus = r.bonus; return r.state; });
    return bonus;
  },
  /** Server run start stamp for a solo High/Low run (best effort). */
  holStart(rid: string) { void wealth().noteRunStart(rid, 'hol'); },
  /** A finished 1v1 pays on the server too (read from the match itself). */
  queueMatchWealth(matchId: string) { void wealth().queueWealth({ kind: 'match', id: matchId, at: Date.now() }); },
  /** Leave Higher or Lower: celebrate a tier reached there first, then Home. */
  holHome() { actions.leaveMode(); },
  /** Mid-game Higher or Lower wealth: each answer is booked even if the game is not finished (HOL_PROGRESS_READY). */
  holProgress(chain?: { rid: string; ids: string[]; dirs: ('higher' | 'lower' | null)[] }) {
    if (chain && chain.dirs.length > 0) void wealth().queueWealth({ kind: 'hol_progress', id: `${chain.rid}#${chain.dirs.length}`, at: Date.now(), run: chain.rid, items: chain.ids.slice(0, chain.dirs.length + 1), dirs: chain.dirs });
  },
  /** Solo Higher or Lower run finished: keep the personal bests (wealth was paid per right guess; no analytics). */
  holFinish(score: number, bestStreak: number, chain?: { rid: string; ids: string[]; dirs: ('higher' | 'lower' | null)[] }): boolean {
    noteCompletedGame('hol');
    void wealth().ensureBoardPlaceholder();
    if (chain && chain.dirs.length > 0) void wealth().queueWealth({ kind: 'hol', id: chain.rid, at: Date.now(), items: chain.ids.slice(0, chain.dirs.length + 1), dirs: chain.dirs });
    let newBest = false;
    setGame((g) => { const r = G.recordHol(g, score, bestStreak, chain?.ids); newBest = r.newBest; return r.state; });
    void flushSave();
    return newBest;
  },
  /** Between solo Higher or Lower games (Play again / leave the game-over card): the ad break if 3 games are due. */
  async holBreak(): Promise<void> {
    if (adsLive() || isAdsMock()) await revenue.afterScoreBreak('hol_result');
  },
  /** Road to Riches results Share (same share-or-copy flow and toasts as Higher or Lower; no tracking). */
  async roadShare(text: string, card?: { earned: string; answered: number; total: number; best: string | null }): Promise<string> {
    if (card && Platform.OS === 'web') return actions.roadChallengeFriend();
    const result = await shareOrCopy(text, { title: 'PriceLife Road to Riches' });
    if (result === 'copied') toast(tx('Copied!'));
    else if (result === 'shown') toast(tx('Copy the text below'));
    return text;
  },
  async holShare(score: number, bestStreak: number): Promise<string> {
    const { holShareText } = require('../game/holRules');
    const text = holShareText(score, bestStreak, store.game.hol?.best ?? score, SITE_URL);
    const result = await shareOrCopy(text, { title: 'PriceLife Higher or Lower' });
    if (result === 'copied') toast(tx('Copied!'));
    else if (result === 'shown') toast(tx('Copy the text below'));
    return text;
  },
  settings(p: Partial<G.Settings>) { setGame((g) => G.updateSettings(g, p)); },
  async resetAll() {
    void disablePush(); // drop this browser's reminder subscription with the save
    try { const AsyncStorage = require('@react-native-async-storage/async-storage').default; await AsyncStorage.removeItem('pricelife.save.code.v1'); } catch {}
    await wipe();
    store = { ...store, game: G.resetAll(now()) };
    await flushSave();
    setUi({ screen: 'title', history: [], welcomeBack: null, restoreOpen: false });
  },
  tick() { setGame((g) => G.ensureDay(g, now())); },
};

/** Challenge links land on /challenge (static copy of the app page with its own link preview; same app). */
function challengeBase(): string {
  const origin = Platform.OS === 'web' && typeof location !== 'undefined' && /^https?:/.test(location.origin) ? location.origin : SITE_URL;
  return origin + '/challenge';
}
export function challengeLinkFor(date: string, points: number | null, name: string) {
  return challengeLink(challengeBase(), { date, points, name });
}
export function holChallengeLinkFor(seed: number, points: number | null, name: string) {
  return holChallengeLink(challengeBase(), { seed, points, name });
}

/** Decode the run's item sprites before the first prompt (web), so nothing pops in mid-run. */
const warmImgs: any[] = []; // held so decoded bitmaps stay cached for the whole run
function preloadRun(run: G.RunState | null) {
  if (!run || Platform.OS !== 'web') return;
  const ImgCtor = (globalThis as any).Image;
  if (!ImgCtor) return;
  const { IMG, UI } = require('../ui/assets');
  const srcs: any[] = run.itemIds.map((id) => ITEM_IMG[ITEM_BY_ID[id]?.image]);
  // upgrade / summary screens: full-bleed backdrops and unlock icons, decoded now instead of on the transition frame
  srcs.push(IMG.meadow, IMG.mansion, ...Object.values(UI));
  warmImgs.length = 0;
  for (const src of srcs) {
    let uri: string | undefined; try { uri = (RNImage as any).resolveAssetSource?.(src)?.uri ?? src?.uri ?? (typeof src === 'string' ? src : undefined); } catch {}
    if (!uri) continue;
    const im = new ImgCtor(); im.decoding = 'async'; im.src = uri; im.decode?.().catch(() => {}); warmImgs.push(im);
  }
}

if (IS_E2E && typeof globalThis !== 'undefined') {
  (globalThis as any).__pricelifeGo = go;
}

/** A Road challenge link: start the Road warm-up (road/preload.ts: 3D code, light map, the lent ride, today's backdrop)
 *  right after the Title's first paint instead of waiting for the Map, so "Beat it" finds it all downloaded. */
function warmRoadForChallenge(ride: string) {
  if (typeof window === 'undefined') return;
  setTimeout(() => {
    try {
      const { prefetchRoad } = require('../road/preload'); const { zoneFor, RIDE } = require('../road/road'); const { roadConfigFor } = require('../road/quality');
      const g = getStore().game; const r = (RIDE as any)[ride] ? ride : 'walk';
      prefetchRoad(r, { hd: roadConfigFor(g.settings.quality).hd, plate: zoneFor(g.fortune).plate });
    } catch {}
  }, 400);
}
