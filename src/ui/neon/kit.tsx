/**
 * Neon UI kit (NEON-SPEC.md): every piece of chrome is vector (react-native-svg / CSS), so text, borders and glows
 * stay razor sharp at any device pixel ratio. Painted art (map, skyline, chest, vehicles, avatars) lives in assets/neon.
 */
import React, { useEffect, useRef } from 'react';
import { View, Text, Pressable, Image, StyleSheet, Platform, ViewStyle, StyleProp, TextStyle } from 'react-native';
import { useWindowDimensions } from '../frame';
import Svg, { Defs, LinearGradient as SvgLinear, Stop, Text as SvgText, Circle } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../theme';
import { boxGlow, tubeGlow, textGlow, dropGlow, hexA } from './glow';
import { Icon, IconName, Coin, Flame, Crown, useGid } from './icons';
import { cssAnim } from '../cssAnim';
import { sfx, haptic } from '../feedback';
import { useStore, go } from '../../store/game';
import { displayedStreak } from '../../game/state';
import { playerStatus } from '../../game/progress';
import { compactCoins as formatCompactCoins } from '../../game/format';
import { now } from '../../store/clock';
import { NEON } from './assets';
import { useTabBarPad } from '../bottomInset';
import { pressWeb } from '../press';
import { t as tx } from '../../i18n';

const web = Platform.OS === 'web';
const pulseCss = (ms = 2200, lo = 0.55) => (web ? { animationKeyframes: [{ '0%': { opacity: 1 }, '50%': { opacity: lo }, '100%': { opacity: 1 } }], animationDuration: `${ms}ms`, animationIterationCount: 'infinite', animationTimingFunction: 'ease-in-out', willChange: 'opacity' } : null) as any;

/** PRICELIFE wordmark: heavy italic, white→lavender→cyan gradient, magenta glow, gold crown over "CE". */
export function Wordmark({ height = 30, testID }: { height?: number; testID?: string }) {
  const g = useGid('wm');
  const w = height * 5.6; const pad = height * 0.3;
  return (
    <View style={{ width: w + 2 * pad, height: height * 1.5, justifyContent: 'flex-end' }} testID={testID} accessible accessibilityRole="header" accessibilityLabel="PriceLife">
      <View style={[{ position: 'absolute', left: pad + w * 0.555, top: -height * 0.02 }, dropGlow('#FFB020', 6, 0.8)]}><Crown width={height * 0.95} /></View>
      <View style={dropGlow(C.glowB, height * 0.32, 0.85)}>
        {/* Layout box includes the italic overhang of P (left) and E (right) so the status pill cannot cover the E. */}
        <Svg width={w + 2 * pad} height={height * 1.1} viewBox={`0 0 ${w + 2 * pad} ${height * 1.1}`}>
          <Defs>
            <SvgLinear id={g} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" /><Stop offset="0.48" stopColor="#E4D7FF" /><Stop offset="1" stopColor="#7FF3FF" />
            </SvgLinear>
          </Defs>
          {/* Outline drawn as a separate layer BEHIND the fill: stroking the fill text itself traced the font's overlapping
              glyph contours, which showed as stray lines inside P / R / E (David, Nov 20). */}
          <SvgText x={w / 2 + pad} y={height * 0.92} fontFamily={F.black} fontSize={height} fontStyle="italic" fontWeight="900" textAnchor="middle" fill="#3A1470" stroke="#3A1470" strokeWidth={1.4} strokeLinejoin="round" letterSpacing={0.5}>PRICELIFE</SvgText>
          <SvgText x={w / 2 + pad} y={height * 0.92} fontFamily={F.black} fontSize={height} fontStyle="italic" fontWeight="900" textAnchor="middle" fill={`url(#${g})`} letterSpacing={0.5}>PRICELIFE</SvgText>
        </Svg>
      </View>
    </View>
  );
}

/** Glowing text (headings, big numbers). */
export function NeonText({ children, size = 22, color, glow, font = 'display', align = 'center', style, testID, numberOfLines, glowR, upper }: {
  children: React.ReactNode; size?: number; color?: string; glow?: string | false; font?: 'display' | 'black' | 'hud' | 'bold' | 'body'; align?: 'left' | 'center' | 'right'; style?: StyleProp<TextStyle>; testID?: string; numberOfLines?: number; glowR?: number; upper?: boolean;
}) {
  const col = color ?? C.text;
  const fam = { display: F.display, black: F.black, hud: F.hud, bold: F.bold, body: F.bodyHeavy }[font];
  const label = React.Children.toArray(children).filter((c) => typeof c === 'string' || typeof c === 'number').join('');
  return (
    <Text testID={testID} numberOfLines={numberOfLines} accessibilityLabel={label || undefined}
      style={[{ fontFamily: fam, fontSize: size, lineHeight: Math.round(size * 1.18), color: col, textAlign: align, textTransform: upper ? 'uppercase' : 'none' }, glow === false ? null : textGlow(glow ?? col, glowR ?? Math.max(6, size * 0.45), 0.9), style]}>
      {children}
    </Text>
  );
}

/** Dark translucent card with a 1.5px neon border and soft outer glow. */
export function NeonCard({ children, style, color, glow = true, testID, radius = 16, pad = 14 }: { children?: React.ReactNode; style?: StyleProp<ViewStyle>; color?: string; glow?: boolean; testID?: string; radius?: number; pad?: number }) {
  const c = color ?? C.cardLine;
  return (
    <View testID={testID} style={[{ backgroundColor: C.card, borderRadius: radius, borderWidth: 1.5, borderColor: hexA(c, 0.85), padding: pad }, glow ? boxGlow(c, 10, 0.55) : null, style]}>
      {children}
    </View>
  );
}

export type NeonVariant = 'magenta' | 'cyan' | 'green' | 'gold' | 'purple' | 'ghost' | 'red';
const VAR = (v: NeonVariant) => ({ magenta: C.glowB, cyan: C.glowA, green: C.win, gold: C.gold, purple: '#9D5CFF', ghost: 'rgba(185,192,224,0.5)', red: C.lose }[v]);

/** Neon pill button: dark fill, thick neon outline + glow, bold uppercase label; press = squash + glow flare. */
export function NeonButton({ title, onPress, variant = 'magenta', size = 'lg', icon, iconRight, disabled, testID, style, pulse, accessibilityLabel, armDelay = 0, upper = true, lines = 1, fontSize }: {
  /** lines: let a long label wrap (e.g. 2); fontSize overrides the size's font */
  lines?: number; fontSize?: number;
  title: string; onPress: () => void; variant?: NeonVariant; size?: 'sm' | 'md' | 'lg'; icon?: IconName; iconRight?: IconName; disabled?: boolean; testID?: string; style?: StyleProp<ViewStyle>; pulse?: boolean; accessibilityLabel?: string; armDelay?: number; upper?: boolean;
}) {
  const mountedAt = useRef(Date.now());
  const col = VAR(variant);
  const h = size === 'lg' ? 58 : size === 'md' ? 48 : 44; // every size meets the 44 px tap target
  const fs = fontSize ?? (size === 'lg' ? 19 : size === 'md' ? 16 : 13);
  const reduced = useStore((s) => s.game.settings.reducedMotion);
  return (
    <View style={[{ opacity: disabled ? 0.88 : 1 }, style]}>
      <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} accessibilityState={{ disabled: !!disabled }} disabled={disabled}
        onPress={() => { if (armDelay && Date.now() - mountedAt.current < armDelay) return; sfx('tap'); haptic('tap'); onPress(); }}
        style={({ pressed }) => [{ height: h, borderRadius: h / 2, transform: [{ scale: pressed ? 0.965 : 1 }] }, pressWeb('', !disabled)]}>
        {({ pressed }) => (
          <View style={{ flex: 1 }}>
            {/* glow layer: its own element so the pulse animates only opacity (compositor) */}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: h / 2 }, boxGlow(col, size === 'lg' ? 18 : 12, disabled ? 0.5 : pressed ? 1.25 : 0.95), pulse && !reduced && !disabled ? pulseCss(1800, 0.55) : null, web ? { transition: 'box-shadow 180ms ease' } as any : null]} />
            <View style={[StyleSheet.absoluteFill, { borderRadius: h / 2, borderWidth: size === 'sm' ? 1.5 : 2.5, borderColor: disabled ? hexA(col, 0.72) : col, backgroundColor: pressed ? hexA(col, 0.18) : 'rgba(10,12,40,0.92)', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: size === 'sm' ? 12 : 18 }, tubeGlow(col, 6, disabled ? 0.4 : 0.6), web ? { transition: 'background-color 160ms ease' } as any : null]}>
              {icon ? <View style={{ marginRight: lines > 1 ? 7 : 10 }}><Icon name={icon} size={fs + 2} color="#fff" stroke={2.4} /></View> : null}
              <Text numberOfLines={lines} style={[lines > 1 ? { flexShrink: 1, textAlign: 'center', lineHeight: Math.round(fs * 1.2) } : null, { fontFamily: F.hud, fontSize: fs, color: disabled ? (variant === 'ghost' ? 'rgba(222,228,248,0.9)' : hexA(col, 0.95)) : '#FFFFFF', letterSpacing: 0.6, textTransform: upper ? 'uppercase' : 'none' }, disabled ? textGlow(col, 6, 0.5) : textGlow('#ffffff', 4, 0.35)]}>{title}</Text>
              {iconRight ? <View style={{ marginLeft: 8 }}><Icon name={iconRight} size={fs + 2} color="#fff" stroke={2.6} /></View> : null}
            </View>
          </View>
        )}
      </Pressable>
    </View>
  );
}

/** Thick glowing progress bar. */
export function NeonProgress({ value, color, height = 12, testID, track }: { value: number; color?: string; height?: number; testID?: string; track?: string }) {
  const c = color ?? C.glowA; const v = Math.max(0, Math.min(1, value));
  const anim = cssAnim({ transform: [{ scaleX: 0 }] }, { transform: [{ scaleX: 1 }] }, 900, { delay: 150 });
  return (
    <View testID={testID} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      style={{ height, borderRadius: height, backgroundColor: track ?? 'rgba(255,255,255,0.08)', borderWidth: 1, borderColor: hexA(c, 0.35) }}>
      <View style={[{ width: `${Math.max(v * 100, v > 0 ? 4 : 0)}%`, height: '100%', borderRadius: height, transformOrigin: 'left' } as any, anim]}>
        <LinearGradient colors={[hexA(c, 0.75), c, '#E9FDFF']} locations={[0, 0.8, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[{ flex: 1, borderRadius: height }, boxGlow(c, 10, 0.9)]} />
      </View>
    </View>
  );
}

/** Night sky gradient + faint stars (vector). */
export function Sky({ children, style }: { children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      <LinearGradient colors={[C.sky0, C.sky1, C.sky2]} locations={[0, 0.62, 1]} style={StyleSheet.absoluteFill} />
      <Stars />
      {children}
    </View>
  );
}
const STARS = Array.from({ length: 46 }, (_, i) => { const r = Math.sin(i * 91.7) * 43758.5453; const f = r - Math.floor(r); const r2 = Math.sin(i * 12.9 + 3) * 9758.1; const f2 = r2 - Math.floor(r2); return { x: f * 100, y: f2 * 70, s: 0.6 + ((i * 37) % 10) / 10, o: 0.25 + ((i * 53) % 10) / 16 }; });
function Stars() {
  return (
    <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
      {STARS.map((s, i) => <Circle key={i} cx={s.x} cy={s.y} r={s.s * 0.18} fill="#FFFFFF" opacity={s.o} />)}
    </Svg>
  );
}

export { FooterScene } from './scene';

/** 🔥 streak + coin balance pill (top right). */
export function StatusPill({ testID = 'fortune' }: { testID?: string }) {
  const g = useStore((s) => s.game);
  const n = displayedStreak(g, now());
  const st = playerStatus(g);
  const { width: W } = useWindowDimensions();
  const narrow = W < 400;
  const fs = narrow ? 12 : 13;
  const icon = narrow ? 14 : 16;
  return (
    <View testID="status-pill" style={[{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, backgroundColor: 'rgba(8,10,36,0.85)', borderRadius: 999, paddingHorizontal: narrow ? 6 : 10, paddingVertical: narrow ? 5 : 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }]}>
      <Flame size={icon} />
      <Text testID="streak" accessibilityLabel={tx('{n} day streak', { n })} style={{ fontFamily: F.hud, fontSize: fs, color: '#fff', marginLeft: 3, marginRight: narrow ? 5 : 10 }}>{n}</Text>
      <Coin size={icon} />
      <Text testID={testID} accessibilityLabel={tx('Wealth {amount}', { amount: '$' + st.fortune.toLocaleString('en-US') })} style={{ fontFamily: F.hud, fontSize: fs, color: '#fff', marginLeft: narrow ? 3 : 5 }} numberOfLines={1}>{st.coinsLabel}</Text>
    </View>
  );
}
export const compactCoins = formatCompactCoins;

/** Top bar: ≡ menu (profile) or back chevron on the left, PRICELIFE wordmark centred, status pill (or custom) right. */
export function TopBar({ right, left, onMenu, leftExtra }: { right?: React.ReactNode; left?: React.ReactNode; onMenu?: () => void; /** shown right after the menu button (home: Share) */ leftExtra?: React.ReactNode }) {
  const ins = useSafeAreaInsets();
  const { width: W } = useWindowDimensions();
  const narrow = W < 400;
  return (
    <View style={{ paddingTop: ins.top + 6, paddingHorizontal: narrow ? 8 : 12, flexDirection: 'row', alignItems: 'center', minHeight: 54 + ins.top }}>
      <View style={{ flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'center', flexDirection: 'row' }}>
        {left ?? (
          <Pressable testID="btn-menu" accessibilityRole="button" accessibilityLabel={tx('Menu')} onPress={() => { sfx('tap'); onMenu ? onMenu() : go('profile'); }} hitSlop={8}
            style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] }, pressWeb()]}>
            <Icon name="menu" size={26} color="#fff" stroke={2.4} />
          </Pressable>
        )}
        {leftExtra}
      </View>
      <Wordmark height={narrow ? 18 : 21} testID="wordmark" />
      <View style={{ flex: 1, flexBasis: 0, minWidth: 0, alignItems: 'flex-end', paddingLeft: 6 }}>{right === undefined ? <StatusPill /> : right}</View>
    </View>
  );
}

export const TABS: { id: string; screen: any; label: string; icon: IconName; testID: string }[] = [
  { id: 'home', screen: 'map', label: tx('Home'), icon: 'home', testID: 'nav-home' },
  { id: 'journey', screen: 'journey', label: tx('Journey'), icon: 'chart', testID: 'nav-journey' },
  { id: 'challenges', screen: 'challenges', label: tx('Challenges'), icon: 'calendar', testID: 'nav-challenges' },
  { id: 'leaderboard', screen: 'leaderboard', label: tx('Leaderboard'), icon: 'trophy', testID: 'nav-leaderboard' },
  { id: 'settings', screen: 'settings', label: tx('Settings'), icon: 'gear', testID: 'nav-settings' },
];
/** Bottom tab bar, cyan active state. */
export function TabBar({ active, badge }: { active: string; badge?: Record<string, number> }) {
  const padB = useTabBarPad();
  return (
    <View style={{ backgroundColor: C.tabBar, borderTopWidth: 1, borderTopColor: 'rgba(34,230,255,0.14)', paddingBottom: padB, paddingTop: 7, flexDirection: 'row' }} testID="tab-bar">
      {TABS.map((t) => {
        const on = t.id === active;
        const col = on ? C.glowA : '#C9CEE8';
        return (
          <Pressable key={t.id} testID={t.testID} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: on }}
            onPress={() => { if (on) return; sfx('tap'); haptic('tap'); go(t.screen, { reset: t.screen === 'map' }); }}
            style={({ pressed }) => [{ flex: 1, alignItems: 'center', paddingVertical: 2, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }, pressWeb()]}>
            <View style={on ? dropGlow(C.glowA, 8, 0.9) : null}><Icon name={t.icon} size={24} color={col} stroke={on ? 2.2 : 1.9} /></View>
            <Text style={[{ fontFamily: on ? F.bold : F.body, fontSize: 11, color: col, marginTop: 3 }, on ? textGlow(C.glowA, 6, 0.6) : null]}>{t.label}</Text>
            {badge?.[t.id] ? <View testID={`${t.testID}-badge`} style={{ position: 'absolute', top: -2, right: '26%', minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.glowB, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}><Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>{badge[t.id]}</Text></View> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Uppercase glowing screen heading with optional icon. */
export function NeonHeading({ title, color, icon, size = 24, testID, align = 'center' }: { title: string; color?: string; icon?: IconName; size?: number; testID?: string; align?: 'center' | 'left' | 'right' }) {
  const c = color ?? C.glowA;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: align === 'center' ? 'center' : align === 'left' ? 'flex-start' : 'flex-end' }} testID={testID} accessible accessibilityLabel={title}>
      {icon ? <View style={[{ marginRight: 8 }, dropGlow(c, 8)]}><Icon name={icon} size={size * 1.05} color={c} stroke={2.2} /></View> : null}
      <NeonText size={size} color={c} font="display" upper>{title}</NeonText>
    </View>
  );
}

/** Round icon badge (challenges, stats). */
export function IconBadge({ name, color, size = 44 }: { name: IconName; color?: string; size?: number }) {
  const c = color ?? C.glowA;
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: c, backgroundColor: hexA(c, 0.1), alignItems: 'center', justifyContent: 'center' }, boxGlow(c, 8, 0.6)]}>
      <Icon name={name} size={size * 0.55} color={c} stroke={2.1} />
    </View>
  );
}
export { Icon, Coin, Flame, Crown, boxGlow, textGlow, dropGlow, hexA, pulseCss };
