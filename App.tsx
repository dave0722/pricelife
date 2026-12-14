import React, { useEffect, useState } from 'react';
import { initLeaderboardSync } from './src/leaderboard/sync';
import { initWealthSync } from './src/leaderboard/wealthSync';
import { initSaveTransfer, probeWelcomeBack } from './src/leaderboard/transfer';
import { View, BackHandler, Platform, StyleSheet } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts } from 'expo-font';
import { FONTS } from './src/fonts';
import { boot, useStore, back, go, getStore, actions, inAppBack, setUi, subscribe as subscribeStore } from './src/store/game';
import { EdgeSwipeBack, swipeState } from './src/ui/EdgeSwipeBack';
import { Sky } from './src/ui/neon/kit';
import { TitleScreen } from './src/screens/TitleScreen';
import { CharacterScreen } from './src/screens/CharacterScreen';
import { MapScreen } from './src/screens/MapScreen';
import { RoundScreen } from './src/screens/RoundScreen';
import { ResultScreen } from './src/screens/ResultScreen';
import { UpgradeScreen } from './src/screens/UpgradeScreen';
import { SummaryScreen } from './src/screens/SummaryScreen';
import { ChallengesScreen } from './src/screens/ChallengesScreen';
import { JourneyScreen } from './src/screens/JourneyScreen';
import { LeaderboardScreen } from './src/screens/LeaderboardScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { RestoreSaveModal } from './src/screens/SaveCodePanel';
import { LegalScreen } from './src/screens/LegalScreen';
import { ArchiveScreen } from './src/screens/ArchiveScreen';
import { ChallengeScreen } from './src/screens/ChallengeScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { HigherLowerScreen } from './src/screens/HigherLowerScreen';
import { LadderDragScreen as LadderScreen } from './src/screens/LadderDragScreen';
import { RoadScreen } from './src/screens/RoadScreen';
import { CityRunScreen } from './src/screens/CityRunScreen';
import { MiniGamesScreen } from './src/screens/MiniGamesScreen';
import { WorldScreen } from './src/screens/WorldScreen';
import { IS_PREVIEW, UNLOCK_ALL } from './src/config/preview';
import { ShowdownHubScreen, ShowdownInviteScreen, ShowdownLobbyScreen, ShowdownPlayScreen, ShowdownResultScreen } from './src/screens/ShowdownScreens';
import { cssAnim } from './src/ui/cssAnim';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { Toast } from './src/ui/Toast';
import { InterstitialOverlay } from './src/revenue/InterstitialAd';
import { PushPrompt } from './src/push/PushPrompt';
import { ErrorBoundary, CrashProbe, installGlobalErrorGuards } from './src/ui/ErrorBoundary';
import { C, MAX_W, applyTheme, THEME_DARK } from './src/ui/theme';
import { useWindowDimensions as useRNDims } from 'react-native';
import { FrameContext, frameFor, WIDE_SCREENS } from './src/ui/frame';

SplashScreen.preventAutoHideAsync().catch(() => {});
installGlobalErrorGuards();

// Web: painted art is shown downscaled from >=3x sources with high-quality filtering; only canvases tagged
// data-pixel keep nearest-neighbour scaling. Text gets grayscale AA + geometric precision for crisp glyphs.
if (Platform.OS === 'web' && typeof document !== 'undefined' && !document.getElementById('neon-css')) {
  const st = document.createElement('style');
  st.id = 'neon-css';
  st.textContent = 'canvas[data-pixel]{image-rendering:pixelated}img{image-rendering:auto}html,body{height:100%;height:100dvh;overflow:hidden;overscroll-behavior:none}*{-webkit-tap-highlight-color:transparent}[role=button],[role=tab]{touch-action:manipulation}body{-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;text-rendering:geometricPrecision}';
  document.head.appendChild(st);
}

const SCREENS = {
  title: TitleScreen, character: CharacterScreen, map: MapScreen, round: RoundScreen, result: ResultScreen, upgrade: UpgradeScreen,
  summary: SummaryScreen, challenges: ChallengesScreen, journey: JourneyScreen, leaderboard: LeaderboardScreen, settings: SettingsScreen, legal: LegalScreen, archive: ArchiveScreen, challenge: ChallengeScreen, profile: ProfileScreen,
  showdown: ShowdownHubScreen, sdInvite: ShowdownInviteScreen, sdLobby: ShowdownLobbyScreen, sdPlay: ShowdownPlayScreen, sdResult: ShowdownResultScreen, hol: HigherLowerScreen, ladder: LadderScreen, road: RoadScreen, cityrun: CityRunScreen, minigames: MiniGamesScreen, world: WorldScreen,
};

// PriceLife World is preview-only until David approves it for pricelife.app; QA opens it with __openWorld()
if (IS_PREVIEW && typeof globalThis !== 'undefined') (globalThis as any).__openWorld = () => go('world');
if (IS_PREVIEW && typeof globalThis !== 'undefined') (globalThis as any).__goQA = (r: string) => go(r as any);
// t964u: preview-only ?unlockAll=1 opens World straight away (UNLOCK_ALL is false on pricelife.app builds)
let unlockAllOpened = false;

function Router() {
  const screen = useStore((s) => s.ui.screen);
  const Cmp = (SCREENS as any)[screen] ?? MapScreen;
  useEffect(() => { if (!UNLOCK_ALL || unlockAllOpened) return; unlockAllOpened = true; let n = 0; // retry past boot hydration, stop once World is up
    const t = setInterval(() => { if (getStore().ui.screen === 'world' || ++n > 20) { clearInterval(t); return; } go('world' as any); }, 600); return () => clearInterval(t); }, []);
  return <EdgeSwipeBack renderUnder={renderUnder}><ScreenFade key={screen}><CrashProbe /><Cmp /></ScreenFade></EdgeSwipeBack>;
}
/** What shows underneath while a screen is swiped away: the previous screen if it is a plain one, else the sky. */
const UNDER_OK = new Set(['map', 'settings', 'profile', 'journey', 'leaderboard', 'challenges', 'archive', 'legal', 'minigames']);
function renderUnder(screen: string) {
  const Cmp = UNDER_OK.has(screen) ? (SCREENS as any)[screen] : null;
  return Cmp ? <Cmp /> : <Sky />;
}

const IN_RUN = new Set(['round', 'result', 'summary']);
/** Screen transition: crossfade + short slide, transform/opacity only (runs on the compositor). */
function ScreenFade({ children }: { children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    if (swipeState.skipEnter) { swipeState.skipEnter = false; return <View style={StyleSheet.absoluteFill}>{children}</View>; } // revealed by an edge swipe: no entrance animation
    const inRun = IN_RUN.has(getStore().ui.screen);
    return <View style={[StyleSheet.absoluteFill, { contain: 'layout paint style' } as any, cssAnim({ opacity: 0, transform: [{ translateY: inRun ? 0 : 14 }] }, { opacity: 1, transform: [{ translateY: 0 }] }, inRun ? 200 : 280)]}>{children}</View>;
  }
  return <ScreenFadeNative>{children}</ScreenFadeNative>;
}
function ScreenFadeNative({ children }: { children: React.ReactNode }) {
  const screen = getStore().ui.screen;
  const o = useSharedValue(0);
  const y = useSharedValue(IN_RUN.has(screen) ? 0 : 14);
  useEffect(() => {
    o.value = withTiming(1, { duration: 200, easing: Easing.bezier(0.22, 1, 0.36, 1) });
    y.value = withTiming(0, { duration: 280, easing: Easing.bezier(0.22, 1, 0.36, 1) });
  }, []);
  const a = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View style={[StyleSheet.absoluteFill, a]}>{children}</Animated.View>;
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts(FONTS);
  const themeId = useStore((s) => s.game.settings.theme);
  applyTheme(themeId);
  useEffect(() => { if (Platform.OS === 'web' && typeof document !== 'undefined') { document.body.style.backgroundColor = C.bgDeep; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', C.bg); } }, [themeId]);
  const ready = useStore((s) => s.ui.ready);
  const restoreOpen = useStore((s) => s.ui.restoreOpen);
  const win = useRNDims();
  const screen = useStore((s) => s.ui.screen);
  const frame = React.useMemo(() => frameFor(win.width, win.height, screen), [win.width, win.height, screen]);
  // iPad: Road and World 3D views run edge to edge (their panels sit in a centred column); every other screen is a centred column.
  const wide = frame.tablet && (WIDE_SCREENS as readonly string[]).includes(screen);
  useEffect(() => { boot().then(() => { initLeaderboardSync(); initWealthSync(); initSaveTransfer(); void probeWelcomeBack(); }).catch(() => {}); }, []);
  useEffect(() => {
    if ((fontsLoaded || fontError) && ready) SplashScreen.hideAsync().catch(() => {});
  }, [fontsLoaded, fontError, ready]);
  // Browser / Android-Chrome back button -> in-app back (David, Nov 20 1:29 PM). One "guard" history entry sits on top of the
  // page while there is somewhere to go back to; popping it runs inAppBack() and re-arms it. On Home / Title the guard is
  // not re-armed, so the next back leaves the site as usual. In a timed round the pop is ignored (re-armed): no question breaks.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !ready) return;
    let armed = !!(history.state && history.state.pricelifeGuard);
    let unwinding = false;
    const arm = () => { if (armed || unwinding) return; try { history.pushState({ pricelifeGuard: 1 }, ''); armed = true; } catch {} };
    const sync = () => {
      const sc = getStore().ui.screen;
      if (sc !== 'title' && sc !== 'map') arm();
      else if (armed && !unwinding) { unwinding = true; try { history.back(); } catch { unwinding = false; } } // back on Home leaves the site right away
    };
    const onPop = () => {
      armed = false;
      if (unwinding) { unwinding = false; sync(); return; }
      if (Date.now() - swipeState.lastCommit < 500) { sync(); return; } // iOS Safari: its own edge swipe after ours
      const r = inAppBack();
      if (r !== 'root') sync();
      if (r === 'blocked') arm();
    };
    sync();
    window.addEventListener('popstate', onPop);
    const unsub = subscribeStore(sync);
    return () => { window.removeEventListener('popstate', onPop); unsub(); };
  }, [ready]);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      const ui = getStore().ui;
      if (ui.screen === 'title') return false; // exit app
      if (ui.screen === 'result' || ui.screen === 'upgrade') return true; // finish the flow with the on-screen button
      if (ui.screen === 'road') { inAppBack(); return true; } // its menu first, then Home
      if (ui.screen === 'world') { if (!back()) go('map', { reset: true }); return true; }
      if (ui.screen === 'round') {
        const run = getStore().game.run;
        if (run?.mode === 'practice') actions.quitPractice(); else go('map', { reset: true });
        return true;
      }
      return inAppBack() !== 'root'; // same rules as the edge swipe and the browser back button
    });
    return () => sub.remove();
  }, []);
  if (!(fontsLoaded || fontError) || !ready) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaProvider>
      <View style={[styles.outer, { backgroundColor: C.bgDeep }]} key={themeId}>
        {frame.tablet && !wide ? <Sky style={StyleSheet.absoluteFill} /> : null}
        <View style={[styles.phone, { backgroundColor: C.bg }, frame.tablet ? { maxWidth: wide ? 100000 : frame.col, ...(wide ? null : tabletEdge) } : null]}>
          <FrameContext.Provider value={frame}>
          <ErrorBoundary>
            <Router />
          </ErrorBoundary>
          <Toast />
          <PushPrompt />
          <RestoreSaveModal visible={!!restoreOpen} onClose={() => setUi({ restoreOpen: false })} />
          <InterstitialOverlay />
          </FrameContext.Provider>
        </View>
      </View>
      <StatusBar style={THEME_DARK ? 'light' : 'dark'} />
    </SafeAreaProvider>
  );
}

/** iPad: a faint neon edge so the column reads as the game's stage on the sky behind it. */
const tabletEdge = Platform.OS === 'web' ? ({ boxShadow: '0 0 40px rgba(0,0,0,0.55), 0 0 0 1px rgba(120,90,255,0.18)' } as any) : null;

const styles = StyleSheet.create({
  outer: { flex: 1, backgroundColor: C.bgDeep, alignItems: 'center' },
  phone: { flex: 1, width: '100%', maxWidth: Platform.OS === 'web' ? MAX_W : undefined, overflow: 'hidden', backgroundColor: C.bg },
});
