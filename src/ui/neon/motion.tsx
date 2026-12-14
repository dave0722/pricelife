/**
 * Neon motion kit. Rules (docs/VISUAL-RESEARCH.md): animate only transform + opacity (compositor), drive loops with CSS
 * keyframes (no per-frame JS), spring curves via CSS linear() easing, one rAF-driven canvas only for short particle
 * bursts (sized to devicePixelRatio so it stays sharp), and everything collapses to static when reduced motion is on.
 */
import { canvasDpr } from '../iosWeb';
import React, { useEffect, useMemo, useRef } from 'react';
import { View, Image, StyleSheet, Platform, StyleProp, ViewStyle } from 'react-native';
import { Asset } from 'expo-asset';
import { useStore } from '../../store/game';
import { hexA } from './glow';

export const web = Platform.OS === 'web';
export function useReduced() { return useStore((s) => s.game.settings.reducedMotion); }
/** Effects tier from Settings > Effects quality ('auto' follows the runtime frame-rate monitor). */
export function useFx(): 'high' | 'low' | 'off' {
  return useStore((s) => { const q = s.game.settings.quality; if (s.game.settings.reducedMotion || q === 'off') return 'off'; if (q === 'low' || (q === 'auto' && s.ui.runtimeQualityLow)) return 'low'; return 'high'; });
}

/** Spring easings sampled into CSS linear() (Chrome 113+, Safari 17.2+, Firefox 112+); older engines fall back to ease-out. */
function springLinear(stiff: number, damp: number, n = 40) {
  const pts: string[] = [];
  const w0 = Math.sqrt(stiff), z = damp / (2 * Math.sqrt(stiff));
  const wd = w0 * Math.sqrt(Math.max(1e-6, 1 - z * z));
  const T = 1.0;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * T;
    const v = z < 1 ? 1 - Math.exp(-z * w0 * t) * (Math.cos(wd * t) + (z * w0 / wd) * Math.sin(wd * t)) : 1 - Math.exp(-w0 * t) * (1 + w0 * t);
    pts.push((i === n ? 1 : v).toFixed(4));
  }
  return `linear(${pts.join(', ')})`;
}
const SUPPORTS_LINEAR = web && typeof CSS !== 'undefined' && !!CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)');
/** bouncy (pop-ins, slams), smooth (moves, camera), gentle (UI settles) */
export const SPRING = {
  bouncy: SUPPORTS_LINEAR ? springLinear(170, 12) : 'cubic-bezier(.34,1.56,.64,1)',
  smooth: SUPPORTS_LINEAR ? springLinear(120, 20) : 'cubic-bezier(.22,1,.36,1)',
  gentle: SUPPORTS_LINEAR ? springLinear(90, 17) : 'cubic-bezier(.22,1,.36,1)',
};
const SINE = 'cubic-bezier(.45,0,.55,1)';

type KF = Record<string, any>;
/** CSS keyframe animation style (web only, null otherwise or when reduced). */
export function kf(frames: KF, ms: number, o: { delay?: number; ease?: string; loop?: boolean; alternate?: boolean; fill?: string } = {}): any {
  if (!web) return null;
  return {
    animationKeyframes: [frames], animationDuration: `${ms}ms`, animationDelay: `${o.delay ?? 0}ms`, animationTimingFunction: o.ease ?? SPRING.smooth,
    animationIterationCount: o.loop ? 'infinite' : 1, animationDirection: o.alternate ? 'alternate' : 'normal', animationFillMode: o.fill ?? 'both',
  };
}
export const loopSine = (frames: KF, ms: number, delay = 0) => kf(frames, ms, { loop: true, alternate: true, ease: SINE, delay });

/** Gentle idle float, optionally with a 3D sway (perspective rotateY), for products / chest / vehicles. */
export function Float({ children, amp = 6, ms = 2600, sway = 0, style, delay = 0 }: { children: React.ReactNode; amp?: number; ms?: number; sway?: number; style?: StyleProp<ViewStyle>; delay?: number }) {
  const reduced = useReduced();
  const a = reduced ? null : loopSine({ '0%': { transform: [{ perspective: 700 }, { translateY: amp * 0.5 }, { rotateY: `${-sway}deg` }, { rotateZ: `${-sway * 0.15}deg` }] }, '100%': { transform: [{ perspective: 700 }, { translateY: -amp * 0.5 }, { rotateY: `${sway}deg` }, { rotateZ: `${sway * 0.15}deg` }] } }, ms, delay);
  return <View style={[style, a]}>{children}</View>;
}

/** Spring pop-in (scale + fade). */
export function Pop({ children, delay = 0, from = 0.6, style, ms = 700 }: { children: React.ReactNode; delay?: number; from?: number; style?: StyleProp<ViewStyle>; ms?: number }) {
  const reduced = useReduced();
  const a = reduced ? null : kf({ '0%': { opacity: 0, transform: [{ scale: from }] }, '35%': { opacity: 1 }, '100%': { opacity: 1, transform: [{ scale: 1 }] } }, ms, { delay, ease: SPRING.bouncy });
  return <View style={[style, a]}>{children}</View>;
}
/** Spring rise-in (translateY + fade). */
export function Rise({ children, delay = 0, dist = 26, style, ms = 650 }: { children: React.ReactNode; delay?: number; dist?: number; style?: StyleProp<ViewStyle>; ms?: number }) {
  const reduced = useReduced();
  const a = reduced ? null : kf({ '0%': { opacity: 0, transform: [{ translateY: dist }] }, '40%': { opacity: 1 }, '100%': { opacity: 1, transform: [{ translateY: 0 }] } }, ms, { delay, ease: SPRING.gentle });
  return <View style={[style, a]}>{children}</View>;
}
/** Big headline slam-in: overshoot from 2.4x with motion blur-free bloom flash behind. */
export function Slam({ children, color, delay = 0, style }: { children: React.ReactNode; color: string; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduced();
  const a = reduced ? null : kf({ '0%': { opacity: 0, transform: [{ scale: 2.4 }] }, '30%': { opacity: 1 }, '100%': { opacity: 1, transform: [{ scale: 1 }] } }, 620, { delay, ease: SPRING.bouncy });
  const bloom = reduced ? { opacity: 0.35 } : kf({ '0%': { opacity: 0, transform: [{ scale: 0.4 }] }, '45%': { opacity: 1, transform: [{ scale: 1.15 }] }, '100%': { opacity: 0.35, transform: [{ scale: 1 }] } }, 900, { delay: delay + 120, ease: SPRING.smooth });
  return (
    <View style={[{ alignItems: 'center', justifyContent: 'center', overflow: 'visible' }, style]}>
      {/* Soft circular bloom, faded to transparent before the box edge so a ScrollView cannot clip a rectangle. */}
      <View pointerEvents="none" style={{ position: 'absolute', alignItems: 'center', justifyContent: 'center', left: 0, right: 0, top: 0, bottom: 0, overflow: 'visible' }}>
        <View style={[
          { width: 260, height: 260 },
          web ? { backgroundImage: `radial-gradient(circle at center, ${hexA(color, 0.36)} 0%, ${hexA(color, 0.14)} 28%, ${hexA(color, 0.05)} 48%, transparent 70%)` } as any : { backgroundColor: hexA(color, 0.16), borderRadius: 999 },
          bloom,
        ]} />
      </View>
      <View style={a}>{children}</View>
    </View>
  );
}

function useAssetUri(mod: any) {
  return useMemo(() => { try { return Asset.fromModule(mod).uri; } catch { return null; } }, [mod]);
}

/**
 * Light pulses travelling up the painted neon road: a soft white/cyan band moves through a container masked by the
 * road's own neon-edge alpha (assets/neon/map-neon.webp), so the pulses follow the painted curves exactly.
 * Only the band's transform animates (compositor); the mask layer itself never repaints.
 */
export function RoadPulses({ mask, style }: { mask: any; style?: StyleProp<ViewStyle> }) {
  const reduced = useFx() === 'off';
  const uri = useAssetUri(mask);
  const ref = useRef<any>(null);
  useEffect(() => {
    const el = ref.current as HTMLElement | null; if (!web || !el || !uri) return;
    const s = el.style as any;
    s.webkitMaskImage = s.maskImage = `url("${uri}")`; s.webkitMaskSize = s.maskSize = '100% 100%'; s.webkitMaskRepeat = s.maskRepeat = 'no-repeat';
    s.mixBlendMode = 'screen';
  }, [uri, reduced]);
  if (!web || reduced) return null;
  const band = (delay: number, col: string) => (
    <View key={delay} style={[StyleSheet.absoluteFill, kf({ '0%': { transform: [{ translateY: '100%' }] }, '100%': { transform: [{ translateY: '-100%' }] } }, 5200, { loop: true, delay, ease: 'cubic-bezier(.4,0,.6,1)' })]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: '42%', height: '16%', backgroundImage: `linear-gradient(to bottom, transparent, ${col} 45%, #ffffff 50%, ${col} 55%, transparent)` } as any} />
    </View>
  );
  return (
    <View ref={ref} testID="road-pulses" pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }, style]}>
      {band(0, 'rgba(120,245,255,0.85)')}
      {band(-2600, 'rgba(255,120,230,0.85)')}
    </View>
  );
}

/**
 * Parallax: wraps a layer and (on desktop) offsets it by depth x the pointer vector, plus an optional slow autonomous
 * drift. Phone tilt / deviceorientation is intentionally ignored: raw gyro on Android Chrome made the splash and
 * footer jump when the phone moved. Writes transforms straight to the DOM (no React renders) and smooths with a CSS
 * transition, so pointer input never blocks the main thread.
 */
const layers = new Set<{ el: HTMLElement; depth: number }>();
let inputBound = false;
function bindInput() {
  if (inputBound || !web || typeof window === 'undefined') return; inputBound = true;
  let raf = 0; let tx = 0, ty = 0;
  const apply = () => { raf = 0; layers.forEach(({ el, depth }) => { el.style.transform = `translate3d(${(-tx * depth).toFixed(2)}px, ${(-ty * depth).toFixed(2)}px, 0)`; }); };
  const set = (x: number, y: number) => { tx = Math.max(-1, Math.min(1, x)); ty = Math.max(-1, Math.min(1, y)); if (!raf) raf = requestAnimationFrame(apply); };
  // Mouse only. Touch and deviceorientation are omitted so a handheld phone stays rock-steady.
  window.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1); }, { passive: true });
}
export function Parallax({ depth, children, style, drift = 0 }: { depth: number; children?: React.ReactNode; style?: StyleProp<ViewStyle>; drift?: number }) {
  const reduced = useReduced();
  const ref = useRef<any>(null);
  useEffect(() => {
    const el = ref.current as HTMLElement | null; if (!web || !el || reduced) return;
    bindInput();
    el.style.transition = 'transform 900ms cubic-bezier(.22,1,.36,1)'; el.style.willChange = 'transform';
    const rec = { el, depth }; layers.add(rec); return () => { layers.delete(rec); };
  }, [depth, reduced]);
  const d = drift && !reduced ? loopSine({ '0%': { transform: [{ translateX: -drift }, { translateY: drift * 0.4 }] }, '100%': { transform: [{ translateX: drift }, { translateY: -drift * 0.4 }] } }, 9000 + depth * 900) : null;
  return (
    <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, style]}>
      <View pointerEvents="box-none" style={[StyleSheet.absoluteFill, d]}>
        <View ref={ref} pointerEvents="box-none" style={StyleSheet.absoluteFill}>{children}</View>
      </View>
    </View>
  );
}

/** CSS mask helper for an RN-web view (e.g. fade the top of the foreground layer into the sky layer). */
export function useCssMask(ref: React.RefObject<any>, mask: string) {
  useEffect(() => { const el = ref.current as HTMLElement | null; if (!web || !el) return; const s = el.style as any; s.webkitMaskImage = s.maskImage = mask; }, [mask]);
}

/** Pulsing glow ring (pedestal, nodes): scale + opacity loop. */
export function PulseRing({ size, color, ms = 1800, style, thick = 2 }: { size: number; color: string; ms?: number; style?: StyleProp<ViewStyle>; thick?: number }) {
  const reduced = useReduced();
  if (reduced) return null;
  return <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, borderWidth: thick, borderColor: color }, web ? { boxShadow: `0 0 12px ${color}` } as any : null, kf({ '0%': { opacity: 0.9, transform: [{ scale: 0.7 }] }, '100%': { opacity: 0, transform: [{ scale: 1.5 }] } }, ms, { loop: true, ease: 'cubic-bezier(.22,1,.36,1)' }), style]} />;
}

/** Diagonal glow sweep across a button face (clip with overflow hidden on the parent). */
export function GlowSweep({ delay = 600, every = 3800 }: { delay?: number; every?: number }) {
  const reduced = useReduced();
  if (!web || reduced) return null;
  const pct = Math.round((900 / every) * 100);
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, kf({ '0%': { transform: [{ translateX: '-120%' }] }, [`${pct}%`]: { transform: [{ translateX: '120%' }] }, '100%': { transform: [{ translateX: '120%' }] } }, every, { loop: true, delay, ease: 'cubic-bezier(.45,0,.55,1)' })]}>
      <View style={{ position: 'absolute', top: 0, bottom: 0, left: '30%', width: '40%', backgroundImage: 'linear-gradient(105deg, transparent 20%, rgba(255,255,255,0.22) 50%, transparent 80%)' } as any} />
    </View>
  );
}

/**
 * Coin burst: one canvas at devicePixelRatio resolution (razor sharp), gold vector coins with spin (x-scale), gravity
 * and fade; rAF + delta time, removes itself after ~1.8 s. No React work per frame.
 */
export function CoinBurst({ count: count0 = 26, originY = 0.5, testID = 'fx-coins', delay = 0, spread = 1 }: { count?: number; originY?: number; testID?: string; delay?: number; /** 1 = default throw; lower keeps coins closer to the chest. */ spread?: number }) {
  const fx = useFx(); const reduced = fx === 'off' || count0 <= 0;
  const count = fx === 'low' ? Math.ceil(count0 / 2) : count0;
  const host = useRef<any>(null);
  useEffect(() => {
    if (!web || reduced) return;
    const el = host.current as HTMLElement; if (!el) return;
    const dpr = canvasDpr(2);
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    Object.assign(cv.style, { position: 'absolute', inset: '0', width: `${W}px`, height: `${H}px`, pointerEvents: 'none' });
    el.appendChild(cv); const ctx = cv.getContext('2d')!; ctx.scale(dpr, dpr);
    const n = count; const s = Math.max(0.2, spread);
    const P = Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4 * s; const sp = (260 + Math.random() * 380) * s; return { x: W / 2, y: H * originY, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: 6 + Math.random() * 6, ph: Math.random() * 6, spin: 6 + Math.random() * 10, sparkle: i % 4 === 0 }; });
    let raf = 0, last = 0, t = 0;
    const coin = (x: number, y: number, r: number, sx: number) => {
      ctx.save(); ctx.translate(x, y); ctx.scale(Math.max(0.12, Math.abs(sx)), 1);
      const g = ctx.createLinearGradient(-r, -r, r, r); g.addColorStop(0, '#FFF3B0'); g.addColorStop(0.45, '#FFC53D'); g.addColorStop(1, '#C77700');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(255,240,180,0.9)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    };
    const step = (ts: number) => {
      const dt = last ? Math.min(0.033, (ts - last) / 1000) : 0; last = ts; t += dt;
      ctx.clearRect(0, 0, W, H);
      if (t * 1000 >= delay) {
        const life = t - delay / 1000;
        ctx.globalAlpha = Math.max(0, Math.min(1, (1.8 - life) / 0.5));
        ctx.shadowColor = 'rgba(255,197,61,0.8)'; ctx.shadowBlur = 8;
        for (const p of P) { p.vy += 900 * dt; p.vx *= 1 - 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; coin(p.x, p.y, p.r, Math.cos(p.ph + life * p.spin)); }
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
      }
      if (t < 1.8 + delay / 1000) raf = requestAnimationFrame(step); else cv.remove();
    };
    raf = requestAnimationFrame(step);
    return () => { cancelAnimationFrame(raf); cv.remove(); };
  }, [reduced, count, originY, delay, spread]);
  if (reduced) return null;
  return <View ref={host} style={StyleSheet.absoluteFill} pointerEvents="none" testID={testID} />;
}

/** Soft glow trail behind a moving vehicle. */
export function GlowTrail({ width, color, style }: { width: number; color: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReduced();
  // iOS: no filter:blur (offscreen pass every frame on the Home vehicle). The gradient already feathers the trail.
  return <View pointerEvents="none" style={[{ position: 'absolute', width, height: Math.max(6, width * 0.12), borderRadius: 999, backgroundImage: `linear-gradient(to left, ${hexA(color, 0.0)}, ${hexA(color, 0.75)} 60%, ${hexA(color, 0)})` } as any, web ? { boxShadow: `0 0 8px ${hexA(color, 0.35)}` } as any : { backgroundColor: hexA(color, 0.3) }, reduced ? null : loopSine({ '0%': { opacity: 0.55 }, '100%': { opacity: 1 } }, 900), style]} />;
}

export function PreloadImages({ sources }: { sources: any[] }) {
  // Pre-decode painted art off-screen (keeps the first frame of a screen from flashing in late).
  useEffect(() => {
    if (!web) return;
    // Wait until the page has loaded and the main thread is idle so this never competes with first paint.
    let done = false; let t: any;
    const run = () => { if (done) return; done = true; for (const s of sources) { try { const u = Asset.fromModule(s).uri; const im = new (window as any).Image(); im.decoding = 'async'; im.src = u; im.decode?.().catch(() => {}); } catch {} } };
    const later = () => { t = setTimeout(() => { const ric = (window as any).requestIdleCallback; ric ? ric(run, { timeout: 2000 }) : run(); }, 1200); };
    if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
    return () => { done = true; clearTimeout(t); window.removeEventListener('load', later); };
  }, []);
  return null;
}
export { Image as RNImage };
