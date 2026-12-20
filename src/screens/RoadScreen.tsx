/**
 * ROAD TO RICHES (David, Nov 25 2026 7:46 AM): the main mode. Type the price; the closer (rarer) the answer, the
 * farther you drive. Your wealth is your spot on the road (src/road/road.ts): every answer is a normal Guess-Game
 * answer (same items, points, pay and server ledger), and the metres shown are what that real fortune gain moved you.
 * Look: painted night plates + a live three.js PBR ride (src/road/scene.ts), home-style neon glass UI (v2 mockups).
 */
import { enterWorldPressed } from '../leaderboard/wealthSync';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/** a layout mark for the ride's clear band: 't' = UI above the ride (its bottom edge counts), 'b' = UI below it (its top edge) */
export type BandMark = (kind: 't' | 'b', key: string) => { ref: (node: any) => void; onLayout: () => void };
import { View, Text, Pressable, Image, Platform, StyleSheet, ScrollView, Animated, Easing } from 'react-native';
import { useWindowDimensions, useFrame } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Path, Defs, LinearGradient as SvgLinear, Stop } from 'react-native-svg';
import { useStore, actions, go, getStore, setUi, setRoadBackHook } from '../store/game';
import { now, IS_E2E } from '../store/clock';
import { bonusRoom } from '../game/payouts';
import * as G from '../game/state';
import { ROAD_QUESTION_MS, ROAD_QUESTION_SECONDS, questionMsFor, wholePrice } from '../game/scoring';
import { ITEM_BY_ID } from '../game/items';
import { playerStatus } from '../game/progress';
import { formatMoney, formatShort } from '../game/format';
import { PRICE_PROMPT, AVG_LABEL } from '../game/prompt';
import { TRAVEL_MODES, TRAVEL_LABEL, TravelMode, TIERS, tierFor } from '../game/tiers';
import { DestinationsSheet, AnchorPress, type Anchor } from '../ui/DestinationsSheet';
import { ITEM_IMG } from '../ui/itemImages';
import { UI } from '../ui/assets';
import { C, F } from '../ui/theme';
import { hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { Sky } from '../ui/neon/kit';
import { PriceReels } from '../ui/neon/PriceReels';
import { NeonButton } from '../ui/neon/kit';
import { FirstNamePrompt } from './FirstNamePrompt';
import { SAVE_SCORE_BUTTON, shouldShowSaveScoreButton } from '../game/firstVisit';
import { roadShareText, ROAD_TIER_EMOJI, SITE_URL } from '../game/share';
import { Slam } from '../ui/neon/motion';
import { sfx, haptic } from '../ui/feedback';
import { roadConfigFor } from '../road/quality';
import { loadGraphicsSettings } from '../world/graphicsSettings';
import { stopRoadPrefetch } from '../road/preload';
import {
  ZONES, roadSpot, rarityFor, revealSubtitle, RARITY_INFO, pctOffLabel, RARITY, kmGained, formatDistance, STAT_IDS, STAT_NAMES, MPH_RANGE, MAX_LEVEL, upgradeCost, levelOf,
  topMph, lookFor, newRoadSave, ROAD_LIVES, ROAD_QUESTIONS, isWayOff, roadLivesLeft, travelStyle, TRAVEL_COPY, CRUISE_ALT_FT, type RarityTier, type StatId, type RealRarity, zoneFor, RIDES, RIDE, activeRide, reachedRide, ridesUnlocked, cruiseMps, streamMps, type RideId,
  RUSH, RUSH_MS, priceHint, roadKm, MI_PER_KM, markerMi, isStalled, ridePerks, boostPct, timeBonusMs, BOOST_PCT_PER_LEVEL, TIME_S_PER_LEVEL,
} from '../road/road';
import { IS_PREVIEW } from '../config/preview';
import { roadDriveRng, roadChallengeScore, roadScoreLine, markChallengeDone, roadDoneKey } from '../game/roadChallenge';
import { HeadToHead } from './HeadToHead';
import { fitLabel } from './GameResultCard';
import { h2hOutcome } from '../game/share';
import { BOOST_TIME_MUL, DRIVE_PHASE_MS, DRIVE_RUSH, mulberry32, rollBoostDrive, coinApproachMps, coinSpacing, coinValue, driveMps, CLIMB_STOPS } from '../road/coins';
import { realRarity } from '../road/server';
import { boostFor } from '../road/upgrades';
import { RIDE_THUMB } from '../road/thumbs';
import { NeonIcon, type NeonIconName } from '../ui/neon/NeonIcons';
import type { RoadScene, RoadView } from '../road/scene';
import { useRoadRunner } from '../runner/rrRunner';
import { t as tx } from '../i18n';

type Phase = 'menu' | 'drive' | 'question' | 'locked' | 'reveal' | 'reward' | 'checkpoint' | 'summary' | 'garage';
const web = Platform.OS === 'web';
const CYAN = '#22E6FF', MAG = '#FF3FD0', GOLD = '#FFD23F', PURPLE = '#B07BFF';
/** Road prices and guesses are whole dollars (David, Nov 25 1:11 PM) */
const whole = (v: number) => formatMoney(wholePrice(v), { cents: false });
const money = (v: number) => (v >= 1_000_000 ? formatShort(v) : formatMoney(v));

// ---------------------------------------------------------------- 3D canvas host
function useRoadScene(quality: string, shakeRef: { current: boolean }, ride: RideId) {
  const [scene, setScene] = useState<RoadScene | null>(null);
  const [failed, setFailed] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!web || !canvasRef.current) { setFailed(true); return; }
    let alive = true; let made: RoadScene | null = null;
    const qs = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    // graphics tier (road/quality.ts): the Effects quality setting (Auto detects the device; Ultra is opt-in), 30 fps on
    // Low / Medium, a 60 fps cap on High / Ultra; adaptive resolution + the scene's governor still keep it smooth
    const gfx = loadGraphicsSettings();
    const cfg = roadConfigFor(gfx.preset || quality, qs?.get('roadtier')); // ?roadtier= is QA / preview only
    const cap = Number(qs?.get('roadfps')) || gfx.fpsTarget || cfg.fps;
    const maxDpr = Number(qs?.get('roaddpr')) || cfg.maxDpr;
    try { performance.mark('road:mount'); } catch { /* old browsers */ }
    stopRoadPrefetch(); // the Map's idle prefetch (road/preload.ts) hands over: what is in flight finishes, the scene loads the rest in its own order
    import('../road/scene').then(({ createRoadScene }) => createRoadScene({ canvas: canvasRef.current!, base: '/road/', fpsCap: cap, maxDpr, hd: cfg.hd, tier: cfg.tier, shake: shakeRef.current, ride }))
      .then((s) => { if (!alive) { s.dispose(); return; } made = s; setScene(s); if (web) { (globalThis as any).__roadStats = () => s.stats(); (globalThis as any).__roadMarkers = () => s.markerStops(); (globalThis as any).__roadSoles = () => s.soleCheck(); } })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; made?.dispose(); if (web) delete (globalThis as any).__roadStats; };
  }, []);
  const host = web ? React.createElement('canvas', { ref: canvasRef, 'data-testid': 'road-canvas', style: { position: 'absolute', left: 0, top: 0, width: '100%', height: '100%', display: 'block' } }) : null;
  return { scene, failed, host };
}

// ---------------------------------------------------------------- small UI pieces
function Glass({ children, color = PURPLE, style, testID }: { children: React.ReactNode; color?: string; style?: any; testID?: string }) {
  return (
    <View testID={testID} style={[{ borderRadius: 18, borderWidth: 1.5, borderColor: hexA(color, 0.85), backgroundColor: 'rgba(12,6,34,0.82)', overflow: 'hidden' }, boxGlow(color, 14, 0.55), style]}>
      {children}
    </View>
  );
}
/** Font size that fits `text` on one line in `width` px (no ellipsis anywhere: David, Nov 25 11:31 AM). */
function fit(text: string, width: number, base: number, min = 9, k = 0.6): number { return Math.max(min, Math.min(base, width / Math.max(1, text.length * k))); }
const HEART = 'M12 21s-7.5-4.6-10-9.3C.4 8.6 2.2 4.5 6 4.5c2.2 0 3.6 1.2 4.4 2.5h3.2c.8-1.3 2.2-2.5 4.4-2.5 3.8 0 5.6 4.1 4 7.2C19.5 16.4 12 21 12 21z';
function Heart({ on, size = 18 }: { on: boolean; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d={HEART} fill={on ? '#FF3F7A' : 'rgba(255,255,255,0.08)'} stroke={on ? '#FFB3CB' : 'rgba(255,255,255,0.35)'} strokeWidth={1.4} />
      {on ? <Path d="M6.5 8.2c.6-1 1.6-1.5 2.6-1.4" stroke="#fff" strokeWidth={1.6} strokeLinecap="round" fill="none" opacity={0.8} /> : <Path d="M12 7l-1.6 3.4 2.6 2-1.8 4" stroke="rgba(255,255,255,0.45)" strokeWidth={1.3} fill="none" />}
    </Svg>
  );
}
/** Lives in the HUD: 3 neon hearts (lost ones go dark and cracked). */
function Hearts({ lives, flash }: { lives: number; flash?: boolean }) {
  return (
    <View testID="road-lives" accessibilityLabel={tx('{n} of {total} lives left', { n: lives, total: ROAD_LIVES })} style={[{ height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: flash ? '#FF3F7A' : hexA('#FF3F7A', 0.75), backgroundColor: flash ? 'rgba(80,6,30,0.9)' : 'rgba(10,4,30,0.8)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, gap: 3 }, boxGlow('#FF3F7A', flash ? 18 : 9, flash ? 0.95 : 0.55)]}>
      {Array.from({ length: ROAD_LIVES }).map((_, i) => <Heart key={i} on={i < lives} />)}
    </View>
  );
}
function Pill({ icon, label, value, color = CYAN, testID }: { icon?: any; label?: string; value: string; color?: string; testID?: string }) {
  return (
    <View testID={testID} style={[{ height: 36, borderRadius: 18, borderWidth: 1.5, borderColor: color, backgroundColor: 'rgba(10,4,30,0.8)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 6 }, boxGlow(color, 10, 0.6)]}>
      {icon ? <Image source={icon} style={{ width: 22, height: 22 }} /> : null}
      {label ? <Text style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1.2, color }}>{label}</Text> : null}
      <Text style={{ fontFamily: F.hud, fontSize: fit(value, 92, 15, 11), color: '#fff' }}>{value}</Text>
    </View>
  );
}
/** Premium phase hand-off: a block fades + slides in (300 ms) and out (240 ms, ease-in-out) instead of popping; the last frame is held while it leaves. */
const TOUCH_NONE = { touchAction: 'none' } as any; // web: the browser never scrolls / zooms / gestures on the steer pad (no touch-delay, no pointercancel)
function Fade({ show, render }: { show: boolean; render: () => React.ReactElement }) {
  const v = useRef(new Animated.Value(show ? 1 : 0)).current; const held = useRef<React.ReactElement | null>(null); const [mounted, setMounted] = useState(show);
  if (show) held.current = render();
  useEffect(() => {
    if (show) setMounted(true);
    const a = Animated.timing(v, { toValue: show ? 1 : 0, duration: show ? 300 : 240, easing: Easing.inOut(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    a.start(({ finished }) => { if (finished && !show) { setMounted(false); held.current = null; } });
    return () => a.stop();
  }, [show]);
  if (!show && !mounted) return null;
  return <Animated.View pointerEvents={show ? 'box-none' : 'none'} style={[StyleSheet.absoluteFill, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>{held.current}</Animated.View>;
}
function BigButton({ title, onPress, color = MAG, testID, small, gold }: { title: string; onPress: () => void; color?: string; testID?: string; small?: boolean; gold?: boolean }) {
  const fit = title.length > 22 ? 0.62 : title.length > 17 ? 0.78 : title.length > 13 ? 0.9 : 1; // long labels (other languages) shrink to stay on one line, centered
  const lineP = { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.6 } as const;
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={title} onPress={() => { sfx('tap'); haptic('tap'); onPress(); }}
      style={({ pressed }) => [{ transform: [{ scale: pressed ? 0.97 : 1 }] }]}>
      {gold ? (
        <LinearGradient colors={['#FFE27A', '#FFB800', '#F08A00']} style={[{ height: small ? 50 : 60, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFF1B0' }, boxGlow('#FFB800', 18, 0.8)]}>
          <Text {...lineP} style={{ fontFamily: F.black, fontSize: (small ? 20 : 24) * fit, color: '#3A1600', letterSpacing: 1, textAlign: 'center', maxWidth: '100%', paddingHorizontal: 12 }}>{title}</Text>
        </LinearGradient>
      ) : (
        <View style={[{ height: small ? 52 : 66, borderRadius: 999, borderWidth: 3, borderColor: color, backgroundColor: 'rgba(30,8,44,0.92)', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }, boxGlow(color, 20, 0.85)]}>
          <Text {...lineP} style={[{ fontFamily: F.black, fontSize: (small ? 20 : 30) * fit, color: '#fff', letterSpacing: 1, textAlign: 'center', maxWidth: '100%', paddingHorizontal: 14 }, textGlow('#fff', 8, 0.5)]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}
function SideButton({ icon, color = CYAN, label, onPress, testID }: { icon: NeonIconName; color?: string; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={() => { sfx('tap'); onPress(); }} style={[{ width: 62, height: 62, borderRadius: 14, borderWidth: 1.5, borderColor: hexA(PURPLE, 0.9), backgroundColor: 'rgba(14,6,36,0.82)', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }, boxGlow(PURPLE, 10, 0.5)]}>
      <View style={Platform.OS === 'web' ? ({ filter: `drop-shadow(0 0 4px ${hexA(color, 0.9)})` } as any) : null}><NeonIcon name={icon} color={color} size={28} /></View>
      <Text style={{ fontFamily: F.hud, fontSize: 8.5, letterSpacing: 1, color: '#fff', marginTop: 3 }}>{label}</Text>
    </Pressable>
  );
}
function ProgressRoad({ fortune, compact, onPress }: { fortune: number; compact?: boolean; onPress?: (a: Anchor | null) => void }) {
  const spot = roadSpot(fortune);
  return (
    <AnchorPress testID="road-progress" accessibilityRole="button" accessibilityLabel={tx('Show all destinations')} onOpen={(a) => onPress?.(a)} hitSlop={10} style={{ marginTop: compact ? 0 : 6 }}>
      <View style={{ height: 8, borderRadius: 99, backgroundColor: 'rgba(10,4,30,0.75)', borderWidth: 1, borderColor: hexA(PURPLE, 0.6), overflow: 'hidden' }}>
        <LinearGradient colors={[CYAN, PURPLE, MAG]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[{ width: `${Math.max(2, spot.progress * 100)}%`, height: '100%' }]} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1, color: '#E6DCFF' }}>{spot.zone.name.toUpperCase()}</Text>
        <Text style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1, color: GOLD }}>{spot.next ? `${spot.next.zone.name.toUpperCase()} · ${money(spot.next.threshold)} ▾` : tx('THE END OF THE ROAD') + ' ▾'}</Text>
      </View>
    </AnchorPress>
  );
}
function Speedo({ mph, pct, alt, agl }: { mph: number; pct: number; alt?: number; agl?: boolean }) {
  const R = 54, a0 = 150, a1 = 390, ang = a0 + (a1 - a0) * Math.max(0, Math.min(1, pct));
  const P = (a: number, r: number) => [70 + r * Math.cos((a * Math.PI) / 180), 70 + r * Math.sin((a * Math.PI) / 180)];
  const arc = (from: number, to: number, r: number) => { const [x0, y0] = P(from, r), [x1, y1] = P(to, r); return `M${x0} ${y0} A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const [nx, ny] = P(ang, R - 16);
  return (
    <View testID="road-speedo" style={[{ width: 128, height: 114 }, web ? ({ filter: 'drop-shadow(0 0 10px rgba(255,63,208,.6))' } as any) : null]}>
      <Svg width={128} height={114} viewBox="0 0 140 124">
        <Defs><SvgLinear id="rsg" x1="0" x2="1" y1="0" y2="0"><Stop offset="0" stopColor={CYAN} /><Stop offset="0.55" stopColor={PURPLE} /><Stop offset="1" stopColor={MAG} /></SvgLinear></Defs>
        <Circle cx={70} cy={70} r={64} fill="rgba(14,6,40,0.92)" stroke={hexA(PURPLE, 0.9)} strokeWidth={2} />
        <Path d={arc(a0, a1, R)} stroke="rgba(255,255,255,0.1)" strokeWidth={7} fill="none" strokeLinecap="round" />
        <Path d={arc(a0, ang, R)} stroke="url(#rsg)" strokeWidth={7} fill="none" strokeLinecap="round" />
        <Path d={`M70 70 L${nx} ${ny}`} stroke={MAG} strokeWidth={3} strokeLinecap="round" />
        <Circle cx={70} cy={70} r={5} fill="#fff" />
      </Svg>
      {/* MPH for every ride (David, Nov 25 1:11 PM); flying rides add a small altitude line */}
      {alt != null ? <Text testID="road-alt" style={{ position: 'absolute', left: 0, right: 0, top: 52, textAlign: 'center', fontFamily: F.hud, fontSize: 8, letterSpacing: 1, color: GOLD }}>{agl ? 'AGL' : 'ALT'} {alt >= 100_000 ? `${Math.round(alt / 5280).toLocaleString('en-US')} MI` : alt >= 10_000 ? `${Math.round(alt / 1000)}K FT` : `${alt.toLocaleString('en-US')} FT`}</Text> : null}
      <Text testID="road-mph" style={{ position: 'absolute', left: 0, right: 0, top: 68, textAlign: 'center', fontFamily: F.black, fontSize: fit(mph.toLocaleString('en-US'), 74, 24, 14), color: '#fff' }}>{mph.toLocaleString('en-US')}</Text>
      <Text style={{ position: 'absolute', left: 0, right: 0, top: 98, textAlign: 'center', fontFamily: F.hud, fontSize: 8, letterSpacing: 2, color: CYAN }}>{tx('MPH')}</Text>
    </View>
  );
}
/** the gauge follows the scene's real ground speed: steady at the ride's set cruise mph, up in a rush, down to 0 in a stall */
function LiveSpeedo({ scene, mph, alt }: { scene: { speedFactor?: () => number; agl?: () => number | null } | null; mph: number; alt?: number }) {
  const [f, setF] = useState(1); const [agl, setAgl] = useState<number | null>(null);
  useEffect(() => { if (!scene?.speedFactor) return; const id = setInterval(() => { const v = Math.round(scene.speedFactor!() * 100) / 100; setF((o) => (o === v ? o : v));
    if (alt != null && scene.agl) { const m = scene.agl(); const ft = m == null ? null : Math.max(1, Math.round(m * 3.28084)); setAgl((o) => (o != null && ft != null && Math.abs(o - ft) < 2 ? o : o === ft ? o : ft)); /* 1 ft steps (cruise reads 18 FT, the mid coin band), 2 ft hysteresis: no flicker */ } }, 120); return () => clearInterval(id); }, [scene, alt]);
  // low flight: the live height above the ground under the aircraft, in feet (AGL)
  return <Speedo mph={Math.round(mph * f)} pct={Math.min(1, 0.8 * f)} alt={alt != null ? agl ?? alt : undefined} agl={alt != null} />;
}
/**
 * The question countdown, ticking on its own (3D upgrade perf, Nov 30): the 200 ms clock used to re-render the whole
 * RoadScreen 5x a second while the 3D road kept drawing under it; now only this ring re-renders.
 */
/** RR's price question (Classic and the runner render this same component): QUESTION n OF 10 + dots, product image + name, the price prompt, the $ field with the RANGE hint, the 1-9 / 000 / 0 / backspace keypad and the gold SUBMIT; 'locked' shows ANSWER LOCKED IN */
function sliderStepFor(span: number): number {
  if (span <= 60) return 1;
  if (span <= 300) return 5;
  if (span <= 1200) return 10;
  if (span <= 3000) return 25;
  if (span <= 12000) return 50;
  if (span <= 60000) return 100;
  if (span <= 300000) return 500;
  if (span <= 1500000) return 1000;
  return 10000;
}

/** t1153u: Touch-friendly left-to-right Price Slider replacing keypad typing. Deterministic asymmetric range so center never gives away the real price. */
function PriceSliderPanel({ bandMark, itemQ, small, bottom, typedValue, press, submit }: {
  bandMark: (side: 't' | 'b', id: string) => any;
  itemQ: { id: string; name: string; price: number };
  small: boolean;
  bottom: number;
  typedValue: number;
  press: (k: string) => void;
  submit: (atBuzzer: boolean) => void;
}) {
  const [lo, hi] = priceHint(wholePrice(itemQ.price), itemQ.id);
  const span = Math.max(1, hi - lo);
  const step = sliderStepFor(span);
  const snap = (v: number) => Math.max(lo, Math.min(hi, Math.round((v - lo) / step) * step + lo));

  useEffect(() => {
    const initVal = snap(lo + span * 0.5);
    press('SET:' + String(initVal));
  }, [itemQ.id]);

  const currentVal = typedValue >= lo && typedValue <= hi ? typedValue : snap(lo + span * 0.5);
  const frac = Math.max(0, Math.min(1, (currentVal - lo) / span));
  const trackW = useRef(300);

  const updateFromX = (x: number, w: number) => {
    if (w <= 0) return;
    const f = Math.max(0, Math.min(1, x / w));
    press('SET:' + String(snap(lo + f * span)));
  };

  return (
    <View {...bandMark('b', 'q-keypad')} testID="road-price-slider-panel" style={{ position: 'absolute', left: 16, right: 16, bottom: bottom + 18 }}>
      <Glass color={CYAN} style={{ paddingVertical: small ? 14 : 18, paddingHorizontal: 16, marginBottom: 12 }}>
        <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1.5, color: '#9EE8FF', textAlign: 'center' }}>{tx('SLIDE TO GUESS PRICE')}</Text>
        <Text testID="road-typed" style={[{ fontFamily: F.black, fontSize: small ? 34 : 40, color: '#fff', textAlign: 'center', marginTop: 4 }, textGlow(CYAN, 8, 0.7)]}>
          ${currentVal.toLocaleString('en-US')}
        </Text>

        <View
          onLayout={(e) => { trackW.current = e.nativeEvent.layout.width; }}
          style={{ height: 48, justifyContent: 'center', marginTop: 10, position: 'relative' }}
        >
          <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.16)', overflow: 'hidden' }}>
            <View style={{ width: `${(frac * 100).toFixed(2)}%` as any, height: '100%', backgroundColor: CYAN }} />
          </View>
          <View pointerEvents="none" style={[{
            position: 'absolute',
            left: `${(frac * 100).toFixed(2)}%` as any,
            marginLeft: -16,
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: GOLD,
            borderWidth: 3,
            borderColor: '#fff',
          }, boxGlow(GOLD, 10, 0.9)]} />
          {Platform.OS === 'web' ? (
            <input
              data-testid="road-price-slider"
              aria-label="Price guess slider"
              type="range"
              min={lo}
              max={hi}
              step={step}
              value={currentVal}
              onChange={(e: any) => press('SET:' + String(snap(Number(e.target.value))))}
              onInput={(e: any) => press('SET:' + String(snap(Number(e.target.value))))}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                opacity: 0,
                cursor: 'pointer',
                touchAction: 'none',
                margin: 0,
              }}
            />
          ) : (
            <View
              style={StyleSheet.absoluteFill}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => updateFromX(e.nativeEvent.locationX, trackW.current)}
              onResponderMove={(e) => updateFromX(e.nativeEvent.locationX, trackW.current)}
            />
          )}
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
          <Text testID="road-slider-min" style={{ fontFamily: F.hud, fontSize: 11, color: '#CFC4F2' }}>{whole(lo)}</Text>
          <Text testID="road-hint" style={{ fontFamily: F.hud, fontSize: 10, color: '#9EE8FF' }}>{tx('RANGE')}: {whole(lo)}–{whole(hi)}</Text>
          <Text testID="road-slider-max" style={{ fontFamily: F.hud, fontSize: 11, color: '#CFC4F2' }}>{whole(hi)}</Text>
        </View>
      </Glass>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <BigButton testID="road-submit" title={tx('SUBMIT')} gold small={small} onPress={() => submit(false)} />
        </View>
      </View>
    </View>
  );
}

export interface RoadQuestionProps { top: number; bandMark: (side: 't' | 'b', id: string) => any; qIndex: number; small: boolean; itemQ: { id: string; name: string; image: string; price: number }; W: number; potNote: React.ReactNode; phase: string; ins: { bottom: number }; typed: string; press: (k: string) => void; typedValue: number; submit: (atBuzzer: boolean) => void; last: { rec: { pick: number | null } } | null }
export function RoadQuestionPanel({ top, bandMark, qIndex, small, itemQ, W, potNote, phase, ins, typed, press, typedValue, submit, last }: RoadQuestionProps) {
  return (
      <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
        <View {...bandMark('t', 'q-card')} style={{ position: 'absolute', top: top + 46, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
          <Text style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2, color: '#E6DCFF' }}>{tx('QUESTION {n} OF {total}', { n: qIndex, total: 10 })}</Text>
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
            {Array.from({ length: 10 }).map((_, i) => (
              <View key={i} style={{ width: i === qIndex - 1 ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i < qIndex - 1 ? CYAN : i === qIndex - 1 ? GOLD : 'rgba(255,255,255,0.25)' }} />
            ))}
          </View>
          <View style={{ marginTop: small ? 4 : 10, alignItems: 'center' }}>
            <Image testID="road-itemQ-img" source={ITEM_IMG[itemQ.image]} style={{ width: small ? 104 : 132, height: small ? 104 : 132 }} resizeMode="contain" />
          </View>
          <Text testID="road-itemQ-name" style={[{ fontFamily: F.display, fontSize: fit(itemQ.name, W - 40, 19, 15, 0.55), color: CYAN, marginTop: 6, textAlign: 'center', paddingHorizontal: 20 }, textGlow(CYAN, 8, 0.8)]}>{itemQ.name}</Text>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#fff', marginTop: 2 }}>{PRICE_PROMPT}</Text>
          {potNote}
        </View>
        {phase === 'question' ? (
          <PriceSliderPanel
            bandMark={bandMark}
            itemQ={itemQ}
            small={small}
            bottom={ins.bottom}
            typedValue={typedValue}
            press={press}
            submit={submit}
          />
        ) : (
          <View {...bandMark('b', 'q-locked')} style={{ position: 'absolute', left: 24, right: 24, bottom: ins.bottom + 120, alignItems: 'center' }} pointerEvents="none">
            <Glass color={'#4CD07D'} testID="road-locked" style={{ width: '100%', paddingVertical: 22, alignItems: 'center' }}>
              <View style={[{ width: 54, height: 54, borderRadius: 27, backgroundColor: '#2BD46A', alignItems: 'center', justifyContent: 'center' }, boxGlow('#2BD46A', 16, 0.9)]}><Text style={{ fontSize: 30, color: '#fff', fontFamily: F.black }}>✓</Text></View>
              <Text style={{ fontFamily: F.black, fontSize: 22, color: '#fff', marginTop: 10 }}>{tx('ANSWER LOCKED IN!')}</Text>
              <Text style={{ fontFamily: F.black, fontSize: 34, color: '#7CFFB0', marginTop: 4 }}>{last?.rec.pick != null ? whole(last.rec.pick) : tx('Time!')}</Text>
            </Glass>
          </View>
        )}
      </View>
  );
}

export function QuestionTimer({ active, leftAt, totalMs, onTimeout }: { active: boolean; leftAt: () => number; totalMs: number; onTimeout: () => void }) {
  const [, tick] = useState(0); const fired = useRef(false); const cb = useRef(onTimeout); cb.current = onTimeout;
  useEffect(() => { fired.current = false; if (!active) return; const t = setInterval(() => tick((x) => x + 1), 200); return () => clearInterval(t); }, [active, leftAt]);
  const leftMs = active ? leftAt() : totalMs;
  useEffect(() => { if (active && leftMs <= 0 && !fired.current) { fired.current = true; cb.current(); } }, [active, leftMs <= 0]);
  return <TimerRing leftMs={leftMs} totalMs={totalMs} />;
}
function TimerRing({ leftMs, totalMs = ROAD_QUESTION_MS, size = 46 }: { leftMs: number; totalMs?: number; size?: number }) {
  const f = Math.max(0, Math.min(1, leftMs / totalMs)); const r = size / 2 - 4; const c = 2 * Math.PI * r;
  const col = leftMs <= 5000 ? '#FF4D6D' : leftMs <= 10000 ? GOLD : CYAN;
  return (
    <View testID="road-timer" style={{ width: size, height: size }}>
      <Svg width={size} height={size}><Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.15)" strokeWidth={4} fill="rgba(10,4,30,0.8)" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={col} strokeWidth={4} fill="none" strokeDasharray={`${c * f} ${c}`} strokeLinecap="round" transform={`rotate(-90 ${size / 2} ${size / 2})`} /></Svg>
      <Text style={{ position: 'absolute', left: 0, right: 0, top: size / 2 - 9, textAlign: 'center', fontFamily: F.hud, fontSize: 13, color: '#fff' }}>0:{String(Math.ceil(leftMs / 1000)).padStart(2, '0')}</Text>
    </View>
  );
}
function Headline({ children, size = 34, color = CYAN, testID }: { children: React.ReactNode; size?: number; color?: string; testID?: string }) {
  return <Text testID={testID} style={[{ fontFamily: F.black, fontSize: size, color: '#fff', textAlign: 'center', letterSpacing: -0.5 }, textGlow(color, 14, 0.95)]}>{children}</Text>;
}

// ---------------------------------------------------------------- the screen
export function RoadScreen() {
  const ins = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const frame = useFrame(); // iPad: the 3D view fills the window, every panel sits in the centred column
  const g = useStore((s) => s.game);
  const quality = g.settings.quality;
  const shakeRef = useRef(g.settings.cameraShake !== false);
  const road = g.road ?? newRoadSave();
  const st = playerStatus(g);
  const levelMode = st.mode;
  const run = g.run && g.run.mode === 'practice' ? g.run : null;
  // friend challenge: the challenger's ride + Power / Time levels, lent for this run only (same speed, coins and clock)
  const lend = run && !run.finished && run.roadLend && (MPH_RANGE as any)[run.roadLend.ride] ? run.roadLend : null;
  const mode: RideId = lend ? (lend.ride as RideId) : activeRide(road, g.fortune, levelMode); // the ride picked in the garage (any unlocked one), else your level's ride
  const lvOf = (m: RideId, stat: StatId) => (lend && m === lend.ride ? (stat === 'turbo' ? 0 : lend[stat as 'engine' | 'time']) : levelOf(road, m, stat));
  // a run saved by leaving (back to Home) waits in pausedModes: the menu still offers RESUME for it
  const resumable = (!!run && !run.finished) || (!run && !!g.pausedModes?.practice && !g.pausedModes.practice.finished && !!g.pausedModes.practice.road);
  const { scene, failed, host } = useRoadScene(quality, shakeRef, mode);
  // t1076u: Road to Riches as a 3-lane endless runner in RR's own scene (src/runner/rrRunner.tsx); Classic stays one tap away
  const [rrRide, setRrRide] = useState<RideId>('walk'); // the runner's BORROWED ride (never owned: stock look, nothing saved)
  const rrRun = useRoadRunner({ scene, top: ins.top + 10, bottom: ins.bottom, homePlate: zoneFor(g.fortune).plate, ui: { Glass, Hearts, Pill, BigButton, Headline, RoadQuestionPanel, QuestionTimer, RevealCard }, onExit: () => {}, onRide: setRrRide });
  const rrOk = web && !failed;
  useEffect(() => { if (scene && (globalThis as any).__rrRunnerStart) { (globalThis as any).__rrRunnerStart = false; rrRun.start(); } }, [scene]);
  const [phase, setPhase] = useState<Phase>(() => (run?.finished ? 'summary' : 'menu')); // arriving (back from Games, Home tile, history) never drops you into a live question: the menu's RESUME does (David, Nov 26 12:45 AM)
  const [typed, setTyped] = useState('');
  const [last, setLast] = useState<{ rec: G.GuessRecord; before: number; after: number; km: number; tier: RarityTier; real: RealRarity | null } | null>(null);
  const lastRef = useRef(last); lastRef.current = last;
  const [runStart, setRunStart] = useState<{ fortune: number; km: number } | null>(null);
  const [garageMode, setGarageMode] = useState<RideId>(mode);
  const [checkpoint, setCheckpoint] = useState<{ zone: string; tierName: string; newRide: string | null } | null>(null);
  const [unlockToast, setUnlockToast] = useState<string | null>(null);
  const [lifeFlash, setLifeFlash] = useState(false);
  const [coinCash, setCoinCash] = useState(0);
  const coinBatch = useRef<{ cash: number; n: number; timer: ReturnType<typeof setTimeout> | null }>({ cash: 0, n: 0, timer: null });
  const flushCoins = () => { const b = coinBatch.current; if (b.timer) { clearTimeout(b.timer); b.timer = null; } if (b.cash || b.n) { const { cash, n } = b; b.cash = 0; b.n = 0; actions.roadCreditCoins(cash, n); } };
  useEffect(() => { // leaving the screen, or the app going to the background, mid-drive never drops a pending batch (capture: before the store's own save)
    if (typeof window === 'undefined' || !window.addEventListener) return () => flushCoins();
    const onHide = () => flushCoins(); const onVis = () => { if (document.visibilityState === 'hidden') flushCoins(); };
    window.addEventListener('pagehide', onHide, true); document.addEventListener('visibilitychange', onVis, true);
    return () => { window.removeEventListener('pagehide', onHide, true); document.removeEventListener('visibilitychange', onVis, true); flushCoins(); };
  }, []);
  const [driveLeft, setDriveLeft] = useState(DRIVE_PHASE_MS);
  // BOOST COIN (David, Nov 28 8:52 PM): about 1 drive in 10 carries one; taking it speeds the ride up and doubles THIS drive's coin time
  const [boostDrive, setBoostDrive] = useState<'none' | 'coin' | 'taken'>('none');
  const boostRng = useRef<(() => number) | null>(null);
  const driveCoins = useRef(0);
  const boostSeed = () => { try { const q = typeof location !== 'undefined' && IS_PREVIEW ? new URLSearchParams(location.search).get('boostseed') : null; return q ? Number(q) >>> 0 : Math.floor(Math.random() * 4294967296); } catch { return Math.floor(Math.random() * 4294967296); } };
  const boostForced = () => { try { return IS_PREVIEW && typeof location !== 'undefined' && new URLSearchParams(location.search).get('boostcoin') === '1'; } catch { return false; } }; // QA hook (preview builds only)
  const steerRef = useRef(0);
  const climbRef = useRef(0); const climbDrag = useRef<{ y: number; c: number } | null>(null); // aircraft climb input (-1 skim … 1 climb)
  // in-run pause (David, Nov 25 6:26 PM: a back function during gameplay): freezes the clock and the phase timers
  const [paused, setPaused] = useState<null | 'menu' | 'confirm'>(null); const pausedRef = useRef(paused); pausedRef.current = paused;
  // the destinations list (David 11:05 PM): opens from the next-stop bar between questions; the run holds while it is open
  const [dest, setDest] = useState(false); const destRef = useRef(dest); destRef.current = dest; const [destAt, setDestAt] = useState<Anchor | null>(null);
  const openDest = (a?: Anchor | null) => { haptic('tap'); setDestAt(a ?? null); setDest(true); }; // grows from the card / bar you tapped (11:47 PM)
  const timers = useRef<any[]>([]);
  // E2E capture hook only: while __roadHold is set, phase timers wait (slow software-GL screenshots must not skip a phase)
  const later = (ms: number, f: () => void) => { const go = () => { if ((IS_E2E && (globalThis as any).__roadHold) || pausedRef.current || destRef.current) timers.current.push(setTimeout(go, 200)); else f(); }; timers.current.push(setTimeout(go, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const small = H < 720;

  // ---- scene sync
  const zone = zoneFor(g.fortune);
  // lazy per-zone precache: only this zone's plate and the next one are fetched (the service worker caches each on first use)
  useEffect(() => { const i = ZONES.findIndex((z) => z.plate === zone.plate); scene?.preload(ZONES.slice(Math.max(0, i), i + 2).map((z) => z.plate)); }, [scene, zone.plate]);
  useEffect(() => { shakeRef.current = g.settings.cameraShake !== false; scene?.setShake(shakeRef.current); }, [scene, g.settings.cameraShake]);
  useEffect(() => { scene?.setLive(!g.settings.reducedMotion); }, [scene, g.settings.reducedMotion]); // reduced motion: still plates
  useEffect(() => { if (!rrRun.active) void scene?.setZone(zone.plate, phase === 'menu'); }, [scene, zone.plate]);
  const showMode: RideId = rrRun.active ? rrRide : phase === 'garage' ? garageMode : mode; // the runner runs on foot (RR's rigged runner)
  const stalled = !!run && !run.finished && isStalled(run) && phase !== 'menu' && phase !== 'garage';
  // the ride's run perks onto the run: Time Boost on every question's clock, Cash Boost at the end (David, 6:31 PM)
  const perks = lend ? { boostPct: 0, timeMs: timeBonusMs(lend.time), ride: mode } : ridePerks(road, mode);
  useEffect(() => { if (run && !run.finished) actions.roadSetPerks(perks); }, [run?.startedAt, run?.finished, perks.boostPct, perks.timeMs, perks.ride]);
  // the newest ride applies automatically (all upgrades reset on it) with a notification (David, 6:26 / 6:31 PM)
  const autoRide = () => { const nr = actions.roadAutoRide(levelMode); if (nr) { setUnlockToast(tx('New ride unlocked: {ride}', { ride: nr.label })); later(3000, () => setUnlockToast(null)); sfx('great'); } return nr; };
  useEffect(() => { autoRide(); }, [g.fortune]);
  const look = lookFor(road, showMode);
  useEffect(() => { void scene?.setVehicle(showMode, look); }, [scene, showMode, look.paint, look.goldLevel]);
  useEffect(() => {
    if (!scene || rrRun.active) return; // t1076u: the runner drives view / speed itself
    const view: RoadView = phase === 'menu' ? 'menu' : phase === 'garage' ? 'garage' : phase === 'question' || phase === 'locked' || phase === 'reveal' ? 'question' : phase === 'summary' && !st.next ? 'finale' : 'chase';
    scene.setView(view);
    // real travel speed for the ride (m/s): feet / wheels in the scene are synced to it; slower while you think
    const engine = lvOf(mode, 'engine');
    const cruise = streamMps(mode, engine); // ground: the cruise pace; aircraft: how fast the world streams below (heli pace for the jet / rocket)
    // a way-off answer stops you dead until you get one right (David, Nov 25 6:26 PM); paused = stopped too
    const stop = stalled || !!paused || dest;
    // correct-answer driving phase: engine Power sets forward speed (no boost button)
    const driving = phase === 'reward' && !!last && !isWayOff(last.rec);
    const v = stop ? 0 : ['drive', 'reward', 'question', 'locked', 'reveal', 'checkpoint', 'summary'].includes(phase) ? (driving ? driveMps(mode, engine) : cruise) : 0;
    scene.setPower(engine); // every Power level animates faster too (David 10:23 PM)
    scene.setSpeed(v);
    scene.setBoost(0);
    scene.setCashGlow?.(driving ? boostPct(lvOf(mode, 'turbo')) > 0 ? Math.min(1, 0.35 + lvOf(mode, 'turbo') * 0.13) : 0 : 0); // gold glow for an owned Cash Boost while the coin drive runs (visual only)
    scene.setRush(!stop && driving ? DRIVE_RUSH : 1);
    scene.setCoinPaused?.(!!paused || dest);
  }, [rrRun.active, scene, phase, stalled, paused, dest, mode, lvOf(mode, 'engine'), lvOf(mode, 'turbo'), last?.tier.id, last?.rec.pctOff]);

  // ---- keep the ride centred in the band the UI leaves clear (David, Nov 25 1:11 PM: nothing blocking / overlapping it):
  // every screen state marks what sits above and below the ride, we measure it on screen and hand the band to the scene
  const bandNodes = useRef(new Map<string, { kind: 't' | 'b'; node: any }>());
  const [bandTick, setBandTick] = useState(0);
  const bandMark: BandMark = (kind, key) => ({
    ref: (node: any) => { if (node) bandNodes.current.set(key, { kind, node }); else bandNodes.current.delete(key); },
    onLayout: () => setBandTick((n) => n + 1),
  });
  useEffect(() => {
    if (!scene) return;
    const id = setTimeout(() => {
      let t = top + 40, b = H - ins.bottom - 8; // defaults: under the HUD row, above the home bar
      const list = [...bandNodes.current.values()].filter((x) => typeof x.node?.measureInWindow === 'function'); let left = list.length;
      const done = () => scene.setBand(Math.min(t, H * 0.8) / H, Math.max(b, t + 60) / H);
      if (!left) { done(); return; }
      for (const { kind, node } of list) node.measureInWindow((_x: number, y: number, _w: number, h: number) => { if (h > 0) { if (kind === 't') t = Math.max(t, y + h); else b = Math.min(b, y); } if (--left === 0) done(); });
    }, 40);
    return () => clearTimeout(id);
  }, [scene, phase, bandTick, H, mode]);

  // ---- question clock
  const item = run && !run.finished ? G.currentItem(g) : null;
  const itemQ = item as NonNullable<typeof item>; const lastQ = last as NonNullable<typeof last>; // used only inside <Fade render> while the block is shown
  useEffect(() => {
    if (phase !== 'question' || !run || run.finished || G.awaitingNext(g)) return;
    if (run.qStartedAt == null) actions.startQuestion();
  }, [phase, run?.index]);
  const qTotalMs = questionMsFor(run);
  const qClockOn = phase === 'question' && !!run && run.qStartedAt != null;
  const gRef = useRef(g); gRef.current = g;
  const qLeftAt = useCallback(() => G.timeLeftMs(gRef.current, now()), [run?.index, run?.qStartedAt]);

  // keyboard on web
  useEffect(() => {
    if (!web || phase !== 'question') return;
    const onKey = (e: KeyboardEvent) => {
      if (pausedRef.current) return;
      if (/^[0-9]$/.test(e.key)) press(e.key); else if (e.key === 'Backspace') press('⌫'); else if (e.key === 'Enter') submit(false);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  });
  // lane steering (driving phase only): arrows / A D, plus the on-screen drag pad
  useEffect(() => {
    if (!web || phase !== 'reward' || !last || isWayOff(last.rec)) return;
    const onKey = (e: KeyboardEvent) => {
      if (pausedRef.current) return;
      const k = e.key;
      if (k === 'ArrowLeft' || k === 'a' || k === 'A') { steerRef.current = Math.max(-1, steerRef.current - 0.5); scene?.setSteer?.(steerRef.current); e.preventDefault(); }
      if (k === 'ArrowRight' || k === 'd' || k === 'D') { steerRef.current = Math.min(1, steerRef.current + 0.5); scene?.setSteer?.(steerRef.current); e.preventDefault(); }
      // aircraft: climb / descend one stop per press (skim 5 ft … cruise 25 ft … climb ~100 ft); the height holds on release
      const up = k === 'ArrowUp' || k === 'w' || k === 'W', down = k === 'ArrowDown' || k === 's' || k === 'S';
      if ((up || down) && travelStyle(mode) === 'fly') { const c = climbRef.current; const stops = CLIMB_STOPS; const i = stops.findIndex((v) => v >= c - 1e-6);
        const at = i < 0 ? stops.length - 1 : Math.abs(stops[i] - c) < 1e-6 ? i : up ? i - 1 : i; const j = Math.max(0, Math.min(stops.length - 1, at + (up ? 1 : -1)));
        climbRef.current = stops[j]; scene?.setClimb?.(climbRef.current); e.preventDefault(); }
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [phase, last, scene]);
  useEffect(() => {
    if (phase !== 'reward' || !last || isWayOff(last.rec) || paused) return;
    const id = setInterval(() => {
      const c = scene?.coinPhase?.();
      // 4 Hz, and only when the shown value moves: each update re-renders this whole screen, which used to land 10x a
      // second in the middle of the drive (perf audit); the bar is a 10 / 20 s countdown, 250 ms steps read as smooth
      if (c?.active) { const left = Math.max(0, (c.phaseMs ?? DRIVE_PHASE_MS) - c.t); const q = Math.ceil(left / 250) * 250; setDriveLeft((o) => (o === q ? o : q)); setBoostDrive((b) => (c.boosted ? 'taken' : b === 'taken' ? b : c.hasBoost ? 'coin' : 'none')); }
    }, 250);
    return () => clearInterval(id);
  }, [phase, last, scene, paused]);

  // the drag pad follows the finger: the whole width, and for aircraft full steer is reached at 80% of the width (easy to reach the sides)
  const padSteer = (pageX: number) => { const u = (pageX / Math.max(1, W)) * 2 - 1; return Math.max(-1, Math.min(1, u * 1.15)); };
  const press = (k: string) => { if (k.startsWith('SET:')) { setTyped(k.slice(4)); return; }
    haptic('tap');
    setTyped((t) => {
      if (k === '⌫') return t.slice(0, -1);
      if (k === '000') return t ? (t + '000').slice(0, 13) : t; // whole dollars only: no decimal point on the Road
      if (t === '0') return k;
      return (t + k).slice(0, 13);
    });
  };
  const typedValue = Number(typed) || 0;

  // ---- flow
  const startRun = () => {
    if (!actions.startRoad()) return;
    const f = getStore().game.fortune;
    setRunStart({ fortune: f, km: roadSpot(f).km });
    setTyped(''); setLast(null); setPhase('drive'); sfx('whoosh');
    later(1700, () => setPhase('question'));
  };
  // ad landing (?play=ride / first visit from an ad): start the first round right away, without waiting for the 3D road
  useEffect(() => { if (getStore().ui.roadAutoStart) { setUi({ roadAutoStart: false }); if (!resumable && phase === 'menu') startRun(); } }, []);
  const submit = (atBuzzer: boolean) => {
    if (phase !== 'question') return;
    // the 15 s clock ran out: that's a timeout (counts as way off, -1 life), whatever was half-typed (David, Nov 25)
    const v = atBuzzer ? null : typedValue > 0 ? typedValue : null;
    if (!atBuzzer && v == null) return;
    const r = actions.roadAnswer(v, false);
    if (!r) return;
    const tier = rarityFor(r.rec.pctOff);
    setLast({ rec: r.rec, before: r.before, after: r.after, km: kmGained(r.before, r.after), tier, real: null });
    setPhase('locked'); sfx('good');
    void realRarity(r.rec.itemId, r.rec.pctOff ?? null).then((real) => real && setLast((l) => (l ? { ...l, real } : l)));
    later(1000, () => setPhase('reveal')); // the reels roll in; the tier sound / haptics fire when they land (revealLanded)
  };
  // the price reels have landed: the tier's sound + haptic (as the Guess Game did), a lost life flashes the hearts
  const revealLanded = () => {
    const l = lastRef.current; if (!l) return; const tier = l.tier;
    sfx(['legendary', 'epic'].includes(tier.id) ? 'great' : tier.id === 'miss' ? 'miss' : 'good');
    if (isWayOff(l.rec)) { haptic('warning'); setLifeFlash(true); later(1400, () => setLifeFlash(false)); } else if (['legendary', 'epic', 'rare'].includes(tier.id)) haptic('success');
  };
  const drive = () => {
    if (!last) { proceed(); return; }
    setPhase('reward'); sfx('engine');
    // a miss: existing life-loss already applied, show feedback, no driving reward (David, Nov 26 10:38 PM)
    if (isWayOff(last.rec)) { later(900, () => proceed()); return; }
    // correct: keep the reveal's reward on screen, then an 10s (20s with a boost coin) interactive drive with coins; next question waits for it
    const seedNow = getStore().game.run?.roadSeed; const driveIdx = getStore().game.run?.guesses.length ?? 0;
    // seeded road (every run since Nov 29 2026): drive k's boost roll and coin layout follow from the run seed, so a friend challenge gets the same road
    const boost = boostForced() || rollBoostDrive(seedNow != null ? roadDriveRng(seedNow, 1000 + driveIdx) : (boostRng.current ??= mulberry32(boostSeed()))); // one roll per drive: 4 in 10
    setBoostDrive(boost ? 'coin' : 'none');
    setCoinCash(0); setDriveLeft(DRIVE_PHASE_MS); steerRef.current = 0; scene?.setSteer?.(0); climbRef.current = 0; scene?.setClimb?.(0); /* each drive starts at cruise height, ~25 ft */
    const engine = lvOf(mode, 'engine');
    const value = coinValue(getStore().game.fortune);
    driveCoins.current = 0;
    const layout = scene?.startCoinPhase?.({
      rand: seedNow != null ? roadDriveRng(seedNow, driveIdx) : undefined,
      spacing: coinSpacing(mode, engine),
      boost,
      value,
      speedMps: coinApproachMps(mode, engine),
      reducedMotion: getStore().game.settings.reducedMotion,
      // coins are credited to the store in batches (at most once a second, and everything at the end): each credit is a
      // store update (every subscriber re-renders) plus a save, which used to land on every coin mid-drive (perf audit).
      // Same totals, same economy; the drive HUD's coin counter still ticks per coin.
      onCollect: (cash, n) => { const b = coinBatch.current; b.cash += cash; b.n += n; if (!b.timer) b.timer = setTimeout(flushCoins, 1000); setCoinCash((v) => v + cash); driveCoins.current += n; sfx('coin'); haptic('tap'); },
      onEnd: (passed: number, got: number) => { actions.roadNoteDrive(got, passed); if (IS_PREVIEW && typeof window !== 'undefined') { const L = (window as any).__roadLayouts; const e = L?.[L.length - 1]; if (e) { e.passed = passed; e.got = got; } } flushCoins(); actions.roadCreditCoins(0, 0, true); later(200, () => proceed()); },
    });
    if (IS_PREVIEW && typeof window !== 'undefined') ((window as any).__roadLayouts ??= []).push({ q: driveIdx, item: getStore().game.run?.itemIds[driveIdx], boost, layout, ride: mode, sceneRide: (scene as any)?.mode?.() ?? null }); // QA: same link = same road
    // Boost: a visual speed burst on Rare+ answers, scaled by the ride's turbo level (none without it); effects only
    if (['legendary', 'epic', 'rare'].includes(last.tier.id)) { sfx('turbo'); scene?.fxBurst?.(boostFor(lvOf(mode, 'turbo')), RUSH_MS[last.tier.id as keyof typeof RUSH_MS] ?? 2600); }
  };
  const proceed = () => {
    const fBefore = last?.before ?? g.fortune;
    const tierBefore = tierFor(fBefore).index;
    actions.roadNext();
    const s = getStore().game;
    const tierAfter = tierFor(s.fortune).index;
    setTyped('');
    const nr = autoRide(); // the next ride is applied right away (no bonus rides)
    if (tierAfter > tierBefore) {
      setCheckpoint({ zone: zoneFor(s.fortune).name, tierName: TIERS[tierAfter].name, newRide: nr ? nr.label : null });
      setPhase('checkpoint'); sfx('fanfare');
      return;
    }
    if (s.run?.finished) { setPhase('summary'); sfx('fanfare'); return; }
    setPhase('drive'); later(1100, () => setPhase('question'));
  };
  const afterCheckpoint = () => {
    const s = getStore().game;
    setCheckpoint(null);
    if (s.run?.finished || !s.run) { setPhase('summary'); return; }
    setPhase('drive'); later(1100, () => setPhase('question'));
  };
  const finish = (next: 'menu' | 'again' | 'garage') => {
    actions.roadDone();
    const s = getStore();
    if (s.ui.screen !== 'road') return; // milestone celebration first; it comes back here
    setLast(null); setRunStart(null);
    scene?.clearMarkers(); flushCoins(); scene?.stopCoinPhase?.();
    if (next === 'again') startRun(); else if (next === 'garage') { setGarageMode(mode); setPhase('garage'); } else setPhase('menu');
  };

  const pauseRun = () => { actions.pauseClockIfPlaying(); setPaused('menu'); haptic('tap'); };
  const resumeRun = () => { actions.resumeClockIfPlaying(); setPaused(null); };
  // leave to the Road menu: the run stays saved and the menu's RESUME picks it up exactly where you left off
  const exitRun = () => { timers.current.forEach(clearTimeout); timers.current = []; scene?.clearMarkers(); flushCoins(); scene?.stopCoinPhase?.(); setPaused(null); setTyped(''); setPhase('menu'); };
  // one back step inside Price Ride (edge swipe, browser / OS back): popover -> closed, garage -> menu, a run or its pause sheet -> menu (run saved), summary -> menu; on the menu back leaves to Home
  const backRef = useRef<() => boolean>(() => false);
  backRef.current = () => {
    if (dest) { setDest(false); return true; }
    if (phase === 'garage') { setPhase('menu'); return true; }
    if (phase === 'summary') { finish('menu'); return true; }
    if (phase !== 'menu') { actions.pauseClockIfPlaying(); exitRun(); return true; }
    return false;
  };
  useEffect(() => { setRoadBackHook(() => backRef.current()); return () => setRoadBackHook(null); }, []);
  // a saved run waits on the menu with its clock frozen (RESUME restarts it)
  useEffect(() => { if (run && !run.finished) actions.pauseClockIfPlaying(); }, []);
  // e2e / screenshot hooks (never in production builds)
  if (IS_E2E) (globalThis as any).__roadDebug = { phase, setPhase, setPaused, price: item ? wholePrice(item.price) : null, setTyped, stats: () => scene?.stats(), coins: () => scene?.coinPhase?.(), steer: (v: number) => scene?.setSteer?.(v), scene: () => scene, rideNums: (m: RideId) => ({ drive: driveMps(m, 0), stream: streamMps(m, 0), spacing: coinSpacing(m, 0), approach: coinApproachMps(m, 0), rush: DRIVE_RUSH }) };

  const top = ins.top + 10;
  const fortune = g.fortune;
  const spot = roadSpot(fortune);
  const qIndex = run ? Math.min(run.index + 1, run.itemIds.length) : 0;
  const lives = roadLivesLeft(run);
  const style = travelStyle(mode); const copy = TRAVEL_COPY[style]; const alt = style === 'fly' ? CRUISE_ALT_FT[mode] : undefined;
  // the daily bonus pot (payouts.ts, 1,200 paid points per NY day, shared with practice / archive / solo Higher or Lower) is used up: Road questions keep coming, they just pay $0 until NY midnight, so say so
  const potEmpty = !!run ? run.paid !== false && bonusRoom(g.bonusPot, now()) <= 0 : bonusRoom(g.bonusPot, now()) <= 0;
  const potNote = potEmpty ? <Text testID="road-limit-note" style={{ fontFamily: F.bodyHeavy, fontSize: 11, color: '#FFD23F', textAlign: 'center', paddingHorizontal: 20, marginTop: 4 }}>{tx("Daily earning limit reached: keep playing, cash pays again after midnight ET")}</Text> : null;
  const inRun = !!run && !run.finished && ['drive', 'question', 'locked', 'reveal', 'reward', 'checkpoint'].includes(phase);

  const hud = (
    <View style={{ position: 'absolute', top, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }} pointerEvents="box-none">
      <Pill testID="road-cash" icon={UI.coin} value={money(fortune)} color={GOLD} />
      {inRun ? <Hearts lives={lives} flash={lifeFlash} /> : phase === 'menu' || phase === 'garage' ? <View /> : <AnchorPress testID="road-next-btn" accessibilityRole="button" accessibilityLabel={tx('Show all destinations')} onOpen={openDest}><Pill testID="road-next" label={tx('NEXT')} value={spot.next ? money(Math.max(0, spot.next.threshold - fortune)) : tx('REACHED')} color={CYAN} /></AnchorPress>}
      {phase === 'question' ? <QuestionTimer active={qClockOn} leftAt={qLeftAt} totalMs={qTotalMs} onTimeout={() => submit(true)} /> : phase === 'menu' || phase === 'garage' ? <Pill testID="road-ridepill" icon={UI.fire} label={tx('RIDE')} value={`${RIDE[mode].order + 1}/${RIDES.length}`} color={PURPLE} /> :
        <Pill testID="road-q" icon={UI.fire} label="Q" value={`${qIndex}/10`} color={'#FFB800'} />}
    </View>
  );

  return (
    <View testID="screen-road" style={{ flex: 1, backgroundColor: '#05020F' }}>
      {failed ? <Sky style={StyleSheet.absoluteFill} /> : host}
      <View testID="road-ui" pointerEvents="box-none" style={rrRun.active ? { display: 'none' } : frame.tablet ? { position: 'absolute', top: 0, bottom: 0, left: Math.round((frame.width - frame.col) / 2), width: frame.col } : StyleSheet.absoluteFill}>
      <LinearGradient pointerEvents="none" colors={['rgba(5,2,15,0.55)', 'rgba(5,2,15,0)']} style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 140 }} />
      {hud}
      {potEmpty && ['menu', 'drive', 'reveal', 'reward'].includes(phase) ? <View pointerEvents="none" style={{ position: 'absolute', top: top + 44, left: 0, right: 0, alignItems: 'center' }}>{potNote}</View> : null}
      {inRun && phase !== 'checkpoint' ? (
        <View style={{ position: 'absolute', top: top + 46, left: 12, flexDirection: 'row', alignItems: 'center', gap: 6 }} pointerEvents="box-none">
          <Pressable testID="road-pause" accessibilityRole="button" accessibilityLabel={tx('Pause')} onPress={pauseRun} hitSlop={10}
            style={[{ width: 34, height: 34, borderRadius: 10, borderWidth: 1.5, borderColor: CYAN, backgroundColor: 'rgba(10,6,30,0.85)', alignItems: 'center', justifyContent: 'center' }, boxGlow(CYAN, 6, 0.6)]}>
            <Text style={{ fontFamily: F.black, fontSize: 14, color: '#fff' }}>❚❚</Text>
          </Pressable>
          {(perks.boostPct || perks.timeMs) && phase !== 'question' && phase !== 'locked' ? (
            <Glass color={GOLD} testID="road-boosts" style={{ paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 10, color: GOLD }}>{[perks.boostPct ? `+${perks.boostPct}% CASH` : '', perks.timeMs ? `+${perks.timeMs / 1000}s TIME` : ''].filter(Boolean).join(' · ')}</Text>
            </Glass>
          ) : null}
        </View>
      ) : null}
      {unlockToast ? <View pointerEvents="none" style={{ position: 'absolute', top: top + 50, left: 16, right: 16, alignItems: 'center' }}><Glass color={GOLD} testID="road-unlock" style={{ paddingHorizontal: 14, paddingVertical: 7 }}><Text style={[{ fontFamily: F.hud, fontSize: 12, letterSpacing: 1.2, color: GOLD, textAlign: 'center' }, textGlow('#FFB800', 6, 0.8)]}>{unlockToast}</Text></Glass></View> : null}

      {phase === 'menu' && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View {...bandMark('t', 'menu-title')} style={{ position: 'absolute', top: top + 50, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
            <Text style={[{ fontFamily: F.black, fontSize: 22, color: '#fff' }, textGlow(MAG, 10, 0.9)]}>PRICELIFE</Text>
            <Text style={[{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 2, color: CYAN, marginTop: 2 }, textGlow(CYAN, 6, 0.8)]}>{tx('TYPE THE PRICE. THE CLOSER, THE RICHER.')}</Text>
            <Headline size={small ? 32 : 38} testID="road-title">{tx('ROAD TO RICHES')}</Headline>{/* inside the game only: Home keeps its live titles (David, Nov 25 7:58 PM: "the new guess game should just be Price Ride") */}
          </View>
          <View style={{ position: 'absolute', left: 12, top: top + 150 }}>
            <SideButton testID="road-btn-garage" icon="garage" color={CYAN} label={tx('GARAGE')} onPress={() => { setGarageMode(mode); setPhase('garage'); }} />
            <SideButton testID="road-btn-home" icon="home" color={MAG} label={tx('HOME')} onPress={() => go('map', { reset: true })} />
            <SideButton testID="road-btn-games" icon="games" color={GOLD} label={tx('GAMES')} onPress={() => go('minigames')} />
            <SideButton testID="road-btn-cityrun" icon="games" color="#FF9D3D" label="CITY RUN" onPress={() => go('cityrun')} />
            <SideButton testID="road-btn-world" icon="world" color={CYAN} label={tx('WORLD')} onPress={() => { enterWorldPressed(); go('world'); }} />
          </View>
          <AnchorPress testID="road-goal-btn" accessibilityRole="button" accessibilityLabel={tx('Next stop: show all destinations')} onOpen={openDest} style={{ position: 'absolute', right: 12, top: top + 150, width: 104 }}>
          <Glass color={GOLD} testID="road-goal" style={{ padding: 8, alignItems: 'center' }}>
            <Text style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1.5, color: GOLD }}>{tx('NEXT STOP')}</Text>
            <Image source={UI.castle} style={{ width: 34, height: 34, marginVertical: 3 }} />
            <Text style={{ fontFamily: F.display, fontSize: 12, color: '#fff', textAlign: 'center' }}>{spot.next ? spot.next.zone.name : tx('The Riches')}</Text>
            <Text style={{ fontFamily: F.hud, fontSize: 11, color: GOLD, marginTop: 2 }}>{spot.next ? money(spot.next.threshold) : tx('Reached!')}</Text>
            {spot.next ? <Text style={{ fontFamily: F.body, fontSize: 9.5, color: '#CFC4F2', marginTop: 2 }}>{tx('{amount} to go', { amount: money(Math.max(0, spot.next.threshold - fortune)) })}</Text> : null}
            <Text style={{ fontFamily: F.hud, fontSize: 8.5, letterSpacing: 1, color: CYAN, marginTop: 3 }}>{tx('ALL STOPS')} ▾</Text>
          </Glass>
          </AnchorPress>
          <View {...bandMark('b', 'menu-panel')} style={{ position: 'absolute', left: 18, right: 18, bottom: ins.bottom + 18 }}>
            <View style={{ alignItems: 'center', marginBottom: 8 }}>
              <Glass color={MAG} style={{ paddingHorizontal: 14, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={{ fontFamily: F.display, fontSize: 13, color: '#fff' }}>{spot.zone.name}</Text>
                <Text style={{ fontFamily: F.hud, fontSize: 10, color: GOLD }}>· {RIDE[mode].label}</Text>
              </Glass>
            </View>
            <ProgressRoad fortune={fortune} onPress={openDest} />
            <View style={{ height: 12 }} />
            {(() => { const playClassic = () => { if (resumable) { actions.startRoad(); actions.resumeClockIfPlaying(); setRunStart({ fortune, km: spot.km }); if (G.awaitingNext(getStore().game)) { if (lastRef.current) setPhase('reveal'); else proceed(); /* a reload (iOS closes background tabs) lost the reveal card: that answer is already counted, so go on to the next question instead of a blank road */ } else setPhase('question'); } else startRun(); }; return <><BigButton testID="road-play" title={resumable ? tx('RESUME') + ' ▸' : tx('PLAY') + ' ▸'} onPress={() => { if (!resumable && rrOk) { rrRun.start(); return; } playClassic(); }} />{!resumable && rrOk ? <Pressable testID="road-play-classic" accessibilityRole="button" onPress={playClassic} hitSlop={8} style={{ alignSelf: 'center', marginTop: 8 }}><Text style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1.5, color: CYAN }}>{tx('CLASSIC ROAD TO RICHES')} ›</Text></Pressable> : null}</>; })()}
            <Text style={{ fontFamily: F.body, fontSize: 11, color: '#CFC4F2', textAlign: 'center', marginTop: 8 }}>{tx('10 questions · 3 lives · {s} s each · virtual money only', { s: ROAD_QUESTION_SECONDS })}</Text>
          </View>
        </View>
      )}

      <Fade show={phase === 'drive'} render={() => (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={{ position: 'absolute', top: top + 88, left: 16, right: 16 }}><ProgressRoad fortune={fortune} compact onPress={openDest} /></View>
          <View {...bandMark('t', 'drive-title')} style={{ position: 'absolute', top: top + 124, left: 0, right: 0, alignItems: 'center' }}>
            <Glass color={MAG} style={{ paddingHorizontal: 14, paddingVertical: 6, alignItems: 'center' }}>
              <Text style={{ fontFamily: F.display, fontSize: 14, color: '#fff' }}>{spot.zone.name.toUpperCase()}</Text>
            </Glass>
            <View style={{ height: 14 }} />
            <Headline testID="road-drive-title" size={small ? 34 : 40}>{qIndex <= 1 ? copy.begins : tx('QUESTION {n}', { n: qIndex })}</Headline>
            <Text testID={stalled ? 'road-stalled' : undefined} style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: stalled ? '#FF6B9A' : '#E6DCFF', marginTop: 4 }}>{stalled ? tx('Stopped · get one right to move again') : copy.sub}</Text>
          </View>
          <View {...bandMark('b', 'drive-speedo')} style={{ position: 'absolute', right: 14, bottom: ins.bottom + 18 }}><LiveSpeedo scene={scene} mph={topMph(road, mode)} alt={alt} /></View>
        </View>
      )} />

      <Fade show={(phase === 'question' || phase === 'locked') && !!item} render={() => (
        <RoadQuestionPanel top={top} bandMark={bandMark} qIndex={qIndex} small={small} itemQ={itemQ} W={W} potNote={potNote} phase={phase} ins={ins} typed={typed} press={press} typedValue={typedValue} submit={submit} last={last} />
      )} />

      {phase === 'reveal' && last && (
        <RevealCard last={last} item={G.currentItem(g) ?? null} price={G.currentItem(g)?.price ?? 0} onDrive={drive} bottom={ins.bottom} top={top} small={small} lives={lives} go={copy.go} mark={bandMark} onLanded={revealLanded} />
      )}

      <Fade show={phase === 'reward' && !!last} render={() => (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View style={{ position: 'absolute', top: top + 88, left: 16, right: 16 }}><ProgressRoad fortune={fortune} compact onPress={openDest} /></View>
          {/* per-question result (David 8:58 PM): one headline, one line under it, the cash only when there is some */}
          <View {...bandMark('t', 'reward-text')} style={{ position: 'absolute', top: top + 136, left: 20, right: 20, alignItems: 'center' }} pointerEvents="none">
            {lastQ.rec.earned > 0 ? (<>
              <Text testID="road-reward-cash" numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: 36, color: GOLD }, textGlow('#FFB800', 16, 1)]}>+{money(lastQ.rec.earned)}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: 16, letterSpacing: 1, color: lastQ.tier.color, marginTop: 2 }, textGlow(lastQ.tier.color, 10, 0.9)]}>{tx('{tier} RUSH!', { tier: lastQ.tier.label })}</Text>
            </>) : (
              <Text testID="road-reward-stopped" numberOfLines={2} style={[{ fontFamily: F.black, fontSize: 28, color: lastQ.tier.id === 'miss' ? '#FF6B9A' : GOLD, textAlign: 'center' }, textGlow(lastQ.tier.id === 'miss' ? '#FF3F8A' : '#FFB800', 12, 0.9)]}>{lastQ.tier.id === 'miss' ? tx('STOPPED · GET ONE RIGHT TO MOVE') : `${lastQ.tier.label}!`}</Text>
            )}
            {!isWayOff(lastQ.rec) ? (
              <>
                <Text testID="road-collect-title" style={[{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2, color: GOLD, marginTop: 8 }, textGlow('#FFB800', 6, 0.8)]}>{tx('COLLECT COINS')}</Text>
                {coinCash > 0 ? <Text testID="road-coin-cash" style={[{ fontFamily: F.black, fontSize: 22, color: GOLD }, textGlow('#FFB800', 10, 1)]}>+{money(coinCash)}</Text> : <Text style={{ fontFamily: F.body, fontSize: 12, color: '#E6DCFF', marginTop: 2 }}>{tx('Steer to grab the coins')}</Text>}
                {boostDrive === 'taken' ? <Text testID="road-boost-2x" style={[{ fontFamily: F.black, fontSize: 18, letterSpacing: 1.5, color: '#7FD6FF', marginTop: 6 }, textGlow('#2E9BFF', 12, 1)]}>⚡ {tx('2X TIME')} · {Math.ceil(driveLeft / 1000)}s</Text>
                  : boostDrive === 'coin' ? <Text testID="road-boost-hint" style={[{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2, color: '#7FD6FF', marginTop: 6 }, textGlow('#2E9BFF', 8, 0.9)]}>⚡ {tx('GRAB THE BOOST COIN')}</Text> : null}
                <View testID="road-drive-timer" style={{ marginTop: 8, width: 180, height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: 'rgba(20,10,40,0.7)', borderWidth: 1, borderColor: boostDrive === 'taken' ? 'rgba(80,190,255,0.8)' : 'rgba(255,210,63,0.5)' }}>
                  <View style={{ height: '100%', width: `${Math.max(0, Math.min(100, (driveLeft / (DRIVE_PHASE_MS * (boostDrive === 'taken' ? BOOST_TIME_MUL : 1))) * 100))}%`, backgroundColor: boostDrive === 'taken' ? '#3FA9FF' : GOLD }} />
                </View>
              </>
            ) : null}
          </View>
          {!isWayOff(lastQ.rec) && !paused ? (
            <View
              testID="road-steer"
              style={[{ position: 'absolute', left: 0, right: 0, top: top + 210, bottom: ins.bottom + 90 }, TOUCH_NONE]}
              onStartShouldSetResponder={() => true}
              onMoveShouldSetResponder={() => true}
              onResponderGrant={(e) => {
                const x = e.nativeEvent.locationX;
                const w = e.nativeEvent.target ? (W || 390) : W;
                // tap / drag: left half steers left, right half right; drag updates continuously
                const v = padSteer(e.nativeEvent.pageX);
                steerRef.current = v; scene?.setSteer?.(v); void x; void w;
                climbDrag.current = { y: e.nativeEvent.pageY, c: climbRef.current };
              }}
              onResponderMove={(e) => {
                const v = padSteer(e.nativeEvent.pageX);
                steerRef.current = v; scene?.setSteer?.(v);
                // Aircraft use a separate vertical axis: drag up to climb, down to descend.
                // The target is relative to the initial touch point, so sideways steering and finger jitter
                // do not accidentally change altitude. The flight controller eases toward this target.
                if (style === 'fly' && climbDrag.current) {
                  const dy = climbDrag.current.y - e.nativeEvent.pageY;
                  const dz = Math.sign(dy) * Math.max(0, Math.abs(dy) - 14);
                  const c = Math.max(-1, Math.min(1, climbDrag.current.c + dz / 110));
                  if (c !== climbRef.current) { climbRef.current = c; scene?.setClimb?.(c); }
                }
              }}
              onResponderRelease={() => {
                // Let go of steering and smoothly return to straight travel; flight altitude is a setpoint
                // and intentionally remains where the pilot left it.
                steerRef.current = 0;
                scene?.setSteer?.(0);
                climbDrag.current = null;
              }}
              onResponderTerminate={() => {
                // OS gesture interruption (notification / app switch) must not leave the vehicle steering.
                steerRef.current = 0;
                scene?.setSteer?.(0);
                climbDrag.current = null;
              }}
            />
          ) : null}
          <View {...bandMark('b', 'reward-speedo')} style={{ position: 'absolute', right: 14, bottom: ins.bottom + 18 }} pointerEvents="none"><LiveSpeedo scene={scene} mph={topMph(road, mode)} alt={alt} /></View>
        </View>
      )} />

      {phase === 'checkpoint' && checkpoint && (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <View {...bandMark('t', 'cp-title')} style={{ position: 'absolute', top: top + 56, left: 0, right: 0, alignItems: 'center' }} pointerEvents="none">
            <Headline testID="road-checkpoint" size={40} color={GOLD}>{tx('CHECKPOINT!')}</Headline>
            <Glass color={GOLD} style={{ marginTop: 10, paddingHorizontal: 16, paddingVertical: 6, alignItems: 'center' }}>
              <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 2, color: GOLD }}>{tx('WELCOME TO')}</Text>
              <Text style={{ fontFamily: F.display, fontSize: 18, color: '#fff' }}>{checkpoint.zone.toUpperCase()}</Text>
            </Glass>
          </View>
          <View {...bandMark('b', 'cp-panel')} style={{ position: 'absolute', left: 18, right: 18, bottom: ins.bottom + 18 }}>
            <Glass color={PURPLE} style={{ padding: 12, marginBottom: 12 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 2, color: GOLD, textAlign: 'center', marginBottom: 8 }}>{tx('YOU REACHED')}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <RewardTile icon={UI.crown} title={checkpoint.tierName.toUpperCase()} sub={tx('New level')} />
                <RewardTile icon={UI.cityscape} title={tx('NEW AREA')} sub={checkpoint.zone} />
                {checkpoint.newRide ? <RewardTile icon={UI.car} title={tx('NEW RIDE')} sub={checkpoint.newRide} /> : null}
              </View>
            </Glass>
            <BigButton testID="road-keep-driving" title={copy.keep} gold onPress={afterCheckpoint} />
          </View>
        </View>
      )}

      {dest && <DestinationsSheet fortune={fortune} anchor={destAt} onClose={() => setDest(false)} />}
      {paused ? (
        <View testID="road-paused" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.72)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 }]}>
          <Headline size={36}>{paused === 'confirm' ? tx('LEAVE THE RUN?') : tx('PAUSED')}</Headline>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#E6DCFF', textAlign: 'center', marginTop: 6, marginBottom: 18 }}>
            {paused === 'confirm' ? tx('Your run is saved: tap RESUME on the Road to Riches menu to pick it up right where you left off.') : tx('The clock is frozen.')}
          </Text>
          {paused === 'confirm' ? (
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              <BigButton testID="road-exit-yes" title={tx('YES, LEAVE')} small color={MAG} onPress={exitRun} />
              <BigButton testID="road-exit-no" title={tx('KEEP PLAYING')} small gold onPress={resumeRun} />
            </View>
          ) : (
            <View style={{ alignSelf: 'stretch', gap: 10 }}>
              <BigButton testID="road-resume" title={tx('RESUME') + ' ▸'} gold onPress={resumeRun} />
              <BigButton testID="road-exit" title={tx('EXIT TO ROAD MENU')} small color={CYAN} onPress={() => setPaused('confirm')} />
            </View>
          )}
        </View>
      ) : null}

      {phase === 'summary' && (
        <SummaryCard g={g} did={copy.did} runStart={runStart} bottom={ins.bottom} top={top} onAgain={() => finish('again')} onGarage={() => finish('garage')} onMenu={() => finish('menu')} />
      )}

      {phase === 'garage' && (
        <Garage road={road} current={mode} selected={garageMode} onSelect={setGarageMode} unlocked={ridesUnlocked(g.fortune, levelMode, reachedRide(road)).map((r) => r.id)} fortune={g.fortune} bottom={ins.bottom} top={top} onBack={() => setPhase('menu')} />
      )}
      </View>
      {rrRun.view}
    </View>
  );
}

function RewardTile({ icon, title, sub }: { icon: any; title: string; sub: string }) {
  return (
    <View style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: hexA(PURPLE, 0.6), backgroundColor: 'rgba(30,14,70,0.7)', padding: 8, alignItems: 'center' }}>
      <Image source={icon} style={{ width: 28, height: 28 }} />
      <Text style={{ fontFamily: F.hud, fontSize: 11, color: '#fff', marginTop: 4, textAlign: 'center' }}>{title}</Text>
      <Text style={{ fontFamily: F.body, fontSize: 10, color: '#CFC4F2', textAlign: 'center' }}>{sub}</Text>
    </View>
  );
}

/**
 * The reveal: one centred neon card (David, Nov 25 3:28 PM "clean up the answers result screen"). Item (icon + name,
 * wraps, never truncated), the old Guess Game's slot-machine price reels (PriceReels) rolling in the real price in
 * whole dollars, then one guess row, a big tier badge with a short subtitle, and one reward row. The accuracy-tier
 * explainer sits behind the (i). A life lost (way off / time's up) gets the same layout with a red -1 LIFE chip.
 * The card is marked as UI above the ride so the ride stays visible and centred below it; DRIVE/FLY at the bottom.
 */
export function RevealCard({ last, item, price, onDrive, bottom, top, small, lives, go, mark, onLanded }: { mark: BandMark; onLanded: () => void; last: { rec: G.GuessRecord; km: number; tier: RarityTier; real: RealRarity | null }; item: { name: string; image: string } | null; price: number; onDrive: () => void; bottom: number; top: number; small: boolean; lives: number; go: string }) {
  const t = last.tier;
  const lost = isWayOff(last.rec);
  const timedOut = last.rec.pick == null;
  const real = wholePrice(price);
  const sub = revealSubtitle(last.rec.pctOff, timedOut, last.real);
  const [landed, setLanded] = useState(false);
  const [info, setInfo] = useState(false);
  const fired = useRef(false);
  const land = () => { setLanded(true); if (!fired.current) { fired.current = true; onLanded(); } };
  const pop = (on: boolean): any => ({ opacity: on ? 1 : 0, ...(web ? { transition: 'opacity 260ms ease' } : null) });
  const accent = lost ? '#FF3F7A' : t.color;
  const tierLabel = timedOut ? tx("TIME'S UP") : t.label;
  const tierFs = small ? 34 : 40;
  const name = item?.name ?? '';
  const nameFs = small ? 17 : 19;
  const LBL = { fontFamily: F.hud, fontSize: 10, letterSpacing: 2, color: '#BDB2E6' } as const;
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,2,20,0.35)' }]} pointerEvents="box-none">
      <View {...mark('t', 'reveal-card')} style={{ position: 'absolute', top: top + 46, left: 18, right: 18, alignItems: 'center' }} pointerEvents="box-none">
        <Glass testID="road-reveal-card" color={accent} style={{ width: '100%', maxWidth: 420, paddingTop: 12, paddingBottom: 14, paddingHorizontal: 16, alignItems: 'center' }}>
          <Pressable testID="road-reveal-info" accessibilityRole="button" accessibilityLabel={tx('About accuracy tiers')} onPress={() => setInfo((v) => !v)} hitSlop={10}
            style={{ position: 'absolute', top: 8, right: 8, width: 24, height: 24, borderRadius: 12, borderWidth: 1.2, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center', zIndex: 2 }}>
            <Text style={{ fontFamily: F.display, fontSize: 13, color: '#E6DCFF', lineHeight: 15 }}>i</Text>
          </Pressable>
          {/* item: small icon + prominent name (wraps, never cut off) */}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 22, maxWidth: '100%' }}>
            {item ? <Image source={ITEM_IMG[item.image]} style={{ width: 30, height: 30 }} resizeMode="contain" /> : null}
            <Text testID="road-reveal-item" style={[{ fontFamily: F.display, fontSize: nameFs, lineHeight: nameFs * 1.2, color: CYAN, textAlign: 'center', flexShrink: 1 }, textGlow(CYAN, 8, 0.7)]}>{name}</Text>
          </View>
          <Text style={[LBL, { marginTop: 10 }]}>{AVG_LABEL.toUpperCase()}</Text>
          <View testID="road-real-price" accessible accessibilityLabel={whole(price)} style={{ marginTop: 4 }}>
            <PriceReels key={`${last.rec.itemId}:${real}`} price={real} onDone={land} />
          </View>
          <View testID="road-reveal-pop" style={[{ alignItems: 'center', width: '100%' }, pop(landed)]}>
            {/* one guess row: Your guess $62 | 3% off */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 12, width: '100%' }}>
              <View style={{ flex: 1, alignItems: 'flex-end', paddingRight: 12 }}>
                <Text testID="road-your-guess" style={{ fontFamily: F.bodyHeavy, fontSize: 15, color: '#CFC4F2' }}>{tx('Your guess')} <Text style={{ fontFamily: F.display, fontSize: 18, color: '#fff' }}>{timedOut ? '—' : whole(last.rec.pick!)}</Text></Text>
              </View>
              <View style={{ width: 1.5, height: 22, backgroundColor: 'rgba(255,255,255,0.22)' }} />
              <View style={{ flex: 1, alignItems: 'flex-start', paddingLeft: 12 }}>
                <Text testID="road-pct-off" style={[{ fontFamily: F.display, fontSize: 18, color: accent }, textGlow(accent, 6, 0.7)]}>{pctOffLabel(last.rec.pctOff)}</Text>
              </View>
            </View>
          </View>
          {/* tier badge (space reserved so nothing jumps when it slams in) */}
          <View style={{ height: tierFs * 1.2, marginTop: 10, alignItems: 'center', justifyContent: 'center' }}>
            {landed ? (
              <Slam color={accent}>
                <Text testID="road-rarity" style={[{ fontFamily: F.black, fontSize: tierFs, lineHeight: tierFs * 1.15, color: '#fff', letterSpacing: 1.5 }, textGlow(accent, 18, 1)]}>{tierLabel}</Text>
              </Slam>
            ) : null}
          </View>
          <View style={[{ alignItems: 'center', width: '100%' }, pop(landed)]}>
            <Text testID="road-rarity-line" style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: hexA(accent === '#8A84A8' ? '#CFC4F2' : accent, 0.95), textAlign: 'center' }}>{sub}</Text>
            {/* one reward row */}
            <View testID="road-reveal-km" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
              {lost ? (
                <View testID="road-life-lost" style={[{ height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: '#FF3F7A', backgroundColor: 'rgba(80,6,30,0.85)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 5 }, boxGlow('#FF3F7A', 10, 0.7)]}>
                  <Heart on={false} size={18} />
                  <Text style={{ fontFamily: F.black, fontSize: 15, color: '#fff' }}>{tx('−1 LIFE')}</Text>
                </View>
              ) : null}
              {last.rec.earned > 0 ? (
                <View style={{ height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: GOLD, backgroundColor: 'rgba(10,4,30,0.8)', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, gap: 5 }}>
                  <Image source={UI.coin} style={{ width: 18, height: 18 }} />
                  <Text style={{ fontFamily: F.hud, fontSize: 14, color: '#fff' }}>+{money(last.rec.earned)}</Text>
                </View>
              ) : null}
              {last.rec.points > 0 ? (
                <View testID="road-reveal-pts" style={{ height: 22, borderRadius: 11, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', paddingHorizontal: 7, justifyContent: 'center' }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 10, color: '#CFC4F2' }}>{tx('+{n} PTS', { n: last.rec.points })}</Text>
                </View>
              ) : null}
            </View>
            {lost ? <Text style={{ fontFamily: F.bodyHeavy, fontSize: 11, color: '#FFC2D6', marginTop: 8, textAlign: 'center' }}>{lives > 0 ? (lives === 1 ? tx('1 life left · your wealth is never taken away') : tx('{n} lives left · your wealth is never taken away', { n: lives })) : tx('Out of lives · you keep everything you earned')}</Text> : null}
          </View>
          {info ? (
            <Pressable testID="road-reveal-info-text" onPress={() => setInfo(false)} style={{ position: 'absolute', top: 36, left: 12, right: 12, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: 'rgba(14,6,40,0.97)', padding: 10, zIndex: 3 }}>
              <Text style={{ fontFamily: F.body, fontSize: 12, lineHeight: 16, color: '#E6DCFF', textAlign: 'center' }}>{RARITY_INFO}</Text>
            </Pressable>
          ) : null}
        </Glass>
      </View>
      <View {...mark('b', 'reveal-btn')} style={[{ position: 'absolute', left: 24, right: 24, bottom: bottom + 18 }, pop(landed)]} pointerEvents={landed ? 'auto' : 'none'}>
        <BigButton testID="road-drive" title={lives <= 0 ? tx('SEE RESULTS') + ' ▸' : go} gold onPress={onDrive} />
      </View>
    </View>
  );
}

/**
 * Final results (David, Nov 25 11:2x AM: "just like krillion show how close you were each question (epic, legend etc)"):
 * every question with the item, your guess, the real price, % off and its accuracy tier, plus lives left and the 10/10
 * completion bonus. A run that ran out of lives lists the questions it never reached as such; wealth is never taken back.
 */
/**
 * Final results (David, Nov 25 2:10 PM): clean. A concise summary up top (earned, lives left, distance, completion
 * bonus, best tier), the per-question list folded into a "See all 10 results" dropdown, the same "Make Profile"
 * create-profile prompt and Share flow as the other games (no PII, no tracking), and Play Again / Garage / Road Menu.
 */
function SummaryCard({ g, did, runStart, bottom, top, onAgain, onGarage, onMenu }: { g: G.SaveState; did: string; runStart: { fortune: number; km: number } | null; bottom: number; top: number; onAgain: () => void; onGarage: () => void; onMenu: () => void }) {
  const { width: W, height: H } = useWindowDimensions();
  const run = g.run;
  const guesses = run?.guesses ?? [];
  const ids = run?.itemIds ?? [];
  const earned = guesses.reduce((a, x) => a + x.earned, 0) + (run?.rightBonus?.earned ?? 0);
  // Everything this run added to wealth: answers + right bonus + coin wealth (Road Cash perks stay garage money).
  const totalEarned = earned + (run?.roadCoinEarned ?? 0);
  const startKm = runStart?.km ?? roadSpot(Math.max(0, g.fortune - earned)).km;
  const spot = roadSpot(g.fortune);
  const km = Math.max(0, spot.km - startKm);
  const lives = roadLivesLeft(run);
  const ended = !!run?.endedEarly || (lives <= 0 && guesses.length < ids.length);
  const bonus = run?.roadBonus ?? null;
  const atEnd = !spot.next;
  const compact = H < 760;
  const rowH = compact ? 34 : 37;
  const title = ended ? tx('OUT OF LIVES') : bonus?.kind === 'flawless' ? tx('FLAWLESS 10/10') : atEnd ? tx('THE RICHES') : tx('10/10 COMPLETE');
  const titleColor = ended ? '#FF3F7A' : bonus?.kind === 'flawless' ? GOLD : CYAN;
  const nameW = W - 36 - 28 - 34 - 92 - 30;
  const tiers = guesses.map((r) => rarityFor(r.pctOff));
  const best = tiers.length ? RARITY.find((r) => tiers.some((t) => t.id === r.id)) ?? null : null;
  const [open, setOpen] = useState(false);
  const profile = g.profile;
  const canSave = shouldShowSaveScoreButton({ onboarded: profile.onboarded, nickname: profile.nickname });
  const [saveOpen, setSaveOpen] = useState(false);
  const share = () => actions.roadShare(roadShareText({ answered: guesses.length, total: ids.length || 10, lives, maxLives: ROAD_LIVES, earned: money(totalEarned), tiers: tiers.map((t) => t.id), best: best && best.id !== 'miss' ? best.label : null, link: SITE_URL }), { earned: money(totalEarned), answered: guesses.length, total: ids.length || 10, best: best && best.id !== 'miss' ? best.label : null });
  const lbl = { fontFamily: F.hud, fontSize: 8.5, letterSpacing: 1.4, color: '#CFC4F2' } as const;
  // challenge score (out of 1000): price accuracy + coin share, independent of wealth, ride and tier (game/roadChallenge.ts)
  const sc = roadChallengeScore(guesses, ids.length || 10, run?.roadDrive?.coins ?? 0, run?.roadDrive?.passed ?? 0);
  const scLine = roadScoreLine(sc, tx);
  const [h2hDone, setH2hDone] = useState(false);
  useEffect(() => { if (run?.finished && run.roadSeed != null) markChallengeDone(roadDoneKey(run.roadSeed)); }, [run?.finished, run?.roadSeed]); // a replay of this road pays nothing
  if (run?.roadVs && run.roadVs.points != null && !h2hDone) {
    return (
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#05060F', paddingTop: top, paddingBottom: bottom }]} testID="road-h2h-wrap">
        <HeadToHead testID="road-h2h" outcome={h2hOutcome(sc.score, run.roadVs.points)} me={sc.score} them={run.roadVs.points} opponent={run.roadVs.name} tag={tx('Road to Riches · score')} detail={scLine}
          onChallengeBack={() => actions.roadChallengeFriend()} onContinue={() => setH2hDone(true)} />
      </View>
    );
  }
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <LinearGradient pointerEvents="none" colors={['rgba(5,2,15,0.15)', 'rgba(5,2,15,0.82)', 'rgba(5,2,15,0.94)']} locations={[0, 0.28, 1]} style={StyleSheet.absoluteFill} />
      <View style={{ position: 'absolute', top: top + 46, left: 14, right: 14, bottom: bottom + 12 }}>
        <View style={{ alignItems: 'center' }} pointerEvents="none">
          <Text style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2.5, color: GOLD }}>{ended ? tx('RUN OVER AT QUESTION {n}', { n: guesses.length }) : tx('RUN COMPLETE')}</Text>
          <Headline testID="road-summary-title" size={fit(title, W - 40, compact ? 34 : 38, 24, 0.66)} color={titleColor}>{title}</Headline>
        </View>
        <Glass color={PURPLE} testID="road-summary-card" style={{ paddingHorizontal: 12, paddingVertical: 10, marginTop: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ alignItems: 'flex-start', flex: 1 }}>
              <Text style={lbl}>{tx('TOTAL EARNED')}</Text>
              <Text testID="road-summary-earned" numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: 20, color: '#2BD46A' }, textGlow('#2BD46A', 6, 0.6)]}>+{money(totalEarned)}</Text>
            </View>
            <View style={{ alignItems: 'center', flex: 1 }}>
              <Text style={[lbl, { marginBottom: 2 }]}>{tx('LIVES LEFT')}</Text>
              <View testID="road-summary-lives" style={{ flexDirection: 'row', gap: 2 }}>{Array.from({ length: ROAD_LIVES }).map((_, i) => <Heart key={i} on={i < lives} size={17} />)}</View>
            </View>
            <View style={{ alignItems: 'flex-end', flex: 1 }}>
              <Text style={lbl}>{spot.next ? tx('TO {place}', { place: spot.next.zone.name.toUpperCase() }) : tx('NEXT STOP')}</Text>
              <Text testID="road-summary-next" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: F.black, fontSize: 20, color: '#fff' }}>{spot.next ? money(Math.max(0, spot.next.threshold - g.fortune)) : tx('Reached')}</Text>
            </View>
          </View>
          <View style={{ height: 1, backgroundColor: 'rgba(255,255,255,0.12)', marginVertical: 8 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View testID="road-bonus" style={{ flex: 1.4 }}>
              {run?.roadBoost ? <Text testID="road-boost-cash" style={{ fontFamily: F.black, fontSize: 12, color: GOLD, marginBottom: 3 }}>{tx('+{pct}% boost: +{amount}', { pct: run.roadBoost.pct, amount: money(run.roadBoost.cash) })}</Text> : null}
              <Text style={lbl}>{tx('COMPLETION BONUS')}</Text>
              <Text style={{ fontFamily: F.black, fontSize: 15, color: bonus ? GOLD : '#8F86AE' }}>
                {bonus ? <><Text testID="road-bonus-cash">+{money(bonus.cash)}</Text><Text style={{ fontFamily: F.bodyHeavy, fontSize: 11, color: '#FFE9A8' }}>{'  ' + (bonus.kind === 'flawless' ? tx('2× flawless') : tx('Road Cash'))}</Text></> : tx('Missed')}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', flex: 1 }}>
              <Text style={[lbl, { marginBottom: 3 }]}>{tx('BEST TIER')}</Text>
              {best ? (
                <View testID="road-best-tier" style={[{ borderRadius: 8, borderWidth: 1.2, borderColor: best.color, backgroundColor: hexA(best.color, 0.16), paddingHorizontal: 8, paddingVertical: 2 }, boxGlow(best.color, 8, 0.7)]}>
                  <Text style={{ fontFamily: F.hud, fontSize: 11, color: best.color }}>{best.label}</Text>
                </View>
              ) : <Text style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: '#8F86AE' }}>—</Text>}
            </View>
          </View>
        </Glass>
        <Pressable testID="road-results-toggle" accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => { sfx('tap'); setOpen((v) => !v); setSaveOpen(false); }}
          style={{ marginTop: 8, borderRadius: 12, borderWidth: 1, borderColor: hexA(CYAN, 0.5), backgroundColor: 'rgba(14,6,40,0.8)', paddingVertical: 9, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontFamily: F.hud, fontSize: 12, letterSpacing: 1.2, color: CYAN }}>{open ? tx('HIDE RESULTS') : tx('SEE ALL {n} RESULTS', { n: ids.length || 10 })}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {!open ? <Text style={{ fontSize: 11, letterSpacing: 1 }}>{tiers.map((t) => ROAD_TIER_EMOJI[t.id]).join('')}</Text> : null}
            <Text style={{ fontFamily: F.black, fontSize: 14, color: CYAN, transform: [{ rotate: open ? '180deg' : '0deg' }] }}>▾</Text>
          </View>
        </Pressable>
        {open ? (
          <ScrollView testID="road-results-list" style={{ flex: 1, marginTop: 6 }} contentContainerStyle={{ gap: 3, paddingBottom: 2 }} showsVerticalScrollIndicator={false}>
          {ids.map((id, i) => {
            const item = ITEM_BY_ID[id]; const rec = guesses[i];
            const tier = rec ? rarityFor(rec.pctOff) : null; const lost = rec ? isWayOff(rec) : false;
            const name = item?.name ?? id;
            return (
              <View key={id} testID={`road-result-${i + 1}`} style={{ minHeight: rowH, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 11, borderWidth: 1, borderColor: rec ? hexA(tier!.color, 0.55) : 'rgba(255,255,255,0.1)', backgroundColor: rec ? 'rgba(18,8,46,0.88)' : 'rgba(10,6,24,0.6)', paddingHorizontal: 7, paddingVertical: 2, opacity: rec ? 1 : 0.55 }}>
                <Text style={{ width: 18, textAlign: 'center', fontFamily: F.hud, fontSize: 11, color: '#CFC4F2' }}>{i + 1}</Text>
                {item ? <Image source={ITEM_IMG[item.image]} style={{ width: 28, height: 28 }} resizeMode="contain" /> : <View style={{ width: 28 }} />}
                <View style={{ flex: 1 }}>
                  <Text style={{ fontFamily: F.display, fontSize: fit(name, nameW, 12.5, 10.5, 0.56), color: '#fff' }}>{name}</Text>
                  <Text style={{ fontFamily: F.bodyHeavy, fontSize: 10.5, color: '#CFC4F2' }}>
                    {rec ? <>{tx('You')} <Text style={{ color: '#fff' }}>{rec.pick != null ? whole(rec.pick) : tx('no answer')}</Text>{'  ·  '}{tx('Real')} <Text style={{ color: GOLD }}>{item ? whole(item.price) : '—'}</Text></> : tx('Not reached · run ended')}
                  </Text>
                </View>
                {rec ? (
                  <View style={{ width: 92, alignItems: 'flex-end' }}>
                    <View style={[{ borderRadius: 8, borderWidth: 1.2, borderColor: tier!.color, backgroundColor: hexA(tier!.color, 0.16), paddingHorizontal: 6, paddingVertical: 2, flexDirection: 'row', alignItems: 'center', gap: 3 }, ['legendary', 'epic'].includes(tier!.id) ? boxGlow(tier!.color, 8, 0.7) : null]}>
                      {lost ? <Heart on={false} size={11} /> : null}
                      <Text style={{ fontFamily: F.hud, fontSize: fit(tier!.label, lost ? 62 : 76, 10, 8), color: tier!.color }}>{tier!.label}</Text>
                    </View>
                    <Text style={{ fontFamily: F.bodyHeavy, fontSize: 10, color: lost ? '#FF8FB0' : '#E6DCFF', marginTop: 2 }}>{rec.pctOff != null ? tx('{n}% off', { n: Math.round(rec.pctOff) }) : tx('time ran out')}</Text>
                  </View>
                ) : <View style={{ width: 92 }} />}
              </View>
            );
          })}
          </ScrollView>
        ) : (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingVertical: 6 }} showsVerticalScrollIndicator={false}>
            {saveOpen ? <FirstNamePrompt percentile={null} compact onClose={() => setSaveOpen(false)} /> : null}
            {canSave && !saveOpen ? (
              <NeonButton testID="btn-save-score" title={SAVE_SCORE_BUTTON} variant="gold" size="md" style={{ alignSelf: 'stretch' }} onPress={() => { sfx('tap'); setSaveOpen(true); }} />
            ) : null}
            <Text testID="road-challenge-score" style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: '#E6DCFF', textAlign: 'center', marginTop: 8 }}>{tx('Challenge score {n}', { n: sc.score })} · {scLine}</Text>
            <NeonButton testID="road-share" title={tx('Challenge a friend')} icon="bolt" variant="green" size="md" fontSize={fitLabel(tx('Challenge a friend'), W - 28, 16)} style={{ alignSelf: 'stretch', marginTop: 8 }} onPress={() => { void share(); }} />
          </ScrollView>
        )}
        <View style={{ marginTop: 8 }}>
          <BigButton testID="road-again" title={tx('PLAY AGAIN') + ' ▸'} gold small onPress={onAgain} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <View style={{ flex: 1 }}><BigButton testID="road-to-garage" title={tx('GARAGE')} small color={CYAN} onPress={onGarage} /></View>
            <View style={{ flex: 1 }}><BigButton testID="road-summary-menu" title={tx('ROAD MENU')} small color={PURPLE} onPress={onMenu} /></View>
          </View>
        </View>
      </View>
    </View>
  );
}

function Stat({ v, l, color = '#fff' }: { v: string; l: string; color?: string }) {
  return (<View style={{ alignItems: 'center', flex: 1 }}><Text style={{ fontFamily: F.black, fontSize: fit(v, 100, 18, 11), color }}>{v}</Text><Text style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1.2, color: '#CFC4F2' }}>{l}</Text></View>);
}

const STAT_ICON: Record<StatId, string> = { engine: 'fire', turbo: 'moneybag', time: 'hourglass' };
/** what the NEXT level of an upgrade does, in plain numbers (each level is clearly noticeable) */
function nextPerk(mode: RideId, sid: StatId, lvl: number): string {
  if (lvl >= MAX_LEVEL) return sid === 'engine' ? tx('{n} mph top', { n: MPH_RANGE[mode][1].toLocaleString('en-US') }) : sid === 'turbo' ? tx('+{n}% run cash (max)', { n: boostPct(lvl) }) : tx('+{n} s / question (max)', { n: timeBonusMs(lvl) / 1000 });
  if (sid === 'engine') { const [lo, hi] = MPH_RANGE[mode]; const f = (l: number) => Math.round(lo + ((hi - lo) * l) / MAX_LEVEL).toLocaleString('en-US'); return `${f(lvl)} → ${f(lvl + 1)} mph`; }
  if (sid === 'turbo') return tx('+{a}% → +{b}% run cash', { a: boostPct(lvl), b: boostPct(lvl + 1) });
  return tx('{a} s → {b} s / question', { a: ROAD_QUESTION_SECONDS + timeBonusMs(lvl) / 1000, b: ROAD_QUESTION_SECONDS + timeBonusMs(lvl + 1) / 1000 });
}

function Garage({ road, current, selected, onSelect, unlocked, fortune, bottom, top, onBack }: { road: ReturnType<typeof newRoadSave>; current: RideId; selected: RideId; onSelect: (m: RideId) => void; unlocked: RideId[]; fortune: number; bottom: number; top: number; onBack: () => void }) {
  const [lineup, setLineup] = useState(false);
  const { width: W } = useWindowDimensions();
  const names = STAT_NAMES[selected];
  const isUnlocked = unlocked.includes(selected);
  const info = RIDE[selected];
  if (lineup) return <Lineup current={current} selected={selected} unlocked={unlocked} top={top} bottom={bottom} onPick={(m) => { onSelect(m); setLineup(false); }} onClose={() => setLineup(false)} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={{ position: 'absolute', top: top + 46, left: 0, right: 0 }}>
        {/* only the ride on show (David 9:41 PM); tap it for the full line-up to switch */}
        <View style={{ alignItems: 'center' }}>
          <Pressable testID="garage-lineup" accessibilityRole="button" accessibilityLabel={tx('{ride}. Show all {n} rides', { ride: info.label, n: RIDES.length })} onPress={() => setLineup(true)} style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: W - 120, borderRadius: 14, borderWidth: 1.5, borderColor: CYAN, backgroundColor: 'rgba(20,60,90,0.85)', paddingHorizontal: 14, paddingVertical: 6 }, boxGlow(CYAN, 8, 0.7)]}>
            <Text testID={`garage-ride-${selected}`} numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 12, color: '#fff', flexShrink: 1 }}>{info.label.toUpperCase()}{selected === current ? ' ★' : ''}</Text>
            <Text style={{ fontFamily: F.hud, fontSize: 11, color: GOLD }}>▾</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ position: 'absolute', left: 14, right: 14, bottom: bottom + 14 }}>
        {/* just UPGRADES above the three buttons (David, Nov 25 11:27 PM); a locked ride shows its name + unlock card */}
        {(() => { const t = isUnlocked ? tx('UPGRADES') : info.label.toUpperCase(); return <Headline testID="garage-title" size={fit(t, Math.min(W, 520) - 28, 26, 17, 0.74)}>{t}</Headline>; })()}
        {!isUnlocked ? (
          <Glass color={GOLD} testID="garage-locked" style={{ padding: 14, alignItems: 'center', marginTop: 6 }}>
            <Image source={UI.lock ?? UI.gem} style={{ width: 30, height: 30, marginBottom: 4 }} />
            <Text style={{ fontFamily: F.display, fontSize: 15, color: '#fff' }}>{tx('Unlocks at {amount}', { amount: money(info.threshold) })}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 11.5, color: '#CFC4F2', marginTop: 3 }}>{tx('{amount} to go · keep driving', { amount: money(Math.max(0, info.threshold - fortune)) })}</Text>
          </Glass>
        ) : (
          <>
            <View style={{ height: 6 }} />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {STAT_IDS.map((sid) => {
                const lvl = levelOf(road, selected, sid); const maxed = lvl >= MAX_LEVEL; const cost = maxed ? 0 : upgradeCost(selected, sid, lvl, fortune); const can = !maxed && fortune >= cost;
                const col = sid === 'engine' ? MAG : sid === 'turbo' ? GOLD : CYAN;
                const colW = (Math.min(W, 520) - 28 - 16) / 3 - 16;
                return (
                  <Glass key={sid} color={col} testID={`garage-${sid}`} style={{ flex: 1, padding: 8 }}>
                    <View style={{ alignItems: 'center' }}>
                      <Image source={UI[STAT_ICON[sid]]} style={{ width: 24, height: 24 }} />
                      <Text style={{ fontFamily: F.hud, fontSize: fit(names[sid].name, colW, 12, 8.5, 0.68), color: '#fff', textAlign: 'center', marginTop: 2 }}>{names[sid].name}</Text>
                      <Text style={{ fontFamily: F.hud, fontSize: 9.5, color: col }}>Lv.{lvl}/{MAX_LEVEL}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 2, marginVertical: 5 }}>{Array.from({ length: MAX_LEVEL }).map((_, i) => <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < lvl ? col : 'rgba(255,255,255,0.15)' }} />)}</View>
                    <Text testID={`garage-perk-${sid}`} style={{ fontFamily: F.bodyHeavy, fontSize: 9.5, lineHeight: 12, color: '#CFC4F2', marginBottom: 6, textAlign: 'center', minHeight: 24 }}>{nextPerk(selected, sid, lvl)}</Text>
                    <Pressable testID={`garage-buy-${sid}`} accessibilityRole="button" disabled={maxed} onPress={() => { if (actions.roadBuy(selected, sid)) { sfx('great'); haptic('success'); } }}
                      style={[{ height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 3, backgroundColor: maxed ? 'rgba(255,255,255,0.12)' : can ? '#2BD46A' : 'rgba(60,40,100,0.9)' }, can ? boxGlow('#2BD46A', 8, 0.7) : null]}>
                      <Text style={{ fontFamily: F.hud, fontSize: 12, color: '#fff' }}>{maxed ? tx('MAXED') : money(cost)}</Text>
                    </Pressable>
                  </Glass>
                );
              })}
            </View>
          </>
        )}
        <View style={{ height: 12 }} />
        {isUnlocked && selected !== current
          ? <BigButton testID="garage-ride-this" title={tx('RIDE THE {ride}', { ride: info.label.toUpperCase() }) + ' ▸'} gold small onPress={() => { actions.roadPickRide(selected); sfx('great'); onBack(); }} />
          : <BigButton testID="garage-back" title={tx('BACK TO THE ROAD')} gold small onPress={onBack} />}
      </View>
    </View>
  );
}

/** Every ride in one ladder, each the next ride up (no bonus rides: David, Nov 25 6:26 PM). */
function Lineup({ current, selected, unlocked, top, bottom, onPick, onClose }: { current: RideId; selected: RideId; unlocked: RideId[]; top: number; bottom: number; onPick: (m: RideId) => void; onClose: () => void }) {
  return (
    <View testID="garage-lineup-sheet" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,2,15,0.78)' }]}>
      <View style={{ paddingTop: top + 44, paddingHorizontal: 12, flex: 1 }}>
        <Headline testID="lineup-title" size={28}>{tx('THE LINEUP')}</Headline>
        <Text style={{ fontFamily: F.bodyHeavy, fontSize: 11.5, color: '#E6DCFF', textAlign: 'center', marginBottom: 8 }}>{tx('Each ride is the next one up · it applies automatically when you reach it · {n}/20 reached', { n: unlocked.length })}</Text>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 5, paddingBottom: 12 }}>
          {TIERS.map((t) => (
            <View key={t.id} style={{ gap: 3 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 9, color: t.color, letterSpacing: 0.8, marginLeft: 4 }}>{t.name.toUpperCase()} · {money(t.threshold)}+</Text>
              <View style={{ flexDirection: 'row', gap: 6 }}>
              {RIDES.filter((r) => r.tier === t.index).map((r) => {
                const open = unlocked.includes(r.id);
                return (
                  <Pressable key={r.id} testID={`lineup-${r.id}`} onPress={() => onPick(r.id)} style={[{ flex: 1, borderRadius: 12, borderWidth: 1.5, borderColor: r.id === selected ? CYAN : open ? hexA(PURPLE, 0.8) : 'rgba(255,255,255,0.15)', backgroundColor: open ? 'rgba(20,10,50,0.9)' : 'rgba(10,6,24,0.75)', paddingHorizontal: 5, paddingVertical: 4 }, r.id === selected ? boxGlow(CYAN, 8, 0.7) : null]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Image source={RIDE_THUMB[r.id]} style={{ width: 48, height: 32, borderRadius: 6, opacity: open ? 1 : 0.35 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontFamily: F.display, fontSize: fit(r.label + (r.id === current ? ' ★' : ''), 100, 11, 8.5, 0.64), color: open ? '#fff' : '#8F86AE' }}>{r.label}{r.id === current ? ' ★' : ''}</Text>
                        <Text style={{ fontFamily: F.hud, fontSize: 8.5, color: open ? CYAN : '#8F86AE', marginTop: 1 }}>{open ? tx('RIDE {n}', { n: r.order + 1 }) : `🔒 ${money(r.threshold)}`}</Text>
                      </View>
                    </View>
                  </Pressable>
                );
              })}
              </View>
            </View>
          ))}
        </ScrollView>
        <View style={{ paddingBottom: bottom + 14, paddingTop: 6 }}><BigButton testID="lineup-close" title={tx('BACK TO GARAGE')} small color={CYAN} onPress={onClose} /></View>
      </View>
    </View>
  );
}
