/**
 * The destinations list (David, Nov 25 11:05 PM: "Have the destinations list when you touch the next stop"): every town on
 * the Road to Riches in order, the wealth it takes, reached / current / locked, and the rides each one unlocks.
 * Opens from the next-stop bar in Price Ride (between questions; the run holds while it is open) and from the Home tile.
 */
import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, Pressable, ScrollView, Animated, Easing } from 'react-native';
import { useWindowDimensions } from './frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ZONES, RIDES } from '../road/road';
import { TIERS } from '../game/tiers';
import { formatShort } from '../game/format';
import { F } from './theme';
import { t } from '../i18n';

const usd = (v: number) => { const s = formatShort(v); return s.startsWith('$') ? s : `$${s}`; };
const CYAN = '#22E6FF', GOLD = '#FFD23F', PURPLE = '#8B5CFF', DIM = '#A99BD6';

export type Anchor = { x: number; y: number; w: number; h: number };
/** a Pressable that reports its on-screen rect, so the list can grow out of it (David, Nov 25 11:47 PM) */
export function AnchorPress({ onOpen, children, ...rest }: { onOpen: (a: Anchor | null) => void; children: React.ReactNode; [k: string]: any }) {
  const ref = useRef<any>(null);
  return (
    <Pressable ref={ref} {...rest} onPress={() => { const n = ref.current; if (n?.measureInWindow) n.measureInWindow((x: number, y: number, w: number, h: number) => onOpen({ x, y, w, h })); else onOpen(null); }}>
      {children}
    </Pressable>
  );
}

export function DestinationsSheet({ fortune, onClose, anchor }: { fortune: number; onClose: () => void; anchor?: Anchor | null }) {
  const ins = useSafeAreaInsets(); const { width: W, height: H } = useWindowDimensions();
  const cur = TIERS.reduce((k, t, i) => (fortune >= t.threshold ? i : k), 0);
  // a popover that grows from the card / bar you tapped: below it when there is room, else above it; scrolls inside
  const pw = Math.min(W - 24, 380);
  const a = anchor ?? { x: (W - pw) / 2, y: ins.top + 60, w: pw, h: 0 };
  const left = Math.max(12, Math.min(W - 12 - pw, a.x + a.w / 2 > W / 2 ? a.x + a.w - pw : a.x));
  const below = H - (a.y + a.h) - ins.bottom - 18, above = a.y - ins.top - 18; const down = below >= 300 || below >= above;
  const maxH = Math.max(200, (down ? below : above) - 6);
  const ox = Math.max(0, Math.min(pw, a.x + a.w / 2 - left));
  const k = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(k, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(); }, []);
  const pos: any = down ? { top: a.y + a.h + 6 } : { bottom: H - a.y + 6 };
  return (
    <Modal transparent animationType="none" visible onRequestClose={onClose}>
      <Pressable testID="dest-backdrop" onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(5,2,15,0.45)' }}>
        <Animated.View testID="dest-sheet" style={[{ position: 'absolute', left, width: pw, maxHeight: maxH, borderRadius: 18, borderWidth: 1.5, borderColor: CYAN, backgroundColor: 'rgba(14,6,36,0.97)', paddingTop: 10, paddingBottom: 10, overflow: 'hidden' }, pos,
          { opacity: k, transform: [{ scale: k.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }], transformOrigin: `${ox}px ${down ? 0 : '100%'}` } as any]}>
          <Pressable onPress={() => {}} style={{ flexShrink: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingLeft: 14, paddingRight: 8, marginBottom: 8 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 2, color: GOLD }}>{t('THE ROAD TO RICHES')}</Text>
              <Text style={{ fontFamily: F.black, fontSize: 20, color: '#fff' }}>{t('DESTINATIONS')}</Text>
            </View>
            <Pressable testID="dest-close" accessibilityRole="button" accessibilityLabel={t('Close')} onPress={onClose} hitSlop={8} style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 1.5, borderColor: PURPLE, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontFamily: F.hud, fontSize: 15, color: '#fff' }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 10, gap: 6 }}>
            {ZONES.map((z, i) => {
              const st = i < cur ? 'reached' : i === cur ? 'current' : 'locked'; const col = st === 'current' ? CYAN : st === 'reached' ? '#4CD07D' : DIM;
              const rides = RIDES.filter((r) => r.tier === i).map((r) => (r.threshold > TIERS[i].threshold ? t('{ride} at {amount}', { ride: r.label, amount: usd(r.threshold) }) : r.label)).join(' · ');
              return (
                <View key={z.id} testID={`dest-${z.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: st === 'current' ? CYAN : 'rgba(139,92,255,0.35)', backgroundColor: st === 'current' ? 'rgba(20,60,90,0.6)' : 'rgba(255,255,255,0.03)', paddingHorizontal: 10, paddingVertical: 8 }}>
                  <Text testID={`dest-${z.id}-${st}`} style={{ width: 22, textAlign: 'center', fontFamily: F.hud, fontSize: 15, color: col }}>{st === 'reached' ? '✓' : st === 'current' ? '●' : '🔒'}</Text>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: st === 'locked' ? '#D9D0F5' : '#fff' }}>{z.name}{st === 'current' ? '  · ' + t('YOU ARE HERE') : ''}</Text>
                    {!!rides && <Text numberOfLines={2} style={{ fontFamily: F.body, fontSize: 11, color: DIM, marginTop: 1 }}>{t('Unlocks {rides}', { rides })}</Text>}
                  </View>
                  <Text style={{ fontFamily: F.hud, fontSize: 13, color: st === 'locked' ? GOLD : col }}>{usd(TIERS[i].threshold)}</Text>
                </View>
              );
            })}
          </ScrollView>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}
