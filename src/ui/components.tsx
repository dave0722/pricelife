import React, { useRef, useEffect } from 'react';
import { pressWeb } from './press';
import { View, Text, Pressable, StyleSheet, Image, ViewStyle, TextStyle, StyleProp, Platform } from 'react-native';
import { C, F, R, shadow, THEME_DARK } from './theme';
import { sfx, haptic } from './feedback';
import { UI, CHAR_IMG } from './assets';
import { useStore } from '../store/game';

import { NeonButton, NeonCard, NeonHeading, NeonProgress, Icon, hexA, boxGlow, textGlow } from './neon/kit';
import { outfitImages } from './neon/look';
import { t as tx } from '../i18n';

/**
 * Display text (neon build): Montserrat ExtraBold Italic for headings / big numbers, Inter Bold for small text.
 * `glow` adds a neon text glow in the text colour.
 */
export function GameText({ children, size = 28, color, stroke = C.ink, strokeWidth = 0, style, numberOfLines, testID, align = 'center', pixel, glow }: {
  children: React.ReactNode; size?: number; color?: string; stroke?: string; strokeWidth?: number; style?: StyleProp<TextStyle>; numberOfLines?: number; testID?: string; align?: 'center' | 'left' | 'right'; pixel?: boolean; glow?: boolean;
}) {
  const big = pixel ?? size >= 18;
  const col = color ?? C.text;
  const base: TextStyle = { fontFamily: big ? F.display : F.bodyHeavy, fontSize: size, lineHeight: Math.round(size * 1.2), textAlign: align, color: col };
  const label = React.Children.toArray(children).filter((c) => typeof c === 'string' || typeof c === 'number').join('');
  const g = glow ?? (big && col !== C.text) ? textGlow(col, Math.max(6, size * 0.4), 0.8) : (strokeWidth > 0 ? textGlow('#000', 4, 0.8) : null);
  return (
    <View style={[{ position: 'relative' }, style as any]} testID={testID} accessible={!!label} accessibilityRole={label ? 'text' : undefined} accessibilityLabel={label || undefined}>
      <Text numberOfLines={numberOfLines} style={[base, g]}>{children}</Text>
    </View>
  );
}

export function Body({ children, style, size = 15, color, numberOfLines, testID, heavy, dim }: { children: React.ReactNode; style?: StyleProp<TextStyle>; size?: number; color?: string; numberOfLines?: number; testID?: string; heavy?: boolean; dim?: boolean }) {
  return <Text testID={testID} numberOfLines={numberOfLines} style={[{ fontFamily: heavy ? F.bodyHeavy : F.body, fontSize: size, color: color ?? (dim ? C.textDim : C.text), lineHeight: Math.round(size * 1.45) }, style]}>{children}</Text>;
}

const VARIANT = { gold: 'magenta', purple: 'cyan', green: 'green', red: 'red', ghost: 'ghost' } as const;
/** Legacy name: every button is a neon pill now (gold = primary magenta CTA, purple = cyan, green, red, ghost). */
export function GlossyButton({ title, onPress, color = 'gold', size = 'lg', icon, disabled, testID, style, pulse, accessibilityLabel, armDelay = 0 }: {
  title: string; onPress: () => void; color?: 'gold' | 'green' | 'purple' | 'red' | 'ghost'; size?: 'sm' | 'md' | 'lg'; icon?: any; disabled?: boolean; testID?: string; style?: StyleProp<ViewStyle>; pulse?: boolean; accessibilityLabel?: string;
  /** Ignore presses for this many ms after mount, so a double-tap on the previous screen can't skip this one. */
  armDelay?: number;
}) {
  return <NeonButton title={title} onPress={onPress} variant={VARIANT[color]} size={size} icon={typeof icon === 'string' ? icon as any : undefined} disabled={disabled} testID={testID} style={style} pulse={pulse} accessibilityLabel={accessibilityLabel} armDelay={armDelay} />;
}

/** Screen title: neon uppercase heading. */
export function Ribbon({ title, color = 'purple', size = 24, testID }: { title: string; color?: 'purple' | 'green' | 'gold' | 'pink'; size?: number; testID?: string }) {
  const c = { purple: C.glowA, green: C.win, gold: C.gold, pink: C.glowB }[color];
  return <NeonHeading title={title} color={c} size={Math.min(size, 26)} testID={testID} />;
}

export function Panel({ children, style, glow, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; glow?: boolean; testID?: string }) {
  return <NeonCard style={style} testID={testID} glow={glow !== false}>{children}</NeonCard>;
}

export function ProgressBar({ value, height = 10, colors, testID }: { value: number; height?: number; colors?: [string, string]; testID?: string }) {
  return <NeonProgress value={value} height={height} color={colors?.[1]} testID={testID} />;
}

/** Player = painted outfit portrait for their wealth tier; rivals = vector monogram (crisp at any DPR). */
export function Avatar({ id, size = 64, ring, style, name, outfit }: { id: string | null; size?: number; ring?: string; style?: StyleProp<ViewStyle>; name?: string; outfit?: number }) {
  const r = Math.round(size * 0.28);
  const charId = useStore((s) => s.game.profile.characterId);
  if (outfit != null) {
    return (
      <View style={[{ width: size, height: size, borderRadius: r, borderWidth: ring ? 2 : 0, borderColor: ring ?? 'transparent', overflow: 'hidden', backgroundColor: C.surface2 }, ring ? boxGlow(ring, 8, 0.6) : null, style]}>
        <Image source={outfitImages(charId)[Math.max(0, Math.min(3, outfit))]} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
      </View>
    );
  }
  const letters = (name ?? id ?? '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || '?';
  const hue = Array.from(name ?? id ?? 'x').reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  const col = `hsl(${hue}, 85%, 62%)`;
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: ring ?? col, backgroundColor: `hsla(${hue}, 70%, 40%, 0.22)`, alignItems: 'center', justifyContent: 'center' }, style]}>
      <Text style={{ fontFamily: F.display, fontSize: size * 0.42, color: '#fff' }}>{letters}</Text>
    </View>
  );
}

export function Chip({ icon, text, testID, color, onPress, accessibilityLabel }: { icon?: any; text: string; testID?: string; color?: string; onPress?: () => void; accessibilityLabel?: string }) {
  const content = (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: color ?? 'rgba(8,10,36,0.85)', borderRadius: R.chip, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)' }}>
      {icon ? <Image source={icon} style={{ width: 18, height: 18, marginRight: 6 }} /> : null}
      <GameText size={14} pixel={false} testID={testID}>{text}</GameText>
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? text} onPress={() => { sfx('tap'); onPress(); }}>{content}</Pressable> : content;
}

export function IconButton({ icon, onPress, label, testID, size = 46 }: { icon: any; onPress: () => void; label: string; testID?: string; size?: number }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={() => { sfx('tap'); haptic('tap'); onPress(); }}
      style={({ pressed }) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.7), transform: [{ scale: pressed ? 0.94 : 1 }] }, boxGlow(C.glowA, 8, 0.5)]}>
      {typeof icon === 'string' ? <Icon name={icon as any} size={size * 0.5} color={C.glowA} /> : <Image source={icon} style={{ width: size * 0.56, height: size * 0.56 }} />}
    </Pressable>
  );
}

export function BackButton({ onPress, testID = 'btn-back' }: { onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={tx('Back')} onPress={() => { sfx('tap'); onPress(); }} hitSlop={8}
      style={({ pressed }) => [{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.9 : 1 }] }, pressWeb()]}>
      <Icon name="back" size={28} color={C.glowA} stroke={2.6} />
    </Pressable>
  );
}

export function Toggle({ value, onChange, label, testID, icon }: { value: boolean; onChange: (v: boolean) => void; label: string; testID?: string; icon?: any }) {
  return (
    <Pressable testID={testID} accessibilityRole="switch" accessibilityLabel={label} accessibilityState={{ checked: value }} aria-checked={value} onPress={() => { onChange(!value); sfx('tap'); haptic('tap'); }}
      style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 10 }}>
      {icon ? <Image source={icon} style={{ width: 26, height: 26, marginRight: 12 }} /> : null}
      <Body size={16} style={{ flex: 1 }}>{label}</Body>
      <View style={[{ width: 50, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: value ? C.glowA : 'rgba(185,192,224,0.4)', backgroundColor: value ? hexA(C.glowA, 0.22) : 'transparent', justifyContent: 'center' }, value ? boxGlow(C.glowA, 8, 0.6) : null]}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: value ? C.glowA : '#C9CEE8', marginLeft: value ? 25 : 3 }} />
      </View>
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  center: { alignItems: 'center', justifyContent: 'center' },
  fill: StyleSheet.absoluteFill as any,
});
