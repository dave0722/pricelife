import React, { useEffect, useMemo, useState, useRef } from 'react';
import { View, StyleSheet, Text, Image, StyleProp, ViewStyle, Platform } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, withRepeat, withDelay, withSequence, Easing, cancelAnimation, runOnJS, useAnimatedReaction } from 'react-native-reanimated';
import Svg, { Defs, RadialGradient, Stop, Rect, Path, G } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore } from '../store/game';
import { UI } from './assets';
import { CoinBurst } from './neon/motion';

export function useReducedMotion() { return useStore((s) => s.game.settings.reducedMotion); }

/** Purple radial background with slowly rotating light rays (like the reference). */
export function RaysBackground({ colors = ['#7B3FE4', '#2A0B5E'] as [string, string], rayColor = 'rgba(255,255,255,0.10)', style }: { colors?: [string, string]; rayColor?: string; style?: StyleProp<ViewStyle> }) {
  const rot = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!reduced) rot.value = withRepeat(withTiming(360, { duration: 60000, easing: Easing.linear }), -1);
    return () => cancelAnimation(rot);
  }, [reduced]);
  const a = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const rays = useMemo(() => {
    const out: string[] = [];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2) / n / 2;
      out.push(`M500,500 L${500 + Math.cos(a0) * 1000},${500 + Math.sin(a0) * 1000} L${500 + Math.cos(a1) * 1000},${500 + Math.sin(a1) * 1000} Z`);
    }
    return out;
  }, []);
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, style]} pointerEvents="none">
      <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="none">
        <Defs>
          <RadialGradient id="bg" cx="50%" cy="38%" r="75%">
            <Stop offset="0" stopColor={colors[0]} />
            <Stop offset="1" stopColor={colors[1]} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#bg)" />
      </Svg>
      <Animated.View style={[{ position: 'absolute', width: 1400, height: 1400, left: '50%', top: '38%', marginLeft: -700, marginTop: -700 }, a]}>
        <Svg width={1400} height={1400} viewBox="0 0 1000 1000">
          <G>{rays.map((d, i) => <Path key={i} d={d} fill={rayColor} />)}</G>
        </Svg>
      </Animated.View>
    </View>
  );
}

const CONFETTI_COLORS = ['#FFD23F', '#FF5A5F', '#3DD16B', '#5BC0EB', '#B56BFF', '#FF9F1C', '#FF7AC6'];

function ConfettiPiece({ i, w, h, delay }: { i: number; w: number; h: number; delay: number }) {
  const p = useSharedValue(0);
  const seed = useMemo(() => ({ x: Math.random() * w, drift: (Math.random() - 0.5) * 160, rot: Math.random() * 720 - 360, size: 7 + Math.random() * 8, dur: 2200 + Math.random() * 1600, color: CONFETTI_COLORS[i % CONFETTI_COLORS.length], round: Math.random() > 0.7 }), [w]);
  useEffect(() => {
    p.value = withDelay(delay + Math.random() * 400, withTiming(1, { duration: seed.dur, easing: Easing.in(Easing.quad) }));
    return () => cancelAnimation(p);
  }, []);
  const a = useAnimatedStyle(() => ({
    opacity: p.value < 0.9 ? 1 : (1 - p.value) * 10,
    transform: [
      { translateX: seed.x + Math.sin(p.value * 9 + i) * 20 + seed.drift * p.value },
      { translateY: -40 + p.value * (h + 80) },
      { rotate: `${seed.rot * p.value}deg` },
      { rotateX: `${p.value * 900}deg` },
    ],
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: seed.size, height: seed.round ? seed.size : seed.size * 0.5, borderRadius: seed.round ? seed.size : 2, backgroundColor: seed.color }, a]} />;
}

/** Falling confetti burst. `burstKey` restarts it. */
export function Confetti({ count = 40, burstKey = 0, delay = 0 }: { count?: number; burstKey?: number; delay?: number }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const reduced = useReducedMotion();
  if (reduced) return null;
  if (Platform.OS === 'web') return <CoinBurst count={count} delay={delay} key={burstKey} testID="fx-confetti" />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} testID="fx-confetti">
      {size.w > 0 && Array.from({ length: count }).map((_, i) => <ConfettiPiece key={`${burstKey}-${i}`} i={i} w={size.w} h={size.h} delay={delay} />)}
    </View>
  );
}

/** Web confetti: one low-res canvas, chunky square pixels, rAF + delta time, stops itself after ~2 s (no React work per frame). */
function PixelConfetti({ count, delay }: { count: number; delay: number }) {
  const host = useRef<any>(null);
  useEffect(() => {
    const el = host.current as HTMLElement; if (!el) return;
    const S = 4; const W = Math.max(1, Math.ceil(el.clientWidth / S)), H = Math.max(1, Math.ceil(el.clientHeight / S));
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    Object.assign(cv.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', imageRendering: 'pixelated', pointerEvents: 'none' });
    el.appendChild(cv); const ctx = cv.getContext('2d')!;
    const COLS = ['#FFD23F', '#3DD16B', '#FF5A5F', '#5BC0EB', '#E0479E', '#FFFFFF', '#8C4BFF'];
    const n = count, x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n), c = new Uint8Array(n), sz = new Uint8Array(n);
    for (let i = 0; i < n; i++) { x[i] = W * (0.2 + 0.6 * Math.random()); y[i] = H * 0.18; const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2; const sp = 40 + Math.random() * 70; vx[i] = Math.cos(a) * sp; vy[i] = Math.sin(a) * sp; c[i] = i % COLS.length; sz[i] = 1 + (i % 2); }
    let raf = 0, last = 0, t = 0;
    const step = (ts: number) => {
      const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0; last = ts; t += dt;
      ctx.clearRect(0, 0, W, H);
      if (t * 1000 >= delay) for (let i = 0; i < n; i++) {
        vy[i] += 90 * dt; vx[i] *= 1 - 0.8 * dt; x[i] += vx[i] * dt; y[i] += vy[i] * dt;
        ctx.fillStyle = COLS[c[i]]; ctx.fillRect(Math.round(x[i]), Math.round(y[i]), sz[i], (Math.floor(t * 10 + i) % 2) + 1);
      }
      if (t < 2.2 + delay / 1000) raf = requestAnimationFrame(step); else cv.remove();
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); cv.remove(); };
  }, []);
  return <View ref={host} style={StyleSheet.absoluteFill} pointerEvents="none" testID="fx-confetti" />;
}

/** Number that counts up with easing (formatted by `format`). */
export function CountUp({ to, from = 0, duration = 1200, format, style, testID, onDone }: { to: number; from?: number; duration?: number; format: (v: number) => string; style?: any; testID?: string; onDone?: () => void }) {
  if (Platform.OS === 'web') return <CountUpWeb to={to} from={from} duration={duration} format={format} style={style} testID={testID} onDone={onDone} />;
  return <CountUpNative to={to} from={from} duration={duration} format={format} style={style} testID={testID} onDone={onDone} />;
}
/** Web: writes the number straight into the text node each frame (no React re-render / reconciliation per frame). */
function CountUpWeb({ to, from = 0, duration = 1200, format, style, testID, onDone }: any) {
  const ref = useRef<any>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const el = ref.current as HTMLElement | null;
    if (!el || reduced) { if (el) el.textContent = format(to); onDone?.(); return; }
    let raf = 0; const t0 = performance.now();
    const step = (ts: number) => {
      const u = Math.min(1, (ts - t0) / duration); const e = 1 - Math.pow(1 - u, 3);
      el.textContent = format(from + (to - from) * e);
      if (u < 1) raf = requestAnimationFrame(step); else onDone?.();
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <Text ref={ref} style={style} testID={testID} accessibilityLabel={format(to)}>{format(reduced ? to : from)}</Text>;
}
function CountUpNative({ to, from = 0, duration = 1200, format, style, testID, onDone }: { to: number; from?: number; duration?: number; format: (v: number) => string; style?: any; testID?: string; onDone?: () => void }) {
  const v = useSharedValue(from);
  const [shown, setShown] = useState(from);
  const reduced = useReducedMotion();
  useAnimatedReaction(() => v.value, (cur) => { runOnJS(setShown)(cur); });
  useEffect(() => {
    if (reduced) { v.value = to; onDone?.(); return; }
    v.value = from;
    v.value = withTiming(to, { duration, easing: Easing.out(Easing.cubic) }, (fin) => { if (fin && onDone) runOnJS(onDone)(); });
  }, [to]);
  // Tests and screen readers read the final value; animation is visual only.
  return <Text style={style} testID={testID} accessibilityLabel={format(to)}>{format(reduced ? to : shown)}</Text>;
}

/** Gentle floating + tilt, for product images and characters. */
export function FloatBob({ children, amplitude = 8, duration = 1800, style, tilt = 3 }: { children: React.ReactNode; amplitude?: number; duration?: number; style?: StyleProp<ViewStyle>; tilt?: number }) {
  const t = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!reduced) t.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(t);
  }, [reduced]);
  const a = useAnimatedStyle(() => ({ transform: [{ translateY: -amplitude * t.value }, { rotate: `${(t.value - 0.5) * tilt}deg` }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** Pop-in entrance (scale + fade). */
export function PopIn({ children, delay = 0, style, from = 0.5 }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>; from?: number }) {
  const p = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    p.value = reduced ? 1 : withDelay(delay, withTiming(1, { duration: 420, easing: Easing.out(Easing.back(1.8)) }));
  }, []);
  const a = useAnimatedStyle(() => ({ opacity: Math.min(1, p.value * 1.5), transform: [{ scale: from + (1 - from) * p.value }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** Slide-up entrance. */
export function SlideUp({ children, delay = 0, style, distance = 40 }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle>; distance?: number }) {
  const p = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => { p.value = reduced ? 1 : withDelay(delay, withTiming(1, { duration: 450, easing: Easing.out(Easing.cubic) })); }, []);
  const a = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ translateY: (1 - p.value) * distance }] }));
  return <Animated.View style={[style, a]}>{children}</Animated.View>;
}

/** Twinkling sparkles scattered over an area. */
export function Sparkles({ count = 8, style }: { count?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const pts = useMemo(() => Array.from({ length: count }).map(() => ({ x: Math.random() * 100, y: Math.random() * 100, s: 14 + Math.random() * 16, d: Math.random() * 1500 })), [count]);
  if (reduced) return null;
  return (
    <View style={[StyleSheet.absoluteFill, style]} pointerEvents="none">
      {pts.map((p, i) => <Twinkle key={i} {...p} />)}
    </View>
  );
}
function Twinkle({ x, y, s, d }: { x: number; y: number; s: number; d: number }) {
  const t = useSharedValue(0);
  useEffect(() => { t.value = withDelay(d, withRepeat(withSequence(withTiming(1, { duration: 700 }), withTiming(0, { duration: 900 })), -1)); return () => cancelAnimation(t); }, []);
  const a = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: 0.4 + t.value * 0.8 }, { rotate: `${t.value * 90}deg` }] }));
  return <Animated.Image source={UI.sparkles} style={[{ position: 'absolute', left: `${x}%`, top: `${y}%`, width: s, height: s }, a]} />;
}

export function GoldShine({ style }: { style?: StyleProp<ViewStyle> }) {
  return <LinearGradient pointerEvents="none" colors={['rgba(255,255,255,0.45)', 'rgba(255,255,255,0)']} style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: '45%' }, style]} />;
}
