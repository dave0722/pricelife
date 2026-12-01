/**
 * Automatic neon opt-in pop-up: Allow (Chrome / Android / iOS Home Screen),
 * Add-to-Home-Screen steps (iPhone Safari tab), or an "open in Safari/Chrome"
 * hint in in-app browsers. "Not now" is remembered in localStorage and re-asked
 * at most once every three days. Already subscribed or permission-denied: never shown.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { useStore, toast } from '../store/game';
import { C, F } from '../ui/theme';
import { NeonButton, NeonCard, NeonText } from '../ui/neon/kit';
import { Icon } from '../ui/neon/icons';
import { boxGlow, hexA } from '../ui/neon/glow';
import { sfx, haptic } from '../ui/feedback';
import { IS_E2E } from '../store/clock';
import { SITE_URL } from '../game/share';
import { PUSH_MORNING } from './config';
import {
  e2ePushFlag,
  forDevice,
  isInAppBrowser,
  needsHomeScreenHint,
  preferredBrowserName,
  promptKind,
} from './capability';
import { markPromptDismissed, shouldOfferPrompt } from './promptState';
import { canShowPushPrompt, finishedGameCount } from '../game/firstVisit';
import { disablePush, enablePush, getPushStatus, syncPushIfGranted, type PushStatus } from './client';
import { t as tx } from '../i18n';

export const HOMESCREEN_HINT =
  tx('On iPhone, add PriceLife to your Home Screen to get reminders. Tap the Share button, then Add to Home Screen. Open the new icon, then turn reminders on.');

export const OPEN_SAFARI_HINT =
  tx('On iPhone, open PriceLife in Safari, then add it to your Home Screen to get daily reminders.');

type Mode = 'hidden' | 'allow' | 'homescreen' | 'open-safari' | 'inapp' | 'banner';

function shotToMode(shot: string | null): Mode | null {
  if (shot === 'prompt' || shot === 'allow' || shot === 'standalone') return 'allow';
  if (shot === 'homescreen' || shot === 'open-safari' || shot === 'inapp' || shot === 'banner') return shot;
  return null;
}

export function PushPrompt() {
  const screen = useStore((s) => s.ui.screen);
  const finishedGames = useStore((s) => finishedGameCount({ runs: s.game.stats.runs, holPlays: s.game.hol?.plays ?? 0 }));
  const [mode, setMode] = useState<Mode>('hidden');
  const dismissed = useRef(false);
  const ins = useSafeAreaInsets();

  useEffect(() => {
    if (dismissed.current) return;
    const forced = shotToMode(e2ePushFlag('pushShot'));
    if (forced) { setMode(forced); return; }
    // Never auto-open during e2e (would block existing tests).
    if (IS_E2E || Platform.OS !== 'web') { setMode('hidden'); return; }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void (async () => {
      await syncPushIfGranted();
      if (cancelled || dismissed.current) return;
      const status = await getPushStatus();
      if (cancelled || dismissed.current) return;
      if (status === 'on' || status === 'denied' || status === 'unsupported') { setMode('hidden'); return; }
      if (!shouldOfferPrompt()) { setMode('hidden'); return; }
      const kind = promptKind();
      if (kind === 'none') { setMode('hidden'); return; }
      // Never before the first finished game, and never on the result itself (David, first-visit).
      if (!canShowPushPrompt({ screen, finishedGames })) return;
      timer = setTimeout(() => { if (!cancelled && !dismissed.current) setMode(kind); }, 1800);
    })();
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [screen, finishedGames]);

  if (mode === 'hidden') return null;
  if (mode === 'banner') return <NotificationBanner top={ins.top} />;

  const dismiss = () => {
    dismissed.current = true;
    markPromptDismissed();
    setMode('hidden');
  };

  const onAllow = async () => {
    sfx('tap'); haptic('tap');
    if (needsHomeScreenHint() || e2ePushFlag('pushIos') === '1' || mode === 'homescreen' || mode === 'open-safari') {
      setMode(mode === 'open-safari' ? 'open-safari' : 'homescreen');
      return;
    }
    if (isInAppBrowser() || e2ePushFlag('pushInApp') === '1' || mode === 'inapp') {
      setMode('inapp');
      return;
    }
    const status = await enablePush();
    if (status === 'needs-homescreen') { setMode('homescreen'); return; }
    if (status === 'in-app') { setMode('inapp'); return; }
    markPromptDismissed();
    setMode('hidden');
  };

  if (mode === 'homescreen') return <HomescreenCard onDismiss={dismiss} />;
  if (mode === 'open-safari') return <OpenSafariCard onDismiss={dismiss} />;
  if (mode === 'inapp') return <InAppCard onDismiss={dismiss} />;

  return (
    <View style={styles.wrap} testID="push-prompt" accessibilityViewIsModal>
      <Pressable style={styles.dim} onPress={() => { sfx('tap'); dismiss(); }} accessibilityLabel={tx('Not now')} />
      <NeonCard color={C.gold} style={styles.card} testID="push-prompt-card">
        <Icon name="bell" size={28} color={C.gold} stroke={2.2} />
        <NeonText size={22} color="#fff" style={{ marginTop: 10 }} testID="push-prompt-title">{tx('Never miss a Daily')}</NeonText>
        <Text style={styles.body} testID="push-prompt-body">{tx('Get a daily reminder when the new Daily Ladder drops.')}</Text>
        <NeonButton title={tx('Allow')} variant="gold" size="md" onPress={() => { void onAllow(); }} testID="btn-push-yes" style={{ alignSelf: 'stretch' }} />
        <Pressable onPress={() => { sfx('tap'); dismiss(); }} testID="btn-push-later" accessibilityRole="button" accessibilityLabel={tx('Not now')} style={{ marginTop: 12, padding: 8 }}>
          <Text style={styles.later}>{tx('Not now')}</Text>
        </Pressable>
      </NeonCard>
    </View>
  );
}

function HomescreenCard({ onDismiss }: { onDismiss: () => void }) {
  return (
    <View style={styles.wrap} testID="push-homescreen-hint" accessibilityViewIsModal>
      <Pressable style={styles.dim} onPress={() => { sfx('tap'); onDismiss(); }} accessibilityLabel={tx('Close')} />
      <NeonCard color={C.glowA} style={styles.card} testID="push-homescreen-card">
        <NeonText size={20} color="#fff" style={{ textAlign: 'center' }} testID="push-homescreen-title">{tx('Add PriceLife to your Home Screen')}</NeonText>
        <Text style={styles.body} testID="push-homescreen-body">{tx('to get daily reminders. Two taps:')}</Text>
        <View style={styles.steps} testID="push-homescreen-steps">
          <View style={styles.step} testID="push-step-share">
            <View style={styles.stepGlyph}><ShareGlyph /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepNum}>1</Text>
              <Text style={styles.stepText}>{tx('Tap the Share button')}</Text>
            </View>
          </View>
          <View style={styles.step} testID="push-step-add">
            <View style={styles.stepGlyph}><AddGlyph /></View>
            <View style={{ flex: 1 }}>
              <Text style={styles.stepNum}>2</Text>
              <Text style={styles.stepText}>{tx('Tap Add to Home Screen, then open the new icon')}</Text>
            </View>
          </View>
        </View>
        <NeonButton title={tx('Got it')} variant="cyan" size="md" onPress={() => { sfx('tap'); onDismiss(); }} testID="btn-push-homescreen-ok" style={{ alignSelf: 'stretch' }} />
        <Pressable onPress={() => { sfx('tap'); onDismiss(); }} testID="btn-push-later" accessibilityRole="button" accessibilityLabel={tx('Not now')} style={{ marginTop: 12, padding: 8 }}>
          <Text style={styles.later}>{tx('Not now')}</Text>
        </Pressable>
      </NeonCard>
    </View>
  );
}

function OpenSafariCard({ onDismiss }: { onDismiss: () => void }) {
  return (
    <View style={styles.wrap} testID="push-open-safari" accessibilityViewIsModal>
      <Pressable style={styles.dim} onPress={() => { sfx('tap'); onDismiss(); }} accessibilityLabel={tx('Close')} />
      <NeonCard color={C.glowA} style={styles.card} testID="push-open-safari-card">
        <Icon name="star" size={28} color={C.gold} stroke={2.2} />
        <NeonText size={20} color="#fff" style={{ marginTop: 10, textAlign: 'center' }} testID="push-open-safari-title">{tx('Open in Safari for daily reminders')}</NeonText>
        <Text style={styles.body} testID="push-open-safari-body">{forDevice(OPEN_SAFARI_HINT)}</Text>
        <CopyLinkButton />
        <Pressable onPress={() => { sfx('tap'); onDismiss(); }} testID="btn-push-later" accessibilityRole="button" accessibilityLabel={tx('Not now')} style={{ marginTop: 12, padding: 8 }}>
          <Text style={styles.later}>{tx('Not now')}</Text>
        </Pressable>
      </NeonCard>
    </View>
  );
}

function InAppCard({ onDismiss }: { onDismiss: () => void }) {
  const browser = preferredBrowserName();
  return (
    <View style={styles.wrap} testID="push-inapp-hint" accessibilityViewIsModal>
      <Pressable style={styles.dim} onPress={() => { sfx('tap'); onDismiss(); }} accessibilityLabel={tx('Close')} />
      <NeonCard color={C.glowA} style={styles.card} testID="push-inapp-card">
        <Icon name="star" size={28} color={C.gold} stroke={2.2} />
        <NeonText size={20} color="#fff" style={{ marginTop: 10, textAlign: 'center' }} testID="push-inapp-title">{tx('Open in {browser} for daily reminders', { browser })}</NeonText>
        <Text style={styles.body} testID="push-inapp-body">
          {tx("Reminders can't be turned on inside TikTok, Instagram, or Facebook. Tap ··· and choose Open in {browser}.", { browser })}
        </Text>
        <CopyLinkButton />
        <Pressable onPress={() => { sfx('tap'); onDismiss(); }} testID="btn-push-inapp-ok" accessibilityRole="button" accessibilityLabel={tx('Got it')} style={{ marginTop: 12, padding: 8 }}>
          <Text style={styles.later}>{tx('Got it')}</Text>
        </Pressable>
      </NeonCard>
    </View>
  );
}

function CopyLinkButton() {
  return (
    <NeonButton
      title={tx('Copy pricelife.app')}
      variant="cyan"
      size="md"
      testID="btn-push-copy"
      style={{ alignSelf: 'stretch' }}
      onPress={() => {
        sfx('tap'); haptic('tap');
        void (async () => {
          try {
            const nav: any = globalThis.navigator;
            if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(SITE_URL); toast(tx('Link copied!')); }
            else toast(SITE_URL);
          } catch { toast(SITE_URL); }
        })();
      }}
    />
  );
}

/** Original geometric Share (box + arrow), not a copied vendor icon. */
function ShareGlyph() {
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44" accessibilityLabel={tx('Share')}>
      <Path
        d="M16 17 H12 a6 6 0 0 0-6 6 v11 a6 6 0 0 0 6 6 h20 a6 6 0 0 0 6-6 V23 a6 6 0 0 0-6-6 h-4"
        fill="none"
        stroke={C.glowA}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Path d="M22 6 v20" stroke={C.glowA} strokeWidth={2.2} strokeLinecap="round" />
      <Path d="M15 13 l7-7 7 7" fill="none" stroke={C.glowA} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Plus on a rounded square — "Add to Home Screen", original mark. */
function AddGlyph() {
  return (
    <Svg width={44} height={44} viewBox="0 0 44 44" accessibilityLabel={tx('Add to Home Screen')}>
      <Rect x={6} y={6} width={32} height={32} rx={8} fill="none" stroke={C.gold} strokeWidth={2.2} />
      <Path d="M22 14 v16 M14 22 h16" stroke={C.gold} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

function NotificationBanner({ top }: { top: number }) {
  return (
    <View pointerEvents="none" style={[styles.bannerWrap, { paddingTop: Math.max(top, 12) }]} testID="push-banner-shot">
      <View style={[styles.banner, boxGlow('#000', 16, 0.35)]}>
        <Image source={require('../../assets/icon-192.png')} style={styles.bannerIcon} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={styles.bannerApp}>PRICELIFE</Text>
            <Text style={styles.bannerWhen}>{tx('now')}</Text>
          </View>
          <Text style={styles.bannerTitle} numberOfLines={1}>{PUSH_MORNING.title}</Text>
          <Text style={styles.bannerBody} numberOfLines={3}>{PUSH_MORNING.body}</Text>
        </View>
      </View>
    </View>
  );
}

/** Settings row: live toggle, or a hint instead of a dead button. */
export function PushSettingsRow() {
  const [status, setStatus] = useState<PushStatus>('off');
  const [busy, setBusy] = useState(false);
  useEffect(() => { void getPushStatus().then(setStatus); }, []);

  if (status === 'unsupported') return null;
  if (status === 'in-app') {
    const browser = preferredBrowserName();
    return (
      <View testID="push-inapp-hint" style={{ marginTop: 8, marginBottom: 4 }}>
        <Text style={styles.settingsLabel}>{tx('Daily reminders')}</Text>
        <Text style={styles.hint} testID="push-settings-hint">
          {tx("Open PriceLife in {browser} to turn on daily reminders. They can't be enabled inside TikTok, Instagram, or Facebook.", { browser })}
        </Text>
      </View>
    );
  }
  if (status === 'needs-homescreen') {
    const hint = e2ePushFlag('pushIos') === '1' || needsHomeScreenHint()
      ? (promptKind() === 'open-safari' ? OPEN_SAFARI_HINT : HOMESCREEN_HINT)
      : HOMESCREEN_HINT;
    return (
      <View testID="push-homescreen-hint" style={{ marginTop: 8, marginBottom: 4 }}>
        <Text style={styles.settingsLabel}>{tx('Daily reminders')}</Text>
        <Text style={styles.hint} testID="push-settings-hint">{forDevice(hint)}</Text>
      </View>
    );
  }
  const on = status === 'on';
  const denied = status === 'denied';
  return (
    <View testID="push-settings" style={{ marginTop: 4 }}>
      <Pressable
        testID="toggle-push"
        accessibilityRole="switch"
        accessibilityLabel={tx('Daily reminders')}
        accessibilityState={{ checked: on, disabled: denied || busy }}
        aria-checked={on}
        disabled={denied || busy}
        onPress={async () => {
          if (busy || denied) return;
          sfx('tap'); haptic('tap');
          setBusy(true);
          if (on) { await disablePush(); markPromptDismissed(); setStatus('off'); }
          else {
            const next = await enablePush();
            markPromptDismissed();
            setStatus(next);
          }
          setBusy(false);
        }}
        style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}
      >
        <Icon name="bell" size={22} color={on ? C.glowA : C.textDim} stroke={2.2} />
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.settingsLabel}>{tx('Daily reminders')}</Text>
        </View>
        <View style={[{ width: 50, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: on ? C.glowA : 'rgba(185,192,224,0.4)', backgroundColor: on ? hexA(C.glowA, 0.22) : 'transparent', justifyContent: 'center' }, on ? boxGlow(C.glowA, 8, 0.6) : null]}>
          <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: on ? C.glowA : '#C9CEE8', marginLeft: on ? 25 : 3 }} />
        </View>
      </Pressable>
      <Text style={styles.hint} testID="push-settings-note">
        {denied
          ? tx('Notifications are blocked in this browser. You can allow them in the site settings, then come back and turn this on.')
          : tx("A morning ping when today's Daily Ladder is ready. If you haven't played yet, a gentle evening nudge.")}
      </Text>
    </View>
  );
}

const FILL = { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 };
const styles = StyleSheet.create({
  wrap: { ...FILL, zIndex: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, backgroundColor: 'rgba(6, 2, 20, 0.78)' },
  dim: { ...FILL, width: '100%', height: '100%' },
  card: { width: '100%', maxWidth: 360, alignItems: 'center', paddingVertical: 22, paddingHorizontal: 18 },
  body: { fontFamily: F.body, fontSize: 15, lineHeight: 22, color: 'rgba(255,255,255,0.88)', textAlign: 'center', marginTop: 8, marginBottom: 18 },
  later: { fontFamily: F.bodyHeavy, fontSize: 15, color: 'rgba(185,192,224,0.9)', textAlign: 'center' },
  steps: { width: '100%', gap: 10, marginBottom: 18 },
  step: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 10, borderWidth: 1, borderColor: 'rgba(124,238,255,0.18)' },
  stepGlyph: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  stepNum: { fontFamily: F.hud, fontSize: 11, letterSpacing: 1, color: C.glowA },
  stepText: { fontFamily: F.bodyHeavy, fontSize: 15, color: '#fff', marginTop: 2 },
  settingsLabel: { fontFamily: F.bodyHeavy, fontSize: 16, color: C.text },
  hint: { fontFamily: F.body, fontSize: 12, lineHeight: 17, color: C.textDim, opacity: 0.9, marginTop: 2, marginBottom: 8 },
  bannerWrap: { ...FILL, zIndex: 50, alignItems: 'center', paddingHorizontal: 12 },
  banner: { width: '100%', maxWidth: 370, flexDirection: 'row', gap: 10, backgroundColor: 'rgba(28, 28, 30, 0.94)', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  bannerIcon: { width: 38, height: 38, borderRadius: 9 },
  bannerApp: { fontFamily: F.hud, fontSize: 11, letterSpacing: 0.6, color: 'rgba(255,255,255,0.6)' },
  bannerWhen: { fontFamily: F.body, fontSize: 11, color: 'rgba(255,255,255,0.45)' },
  bannerTitle: { fontFamily: F.bodyHeavy, fontSize: 14, color: '#fff', marginTop: 1 },
  bannerBody: { fontFamily: F.body, fontSize: 13, lineHeight: 17, color: 'rgba(255,255,255,0.84)', marginTop: 1 },
});
