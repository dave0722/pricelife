import React from 'react';
import { View, ImageBackground, StyleSheet, ScrollView, StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BackButton, Chip } from './components';
import { UI } from './assets';
import { C } from './theme';
import { useStore, back, go } from '../store/game';
import { playerStatus } from '../game/progress';
import { displayedStreak, claimableChallenges } from '../game/state';
import { now } from '../store/clock';
import { Sky, TopBar, TabBar, FooterScene, StatusPill, NeonHeading } from './neon/kit';
import type { IconName } from './neon/icons';
import { useBottomInset } from './bottomInset';
import { AnchorAdBanner, useAnchorAdHeight } from '../revenue/AnchorAd';
import { t } from '../i18n';

export function Background({ image, children }: { image?: any; rays?: boolean; children?: React.ReactNode }) {
  if (image) return <ImageBackground source={image} resizeMode="cover" style={StyleSheet.absoluteFill}>{children}</ImageBackground>;
  return <Sky>{children}</Sky>;
}

export function FortuneChip({ testID = 'fortune' }: { testID?: string }) {
  const st = playerStatus(useStore((s) => s.game));
  return <Chip icon={UI.coin} text={st.coinsLabel} testID={testID} accessibilityLabel={t('Wealth {amount}', { amount: st.coinsLabel })} />;
}

export function StreakChip() {
  const g = useStore((s) => s.game);
  const n = displayedStreak(g, now());
  return <Chip icon={UI.fire} text={`${n}`} testID="streak" accessibilityLabel={t('{n} day streak', { n })} />;
}

export function useTabBadges() {
  const n = useStore((s) => claimableChallenges(s.game, now()).length);
  return n ? { challenges: n } : undefined;
}

/**
 * Neon screen frame: night-sky gradient, top bar (back chevron or ≡, wordmark, status pill), glowing heading,
 * optional painted skyline footer and bottom tab bar.
 */
export function ScreenShell({ children, title, ribbonColor, image, onBack, scroll, right, testID, contentStyle, noHeader, transparent, titleSize, tab, footer, titleIcon, titleColor, menu }: {
  children: React.ReactNode; title?: string; ribbonColor?: 'purple' | 'green' | 'gold' | 'pink'; image?: any; onBack?: (() => void) | false; scroll?: boolean; right?: React.ReactNode; testID?: string; contentStyle?: StyleProp<ViewStyle>; noHeader?: boolean;
  transparent?: boolean; titleSize?: number;
  /** show the bottom tab bar with this tab active */ tab?: string;
  /** painted skyline footer height (0/undefined = none) */ footer?: number;
  titleIcon?: IconName; titleColor?: string;
  /** left slot shows ≡ (profile) instead of the back chevron */ menu?: boolean;
}) {
  const ins = useSafeAreaInsets();
  const badges = useTabBadges();
  const bottom = useBottomInset(); // safe area or a host corner badge (Netlify), whichever is taller
  const adH = useAnchorAdHeight();
  const padB = tab ? 12 + adH : 16 + bottom;
  const body = scroll ? (
    <ScrollView style={{ flex: 1, overscrollBehavior: 'none' } as any} bounces={false} alwaysBounceVertical={false} overScrollMode="never" contentContainerStyle={[{ paddingHorizontal: 18, paddingTop: 6, paddingBottom: padB + (footer ? footer * 0.5 : 24) }, contentStyle]} showsVerticalScrollIndicator={false}>{children}</ScrollView>
  ) : (
    <View style={[{ flex: 1, paddingHorizontal: 18, paddingBottom: padB }, contentStyle]}>{children}</View>
  );
  const col = titleColor ?? (ribbonColor === 'pink' ? C.glowB : ribbonColor === 'green' ? C.win : ribbonColor === 'gold' ? C.gold : C.glowA);
  const left = menu ? undefined : onBack === false ? <View /> : <BackButton onPress={onBack || (() => { back() || go('map', { reset: true }); })} />;
  return (
    <View style={{ flex: 1 }} testID={testID}>
      {!transparent && <Background image={image} />}
      {footer ? <FooterScene height={footer + (tab ? 0 : Math.max(ins.bottom, bottom))} /> : null}
      {!noHeader && <TopBar left={left} right={right === undefined ? <StatusPill /> : right} />}
      {title ? <View style={{ marginTop: 2, marginBottom: 8, paddingHorizontal: 16 }}><NeonHeading title={title} color={col} icon={titleIcon} testID="screen-title" size={titleSize ?? 24} /></View> : null}
      {body}
      {tab ? <AnchorAdBanner /> : null}
      {tab ? <TabBar active={tab} badge={badges} /> : null}
    </View>
  );
}
export { StatusPill };
