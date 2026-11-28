/**
 * Reserved bottom-anchor slot. Sits immediately above the tab bar on menu
 * screens and never covers those buttons. Hidden during a round, a timer,
 * or a 1v1 match. See ads.ts for why this is a display unit, not an
 * auto-anchor overlay, and for the show / close / cooldown rules.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Platform } from 'react-native';
import { useStore } from '../store/game';
import { C, F } from '../ui/theme';
import { Icon } from '../ui/neon/icons';
import { sfx, haptic } from '../ui/feedback';
import {
  ANCHOR_AD_HEIGHT, ANCHOR_CLOSE_HIT, adsLive, closeAnchor, fillAnchorAdSlot,
  hydrateAnchorFromStorage, isAnchorMock, isAnchorVisible,
} from './ads';
import { t as tx } from '../i18n';

let hydrated = false;

export function useAnchorAd() {
  const screen = useStore((s) => s.ui.screen);
  const [, bump] = useState(0);
  useEffect(() => {
    if (!hydrated) { hydrateAnchorFromStorage(); hydrated = true; }
    const id = setInterval(() => bump((n) => n + 1), 250);
    return () => clearInterval(id);
  }, []);
  const t = Date.now();
  const visible = isAnchorVisible(screen, t);
  return {
    visible,
    height: visible ? ANCHOR_AD_HEIGHT : 0,
    mock: isAnchorMock(),
    close() {
      closeAnchor(Date.now());
      bump((n) => n + 1);
    },
  };
}

/** Height to reserve above the tab bar (0 when the slot is hidden). */
export function useAnchorAdHeight(): number {
  return useAnchorAd().height;
}

export function AnchorAdBanner() {
  const { visible, mock, close } = useAnchorAd();
  useEffect(() => {
    if (!visible || mock || !adsLive() || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const el = document.getElementById('pricelife-anchor-ad-slot');
    if (el) fillAnchorAdSlot(el);
  }, [visible, mock]);
  if (!visible) return null;
  return (
    <View
      testID="anchor-ad"
      accessibilityLabel={tx('Advertisement')}
      style={{
        height: ANCHOR_AD_HEIGHT,
        backgroundColor: C.tabBar,
        borderTopWidth: 1,
        borderTopColor: 'rgba(34,230,255,0.18)',
        flexDirection: 'row',
        alignItems: 'center',
      }}
    >
      <View style={{ flex: 1, height: '100%', justifyContent: 'center' }}>
        {mock || !adsLive() ? <AnchorPlaceholder /> : (
          <View nativeID="pricelife-anchor-ad-slot" testID="anchor-ad-slot" style={{ flex: 1 }} />
        )}
      </View>
      <Pressable
        testID="btn-anchor-ad-close"
        accessibilityRole="button"
        accessibilityLabel={tx('Close ad')}
        onPress={() => { sfx('tap'); haptic('tap'); close(); }}
        hitSlop={4}
        style={({ pressed }) => ({
          width: ANCHOR_CLOSE_HIT,
          height: ANCHOR_CLOSE_HIT,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <View
          style={{
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 1.5,
            borderColor: 'rgba(255,255,255,0.75)',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="cross" size={12} color="#fff" stroke={2.4} />
        </View>
      </Pressable>
    </View>
  );
}

function AnchorPlaceholder() {
  return (
    <View testID="anchor-ad-placeholder" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 4 }}>
      <View style={{ backgroundColor: C.gold, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, marginRight: 8 }}>
        <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#3B1C00' }}>{tx('Ad')}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.bold, fontSize: 12, color: '#fff' }}>{tx('Advertisement')}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 10, color: C.textDim }} numberOfLines={1}>{tx('Placeholder preview — not a live ad')}</Text>
      </View>
    </View>
  );
}
