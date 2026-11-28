/**
 * Higher or Lower UI pieces shared by solo and the 1v1 (same art + motion language as the rest of the game):
 * neon item cards with the character hover, up / down arrow buttons whose arrow zooms off in its direction, a price
 * count-up reveal, heart lives, the live streak chip and the milestone flourish. Transform / opacity only; every
 * animation collapses to an instant state change with Reduced motion (in-game setting or the OS preference).
 */
import React from 'react';
import { View, Text, Image, Pressable, StyleSheet } from 'react-native';
import { C, F } from '../theme';
import { NeonCard, hexA, boxGlow, textGlow } from '../neon/kit';
import { Icon } from '../neon/icons';
import { HoverItem } from '../neon/HoverItem';
import { kf, web, SPRING, PulseRing, CoinBurst, useReduced } from '../neon/motion';
import { CountUp } from '../fx';
import { ITEM_IMG } from '../itemImages';
import { formatMoney } from '../../game/format';
import { PRICE_TYPE_LABEL, Item } from '../../game/items';
import type { HolDir } from '../../game/holRules';
import { t as tx } from '../../i18n';

export const HOL_UP = '#39FF6A';
export const HOL_DOWN = '#FF3FD0';
const EASE_ZOOM = 'cubic-bezier(.2,.75,.25,1)';

export function useHolReduced() {
  const setting = useReduced();
  const os = web && typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  return setting || os;
}

/** Count-up label: whole dollars while counting (no cent flicker), the exact formatted price at the end. */
export function priceFmt(to: number) { return (v: number) => (v === to ? formatMoney(to) : formatMoney(v >= 100 ? Math.round(v) : Math.round(v * 100) / 100)); }

export type CardVerdict = 'right' | 'wrong' | null;
/**
 * One item: floating art on the left, name + price on the right. `price` null = the mystery item ("?");
 * `reveal` = count the price up (ms) once it is known.
 */
export function HolItemCard({ item, price, reveal, verdict, img, testID, enter, shiftDist = 0, compact }: {
  item: Item; price: number | null; reveal?: number; verdict: CardVerdict; img: number; testID: string; enter?: 'shift' | 'rise' | null; shiftDist?: number; compact?: boolean;
}) {
  const reduced = useHolReduced();
  const col = verdict === 'right' ? C.win : verdict === 'wrong' ? C.lose : price == null ? C.glowB : C.glowA;
  const enterAnim = reduced || !enter ? null
    : enter === 'shift' ? kf({ '0%': { transform: [{ translateY: shiftDist }] }, '100%': { transform: [{ translateY: 0 }] } }, 520, { ease: SPRING.smooth })
    : kf({ '0%': { opacity: 0, transform: [{ translateY: 40 }, { scale: 0.96 }] }, '100%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] } }, 560, { delay: 60, ease: SPRING.gentle });
  const shake = verdict === 'wrong' && !reduced ? kf({ '0%': { transform: [{ translateX: 0 }] }, '20%': { transform: [{ translateX: -7 }] }, '40%': { transform: [{ translateX: 6 }] }, '60%': { transform: [{ translateX: -4 }] }, '80%': { transform: [{ translateX: 2 }] }, '100%': { transform: [{ translateX: 0 }] } }, 380, { ease: 'ease-out' }) : null;
  const glowPulse = verdict === 'right' && !reduced ? kf({ '0%': { transform: [{ scale: 1 }] }, '40%': { transform: [{ scale: 1.025 }] }, '100%': { transform: [{ scale: 1 }] } }, 420, { ease: SPRING.bouncy }) : null;
  const priceSize = compact ? 22 : 26;
  return (
    <View style={enterAnim} testID={testID}>
      <View style={[shake, glowPulse]}>
        <NeonCard color={col} pad={compact ? 10 : 12} radius={18} style={[{ flexDirection: 'row', alignItems: 'center', minHeight: img + (compact ? 18 : 26) }, web ? { transition: 'border-color 220ms ease, box-shadow 260ms ease' } as any : null]}>
          <View style={{ width: img, height: img, alignItems: 'center', justifyContent: 'center' }}>
            <HoverItem size={img * 0.86} shadowGap={0}>
              <Image source={ITEM_IMG[item.image]} accessibilityLabel={item.name} testID={`${testID}-img`} style={[{ width: img * 0.86, height: img * 0.86 }, web ? { filter: `drop-shadow(0 8px 12px rgba(0,0,0,0.5)) drop-shadow(0 0 10px ${hexA(col, 0.3)})` } as any : null]} />
            </HoverItem>
          </View>
          <View style={{ flex: 1, marginLeft: 12, minWidth: 0 }}>
            <Text testID={`${testID}-name`} numberOfLines={2} style={[{ fontFamily: F.display, fontSize: compact ? 16 : 18, lineHeight: compact ? 20 : 23, color: '#fff' }, textGlow(col, 5, 0.35)]}>{item.name}</Text>
            <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 9.5, letterSpacing: 1, color: C.textDim, marginTop: 2 }}>{PRICE_TYPE_LABEL[item.priceType].toUpperCase()}</Text>
            <View style={{ height: priceSize * 1.3, justifyContent: 'center', marginTop: 2 }}>
              {price == null ? (
                <Text testID={`${testID}-price`} accessibilityLabel={tx('Hidden price')} style={[{ fontFamily: F.display, fontSize: priceSize, color: C.glowB }, textGlow(C.glowB, 8, 0.8), reduced ? null : kf({ '0%': { opacity: 0.55 }, '100%': { opacity: 1 } }, 900, { loop: true, alternate: true, ease: 'ease-in-out' })]}>$ ? ? ?</Text>
              ) : reveal ? (
                <CountUp to={price} from={0} duration={reveal} format={priceFmt(price)} testID={`${testID}-price`} style={[{ fontFamily: F.display, fontSize: priceSize, color: verdict ? col : C.gold, fontVariant: ['tabular-nums'] }, textGlow(verdict ? col : C.gold, 8, 0.8)]} />
              ) : (
                <Text testID={`${testID}-price`} numberOfLines={1} style={[{ fontFamily: F.display, fontSize: priceSize, color: C.gold }, textGlow(C.gold, 8, 0.7)]}>{formatMoney(price)}</Text>
              )}
            </View>
          </View>
          {verdict ? <VerdictBadge right={verdict === 'right'} reduced={reduced} /> : null}
        </NeonCard>
      </View>
    </View>
  );
}
function VerdictBadge({ right, reduced }: { right: boolean; reduced: boolean }) {
  const col = right ? C.win : C.lose;
  return (
    <View testID={right ? 'hol-verdict-right' : 'hol-verdict-wrong'} style={[{ position: 'absolute', right: 10, top: 10, width: 30, height: 30, borderRadius: 15, backgroundColor: hexA(col, 0.18), borderWidth: 2, borderColor: col, alignItems: 'center', justifyContent: 'center' }, boxGlow(col, 10, 0.8),
      reduced ? null : kf({ '0%': { opacity: 0, transform: [{ scale: 0.3 }] }, '100%': { opacity: 1, transform: [{ scale: 1 }] } }, 420, { ease: SPRING.bouncy })]}>
      <Icon name={right ? 'check' : 'cross'} size={16} color={col} stroke={3} />
    </View>
  );
}

/** "VS" divider with the question. */
export function HolVs({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }} pointerEvents="none">
      <View style={{ flex: 1, height: 1, backgroundColor: hexA(C.glowA, 0.25) }} />
      <Text testID="hol-vs-text" style={[{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1.4, color: C.glowA, marginHorizontal: 10 }, textGlow(C.glowA, 5, 0.6)]}>{text}</Text>
      <View style={{ flex: 1, height: 1, backgroundColor: hexA(C.glowA, 0.25) }} />
    </View>
  );
}

/** The two answer buttons. `zoom` = the last tap (dir + a counter so a repeat tap replays the zoom). */
export function HolArrows({ onPick, disabled, zoom, h = 64, picked }: { onPick: (d: HolDir) => void; disabled: boolean; zoom: { dir: HolDir; n: number } | null; h?: number; picked: HolDir | null }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }} testID="hol-arrows">
      <ArrowBtn dir="higher" onPick={onPick} disabled={disabled} zoomN={zoom?.dir === 'higher' ? zoom.n : 0} h={h} dim={picked != null && picked !== 'higher'} />
      <ArrowBtn dir="lower" onPick={onPick} disabled={disabled} zoomN={zoom?.dir === 'lower' ? zoom.n : 0} h={h} dim={picked != null && picked !== 'lower'} />
    </View>
  );
}
function ArrowBtn({ dir, onPick, disabled, zoomN, h, dim }: { dir: HolDir; onPick: (d: HolDir) => void; disabled: boolean; zoomN: number; h: number; dim: boolean }) {
  const reduced = useHolReduced();
  const up = dir === 'higher';
  const col = up ? HOL_UP : HOL_DOWN;
  const sgn = up ? -1 : 1;
  return (
    <View style={{ flex: 1 }}>
      <Pressable testID={up ? 'hol-up' : 'hol-down'} accessibilityRole="button" accessibilityLabel={up ? tx('Higher: costs more') : tx('Lower: costs less')} accessibilityState={{ disabled }} disabled={disabled} onPress={() => onPick(dir)}
        style={({ pressed }) => [{ height: h, borderRadius: 18, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', backgroundColor: pressed ? hexA(col, 0.12) : 'rgba(14,18,50,0.96)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', opacity: dim ? 0.4 : 1, transform: [{ scale: pressed ? 0.96 : 1 }] },
          // no red / green outline or glow lines (David, Nov 21 8:07 PM): colour lives only in the arrow icon
          web ? ({ boxShadow: pressed ? '0 2px 10px rgba(0,0,0,0.45)' : '0 6px 18px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.06)' } as any) : null, web ? { cursor: disabled ? 'default' : 'pointer', transition: `transform 160ms ${SPRING.smooth}, opacity 200ms ease, background-color 160ms ease, box-shadow 200ms ease`, userSelect: 'none', touchAction: 'manipulation' } as any : null]}>
        <View style={{ width: 30, height: 30, alignItems: 'center', justifyContent: 'center' }}>
          {/* the arrow itself flies off when this button was tapped; a fresh one fades back in */}
          <View key={'a' + zoomN} style={zoomN && !reduced ? kf({ '0%': { opacity: 1, transform: [{ translateY: 0 }, { scale: 1 }] }, '55%': { opacity: 1 }, '100%': { opacity: 0, transform: [{ translateY: sgn * 90 }, { scale: 1.9 }] } }, 460, { ease: EASE_ZOOM }) : null}>
            <Icon name={up ? 'up' : 'down'} size={28} color={col} stroke={3} />
          </View>
          {zoomN && !reduced ? <View key={'b' + zoomN} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, kf({ '0%': { opacity: 0, transform: [{ translateY: -sgn * 10 }] }, '100%': { opacity: 1, transform: [{ translateY: 0 }] } }, 260, { delay: 420, ease: SPRING.gentle })]}><Icon name={up ? 'up' : 'down'} size={28} color={col} stroke={3} /></View> : null}
        </View>
        <Text style={{ fontFamily: F.hud, fontSize: 16, letterSpacing: 1, color: '#fff', marginLeft: 8 }}>{up ? tx('HIGHER') : tx('LOWER')}</Text>
      </Pressable>
    </View>
  );
}

/** Heart lives: filled = left. The heart that was just lost shrinks away. */
export function HolLives({ left, total, testID = 'hol-lives', size = 18 }: { left: number; total: number; testID?: string; size?: number }) {
  const reduced = useHolReduced();
  return (
    <View testID={testID} accessible accessibilityLabel={tx('{n} of {total} lives left', { n: left, total })} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
      {Array.from({ length: total }).map((_, i) => {
        const on = i < left;
        return (
          <View key={i + (on ? 'on' : 'off')} testID={on ? `${testID}-on` : `${testID}-off`}
            style={[on ? null : { opacity: 0.32 }, !on && !reduced ? kf({ '0%': { opacity: 1, transform: [{ scale: 1.25 }] }, '100%': { opacity: 0.32, transform: [{ scale: 1 }] } }, 520, { ease: SPRING.smooth }) : null]}>
            <Icon name="heart" size={size} color={on ? C.lose : 'rgba(255,255,255,0.55)'} />
          </View>
        );
      })}
    </View>
  );
}

/** Live streak chip ("🔥 4 IN A ROW"); pops on every step. */
export function HolStreak({ streak, testID = 'hol-streak' }: { streak: number; testID?: string }) {
  const reduced = useHolReduced();
  if (streak <= 0) return <Text testID={testID} style={{ fontFamily: F.hud, fontSize: 11, color: C.textDim }}>{tx('NO STREAK')}</Text>;
  return (
    <View key={streak} style={reduced ? null : kf({ '0%': { transform: [{ scale: 1.3 }] }, '100%': { transform: [{ scale: 1 }] } }, 360, { ease: SPRING.bouncy })}>
      <Text testID={testID} accessibilityLabel={tx('{n} IN A ROW', { n: streak })} style={[{ fontFamily: F.hud, fontSize: 12, color: C.gold }, textGlow(C.gold, 6, 0.7)]}>🔥 {tx('{n} IN A ROW', { n: streak })}</Text>
    </View>
  );
}

/** Milestone flourish: gold ring + a short coin burst + the streak count slammed in, then gone (~1.4 s). */
export function HolMilestone({ streak }: { streak: number }) {
  const reduced = useHolReduced();
  if (reduced) return <View pointerEvents="none" testID="hol-milestone" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Text style={[{ fontFamily: F.display, fontSize: 34, color: C.gold }, textGlow(C.gold, 10, 0.9)]}>{tx('{n} IN A ROW!', { n: streak })}</Text></View>;
  return (
    <View pointerEvents="none" testID="hol-milestone" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, kf({ '0%': { opacity: 1 }, '75%': { opacity: 1 }, '100%': { opacity: 0 } }, 1500, { ease: 'ease-in' })]}>
      <CoinBurst count={18} originY={0.5} testID="hol-milestone-coins" />
      <PulseRing size={190} color={C.gold} ms={900} thick={3} />
      <View style={kf({ '0%': { opacity: 0, transform: [{ scale: 2.2 }] }, '30%': { opacity: 1 }, '100%': { opacity: 1, transform: [{ scale: 1 }] } }, 560, { ease: SPRING.bouncy })}>
        <Text style={[{ fontFamily: F.display, fontSize: 40, color: C.gold, textAlign: 'center' }, textGlow(C.gold, 14, 1)]}>{tx('{n} IN A ROW!', { n: streak })}</Text>
      </View>
    </View>
  );
}
