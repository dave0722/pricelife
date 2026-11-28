/**
 * Mock / labeled interstitial overlay used when ?adsMock= is on and the flag is off.
 * Live AdSense H5 ads use the official adBreak overlay instead.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { C, F } from '../ui/theme';
import { Icon } from '../ui/neon/icons';
import { sfx, haptic } from '../ui/feedback';
import {
  ANCHOR_CLOSE_HIT, closeMockInterstitial, getMockInterstitial, subscribeMockInterstitial,
} from './ads';
import { t as tx } from '../i18n';

export function InterstitialOverlay() {
  const [, bump] = useState(0);
  useEffect(() => subscribeMockInterstitial(() => bump((n) => n + 1)), []);
  const pending = getMockInterstitial();
  if (!pending) return null;
  return (
    <View testID="interstitial-ad" nativeID="interstitial-ad" style={styles.wrap} accessibilityViewIsModal accessibilityLabel={tx('Advertisement')}>
      <View style={styles.card}>
        <View style={styles.badge}><Text style={styles.badgeText}>{tx('Ad')}</Text></View>
        <Pressable
          testID="btn-interstitial-close"
          accessibilityRole="button"
          accessibilityLabel={tx('Close ad')}
          onPress={() => { sfx('tap'); haptic('tap'); closeMockInterstitial('dismissed'); }}
          style={({ pressed }) => [styles.close, { opacity: pressed ? 0.7 : 1 }]}
        >
          <View style={styles.closeRing}>
            <Icon name="cross" size={14} color="#fff" stroke={2.4} />
          </View>
        </Pressable>
        <Text testID="interstitial-ad-title" style={styles.title}>{tx('Advertisement')}</Text>
        <Text style={styles.sub}>{tx('Placeholder preview — not a live ad')}</Text>
        <View style={styles.art}>
          <Text style={styles.artTitle}>{tx('Ad placeholder')}</Text>
          <Text style={styles.artSub}>{tx('Interstitial after every 5 rounds')}</Text>
        </View>
        <Pressable
          testID="btn-interstitial-continue"
          accessibilityRole="button"
          accessibilityLabel={tx('Continue')}
          onPress={() => { sfx('tap'); haptic('tap'); closeMockInterstitial('viewed'); }}
          style={({ pressed }) => [styles.cta, { opacity: pressed ? 0.85 : 1 }]}
        >
          <Text style={styles.ctaText}>{tx('Continue')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(8,11,36,0.78)', alignItems: 'center', justifyContent: 'center', zIndex: 80, elevation: 80, paddingHorizontal: 22 },
  card: { width: '100%', maxWidth: 360, backgroundColor: C.tabBar, borderRadius: 22, borderWidth: 2, borderColor: C.glowA, paddingHorizontal: 18, paddingTop: 22, paddingBottom: 16 },
  badge: { position: 'absolute', top: 14, left: 14, backgroundColor: C.gold, borderRadius: 5, paddingHorizontal: 7, paddingVertical: 2 },
  badgeText: { fontFamily: F.hud, fontSize: 11, color: '#3B1C00' },
  close: { position: 'absolute', top: 6, right: 6, width: ANCHOR_CLOSE_HIT, height: ANCHOR_CLOSE_HIT, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  closeRing: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.75)', alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: F.bold, fontSize: 20, color: '#fff', textAlign: 'center', marginTop: 8 },
  sub: { fontFamily: F.body, fontSize: 13, color: C.textDim, textAlign: 'center', marginTop: 4 },
  art: { marginTop: 16, height: 120, borderRadius: 14, backgroundColor: 'rgba(18,26,58,0.95)', borderWidth: 1, borderColor: 'rgba(34,230,255,0.35)', alignItems: 'center', justifyContent: 'center' },
  artTitle: { fontFamily: F.bold, fontSize: 16, color: '#fff' },
  artSub: { fontFamily: F.body, fontSize: 12, color: C.textDim, marginTop: 4 },
  cta: { marginTop: 14, height: 44, borderRadius: 12, backgroundColor: C.glowA, alignItems: 'center', justifyContent: 'center' },
  ctaText: { fontFamily: F.hud, fontSize: 15, color: '#071018', letterSpacing: 0.8, textTransform: 'uppercase' },
});
