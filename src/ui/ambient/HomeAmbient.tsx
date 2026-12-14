/**
 * Home sky ambience (David, Nov 21): twinkling stars, softly flickering city window lights, blinking antenna beacons,
 * and a small neon plane or helicopter that crosses the sky at random times — one at a time, never all at once.
 *
 * Performance rules: CSS keyframes / Web Animations on transform + opacity only (compositor, no per-frame JS), a fixed
 * small number of nodes, pointerEvents none everywhere. Paused while the tab is hidden; Home unmounts (and the
 * scheduler stops) when another screen is open. prefers-reduced-motion or the in-game Reduced motion setting → static
 * stars / lights and no crossers. Web only (the shipped app is the PWA); native renders nothing.
 */
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import Svg, { Path, Ellipse, Line } from 'react-native-svg';
import { web } from '../neon/motion';
import { isIosWeb } from '../iosWeb';
import { CROSSER_SIZE, CrosserKind, Pass, nextDelay, nextKind, pickLane, planPass, readAmbientFlag, seeded } from './schedule';

const CYAN = '#22E6FF', PINK = '#FF3FD0', NAV_RED = '#FF4B5C', NAV_GREEN = '#39FF6A';
const iosCheap = () => isIosWeb();


const CSS = `
@keyframes pl-amb-tw-a { from { opacity: .12; transform: scale(.6); } to { opacity: .95; transform: scale(1); } }
@keyframes pl-amb-tw-b { from { opacity: .35; transform: scale(.8); } to { opacity: 1; transform: scale(1.15); } }
@keyframes pl-amb-tw-c { 0%, 55% { opacity: .08; } 100% { opacity: .8; } }
@keyframes pl-amb-win-off { 0%, 58% { opacity: .95; } 64%, 80% { opacity: .08; } 86%, 100% { opacity: .95; } }
@keyframes pl-amb-win-on { 0%, 40% { opacity: .06; } 48%, 88% { opacity: .9; } 94%, 100% { opacity: .06; } }
@keyframes pl-amb-win-dim { 0%, 100% { opacity: .9; } 50% { opacity: .45; } }
@keyframes pl-amb-blink { 0%, 7% { opacity: 1; } 14%, 100% { opacity: .12; } }
@keyframes pl-amb-rotor { from { transform: scaleX(1); } to { transform: scaleX(.18); } }
@keyframes pl-amb-tail { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
@keyframes pl-amb-heli-bob { from { transform: translateY(-1.5px); } to { transform: translateY(1.5px); } }
[data-amb-paused="1"], [data-amb-paused="1"] * { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) { [data-amb], [data-amb] * { animation: none !important; } }
`;
export function ensureAmbientCss() {
  if (!web || typeof document === 'undefined' || document.getElementById('pl-amb-css')) return;
  const el = document.createElement('style');
  el.id = 'pl-amb-css';
  el.textContent = CSS;
  document.head.appendChild(el);
}

/** true while the page is visible (document.visibilityState). */
export function usePageVisible() {
  const get = () => !web || typeof document === 'undefined' || document.visibilityState !== 'hidden';
  const [v, setV] = useState(get);
  useEffect(() => {
    if (!web || typeof document === 'undefined') return;
    const on = () => setV(get());
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  return v;
}

/** OS-level prefers-reduced-motion (the in-game setting is useReduced()). */
export function usePrefersReducedMotion() {
  const mq = () => (web && typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null);
  const [r, setR] = useState(() => !!mq()?.matches);
  useEffect(() => {
    const m = mq(); if (!m) return;
    const on = () => setR(m.matches);
    m.addEventListener ? m.addEventListener('change', on) : (m as any).addListener(on);
    return () => { m.removeEventListener ? m.removeEventListener('change', on) : (m as any).removeListener(on); };
  }, []);
  return r;
}

const loop = (name: string, ms: number, delay: number, alt = true, ease = 'ease-in-out'): any => ({
  animationName: name, animationDuration: `${Math.round(ms)}ms`, animationDelay: `${-Math.round(delay)}ms`,
  animationIterationCount: 'infinite', animationDirection: alt ? 'alternate' : 'normal', animationTimingFunction: ease, animationFillMode: 'both',
});

type Star = { x: number; y: number; s: number; v: 'a' | 'b' | 'c'; ms: number; d: number; c: string; o: number };
const STAR_TINTS = ['#FFFFFF', '#FFFFFF', '#DDF6FF', '#FFE9FB', '#BDF4FF'];
function makeStars(seed: number, n: number, w: number, h: number, pad = 4): Star[] {
  const r = seeded(seed);
  const out: Star[] = [];
  for (let i = 0; i < n; i++) {
    const v = (['a', 'a', 'b', 'c'] as const)[Math.floor(r() * 4)];
    out.push({ x: pad + r() * (w - pad * 2), y: pad + r() * (h - pad * 2), s: 1.2 + r() * (v === 'b' ? 1.6 : 1.1), v, ms: 1800 + r() * 4200, d: r() * 6000, c: STAR_TINTS[Math.floor(r() * STAR_TINTS.length)], o: v === 'c' ? 0.35 : v === 'b' ? 0.85 : 0.6 });
  }
  return out;
}

function StarDot({ st, x, y, reduced }: { st: Star; x: number; y: number; reduced: boolean }) {
  return (
    <View style={[{ position: 'absolute', left: x, top: y, width: st.s, height: st.s, borderRadius: st.s, backgroundColor: st.c, boxShadow: `0 0 ${st.s * 2.2}px ${st.c}` } as any,
      reduced ? { opacity: st.o } : loop(`pl-amb-tw-${st.v}`, st.ms, st.d)]} />
  );
}

/** Stars twinkling behind the Home header (screen space, so they are always in view). */
export function HeaderStars({ W, height, reduced, paused }: { W: number; height: number; reduced: boolean; paused: boolean }) {
  const stars = useMemo(() => makeStars(20261121, 22, 720, 240), []);
  if (!web) return null;
  return (
    <View pointerEvents="none" testID="amb-header-stars" {...({ dataSet: { amb: '1', ambPaused: paused ? '1' : '0' } } as any)}
      style={{ position: 'absolute', left: 0, top: 0, width: W, height, overflow: 'hidden' }}>
      {stars.map((st, i) => <StarDot key={i} st={st} x={(st.x / 720) * W} y={(st.y / 240) * height} reduced={reduced} />)}
    </View>
  );
}

/*
 * Map-space layout (MAP_W 720 x MAP_H 1280 units; the painted map-bg.webp is 2x). Sky above the skyline is y < ~285;
 * the downtown towers sit at x 30–290, y 286–420. Window positions were sampled from dark tower pixels in the art.
 */
const WINDOWS: [number, number][] = [[40.5,361],[41.5,393],[36,356],[99.5,388],[88,377],[124.5,393.5],[129.5,333.5],[125.5,384.5],[136,337.5],[130.5,340.5],[126.5,357.5],[188,386.5],[186.5,314],[186,381],[180.5,312.5],[175,312],[185.5,323.5],[177,360],[172.5,375.5],[177.5,378],[189.5,329.5],[171,380.5],[227.5,381],[215.5,364],[212.5,375.5],[211,380],[216,372],[258,395.5],[254,381.5],[254.5,390.5],[67,378.5],[65,374.5],[154,372],[144,375.5],[282,384],[279,388]];
/** Antenna tips of the three tallest towers (red aircraft-warning beacons). */
const BEACONS: [number, number][] = [[130, 306], [174.5, 287], [255, 344]];
const WIN_TINTS = ['#FFE7A3', '#FFF4D6', '#FFD27A', '#FFE7A3', '#FFF4D6', '#BFF6FF'];
/** Sky the crossers fly through: just above the skyline (map units, lane top .. art bottom). */
export const SKY_LANE_MAP: [number, number] = [205, 284];

/** Stars in the painted sky + flickering city windows + antenna beacons. Lives inside the map so it scrolls with it. */
export function CitySky({ k, reduced, paused }: { k: number; reduced: boolean; paused: boolean }) {
  const stars = useMemo(() => makeStars(7331, 34, 720, 250, 10).map((s) => ({ ...s, y: s.y + 18 })), []);
  const wins = useMemo(() => {
    const r = seeded(4242);
    return WINDOWS.map(([x, y]) => {
      const p = r();
      const kind = p < 0.45 ? 'pl-amb-win-off' : p < 0.75 ? 'pl-amb-win-on' : 'pl-amb-win-dim';
      return { x, y, kind, ms: 5000 + r() * 11000, d: r() * 16000, c: WIN_TINTS[Math.floor(r() * WIN_TINTS.length)], w: 1.5 + r() * 0.9 };
    });
  }, []);
  if (!web) return null;
  return (
    <View pointerEvents="none" testID="amb-city" {...({ dataSet: { amb: '1', ambPaused: paused ? '1' : '0' } } as any)}
      style={{ position: 'absolute', left: 0, top: 0, width: 720 * k, height: 440 * k }}>
      {stars.map((st, i) => <StarDot key={`s${i}`} st={st} x={st.x * k} y={st.y * k} reduced={reduced} />)}
      {wins.map((w, i) => (
        <View key={`w${i}`} testID={i === 0 ? 'amb-window' : undefined}
          style={[{ position: 'absolute', left: w.x * k - w.w / 2, top: w.y * k - w.w * 0.65, width: w.w, height: w.w * 1.3, borderRadius: 0.6, backgroundColor: w.c, ...(iosCheap() ? {} : { boxShadow: `0 0 4px ${w.c}` }) } as any,
            reduced ? { opacity: 0.85 } : loop(w.kind, w.ms, w.d, false, 'linear')]} />
      ))}
      {BEACONS.map(([x, y], i) => (
        <View key={`b${i}`} style={[{ position: 'absolute', left: x * k - 1.5, top: y * k - 1.5, width: 3, height: 3, borderRadius: 3, backgroundColor: NAV_RED, ...(iosCheap() ? {} : { boxShadow: `0 0 6px 1px ${NAV_RED}` }) } as any,
          reduced ? { opacity: 0.8 } : loop('pl-amb-blink', 1900 + i * 230, i * 700, false, 'linear')]} />
      ))}
    </View>
  );
}

function Light({ x, y, color, size = 2.6, blink }: { x: number; y: number; color: string; size?: number; blink?: { ms: number; d: number } }) {
  return <View style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: size, backgroundColor: color, ...(iosCheap() ? {} : { boxShadow: `0 0 5px 1px ${color}` }) } as any, blink ? loop('pl-amb-blink', blink.ms, blink.d, false, 'linear') : null]} />;
}

/** Side-view neon jet, nose to the right. */
function PlaneArt() {
  const { w, h } = CROSSER_SIZE.plane;
  return (
    <View style={{ width: w, height: h }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, ...(iosCheap() ? {} : { filter: `drop-shadow(0 0 2.5px ${CYAN})` }) } as any}>
        <Svg width={w} height={h} viewBox="0 0 40 16">
          <Path d="M3 8.2 C6 6.6 10 6.4 14 6.4 L32 6.4 C36 6.4 38.6 7.3 39.4 8.3 C38.6 9.4 36 10.2 32 10.2 L9 10.2 C6 10.2 4 9.4 3 8.2 Z" fill="#0B1030" stroke={CYAN} strokeWidth={1.1} />
          <Path d="M4.2 7.6 L2 1.6 L5.6 1.6 L11 6.5" fill="#0B1030" stroke={CYAN} strokeWidth={1.1} strokeLinejoin="round" />
          <Path d="M17 9.4 L25 9.4 L19.5 14.6 L16.2 14.6 Z" fill="#0B1030" stroke={PINK} strokeWidth={1} strokeLinejoin="round" />
          <Line x1={14} y1={8.1} x2={33} y2={8.1} stroke="#BFF6FF" strokeWidth={0.9} strokeDasharray="1.1 1.6" />
        </Svg>
      </View>
      <Light x={2.4} y={1.6} color="#FFFFFF" size={2.4} blink={{ ms: 1500, d: 0 }} />
      <Light x={22} y={10.6} color={NAV_RED} blink={{ ms: 1100, d: 500 }} />
      <Light x={16.6} y={14.6} color={NAV_GREEN} size={2.2} />
    </View>
  );
}

/** Side-view neon helicopter, nose to the right, spinning rotors. */
function HeliArt() {
  const { w, h } = CROSSER_SIZE.heli;
  return (
    <View style={[{ width: w, height: h }, loop('pl-amb-heli-bob', 900, 0)]}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: w, height: h, ...(iosCheap() ? {} : { filter: `drop-shadow(0 0 2.5px ${PINK})` }) } as any}>
        <Svg width={w} height={h} viewBox="0 0 36 20">
          <Path d="M15 11 L3 9.2 L3 11.4 L15 13.6 Z" fill="#0B1030" stroke={PINK} strokeWidth={1} strokeLinejoin="round" />
          <Ellipse cx={23} cy={11.5} rx={8.6} ry={5.2} fill="#0B1030" stroke={PINK} strokeWidth={1.1} />
          <Path d="M24.5 7.4 C28.5 7.6 31 9.6 31.4 11.6 L25 11.6 Z" fill="rgba(34,230,255,0.35)" stroke={CYAN} strokeWidth={0.8} />
          <Line x1={23} y1={6.3} x2={23} y2={3.6} stroke={PINK} strokeWidth={1.1} />
          <Line x1={18} y1={16.6} x2={19} y2={18.6} stroke={CYAN} strokeWidth={0.9} />
          <Line x1={27} y1={16.6} x2={26.4} y2={18.6} stroke={CYAN} strokeWidth={0.9} />
          <Line x1={14.5} y1={18.8} x2={30.5} y2={18.8} stroke={CYAN} strokeWidth={1.1} strokeLinecap="round" />
        </Svg>
      </View>
      {/* main rotor seen edge-on: a glowing bar that sweeps (scaleX); 40px span centred on the mast at x=23 (David Nov 21: a little longer) */}
      <View style={[{ position: 'absolute', left: 3, top: 2.4, width: 40, height: 1.6, borderRadius: 1, backgroundColor: '#E9FBFF', ...(iosCheap() ? {} : { boxShadow: `0 0 4px ${CYAN}` }), transformOrigin: '50% 50%' } as any, loop('pl-amb-rotor', 70, 0, true, 'linear')]} />
      {/* tail rotor */}
      <View style={[{ position: 'absolute', left: 0, top: 6.6, width: 6, height: 6 } as any, loop('pl-amb-tail', 240, 0, false, 'linear')]}>
        <View style={{ position: 'absolute', left: 2.5, top: 0, width: 1, height: 6, backgroundColor: '#E9FBFF' }} />
        <View style={{ position: 'absolute', left: 0, top: 2.5, width: 6, height: 1, backgroundColor: '#E9FBFF' }} />
      </View>
      <Light x={4} y={11.8} color={NAV_RED} blink={{ ms: 1200, d: 0 }} />
      <Light x={23} y={17} color={NAV_GREEN} size={2} />
    </View>
  );
}

declare const globalThis: any;

/**
 * Sky traffic, rendered inside the map (above the painted sky, behind the tier cards and the character). One crosser at
 * a time; the next pass is scheduled only after the previous one has left. Lane: the sky just above the skyline when it
 * is scrolled into view, otherwise a strip just under the header; never across the character (read from the DOM at
 * launch time). headerH / footerTop are in screen coordinates.
 */
export function SkyTraffic({ W, mapH, headerH, footerTop, k, reduced, paused }: { W: number; mapH: number; headerH: number; footerTop: number; k: number; reduced: boolean; paused: boolean }) {
  const flag = useMemo(() => (web && typeof window !== 'undefined' ? readAmbientFlag(window.location.search, safeGet('pricelife.ambient')) : { fast: false, force: null }), []);
  const [pass, setPass] = useState<(Pass & { id: number }) | null>(null);
  const root = useRef<any>(null);
  const mover = useRef<any>(null);
  const anim = useRef<Animation | null>(null);
  const timer = useRef<any>(null);
  const history = useRef<CrosserKind[]>([]);
  const first = useRef(true);
  const ids = useRef(0);
  const live = useRef({ W, headerH, footerTop, k, active: false });
  const active = web && !reduced && !paused;
  live.current = { W, headerH, footerTop, k, active };

  const debug = (current: CrosserKind | null) => { if (web) globalThis.__pricelifeAmbient = { current, passes: ids.current, history: history.current.slice(), fast: flag.fast }; };

  const schedule = useCallback(() => {
    clearTimeout(timer.current);
    if (!live.current.active) return;
    const ms = nextDelay(Math.random, first.current, flag.fast);
    first.current = false;
    timer.current = setTimeout(() => launch(), ms);
  }, []);

  const launch = useCallback(() => {
    const L = live.current;
    if (!L.active || !root.current || typeof document === 'undefined') return;
    const kind = nextKind(Math.random, history.current, flag.force);
    const { h } = CROSSER_SIZE[kind];
    // everything in this layer's own coordinates (it lives inside the map, so it scrolls with the scene)
    const base = (root.current as HTMLElement).getBoundingClientRect();
    const scr = document.querySelector('[data-testid="screen-map"]') as HTMLElement | null;
    const off = (scr ? scr.getBoundingClientRect().top : 0) - base.top; // screen-y -> layer-y
    const veh = document.querySelector('[data-testid="map-vehicle"]') as HTMLElement | null;
    const vr = veh?.getBoundingClientRect();
    const avoid = vr ? [{ top: vr.top - base.top - 6, bottom: vr.bottom - base.top + 6 }] : [];
    // prefer a lane clear of the tier cards too (the crosser passes behind them), else just clear of the character
    const cards = [...document.querySelectorAll('[data-testid^="milestone-"]')].map((c) => { const r = c.getBoundingClientRect(); return { top: r.top - base.top, bottom: r.bottom - base.top }; });
    const lane = (av: { top: number; bottom: number }[]) => pickLane(Math.random, {
      sky: { top: SKY_LANE_MAP[0] * L.k, bottom: SKY_LANE_MAP[1] * L.k },
      fallback: { top: L.headerH + 6 + off, bottom: L.headerH + 78 + off },
      visible: { top: L.headerH + 2 + off, bottom: L.footerTop - 16 + off },
      avoid: av, h, margin: 6,
    });
    const y = lane([...avoid, ...cards]) ?? lane(avoid);
    if (y == null) { schedule(); return; }
    history.current.push(kind);
    if (history.current.length > 6) history.current.shift();
    ids.current += 1;
    setPass({ ...planPass(Math.random, kind, y, flag.fast), id: ids.current });
  }, []);

  // start the WAAPI move when a pass mounts; when it ends, clear it and schedule the next one
  useLayoutEffect(() => {
    if (!pass || !mover.current) return;
    debug(pass.kind);
    const { w } = CROSSER_SIZE[pass.kind];
    const Wn = live.current.W;
    const x0 = pass.fromLeft ? -w - 10 : Wn + 10, x1 = pass.fromLeft ? Wn + 10 : -w - 10;
    const el = mover.current as HTMLElement;
    const a = el.animate(
      [{ transform: `translate3d(${x0}px, 0px, 0)` }, { transform: `translate3d(${(x0 + x1) / 2}px, ${pass.drift / 2}px, 0)` }, { transform: `translate3d(${x1}px, ${pass.drift}px, 0)` }],
      { duration: pass.ms, easing: 'linear', fill: 'both' },
    );
    anim.current = a;
    if (!live.current.active) a.pause();
    a.onfinish = () => { anim.current = null; setPass(null); debug(null); schedule(); };
    return () => { a.onfinish = null; a.cancel(); if (anim.current === a) anim.current = null; };
  }, [pass?.id]);

  // pause / resume with tab visibility (and reduced motion)
  useEffect(() => {
    ensureAmbientCss();
    if (!active) { clearTimeout(timer.current); anim.current?.pause(); if (reduced) { anim.current?.cancel(); anim.current = null; setPass(null); } return; }
    if (anim.current) anim.current.play();
    else if (!pass) schedule();
  }, [active]);

  useEffect(() => () => { clearTimeout(timer.current); anim.current?.cancel(); if (web) delete globalThis.__pricelifeAmbient; }, []);

  if (!web || reduced) return null;
  return (
    <View ref={root} pointerEvents="none" testID="amb-traffic" {...({ dataSet: { amb: '1', ambPaused: paused ? '1' : '0' } } as any)}
      style={{ position: 'absolute', left: 0, top: 0, width: W, height: mapH, overflow: 'hidden' }}>
      {pass && (
        <View key={pass.id} ref={mover} testID={`amb-${pass.kind}`} {...({ dataSet: { dir: pass.fromLeft ? 'ltr' : 'rtl' } } as any)}
          style={{ position: 'absolute', left: 0, top: pass.y, willChange: 'transform', transform: [{ translateX: pass.fromLeft ? -200 : W + 200 }] } as any}>
          <View style={{ transform: [{ scaleX: pass.fromLeft ? 1 : -1 }] }}>
            {pass.kind === 'plane' ? <PlaneArt /> : <HeliArt />}
          </View>
        </View>
      )}
    </View>
  );
}

function safeGet(key: string): string | null {
  try { return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null; } catch { return null; }
}
