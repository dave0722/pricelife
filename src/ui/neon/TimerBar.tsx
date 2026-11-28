/**
 * Question clock (10 s: Daily Run + Higher or Lower), neon style: a slim glowing bar that drains (one transform write per animation frame, synced to the
 * game clock) plus a cyan countdown pill that turns
 * neon red in the last 3 s (gentle pulse unless reduced motion). Fires onExpire once at zero (timer + rAF check, robust to tab throttling).
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Platform, StyleSheet } from 'react-native';
import { QUESTION_MS } from '../../game/scoring';
import { C, F } from '../theme';
import { boxGlow, textGlow, hexA } from './glow';
import { useReduced } from './motion';
import { TIMER_PILL as P, timerWarn, timerColor } from './timerLook';

// Compiled through StyleSheet.create so react-native-web emits the @keyframes (inline animationKeyframes are dropped).
const S = Platform.OS === 'web' ? StyleSheet.create({ pulse: { animationKeyframes: [{ '0%': { transform: [{ scale: 1 }] }, '100%': { transform: [{ scale: 1.08 }] } }], animationDuration: '420ms', animationIterationCount: 'infinite', animationDirection: 'alternate', animationTimingFunction: 'cubic-bezier(.45,0,.55,1)' } as any }) : ({ pulse: null } as any);

export function TimerBar({ startedAt, now, onExpire, testID = 'timer-ring', totalMs = QUESTION_MS, paused, leftMs }: { startedAt: number | null; now: () => number; onExpire: () => void; testID?: string; totalMs?: number; /** hold the bar (reveal, or a frozen resume clock) */ paused?: boolean; /** explicit remaining ms; when set, the bar uses this instead of startedAt */ leftMs?: number }) {
  const QUESTION_MS = totalMs;
  const left = () => {
    if (typeof leftMs === 'number') return Math.max(0, Math.min(QUESTION_MS, leftMs));
    if (startedAt == null || paused) return QUESTION_MS;
    return Math.max(0, Math.min(QUESTION_MS, QUESTION_MS - (now() - startedAt)));
  };
  const [secs, setSecs] = useState(() => Math.ceil(left() / 1000));
  const fired = useRef(false);
  const expire = useRef(onExpire); expire.current = onExpire; // always the latest handler
  const host = useRef<any>(null);
  const bar = useRef<any>(null);
  useEffect(() => { fired.current = false; }, [startedAt]);
  useEffect(() => {
    let raf = 0; let last = -1; let alive = true;
    const tick = () => {
      if (!alive) return;
      const l = left(); const s = Math.ceil(l / 1000);
      if (s !== last) { last = s; setSecs(s); }
      // drain: one transform write per frame on web (inline animationKeyframes are dropped by react-native-web)
      if (Platform.OS === 'web' && bar.current?.style) bar.current.style.transform = `scaleX(${(l / QUESTION_MS).toFixed(4)})`;
      if (l <= 0 && startedAt != null && !paused && !fired.current) { fired.current = true; expire.current(); return; }
      raf = Platform.OS === 'web' ? requestAnimationFrame(tick) : (setTimeout(tick, 100) as any);
    };
    tick();
    return () => { alive = false; if (Platform.OS === 'web') cancelAnimationFrame(raf); else clearTimeout(raf); };
  }, [startedAt, paused, totalMs, leftMs]);
  const elapsed = QUESTION_MS - left();
  const reduced = useReduced();
  const warn = timerWarn(secs);
  const col = warn ? timerColor(secs) : C.glowA;
  const frac = Math.max(0, Math.min(1, 1 - elapsed / QUESTION_MS));
  return (
    <View ref={host} testID={testID} accessibilityRole="timer" accessibilityLabel={`${secs} seconds left`} style={{ flexDirection: 'row', alignItems: 'center' }} {...({ dataSet: { warn: warn ? '1' : '0' } } as any)}>
      <View style={{ flex: 1, height: P.bar, borderRadius: P.bar / 2, backgroundColor: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
        <View ref={bar} testID="timer-bar" key={String(startedAt)} style={[{ height: '100%', borderRadius: P.bar / 2, backgroundColor: col, transformOrigin: 'left', transform: [{ scaleX: frac }] } as any, boxGlow(col, 8, 0.9)]} />
      </View>
      <View testID="timer-pill" style={[{ marginLeft: 10, minWidth: P.minWidth, height: P.height, paddingHorizontal: 6, borderRadius: P.radius, borderWidth: 1.5, borderColor: col, alignItems: 'center', justifyContent: 'center', backgroundColor: hexA(col, warn ? 0.2 : 0.12) }, boxGlow(col, warn ? 12 : 8, warn ? 0.85 : 0.6), warn && !reduced ? S.pulse : null]}>
        <Text testID="timer-secs" style={[{ fontFamily: F.hud, fontSize: P.font, color: warn ? '#FFE3EA' : '#fff' }, textGlow(col, warn ? 9 : 6, 0.9)]}>{secs}</Text>
      </View>
    </View>
  );
}
