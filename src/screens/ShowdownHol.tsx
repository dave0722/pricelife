/**
 * Higher or Lower 1v1 (David, Nov 21 2026 4:16 PM: "Make sure its an option for the 1v1. Each player goes until they
 * get it wrong"): mode picker for the Showdown hub, the mode tag, and the live play screen. Both players get the same
 * server-seeded chain of items; each plays at their own pace until their lives are gone; most right answers wins.
 * The server scores every answer (supabase/migrations/*_showdown_higher_lower.sql); this screen only shows it.
 * Real players only: the opponent's numbers are whatever the server reports for them.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image, ActivityIndicator, LayoutChangeEvent } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { BackButton } from '../ui/components';
import { Sky, NeonText, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { Pop } from '../ui/neon/motion';
import { pressWeb } from '../ui/press';
import { Icon } from '../ui/neon/icons';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { HolItemCard, HolVs, HolArrows, HolLives, HolStreak, HolMilestone, useHolReduced, CardVerdict } from '../ui/hol/HolKit';
import { HOL_LIVES, HOL_GUESS_MS, HolDir, livesLeft, isMilestone } from '../game/holRules';
import { TimerBar } from '../ui/neon/TimerBar';
import { holItem } from '../game/holPool';
import { CHAR_OUTFITS } from '../ui/neon/assets';
import { characterFor } from '../game/characters';
import { useSd, sd, refresh } from '../showdown/store';
import { serverNow } from '../showdown/api';
import type { MatchState, SdMode } from '../showdown/api';
import type { Phase } from '../showdown/logic';
import { pickerLabelSize } from '../showdown/logic';
import { go } from '../store/game';
import { t as tx } from '../i18n';

export { HOL_LIVES };

/** Two-way picker on the Showdown hub: Road to Riches or Higher or Lower. */
export function ModePicker({ mode, onChange }: { mode: SdMode; onChange: (m: SdMode) => void }) {
  const opt = (id: SdMode, label: string, icon: 'bolt' | 'updown') => {
    const on = mode === id; const col = id === 'hol' ? C.win : C.gold;
    const fs = pickerLabelSize(label);
    const tight = label.length > 15;
    return (
      <Pressable key={id} testID={`sd-mode-${id}`} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={label} onPress={() => { if (!on) { sfx('tap'); haptic('tap'); onChange(id); } }}
        style={({ pressed }) => [{ flex: 1, minWidth: 0, height: 40, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: on ? 2 : 1.2, borderColor: on ? col : 'rgba(255,255,255,0.18)', backgroundColor: on ? hexA(col, 0.16) : 'rgba(0,0,0,0.25)', transform: [{ scale: pressed ? 0.97 : 1 }] },
          on ? boxGlow(col, 10, 0.6) : null, pressWeb('background-color 180ms ease, border-color 180ms ease, box-shadow 200ms ease')]}>
        <Icon name={icon} size={tight ? 13 : 15} color={on ? '#fff' : C.textDim} stroke={2.4} />
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.65} style={[{ flexShrink: 1, minWidth: 0, fontFamily: F.hud, fontSize: fs, letterSpacing: tight ? 0.15 : 0.6, color: on ? '#fff' : C.textDim, marginLeft: tight ? 4 : 6 }, on ? textGlow(col, 5, 0.6) : null]}>{label}</Text>
      </Pressable>
    );
  };
  return <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 12 }} accessibilityRole="radiogroup" testID="sd-mode-picker">{opt('ride', tx('ROAD TO RICHES'), 'bolt')}{opt('hol', tx('HIGHER OR LOWER'), 'updown')}</View>;
}

export function HolModeTag({ big }: { big?: boolean }) {
  return (
    <View testID="sd-mode-tag-hol" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: big ? 10 : 6, paddingVertical: big ? 4 : 1, borderRadius: 999, borderWidth: 1.2, borderColor: hexA(C.win, 0.8), backgroundColor: hexA(C.win, 0.1) }}>
      <Icon name="updown" size={big ? 13 : 10} color={C.win} stroke={2.4} />
      <Text style={{ fontFamily: F.hud, fontSize: big ? 11 : 9, letterSpacing: 0.8, color: C.win, marginLeft: 4 }}>{tx('HIGHER OR LOWER')}</Text>
    </View>
  );
}

export function RideModeTag({ big }: { big?: boolean }) {
  return (
    <View testID="sd-mode-tag-ride" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: big ? 10 : 6, paddingVertical: big ? 4 : 1, borderRadius: 999, borderWidth: 1.2, borderColor: hexA(C.gold, 0.8), backgroundColor: hexA(C.gold, 0.1) }}>
      <Icon name="bolt" size={big ? 13 : 10} color={C.gold} stroke={2.4} />
      <Text style={{ fontFamily: F.hud, fontSize: big ? 11 : 9, letterSpacing: 0.8, color: C.gold, marginLeft: 4 }}>{tx('ROAD TO RICHES')}</Text>
    </View>
  );
}

function portraitFor(character: string | null | undefined) {
  const [id, o] = String(character || 'char1').split(':');
  const imgs = CHAR_OUTFITS[characterFor(id).id];
  return imgs[Math.max(0, Math.min(3, Number(o) || 0))];
}
function Side({ name, character, score, answered, correct, color, right, online, testID }: { name: string; character?: string | null; score: number; answered: number; correct: number; color: string; right?: boolean; online?: boolean; testID: string }) {
  const left = livesLeft(answered, correct);
  return (
    <View style={{ flex: 1, flexDirection: right ? 'row-reverse' : 'row', alignItems: 'center', gap: 8 }} testID={testID} accessible accessibilityLabel={`${name}: ${tx('{n} right', { n: score })}, ${tx('{n} of {total} lives left', { n: left, total: HOL_LIVES })}`}>
      <View style={[{ width: 38, height: 38, borderRadius: 11, borderWidth: 2, borderColor: color, overflow: 'hidden' }, boxGlow(color, 8, 0.6)]}>
        <Image source={portraitFor(character)} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        {online != null ? <View style={{ position: 'absolute', right: 2, bottom: 2, width: 9, height: 9, borderRadius: 5, backgroundColor: online ? C.win : '#777', borderWidth: 1.5, borderColor: '#0B1030' }} /> : null}
      </View>
      <View style={{ alignItems: right ? 'flex-end' : 'flex-start', flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 10.5, color: C.textDim, maxWidth: 90 }}>{name}</Text>
        <Text numberOfLines={1}><Text testID={testID + '-score'} style={[{ fontFamily: F.display, fontSize: 19, color }, textGlow(color, 5, 0.7)]}>{score}</Text><Text style={{ fontFamily: F.bodyHeavy, fontSize: 10, color: C.textDim }}> {tx('right')}</Text></Text>
        <HolLives left={left} total={HOL_LIVES} size={12} testID={testID + '-lives'} />
      </View>
    </View>
  );
}

export function HolDuelPlay({ m, ph, now }: { m: MatchState; ph: Phase; now: number }) {
  const rounds = useSd((s) => s.rounds);
  const rev = useSd((s) => s.holReveal);
  const picking = useSd((s) => s.picking);
  const online = useSd((s) => s.oppOnline);
  const ins = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const bottomPad = useBottomInset();
  const reduced = useHolReduced();
  const small = H < 700, tiny = H < 600;
  const img = Math.round(Math.max(68, Math.min(116, H * 0.13)));
  const [zoom, setZoom] = useState<{ dir: HolDir; n: number } | null>(null);
  const [picked, setPicked] = useState<HolDir | null>(null);
  const [verdict, setVerdict] = useState<CardVerdict>(null);
  const [streak, setStreak] = useState(0);
  const [milestone, setMilestone] = useState(0);
  const [moved, setMoved] = useState(false);
  const [gap, setGap] = useState(0);
  const topY = useRef(0);
  const lastRev = useRef(-1);
  // verdict after the count-up; streak + milestone from the server's answer
  useEffect(() => {
    if (!rev || rev.idx === lastRev.current) return;
    lastRev.current = rev.idx;
    const t = setTimeout(() => {
      setVerdict(rev.right ? 'right' : 'wrong');
      if (rev.right) { const s2 = streak + 1; setStreak(s2); sfx(isMilestone(s2) ? 'great' : 'good'); haptic('success'); if (isMilestone(s2)) { setMilestone(s2); setTimeout(() => setMilestone(0), 1500); } }
      else { setStreak(0); sfx('miss'); haptic('warning'); }
    }, reduced ? 0 : 720);
    return () => clearTimeout(t);
  }, [rev?.idx]);
  useEffect(() => { if (!rev && lastRev.current >= 0) { setVerdict(null); setPicked(null); setMoved(true); } }, [!rev]);
  // grace / safety cap: ask the server to finalise
  useEffect(() => { if (ph !== 'grace') return; const t = setInterval(() => refresh(), 1200); return () => clearInterval(t); }, [ph]);
  const me = m.me; const opp = m.opp;
  const out = livesLeft(me.answered, me.correct) === 0 || me.answered >= m.item_count - 1;
  const shown = rev ? rev.idx : me.answered;
  const ra = rounds?.[shown]; const rb = rounds?.[shown + 1];
  const a = ra ? holItem(ra.item_id) : undefined; const b = rb ? holItem(rb.item_id) : undefined;
  const playing = ph === 'playing';
  const pick = (dir: HolDir) => {
    if (!playing || rev || picking != null || out || !a || !b) return;
    sfx('whoosh'); haptic('tap'); setPicked(dir); setZoom((z) => ({ dir, n: (z?.n ?? 0) + 1 }));
    void sd.holPick(dir);
  };
  const revealing = !!rev;
  const onTop = (e: LayoutChangeEvent) => { topY.current = e.nativeEvent.layout.y; };
  const onBot = (e: LayoutChangeEvent) => { const d = Math.round(e.nativeEvent.layout.y - topY.current); if (d > 0 && Math.abs(d - gap) > 1) setGap(d); };
  const capLeft = m.ends_at ? Date.parse(m.ends_at) - now : 0;
  // 10 s per guess, on the server's clock (it applies the timeout itself); older servers without a deadline: local 10 s
  const guessMs = m.guess_ms ?? HOL_GUESS_MS;
  const localAsk = useRef<{ idx: number; at: number }>({ idx: -1, at: 0 });
  if (!rev && localAsk.current.idx !== shown) localAsk.current = { idx: shown, at: serverNow() };
  const askAt = m.deadline ? Date.parse(m.deadline) - guessMs : localAsk.current.at;
  const onExpire = () => { if (!rev && picking == null && !out) void sd.holTimeout(me.answered); };
  return (
    <View style={{ flex: 1 }} testID="screen-sd-play">
      <Sky />
      <View style={{ paddingTop: ins.top + 6, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {ph === 'grace' || ph === 'over' || out ? <BackButton testID="sd-play-back" onPress={() => go('showdown', { reset: true })} /> : <View style={{ width: 8 }} />}
          <Side name="YOU" character={me.character} score={me.score} answered={me.answered} correct={me.correct} color={C.glowA} testID="sd-me" />
          <View style={{ alignItems: 'center', paddingHorizontal: 6 }}>
            <NeonText size={18} color={C.glowB}>{tx('VS')}</NeonText>
            {playing && capLeft < 60_000 ? <Text testID="sd-cap" style={{ fontFamily: F.hud, fontSize: 10, color: C.lose }}>{Math.max(0, Math.ceil(capLeft / 1000))}s</Text> : null}
          </View>
          <Side name={opp?.name ?? '…'} character={opp?.character} score={opp?.score ?? 0} answered={opp?.answered ?? 0} correct={opp?.correct ?? 0} color={C.glowB} right online={online} testID="sd-opp" />
        </View>
      </View>
      <View style={{ flex: 1, paddingHorizontal: 18, paddingBottom: bottomPad + BOTTOM_MARGIN }}>
        {ph === 'countdown' && m.start_at ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} testID="sd-countdown">
            <Text style={{ fontFamily: F.hud, fontSize: 13, letterSpacing: 2, color: C.textDim }}>{tx('GET READY')}</Text>
            <Pop key={Math.ceil((Date.parse(m.start_at) - now) / 1000)} from={1.6} ms={400}><NeonText size={96} color={C.gold}>{Math.max(1, Math.ceil((Date.parse(m.start_at) - now) / 1000))}</NeonText></Pop>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.text, textAlign: 'center' }}>{tx('Higher or Lower. Same items for both of you.')}{'\n'}{tx('{n} lives each. Most right answers wins!', { n: HOL_LIVES })}</Text>
          </View>
        ) : (ph === 'grace' || ph === 'over') && !rev ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} testID="sd-timeup"><NeonText size={30} color={C.glowA}>{tx('Tallying…')}</NeonText><ActivityIndicator color={C.glowA} style={{ marginTop: 10 }} /></View>
        ) : out && !rev ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} testID="sd-hol-out">
            <Pop from={0.7}><NeonText size={30} color={C.glowB} upper>{tx('Out of lives')}</NeonText></Pop>
            <Text testID="sd-hol-out-score" style={{ fontFamily: F.display, fontSize: 44, color: '#fff', marginTop: 6 }}>{tx('{n} right', { n: me.score })}</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, marginTop: 8, textAlign: 'center' }}>{tx('Waiting for {name}', { name: opp?.name ?? tx('your opponent') })}: {tx('{n} right', { n: opp?.score ?? 0 })}, {tx('{n} of {total} lives left', { n: livesLeft(opp?.answered ?? 0, opp?.correct ?? 0), total: HOL_LIVES })}…</Text>
            <ActivityIndicator color={C.glowB} style={{ marginTop: 12 }} />
          </View>
        ) : a && b && ra && (playing || rev) ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: small ? 4 : 10, gap: 10 }}>
              <View style={{ flex: 1 }}><TimerBar testID="sd-hol-timer" startedAt={askAt} paused={!!rev || picking != null || !playing} totalMs={guessMs} now={serverNow} onExpire={onExpire} /></View>
              <HolStreak streak={streak} testID="sd-hol-streak" />
            </View>
            <View style={{ flex: 1, justifyContent: 'center' }}>
              <View onLayout={onTop}><HolItemCard key={a.id + '-top'} item={a} price={ra.price ?? null} verdict={null} img={img} compact={small} testID="sd-hol-known" enter={moved ? 'shift' : 'rise'} shiftDist={gap > 0 ? gap : 150} /></View>
              <HolVs text={rev?.timed_out ? tx("TIME'S UP!") : revealing ? (verdict === 'right' ? tx('CORRECT!') : verdict === 'wrong' ? tx('NOT QUITE') : tx('AND IT COSTS…')) : tx('DOES THIS COST MORE OR LESS?')} />
              <View onLayout={onBot}><HolItemCard key={b.id + '-bot'} item={b} price={rev ? rev.price : null} reveal={rev && !reduced ? 700 : undefined} verdict={verdict} img={img} compact={small} testID="sd-hol-mystery" enter="rise" /></View>
            </View>
            <View style={{ marginTop: small ? 10 : 16 }}>
              <HolArrows onPick={pick} disabled={!!rev || picking != null} zoom={zoom} picked={picked} h={tiny ? 54 : small ? 58 : 66} />
            </View>
          </>
        ) : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={C.glowA} /></View>}
      </View>
      {milestone ? <HolMilestone streak={milestone} /> : null}
    </View>
  );
}
