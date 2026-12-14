/**
 * Home: "THE ROAD TO RICHES" (NEON-SPEC screen 1). Painted map, light pulses on the neon road, tier nodes + label
 * cards, and the player's current travel mode at its spot (perspective, bob, glow trail). The map, dots and tags are
 * one layer — no scroll-parallax — so they cannot drift apart. Header and footer chrome are opaque so labels never
 * show through the title or buttons. Scroll is disabled when the road fits; otherwise the road scrolls (no bounce) under the fixed header and buttons.
 */
import { bonusRoom } from '../game/payouts';
import { ladderNumber, isLadderDay } from '../game/ladderRules';
import { LADDER_MARK_EMOJI, LadderRungMark } from '../game/share';
import { ITEM_IMG } from '../ui/itemImages';
import { Icon } from '../ui/neon/icons';
import { enterWorldPressed } from '../leaderboard/wealthSync';
import React, { useEffect, useRef, useState } from 'react';
import { View, Image, ScrollView, Text, Pressable } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useStore, actions, go, getStore } from '../store/game';
import { TIERS, TRAVEL_LABEL, TravelMode } from '../game/tiers';
import { playerStatus } from '../game/progress';
import { formatMoney, formatShort } from '../game/format';
/** Map card amounts: full dollars below $1M, short above ($150B), so 10 level cards fit at 375-390px (Nov 22 10:38 PM). */
const cardMoney = (v: number) => (v >= 1_000_000 ? formatShort(v) : formatMoney(v));
import { dailyStatus, ladderStreak, todayLadderMarks } from '../game/state';
import { formatResumeClock, holSession, resumeTitle, sessionFor, sessionLeftMs } from '../game/resume';
import { useSd } from '../showdown/store';
import { msUntilNextNyMidnight, formatCountdown, nyDateKey } from '../game/time';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { TopBar, TabBar, NeonButton, NeonText, StatusPill, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { usePlayerLook } from '../ui/neon/look';
import { useTabBadges } from '../ui/Shell';
import { NEON, MODE_IMG, MODE_ASPECT } from '../ui/neon/assets';
import { NODES, MAP_W, MAP_H, mapPoint, depthScale } from '../ui/neon/road';
import { RoadPulses, PulseRing, GlowTrail, Rise, loopSine, useReduced, SPRING, web, useCssMask, kf } from '../ui/neon/motion';
import { useTabBarPad } from '../ui/bottomInset';
import { TopRocket } from '../ui/neon/topRocket';
import { AnchorAdBanner, useAnchorAdHeight } from '../revenue/AnchorAd';
import { ensureHoverCss, hoverAnim, hoverShadowAnim } from '../ui/neon/hover';
import { CitySky, HeaderStars, SkyTraffic, ensureAmbientCss, usePageVisible, usePrefersReducedMotion } from '../ui/ambient/HomeAmbient';
import { RoadTraffic, RoadOccluders } from '../ui/ambient/RoadTraffic';
import { roadSpot, activeRide, newRoadSave, zoneFor } from '../road/road';
import { prefetchRoad } from '../road/preload';
import { roadConfigFor } from '../road/quality';
import { DestinationsSheet, AnchorPress, type Anchor } from '../ui/DestinationsSheet';
import { t, getLang } from '../i18n';
/** Shrink one-line tile copy that runs longer in other languages (English sizes unchanged). */
const fitSize = (s: string, fits: number, base: number, min: number) => (s.length <= fits ? base : Math.max(min, Math.round((base * fits * 10) / s.length) / 10));

let lastShown: { x: number; y: number } | null = null; // where the vehicle stood last time the map was shown

/** Small avatar chip that opens Profile (David, Nov 23 2:13 AM: replace the home progress bars with a profile button). */
function ProfileChip() {
  const look = usePlayerLook();
  return (
    <Pressable testID="btn-menu" accessibilityRole="button" accessibilityLabel={t('Profile')} onPress={() => { sfx('tap'); go('profile'); }} hitSlop={6}
      style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 12, overflow: 'hidden', borderWidth: 2, borderColor: C.glowB, backgroundColor: C.surface2, opacity: pressed ? 0.75 : 1, transform: [{ scale: pressed ? 0.94 : 1 }] }, boxGlow(C.glowB, 8, 0.8)]}>
      <Image source={look.img} style={{ width: '100%', height: '130%' }} resizeMode="cover" />
    </Pressable>
  );
}


export function MapScreen() {
  const ins = useSafeAreaInsets();
  const { width: W, height: H } = useWindowDimensions();
  const g = useStore((s) => s.game);
  const st = playerStatus(g);
  const badges = useTabBadges();
  const reducedSetting = useReduced();
  const osReduced = usePrefersReducedMotion();
  const reduced = reducedSetting || osReduced;
  const pageVisible = usePageVisible();
  useEffect(() => { ensureHoverCss(); ensureAmbientCss(); }, []);
  // Road to Riches warm-up (road/preload.ts): once the Map has settled, its 3D code, light map, your ride and today's
  // backdrop download in the background so the Road screen opens fast on older phones / slow links (web only)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let idle = 0; const t = setTimeout(() => {
      const warm = () => { const s = getStore().game; prefetchRoad(activeRide(s.road ?? newRoadSave(), s.fortune, playerStatus(s).mode), { hd: roadConfigFor(s.settings.quality).hd, plate: zoneFor(s.fortune).plate }); };
      const ric = (window as any).requestIdleCallback; if (ric) idle = ric(warm, { timeout: 1200 }); else warm();
    }, 350); // load perf (Dec 1): was 1.2 s + up to 3 s idle, so a quick tap on Road to Riches beat the code prefetch on old phones
    return () => { clearTimeout(t); const c = (window as any).cancelIdleCallback; if (idle && c) c(idle); };
  }, []);
  const tier = st.tier;
  const mode = st.mode;
  const status = dailyStatus(g, now());
  const [, force] = useState(0);
  useEffect(() => { const t = setInterval(() => { actions.tick(); force((x) => x + 1); }, 30_000); return () => clearInterval(t); }, []);
  useEffect(() => { (globalThis as any).__pricelifeRoad = { mode, tier: tier.index, tierName: tier.name, fortune: st.fortune, coins: st.coins, outfit: st.outfit, ride: st.rideLabel }; }, [mode, tier.index, tier.name, st.fortune, st.coins, st.outfit, st.rideLabel]);
  const today = nyDateKey(now());
  const ladderOn = isLadderDay(today);
  const tNow = now();
  const practiceLeft = sessionLeftMs(g, 'practice', tNow);
  const practiceResume = !!sessionFor(g, 'practice');
  const practiceTitle = practiceResume ? resumeTitle(practiceLeft) : 'Road to Riches';
  const dailyLeft = sessionLeftMs(g, 'daily', tNow);
  const dailyResumeTitle = resumeTitle(dailyLeft);
  const holParked = holSession(g);
  const holTitle = holParked ? resumeTitle(holParked.remainingMs) : 'High/Low';
  const sdLive = useSd((s) => s.match?.status === 'live');
  const practiceBlocked = false; // paused Daily is resumable; Road to Riches stays open
  const topReached = tier.index === TIERS.length - 1;

  const k = W / MAP_W; // css px per map px
  const mapH = MAP_H * k;
  const small = H < 700;
  const headerH = ins.top + 54 + (small ? 60 : 74) + 8; // t1003u: bigger World banner; t997u: World banner is live on prod
  const SHARE_H = 52; // the Share game with friends row of the no-ladder layout (44 + 8); on ladder days it sits next to Showdown
  const bottomH = small ? 150 : 166; // Road tile + [Mini Games | Share]
  const tabH = 58 + useTabBarPad();
  const adH = useAnchorAdHeight();
  const dockH = tabH + adH;
  // the character stands on the glowing current-level dot (David, Nov 25 8:59 PM: "sit closer to the glowing dot ... read as one")
  const target = (() => { const n = NODES[Math.max(0, Math.min(NODES.length - 1, tier.index))]; return n ? { x: n.x, y: n.y } : mapPoint(st.fortune); })();
  const scroller = useRef<any>(null);
  // David, Nov 22 10:56 PM: game buttons stay fixed. The footer (Ladder, game buttons, ad, tabs) is fixed; only the road scrolls.
  const [footerH, setFooterH] = useState(0);
  const padTop = headerH * 0.35;
  const footH = footerH || bottomH + dockH;
  const padBottom = footH + 4; // the map art runs ~55px past the Broke stop, so it ends just under the footer fade
  const needsScroll = padTop + mapH + padBottom > H + 1;
  // on open, centre the player's level in the visible road between the header and the fixed buttons
  const visible = H - headerH - footH;
  const maxY = Math.max(0, padTop + mapH + padBottom - H);
  const initialY = needsScroll ? Math.max(0, Math.min(maxY, padTop + target.y * k - headerH - visible * 0.55)) : 0;
  const placed = useRef(false);
  useEffect(() => {
    if (!needsScroll || footerH === 0 || placed.current) return;
    placed.current = true;
    requestAnimationFrame(() => scroller.current?.scrollTo({ y: initialY, animated: false }));
  }, [needsScroll, footerH, initialY]);
  useEffect(() => { (globalThis as any).__pricelifeRoadScroll = { initialY, maxY, footH, headerH }; }, [initialY, maxY, footH, headerH]);

  const doneTitle = t('Next in {time}', { time: formatCountdown(msUntilNextNyMidnight(now())) });
  return (
    <View style={{ flex: 1, backgroundColor: C.sky0, overflow: 'hidden', overscrollBehavior: 'none' } as any} testID="screen-map">
      <LinearGradient colors={[C.sky0, C.sky1, '#0A0F26']} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <ScrollView ref={scroller} testID="map-scroll" scrollEnabled={needsScroll} bounces={false} alwaysBounceVertical={false} overScrollMode="never" showsVerticalScrollIndicator={false}
        style={{ flex: 1, overscrollBehavior: 'none', touchAction: 'pan-y' } as any} contentContainerStyle={{ paddingTop: padTop, paddingBottom: padBottom }}>
        <View style={{ width: W, height: mapH }} testID="map-neon">
          {/* one painted map + dots + tags (no second copy, no scroll-linked transform) */}
          <Foreground W={W} mapH={mapH} />
          <CitySky k={k} reduced={reduced} paused={!pageVisible} />
          <RoadPulses mask={NEON.mapNeon} />
          {/* road traffic (David, Nov 21 8:14 PM): cars drive up the road, behind the cabin roof / pines / Comfortable house */}
          <RoadTraffic W={W} mapH={mapH} reduced={reduced} paused={!pageVisible} />
          <RoadOccluders W={W} mapH={mapH} reduced={reduced} />
          {/* sky traffic (plane / helicopter), one at a time, behind the tier cards and the character */}
          <SkyTraffic W={W} mapH={mapH} headerH={headerH} footerTop={H - footH - 32} k={k} reduced={reduced} paused={!pageVisible} />
          {/* Trillionaire: big hovering rocket (crossers pass behind it); once reached it is the player's marker */}
          <TopRocket k={k} reduced={reduced} player={topReached} onPlayerPress={() => { sfx('tap'); go('profile'); }} />
          {TIERS.map((t, i) => <TierNode key={t.id} i={i} k={k} reached={st.fortune >= t.threshold} current={i === tier.index} />)}
          {!topReached && <Vehicle mode={mode} k={k} to={target} reduced={reduced} onPress={() => { sfx('tap'); go('profile'); }} />}
        </View>
      </ScrollView>

      {/* header: opaque over the title so scrolling labels cannot show through */}
      <View pointerEvents="box-none" testID="map-header" style={{ position: 'absolute', left: 0, right: 0, top: 0 }}>
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: headerH, backgroundColor: C.sky0 }} />
        <HeaderStars W={W} height={headerH} reduced={reduced} paused={!pageVisible} />
        <LinearGradient pointerEvents="none" colors={[C.sky0, hexA(C.sky0, 0)]} style={{ position: 'absolute', left: 0, right: 0, top: headerH, height: 28 }} />
        <TopBar left={<ProfileChip />} right={<StatusPill />} />
        {/* t951u (David): the glowing PRICELIFE WORLD tile takes the title's place at the top; Road to Riches is back to its original full tile below */}
        <Rise dist={12}><View style={{ alignItems: 'center', paddingHorizontal: 18, marginTop: 2 }}><WorldTile small={small} banner /></View></Rise>
      </View>

      {/* bottom: game buttons + tabs (progress bar removed; profile is the avatar chip / road character) */}
      <View pointerEvents="box-none" testID="map-footer" onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - footerH) > 1) setFooterH(h); }} style={{ position: 'absolute', left: 0, right: 0, bottom: 0 }}>
        <LinearGradient pointerEvents="none" colors={[hexA('#070A1E', 0), '#070A1E']} style={{ position: 'absolute', left: 0, right: 0, bottom: footH, height: 32 }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: footH, backgroundColor: '#070A1E' }} />
        <View style={{ paddingHorizontal: 18, paddingBottom: 8 }}>
          {/* ROAD TO RICHES is the main mode (David, Nov 25 2026 7:46 AM): it replaces the Ladder slot; every other game is in Mini Games */}
          <RoadTile small={small} fortune={g.fortune} resume={!!(g.run && g.run.mode === 'practice' && !g.run.finished && g.run.road)} />
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <NeonButton testID="nav-minigames" style={{ flex: 1 }} size="sm" variant="cyan" icon={W < 360 ? undefined : 'dice'} title={ladderOn && status !== 'done' ? t('Mini Games · Ladder') : t('Mini Games')} lines={2} fontSize={11} onPress={() => go('minigames')} />
            <NeonButton testID="btn-share-app" style={{ flex: 1 }} size="sm" variant="purple" icon={W < 360 ? undefined : 'share'} title={t('Share game with friends')} lines={2} fontSize={11} accessibilityLabel={t('Share game with friends')} onPress={() => { sfx('tap'); void actions.shareApp(); }} />
          </View>
        </View>
        <AnchorAdBanner />
        <TabBar active="home" badge={badges} />
      </View>
    </View>
  );
}

function Foreground({ W, mapH }: { W: number; mapH: number }) {
  const ref = useRef<any>(null);
  useCssMask(ref, 'linear-gradient(to bottom, transparent 8%, #000 16%)');
  return (
    <View ref={ref} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: W, height: mapH }}>
      <Image source={NEON.map} style={{ width: W, height: mapH }} resizeMode="cover" />
    </View>
  );
}

function TierNode({ i, k, reached, current }: { i: number; k: number; reached: boolean; current: boolean }) {
  const W = MAP_W * k;
  const t = TIERS[i]; const n = NODES[i];
  const x = n.x * k, y = n.y * k;
  const top = i === TIERS.length - 1, bill = i === TIERS.length - 2;
  const col = top ? C.gold : bill ? C.glowB : C.glowA;
  const r = current ? 9 : 7;
  // card sits beside the node (and its house), sized to its content, never truncated: if the preferred side has no
  // room it drops below the node and hugs the screen edge instead of covering the road
  const est = Math.max(t.name.length * 7.6, cardMoney(t.threshold).length * 5.9) + 22;
  const roomR = W - (x + 14) - 4, roomL = x - 14 - 4;
  const side = n.card === 'right' ? (roomR >= est ? 'R' : roomL >= est ? 'L' : 'BR') : (roomL >= est ? 'L' : roomR >= est ? 'R' : 'BL');
  const pos: any = side === 'R' ? { left: x + 14, top: y - 22, maxWidth: roomR } : side === 'L' ? { right: W - (x - 14), top: y - 22, maxWidth: roomL }
    : side === 'BR' ? { right: 6, top: y + 14 } : { left: 6, top: y + 14 };
  return (
    <>
      <View pointerEvents="none" style={{ position: 'absolute', left: x - r, top: y - r, width: r * 2, height: r * 2, alignItems: 'center', justifyContent: 'center' }} testID={`node-${t.id}`}>
        {current && <PulseRing size={r * 3.4} color={col} />}
        <View style={[{ width: r * 2, height: r * 2, borderRadius: r, borderWidth: 2, borderColor: reached ? '#fff' : hexA(col, 0.8), backgroundColor: reached ? col : 'rgba(10,12,40,0.85)' }, boxGlow(col, reached ? 12 : 6, reached ? 1 : 0.5)]} />
      </View>
      <View pointerEvents="none" testID={`milestone-${t.id}`} style={[{ position: 'absolute', ...pos, opacity: reached || current ? 1 : 0.88, alignItems: side === 'L' || side === 'BR' ? 'flex-end' : 'flex-start' }]}>
        <View style={[{ backgroundColor: 'rgba(12,16,44,0.9)', borderRadius: 11, borderWidth: 1.5, borderColor: hexA(col, reached ? 0.95 : 0.6), paddingHorizontal: 9, paddingVertical: 4 }, boxGlow(col, top || bill ? 12 : 8, reached ? 0.7 : 0.35)]}>
          <Text style={{ fontFamily: F.hud, fontSize: 12, lineHeight: 16, color: '#fff' }}>{t.name}</Text>
          {/* level name + amount only (David, Nov 25 2026 12:56 PM: no ride icons in the level boxes) */}
          <Text style={{ fontFamily: F.bold, fontSize: 10.5, lineHeight: 14, color: top || reached ? C.gold : C.textDim }}>{cardMoney(t.threshold)}</Text>
        </View>
      </View>
    </>
  );
}

const TALL: Record<string, boolean> = { walk: true, skate: true, bike: true, moped: true, rocket: true };
function Vehicle({ mode, k, to, reduced, onPress }: { mode: TravelMode; k: number; to: { x: number; y: number }; reduced: boolean; onPress: () => void }) {
  const from = lastShown ?? to;
  const [pos, setPos] = useState(from);
  useEffect(() => { lastShown = to; if (from.x === to.x && from.y === to.y) return; const id = requestAnimationFrame(() => requestAnimationFrame(() => setPos(to))); return () => cancelAnimationFrame(id); }, [to.x, to.y]);
  const s = depthScale(pos.y);
  const h = (TALL[mode] ? 62 : 44) * s; const w = h * MODE_ASPECT[mode];
  const air = mode === 'heli' || mode === 'jet' || mode === 'rocket';
  // same gentle hover as the Daily Challenges character (AYE-13), David Nov 21: "have the character hover on the main screen too"
  const bob = reduced ? null : (hoverAnim as any);
  const shadowBob = reduced ? null : (hoverShadowAnim as any);
  const move: any = web ? { transition: reduced ? 'none' : `transform 1500ms ${SPRING.smooth}` } : null;
  return (
    <Pressable testID="map-vehicle" accessibilityRole="button" accessibilityLabel={t('{ride}. Open profile', { ride: TRAVEL_LABEL[mode] })} onPress={onPress} hitSlop={16}
      style={[{ position: 'absolute', left: 0, top: 0, width: w, height: h, transform: [{ translateX: pos.x * k - w * 0.5 }, { translateY: pos.y * k - h * (air ? 1.4 : 0.92) }] }, move]}>
      {air ? null : <View testID="map-vehicle-shadow" style={[{ position: 'absolute', left: w * 0.1, right: w * 0.1, bottom: -h * 0.04, height: Math.max(4, h * 0.12), borderRadius: 999, backgroundColor: 'rgba(0,0,0,0.45)' }, shadowBob]} />}
      <GlowTrail width={w * 1.1} color={C.glowA} style={{ right: w * 0.45, bottom: h * 0.08 }} />
      {mode === 'rocket' && <RocketFlame w={w} h={h} reduced={reduced} />}
      <View testID="map-vehicle-bob" style={bob}><Image source={MODE_IMG[mode]} style={{ width: w, height: h }} resizeMode="contain" /></View>
    </Pressable>
  );
}

export function RocketFlame({ w, h, reduced }: { w: number; h: number; reduced: boolean }) {
  const a = reduced ? null : loopSine({ '0%': { transform: [{ scaleY: 0.8 }], opacity: 0.85 }, '100%': { transform: [{ scaleY: 1.15 }], opacity: 1 } }, 140);
  return <View style={[{ position: 'absolute', left: w * 0.3, width: w * 0.4, top: h * 0.86, height: h * 0.5, borderRadius: 999, transformOrigin: 'top', backgroundImage: 'radial-gradient(ellipse at 50% 15%, #fff 0%, #FFE38A 25%, #FF8A1F 55%, rgba(255,63,208,0) 80%)' } as any, web ? null : { backgroundColor: '#FF9A1F' }, a]} />;
}


/** Daily Price Ladder tile (t264u / t434u / t436u): essentials on Home. Done: label + DONE ✓, staggered stair
 *  staggered circle steps (green/red on done, neutral on fresh/Resume), streak, and Next in. No points line, no duplicated Done ✓, no boxes or ? on the steps. */
function markColor(m?: LadderRungMark) {
  return m === 'right' ? C.win : m === 'near' ? C.gold : m === 'wrong' ? C.lose : null;
}

export function LadderTile({ small, status, doneTitle, leftMs, marks, streak }: { small: boolean; status: string; points?: number | null; doneTitle: string; leftMs: number | null; marks: LadderRungMark[] | null; streak: number }) {
  const reduced = useReduced();
  const narrow = useWindowDimensions().width < 360;
  const date = nyDateKey(now());
  const n = ladderNumber(date);
  const done = status === 'done';
  const artW = narrow ? 70 : small ? 88 : 98, artH = narrow ? 48 : small ? 56 : 62, stepW = (artW - 5 * 3) / 6, rise = (artH - 22) / 5;
  const playLine = status === 'in-progress' ? (leftMs != null ? t('Resume · {clock} left', { clock: formatResumeClock(leftMs) }) : t('Resume')) : narrow ? t('6 prices · 2:00') : t('Put 6 prices in order · 2:00');
  const line = done ? doneTitle : playLine;
  const label = done
    ? t('Daily Ladder {n} done', { n }) + (streak > 0 ? ', ' + t('streak {n}', { n: streak }) : '') + `, ${doneTitle}`
    : (status === 'in-progress' ? t('Resume') : t('Play')) + ' · ' + t('Daily Price Ladder #{n}', { n }) + (streak > 0 ? ', ' + t('streak {n}', { n: streak }) : '');
  return (
    <Pressable testID="btn-ladder" accessibilityRole="button" accessibilityState={{ disabled: done }} disabled={done} accessibilityLabel={label}
      onPress={() => actions.startRun('daily')} style={{ marginTop: 10 }}>
      <LinearGradient colors={done ? ['rgba(80,80,120,0.25)', 'rgba(30,24,60,0.92)', 'rgba(14,10,44,0.95)'] : ['rgba(255,63,208,0.28)', 'rgba(60,14,90,0.92)', 'rgba(14,10,44,0.95)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={[{ flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderWidth: 2, borderColor: done ? hexA(C.gold, 0.55) : C.glowB, paddingVertical: small ? 6 : 8, paddingLeft: 10, paddingRight: 10, overflow: 'hidden' } as any, boxGlow(done ? C.gold : C.glowB, done ? 8 : 16, done ? 0.55 : 0.8)]}>
        <View style={{ width: artW, height: artH, marginRight: 12 }} testID="ladder-tile-art" accessibilityLabel={done && marks ? marks.map((m) => LADDER_MARK_EMOJI[m]).join('') : undefined}>
          {Array.from({ length: 6 }).map((_, i) => {
            const d = Math.max(11, Math.round(stepW * 1.05));
            const x = i * (stepW + 3) + Math.max(0, (stepW - d) / 2);
            const y = artH - d - 2 - i * rise;
            const col = markColor(marks?.[i]) || (done ? C.gold : C.glowB);
            return (
              <View key={i} testID={`ladder-tile-step-${i}`} style={[{ position: 'absolute', left: x, top: y, width: d, height: d, borderRadius: d / 2, borderWidth: 1.5, borderColor: col, backgroundColor: hexA(col, done ? 0.95 : 0.28) }, boxGlow(col, 7, done ? 0.85 : 0.7),
                reduced || done ? null : kf({ '0%': { opacity: 0.55 }, '50%': { opacity: 1 }, '100%': { opacity: 0.55 } }, 2200, { loop: true, delay: i * 160, ease: 'ease-in-out' })]} />
            );
          })}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[{ fontFamily: F.hud, fontSize: narrow ? 9 : 10, letterSpacing: narrow ? 1 : 1.6, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{t('DAILY LADDER #{n}', { n })}</Text>
          <Text numberOfLines={1} style={[{ fontFamily: F.display, fontSize: narrow ? 15 : small ? 17 : 19, lineHeight: narrow ? 19 : small ? 21 : 24, color: '#fff' }, textGlow(C.glowB, 8, 0.85)]}>{done ? t('DONE ✓') : t('PRICE LADDER')}</Text>
          <Text testID="ladder-tile-line" numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 11, color: done ? C.gold : C.textDim }}>{line}</Text>
        </View>
        {done ? (streak > 0 ? <Text testID="ladder-tile-streak" style={[{ fontFamily: F.black, fontSize: 16, color: C.gold, marginLeft: 6 }, textGlow(C.gold, 8, 0.8)]}>🔥{streak}</Text> : null)
          : <View style={[{ width: 44, height: 44, borderRadius: 22, backgroundColor: C.glowB, alignItems: 'center', justifyContent: 'center', marginLeft: 8 }, boxGlow(C.glowB, 14, 0.95), reduced ? null : kf({ '0%': { transform: [{ scale: 1 }] }, '100%': { transform: [{ scale: 1.07 }] } }, 900, { loop: true, alternate: true, ease: 'ease-in-out' })]}>
          <Icon name="play" size={22} color="#1A0624" />
        </View>}
        {!done && streak > 0 ? <Text testID="ladder-tile-streak" style={{ position: 'absolute', top: 6, right: 54, fontFamily: F.black, fontSize: 11, color: C.gold }}>🔥{streak}</Text> : null}
      </LinearGradient>
    </Pressable>
  );
}

/** Home: PriceLife World, beside Road to Riches (t925u). t933u: bigger than its neighbour, with a neon light that travels
 * around its border (one rotating conic gradient behind a 3px frame: GPU transform only, still when reduced motion is on). */
function WorldTile({ small, banner }: { small: boolean; banner?: boolean }) {
  const reduced = useReduced(); const W = banner ? 360 : small ? 104 : 116;
  if (banner) { const H = small ? 68 : 80; const sweepB = web ? ({ backgroundImage: `conic-gradient(from 0deg, ${C.glowA} 0deg, transparent 70deg, transparent 150deg, ${C.glowB} 200deg, #FFD23F 240deg, transparent 300deg, ${C.glowA} 360deg)` } as any) : { backgroundColor: C.glowA };
    return (
      <Pressable testID="btn-world" accessibilityRole="button" accessibilityLabel={t('PriceLife Open World')} onPress={() => { sfx('tap'); enterWorldPressed(); go('world'); }} style={{ width: '100%', maxWidth: 420, height: H }} hitSlop={8}>
        <View style={[{ flex: 1, borderRadius: H / 2, padding: 3, overflow: 'hidden' }, boxGlow(C.glowA, 18, 0.9)]}>
          <View pointerEvents="none" testID="world-tile-sweep" style={[{ position: 'absolute', left: '50%', top: '50%', width: W * 1.2, height: W * 1.2, marginLeft: -W * 0.6, marginTop: -W * 0.6 } as any, sweepB, reduced ? null : kf({ '0%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '360deg' }] } }, 2600, { loop: true, ease: 'linear' })]} />
          <LinearGradient colors={['rgba(56,232,255,0.30)', 'rgba(14,40,90,0.96)', 'rgba(14,10,44,0.98)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: H / 2 - 3, paddingLeft: 12, paddingRight: 10 }}>
            <Text style={{ fontSize: small ? 30 : 34 }}>🌆</Text>
            <View style={{ alignItems: 'flex-start', flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1.4, color: C.glowA }, textGlow(C.glowA, 5, 0.7)]}>{t('PRICELIFE')}</Text>
              <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.display, fontSize: small ? 20 : 22, lineHeight: small ? 26 : 30, color: '#fff' }, textGlow(C.glowA, 9, 0.9)]}>{t('OPEN WORLD')}</Text>
            </View>
            <View testID="world-play-pill" style={[{ height: small ? 40 : 46, minWidth: 80, paddingHorizontal: 14, borderRadius: 23, backgroundColor: '#FFD23F', alignItems: 'center', justifyContent: 'center' }, boxGlow('#FFD23F', 12, 0.85)]}>
              <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: small ? 16 : 18, letterSpacing: 1, color: '#1A0624' }}>{t('PLAY')} ▸</Text>
            </View>
          </LinearGradient>
        </View>
      </Pressable>); }
  const sweep = web ? ({ backgroundImage: `conic-gradient(from 0deg, ${C.glowA} 0deg, transparent 70deg, transparent 150deg, ${C.glowB} 200deg, #FFD23F 240deg, transparent 300deg, ${C.glowA} 360deg)` } as any) : { backgroundColor: C.glowA };
  return (
    <Pressable testID="btn-world" accessibilityRole="button" accessibilityLabel={t('PriceLife Open World')} onPress={() => { sfx('tap'); enterWorldPressed(); go('world'); }} style={{ marginTop: 4, width: W, minHeight: small ? 96 : 106 }}>
      <View style={[{ flex: 1, borderRadius: 22, padding: 3, overflow: 'hidden' }, boxGlow(C.glowA, 18, 0.9)]}>
        <View pointerEvents="none" testID="world-tile-sweep" style={[{ position: 'absolute', left: -W, top: -W, width: W * 3, height: W * 3 }, sweep, reduced ? null : kf({ '0%': { transform: [{ rotate: '0deg' }] }, '100%': { transform: [{ rotate: '360deg' }] } }, 2600, { loop: true, ease: 'linear' })]} />
        <LinearGradient colors={['rgba(56,232,255,0.30)', 'rgba(14,40,90,0.96)', 'rgba(14,10,44,0.98)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 19, paddingVertical: small ? 8 : 10, paddingHorizontal: 4 }}>
          <Text style={{ fontSize: small ? 30 : 34 }}>🌆</Text>
          <Text numberOfLines={1} style={[{ fontFamily: F.hud, fontSize: 9.5, letterSpacing: 1.4, color: C.glowA, marginTop: 2 }, textGlow(C.glowA, 5, 0.7)]}>{t('PRICELIFE')}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.display, fontSize: small ? 17 : 19, color: '#fff' }, textGlow(C.glowA, 9, 0.9)]}>{t('OPEN WORLD')}</Text>
          <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 8.5, letterSpacing: 1, color: '#FFD23F', marginTop: 1 }}>{t('OPEN WORLD')} ▸</Text>
        </LinearGradient>
      </View>
    </Pressable>
  );
}

/** Home's main button: Road to Riches (where your wealth puts you, and the next stop). */
function RoadTile({ small, fortune, resume, compact }: { small: boolean; fortune: number; resume: boolean; compact?: boolean }) {
  const reduced = useReduced();
  const spot = roadSpot(fortune); const [dest, setDest] = useState(false); const [destAt, setDestAt] = useState<Anchor | null>(null); // the destinations list (David 11:05 PM), grown from the line you tapped
  return (
    <>
    {dest && <DestinationsSheet fortune={fortune} anchor={destAt} onClose={() => setDest(false)} />}
    <Pressable testID="btn-road" accessibilityRole="button" accessibilityLabel={`${resume ? 'Resume' : 'Play'} Road to Riches. ${t('You are at {place}', { place: spot.zone.name })}`} onPress={() => { sfx('tap'); go('road'); }} style={{ marginTop: 10 }}>
      <LinearGradient colors={['rgba(255,63,208,0.32)', 'rgba(60,14,90,0.92)', 'rgba(14,10,44,0.95)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
        style={[{ flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderWidth: 2, borderColor: C.glowB, paddingVertical: small ? 8 : 10, paddingHorizontal: 12, overflow: 'hidden' } as any, boxGlow(C.glowB, 16, 0.85)]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={[{ fontFamily: F.hud, fontSize: compact ? 7.5 : fitSize(t('TYPE THE PRICE'), 26, 10, 7.5), letterSpacing: compact ? 0.5 : t('TYPE THE PRICE').length > 26 ? 0.8 : 1.6, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{t('TYPE THE PRICE')}</Text>
          <Text numberOfLines={compact ? 2 : 1} style={[{ fontFamily: F.display, fontSize: compact ? fitSize(t('ROAD TO RICHES'), 22, small ? 16 : 18, 12) : fitSize(t('ROAD TO RICHES'), 13, small ? 19 : 22, 13), lineHeight: compact ? (small ? 19 : 22) : small ? 23 : 27, color: '#fff' }, textGlow(C.glowB, 8, 0.85)]}>{t('ROAD TO RICHES')}</Text>
          <AnchorPress testID="road-tile-next" accessibilityRole="button" accessibilityLabel={t('Show all destinations')} hitSlop={8} onOpen={(a) => { sfx('tap'); setDestAt(a); setDest(true); }}><Text testID="road-tile-line" numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: getLang() === 'en' ? 11 : 9, color: C.textDim }}>{spot.next ? t('Next: {place} in {amount}', { place: spot.next.zone.name, amount: cardMoney(Math.max(0, spot.next.threshold - fortune)) }) : spot.zone.name} ▾</Text></AnchorPress>
        </View>
        <View style={[compact ? { width: 54, height: 54, borderRadius: 27, backgroundColor: C.glowB, alignItems: 'center', justifyContent: 'center', marginLeft: 6 } : { height: 44, paddingHorizontal: 14, borderRadius: 22, backgroundColor: C.glowB, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 4, marginLeft: 8 }, boxGlow(C.glowB, 14, 0.95), reduced ? null : kf({ '0%': { transform: [{ scale: 1 }] }, '100%': { transform: [{ scale: 1.06 }] } }, 900, { loop: true, alternate: true, ease: 'ease-in-out' })]}>
          <Icon name="play" size={18} color="#1A0624" />
          <Text style={{ fontFamily: F.hud, fontSize: compact ? 8 : 13, color: '#1A0624' }}>{resume ? t('RESUME') : t('PLAY')}</Text>
        </View>
      </LinearGradient>
    </Pressable>
    </>
  );
}
