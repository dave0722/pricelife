/** Painted footer scene with parallax depth (sky + skyline layer, road + trees layer) and an optional vehicle on the road. */
import React, { useRef } from 'react';
import { View, Image, StyleProp, ViewStyle } from 'react-native';
import { useWindowDimensions } from '../frame';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme';
import { hexA } from './glow';
import { NEON, MODE_IMG, MODE_ASPECT } from './assets';
import type { TravelMode } from '../../game/tiers';
import { Parallax, useCssMask, loopSine, useReduced, GlowTrail, SPRING, web } from './motion';

const FOOT_ASPECT = 1440 / 567;
const TALL: Record<string, boolean> = { walk: true, skate: true, bike: true, moped: true, rocket: true };

/** progress 0..1 moves the vehicle from the near end of the road toward the city (smaller as it goes: perspective). */
export function FooterScene({ height = 190, style, mode, progress = 0 }: { height?: number; style?: StyleProp<ViewStyle>; mode?: TravelMode; progress?: number }) {
  const { width: W } = useWindowDimensions();
  const reduced = useReduced();
  const iw = Math.max(W + 24, height * FOOT_ASPECT); // a bit wider than the screen so parallax never shows an edge
  const ih = iw / FOOT_ASPECT;
  const left = (W - iw) / 2;
  const front = useRef<any>(null);
  useCssMask(front, 'linear-gradient(to bottom, transparent 58%, #000 66%)');
  const img = { position: 'absolute' as const, left, bottom: 0, width: iw, height: ih };
  // road centre line in footer-image fractions (near -> horizon)
  const p = Math.max(0, Math.min(1, progress));
  const fx = 0.47 + Math.sin(p * Math.PI * 1.1) * 0.05, fy = 0.93 - p * 0.22;
  const s = 1 - p * 0.55;
  const vh = mode ? (TALL[mode] ? 64 : 46) * s : 0; const vw = mode ? vh * MODE_ASPECT[mode] : 0;
  const air = mode === 'heli' || mode === 'jet' || mode === 'rocket';
  const vx = left + iw * fx - vw / 2, vy = ih - ih * (1 - fy) - vh * (air ? 1.5 : 0.95);
  const bob = reduced || !mode ? null : loopSine({ '0%': { transform: [{ translateY: air ? 3 : 0.5 }] }, '100%': { transform: [{ translateY: air ? -3 : -1.2 }] } }, mode === 'walk' ? 500 : air ? 1700 : 800);
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, height, overflow: 'hidden' }, style]}>
      <Parallax depth={4} drift={3}><Image source={NEON.footer} style={img} resizeMode="cover" /></Parallax>
      <Parallax depth={10} drift={6}>
        <View ref={front} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}><Image source={NEON.footer} style={img} resizeMode="cover" /></View>
        {mode ? (
          <View style={[{ position: 'absolute', left: 0, top: 0, width: vw, height: vh, transform: [{ translateX: vx }, { translateY: height - ih + vy }] }, web ? { transition: `transform 1200ms ${SPRING.smooth}` } as any : null]}>
            <GlowTrail width={vw * 0.9} color={C.glowB} style={{ right: vw * 0.5, bottom: vh * 0.06 }} />
            <View style={bob}><Image source={MODE_IMG[mode]} style={{ width: vw, height: vh }} resizeMode="contain" /></View>
          </View>
        ) : null}
      </Parallax>
      <LinearGradient colors={[C.sky1, hexA(C.sky1, 0)]} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: height * 0.3 }} />
    </View>
  );
}
