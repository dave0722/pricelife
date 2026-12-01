/**
 * Round (NEON-SPEC screen 2): "DAILY RUN / Q1 OF 10", 10-dot track, 10 s neon timer, product floating on a glowing
 * pedestal with a light beam, question card, 6 neon price buttons in a 2x3 grid (David, Nov 20 10:51 AM: multiple choice
 * instead of typing; 1 exact price + 5 distractors), painted footer with your ride moving up the road.
 * Sized to fit 360x640 without scrolling; every button is >= 48 px tall.
 */
import { PRICE_PROMPT } from '../game/prompt';
import React, { useEffect, useRef, useState } from 'react';
import { View, Image, Text, Pressable } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import Svg, { Defs, RadialGradient, LinearGradient as SvgLinear, Stop, Ellipse, Path } from 'react-native-svg';
import { useStore, actions } from '../store/game';
import { currentItem, runPoints, runCombo, currentChoices, timeLeftMs } from '../game/state';
import { comboMultiplier } from '../game/scoring';
import { formatMoney } from '../game/format';
import { dailyNumber } from '../game/share';
import { TRAVEL_MODES, rideIndexFor } from '../game/tiers';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { now } from '../store/clock';
import { BackButton } from '../ui/components';
import { Sky, TopBar, NeonCard, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { useGid } from '../ui/neon/icons';
import { FooterScene } from '../ui/neon/scene';
import { TimerBar } from '../ui/neon/TimerBar';
import { ITEM_IMG } from '../ui/itemImages';
import { Pop, Rise, PulseRing, web } from '../ui/neon/motion';
import { HoverItem } from '../ui/neon/HoverItem';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { t } from '../i18n';

const PICK_DELAY_MS = 220; // let the picked button pop before the reveal
const pedCache = { key: '', h: 0 };

export function RoundScreen() {
  const g = useStore((s) => s.game);
  const item = currentItem(g);
  const run = g.run;
  const { height: H, width: W } = useWindowDimensions();
  const bottom = useBottomInset(); // safe area / Netlify corner badge
  const small = H < 700; const tiny = H < 600;
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => { setPicked(null); }, [item?.id]);
  useEffect(() => { if (item) actions.startQuestion(); }, [item?.id]);
  const choices = currentChoices(g);
  if (!item || !run || !choices) return <View style={{ flex: 1 }}><Sky /><Text style={{ color: '#fff', margin: 40 }}>{t('No active round.')}</Text></View>;
  const combo = runCombo(run);
  const nextBonus = comboMultiplier(combo + 1);
  const n = run.itemIds.length;
  const pick = (i: number) => {
    if (picked != null) return;
    setPicked(i); sfx('tap'); haptic('tap');
    setTimeout(() => { if (!actions.pick(i)) setPicked(null); }, PICK_DELAY_MS);
  };
  const compact = false;
  const btnH = tiny ? 48 : small ? 52 : 60;
  const pts = runPoints(run);
  const label = run.mode === 'daily' ? t('DAILY RUN') : run.mode === 'archive' ? t('ARCHIVE #{n}', { n: dailyNumber(run.date) }) : t('ROAD TO RICHES'); // mode id stays 'practice' (David 10:54 AM: "Still says practice when playing guess game")
  const footH = compact ? 0 : tiny ? 96 : small ? 120 : 170;
  // smoothness pass: the product box measured on the previous question is reused at once (keyed by the window size),
  // so a new question no longer draws the product at a fallback size and then jumps when onLayout reports
  const sizeKey = `${W}x${H}`;
  const [pedBox, setPedBoxState] = useState(() => (pedCache.key === sizeKey ? pedCache.h : 0));
  const setPedBox = (h: number) => { pedCache.key = sizeKey; pedCache.h = h; setPedBoxState(h); };
  // the product fills whatever height the column leaves: the answers sit right on top of the skyline footer
  const ped = Math.round(Math.max(compact ? 56 : tiny ? 70 : 90, Math.min(W * 0.56, 240, pedBox > 0 ? (pedBox - 6) / 1.3 : (tiny ? 92 : small ? 112 : 150))));
  const fortuneBefore = g.fortune;
  return (
    <View style={{ flex: 1 }} testID="screen-round">
      <Sky />
      {footH > 0 ? <FooterScene height={footH} mode={TRAVEL_MODES[rideIndexFor(fortuneBefore, g.rideFloor)].mode} progress={run.index / Math.max(1, n - 1)} /> : null}
      <TopBar left={<BackButton onPress={() => actions.leaveMode()} />}
        right={
          <View style={{ alignItems: 'flex-end' }} testID="round-counter" accessible accessibilityLabel={`${run.index + 1}/${n}`}>
            <Text style={[{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{label}</Text>
            <Text style={[{ fontFamily: F.display, fontSize: 15, color: C.glowA }, textGlow(C.glowA, 6, 0.8)]}>{t('Q{i} OF {n}', { i: run.index + 1, n })}</Text>
          </View>
        } />
      <View style={{ flex: 1, paddingHorizontal: 18, paddingBottom: Math.max(Math.round(footH * 0.62), bottom + BOTTOM_MARGIN + 4) }}>
        <Dots n={n} index={run.index} marks={run.guesses.map((x) => x.correct)} />
        <View style={{ marginTop: tiny ? 6 : 10 }}>
          <TimerBar startedAt={run.qPausedLeftMs != null ? null : (run.qStartedAt ?? null)} leftMs={run.qPausedLeftMs ?? undefined} paused={run.qPausedLeftMs != null} now={now} onExpire={() => actions.timeout()} />
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }} pointerEvents="none">
          <Text testID="run-points" style={{ fontFamily: F.hud, fontSize: 11, color: C.textDim }}>{t('{n} pts', { n: pts })}</Text>
          {combo > 0 ? <Text testID="combo-chip" accessibilityLabel={t('{n} IN A ROW', { n: combo }) + ` · ×${nextBonus}`} style={[{ fontFamily: F.hud, fontSize: 11, color: C.gold }, textGlow(C.gold, 5, 0.6)]}>🔥 {t('{n} IN A ROW', { n: combo })} · ×{nextBonus}</Text> : <Text style={{ fontFamily: F.bold, fontSize: 11, color: C.textDim }}>{item.difficulty.toUpperCase()}</Text>}
        </View>
        <View style={{ flex: 1, minHeight: compact ? 60 : 90, justifyContent: 'center' }} onLayout={(e) => { const h = Math.round(e.nativeEvent.layout.height); if (Math.abs(h - pedBox) > 2) setPedBox(h); }}>
          <Pedestal key={item.id} size={ped} image={ITEM_IMG[item.image]} itemId={item.id} name={item.name} />
        </View>
        <Rise key={'q' + item.id} delay={60}>
          <NeonCard pad={tiny || compact ? 10 : 14} style={{ marginTop: tiny ? 4 : 8 }}>
            <Text testID="item-name" style={[{ fontFamily: F.display, color: C.glowA, fontSize: tiny ? 16 : 19, lineHeight: tiny ? 20 : 24, textAlign: 'center' }, textGlow(C.glowA, 6, 0.5)]}>{item.name}</Text>
            {/* David, Nov 20 2026: the exact prompt on every item; the price is shown only after answering */}
            <Text testID="item-prompt" style={{ fontFamily: F.bodyHeavy, fontSize: tiny ? 13 : 15, lineHeight: tiny ? 17 : 20, color: '#fff', textAlign: 'center', marginTop: 2 }}>{PRICE_PROMPT}</Text>
          </NeonCard>
        </Rise>
        <View style={{ marginTop: tiny ? 8 : 12, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: tiny ? 8 : 10 }} testID="choices" accessibilityRole="radiogroup" accessibilityLabel={t('Pick the price')}>
          {choices.options.map((o, i) => (
            <Rise key={item.id + i} delay={90 + i * 35} style={{ width: '48.4%' }}>
              <PriceChoice value={o} index={i} h={btnH} state={picked == null ? 'idle' : picked === i ? 'picked' : 'dim'} onPress={() => pick(i)} />
            </Rise>
          ))}
        </View>
      </View>
    </View>
  );
}

function Dots({ n, index, marks }: { n: number; index: number; marks: boolean[] }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: 2 }} accessibilityLabel={t('QUESTION {n} OF {total}', { n: index + 1, total: n })}>
      {Array.from({ length: n }).map((_, i) => {
        const cur = i === index; const done = i < index; const ok = marks[i];
        const col = done ? (ok ? C.win : C.lose) : C.glowA;
        return (
          <React.Fragment key={i}>
            {i > 0 && <View style={{ flex: 1, maxWidth: 20, height: 2, backgroundColor: i <= index ? hexA(C.glowA, 0.7) : 'rgba(255,255,255,0.15)' }} />}
            <View style={[{ width: cur ? 20 : 10, height: cur ? 20 : 10, borderRadius: 10, borderWidth: cur ? 2.5 : done ? 0 : 1.5, borderColor: col, backgroundColor: done ? col : cur ? hexA(C.glowA, 0.18) : 'transparent', alignItems: 'center', justifyContent: 'center' }, cur || done ? boxGlow(col, cur ? 10 : 6, 0.9) : null]}>
              {cur && <PulseRing size={20} color={C.glowA} ms={1500} />}
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

/** Product hovering over a glowing cyan pedestal with a light beam (character hover + ground shadow) + pulsing ring. */
function Pedestal({ size, image, itemId, name }: { size: number; image: any; itemId: string; name: string }) {
  const id = useGid('ped');
  const w = size * 1.9; const ph = size * 0.42;
  return (
    <View style={{ alignItems: 'center', height: size + ph * 0.7 }} pointerEvents="none">
      {/* beam */}
      <Svg width={w} height={size + ph} style={{ position: 'absolute', top: 0 }}>
        <Defs>
          <SvgLinear id={id + 'b'} x1="0" y1="1" x2="0" y2="0"><Stop offset="0" stopColor={C.glowA} stopOpacity={0.55} /><Stop offset="1" stopColor={C.glowA} stopOpacity={0} /></SvgLinear>
          <RadialGradient id={id + 'p'} cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#BFFBFF" stopOpacity={0.95} /><Stop offset="0.45" stopColor={C.glowA} stopOpacity={0.55} /><Stop offset="1" stopColor={C.glowA} stopOpacity={0} /></RadialGradient>
        </Defs>
        <Path d={`M${w * 0.3} ${size + ph * 0.3} L${w * 0.4} 0 L${w * 0.6} 0 L${w * 0.7} ${size + ph * 0.3} Z`} fill={`url(#${id}b)`} />
        <Ellipse cx={w / 2} cy={size + ph * 0.3} rx={w * 0.42} ry={ph * 0.36} fill={`url(#${id}p)`} />
        <Ellipse cx={w / 2} cy={size + ph * 0.3} rx={w * 0.3} ry={ph * 0.2} fill="none" stroke={C.glowA} strokeWidth={2} />
        <Ellipse cx={w / 2} cy={size + ph * 0.3} rx={w * 0.22} ry={ph * 0.13} fill="none" stroke="#E6FDFF" strokeWidth={1.2} opacity={0.9} />
      </Svg>
      <View style={{ position: 'absolute', top: size + ph * 0.3 - 10, width: w * 0.6, height: 20, alignItems: 'center', justifyContent: 'center', transform: [{ scaleY: 0.3 }] }}>
        <PulseRing size={w * 0.6} color={C.glowA} ms={2200} thick={3} />
      </View>
      <Pop from={0.4}>
        {/* same hover + breathing ground shadow as the characters (shadow lands on the pad) */}
        <HoverItem size={size} shadowGap={ph * 0.3}>
          <Image source={image} accessibilityLabel={name} testID={`item-image-${itemId}`} style={[{ width: size, height: size }, web ? { filter: `drop-shadow(0 10px 14px rgba(0,0,0,0.55)) drop-shadow(0 0 10px ${hexA(C.glowA, 0.35)})` } as any : null]} />
        </HoverItem>
      </Pop>
    </View>
  );
}

/** One neon price button of the 2x3 grid: big tap target (>= 48 px tall), the price auto-sized to fit one line. */
function PriceChoice({ value, index, h, state, onPress }: { value: number; index: number; h: number; state: 'idle' | 'picked' | 'dim'; onPress: () => void }) {
  const label = formatMoney(value);
  const { width: W } = useWindowDimensions();
  const bw = (Math.min(W, 480) - 36) * 0.484 - 16;
  const fs = Math.max(12, Math.min(h >= 60 ? 22 : 20, bw / (label.length * 0.66)));
  const on = state === 'picked';
  const col = on ? C.gold : C.glowA;
  return (
    <Pressable testID={`choice-${index}`} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: state !== 'idle', selected: on }}
      disabled={state !== 'idle'} onPress={onPress}
      style={({ pressed }) => [{ height: h, borderRadius: 16, borderWidth: on ? 2.5 : 2, borderColor: col, backgroundColor: on ? hexA(C.gold, 0.2) : 'rgba(10,14,42,0.94)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, opacity: state === 'dim' ? 0.45 : 1, transform: [{ scale: pressed || on ? 0.97 : 1 }] },
        boxGlow(col, on ? 16 : 8, on ? 1 : 0.6), web ? { cursor: state === 'idle' ? 'pointer' : 'default', transition: 'transform 140ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease, background-color 160ms ease, border-color 160ms ease', userSelect: 'none', touchAction: 'manipulation' } as any : null]}>
      <Text numberOfLines={1} style={[{ fontFamily: F.display, fontSize: fs, color: on ? C.gold : '#fff' }, textGlow(col, 6, 0.55)]}>{label}</Text>
    </Pressable>
  );
}
