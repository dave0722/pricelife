/**
 * Road to Riches 1v1 (Showdown mode 'ride'). Both players get the same 10 items in the same order and type a
 * dollar guess (same keypad as solo Road to Riches). 15 s per question, 3 lives (a miss of more than 50% or a
 * timeout costs a life). Highest closeness points wins, then more exact answers. No 3D road, garage upgrades,
 * or Road Cash — those would make the match unfair. Server-scored (pending migration).
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, Image, ActivityIndicator } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { BackButton } from '../ui/components';
import { Sky, NeonText, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { Pop, web } from '../ui/neon/motion';
import { HoverItem } from '../ui/neon/HoverItem';
import { pressWeb } from '../ui/press';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { HolLives } from '../ui/hol/HolKit';
import { TimerBar } from '../ui/neon/TimerBar';
import { CHAR_OUTFITS } from '../ui/neon/assets';
import { characterFor } from '../game/characters';
import { SD_IMG } from '../showdown/catalog';
import { sdItemFor } from '../showdown/catalogV3';
import { ITEM_IMG } from '../ui/itemImages';
import { PRICE_PROMPT, AVG_LABEL } from '../game/prompt';
import { formatMoney } from '../game/format';
import { rarityFor } from '../road/road';
import { ROAD_LIVES, ROAD_QUESTION_MS, ROAD_QUESTION_SECONDS } from '../showdown/rideRules';
import { useSd, sd, getSd } from '../showdown/store';
import { serverNow } from '../showdown/api';
import type { MatchState } from '../showdown/api';
import type { Phase } from '../showdown/logic';
import { go } from '../store/game';
import { t as tx } from '../i18n';

function portraitFor(character: string | null | undefined) {
  const [id, o] = String(character || 'char1').split(':');
  const imgs = CHAR_OUTFITS[characterFor(id).id];
  return imgs[Math.max(0, Math.min(3, Number(o) || 0))];
}

function Side({ name, character, score, answered, total, lives, color, right, online, testID }: {
  name: string; character?: string | null; score: number; answered: number; total: number; lives: number;
  color: string; right?: boolean; online?: boolean; testID: string;
}) {
  return (
    <View style={{ flex: 1, flexDirection: right ? 'row-reverse' : 'row', alignItems: 'center', gap: 6 }} testID={testID}
      accessible accessibilityLabel={`${name}: ${score} points, ${answered} of ${total} answered, ${tx('{n} of {total} lives left', { n: lives, total: ROAD_LIVES })}`}>
      <View style={[{ width: 34, height: 34, borderRadius: 10, borderWidth: 2, borderColor: color, overflow: 'hidden' }, boxGlow(color, 8, 0.6)]}>
        <Image source={portraitFor(character)} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
        {online != null ? <View style={{ position: 'absolute', right: 2, bottom: 2, width: 8, height: 8, borderRadius: 4, backgroundColor: online ? C.win : '#777', borderWidth: 1.5, borderColor: '#0B1030' }} /> : null}
      </View>
      <View style={{ alignItems: right ? 'flex-end' : 'flex-start', flexShrink: 1 }}>
        <Text numberOfLines={1} style={{ fontFamily: F.hud, fontSize: 10.5, color: C.textDim, maxWidth: 76 }}>{name}</Text>
        <Text numberOfLines={1}><Text testID={testID + '-score'} style={[{ fontFamily: F.display, fontSize: score >= 1000 ? 15 : 18, color }, textGlow(color, 5, 0.7)]}>{score}</Text><Text style={{ fontFamily: F.bodyHeavy, fontSize: 10, color: C.textDim }}> {tx('pts')}</Text></Text>
        <HolLives left={lives} total={ROAD_LIVES} size={11} testID={testID + '-lives'} />
      </View>
    </View>
  );
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'] as const;

export function RideDuelPlay({ m, ph, now }: { m: MatchState; ph: Phase; now: number }) {
  const rounds = useSd((s) => s.rounds);
  const reveal = useSd((s) => s.rideReveal);
  const picking = useSd((s) => s.picking);
  const online = useSd((s) => s.oppOnline);
  const ins = useSafeAreaInsets();
  const { height: H, width: W } = useWindowDimensions();
  const tiny = H < 600, small = H < 700;
  const bottomPad = useBottomInset();
  const [typed, setTyped] = useState('');
  const idx = m.me.answered;
  const showIdx = reveal ? reveal.idx : idx;
  const round = rounds?.[showIdx];
  const item = round ? sdItemFor(round.item_id) : null;
  const myLives = m.me.lives_left ?? (reveal ? reveal.lives_left : ROAD_LIVES);
  const oppLives = m.opp?.lives_left ?? ROAD_LIVES;
  const out = myLives <= 0 || idx >= m.item_count;
  const playing = ph === 'playing' && !out && !reveal && picking == null;
  const guessMs = m.guess_ms ?? ROAD_QUESTION_MS;
  const deadline = m.deadline ? Date.parse(m.deadline) : null;
  const leftMs = deadline != null && playing ? Math.max(0, deadline - now) : guessMs;
  const img = Math.round(Math.max(56, Math.min(W * 0.36, tiny ? 72 : small ? 96 : 128)));

  useEffect(() => { setTyped(''); }, [idx]);

  const press = (k: string) => {
    if (!playing) return;
    haptic('tap');
    setTyped((t) => {
      if (k === '⌫') return t.slice(0, -1);
      if (k === '000') return t ? (t + '000').slice(0, 13) : t;
      if (t === '0') return k;
      return (t + k).slice(0, 13);
    });
  };
  const typedValue = Number(typed) || 0;
  const submit = () => {
    if (!playing || typedValue <= 0 || !round) return;
    sfx('tap'); haptic('tap');
    sd.ridePick(typedValue).then(() => {
      const r = getSd().rideReveal;
      if (r) sfx(r.exact ? 'perfect' : r.points > 0 ? 'good' : 'miss');
    });
  };
  const timedOut = useRef(false);
  useEffect(() => { timedOut.current = false; }, [idx, m.deadline]);
  useEffect(() => {
    if (!playing || deadline == null || now < deadline || timedOut.current) return;
    timedOut.current = true;
    sd.rideTimeout(idx);
  }, [playing, deadline, now, idx]);

  useEffect(() => {
    if (typeof window === 'undefined' || !playing) return;
    const onKey = (e: KeyboardEvent) => {
      if (/^[0-9]$/.test(e.key)) press(e.key);
      else if (e.key === 'Backspace') press('⌫');
      else if (e.key === 'Enter') submit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const hintLo = round?.hint_lo, hintHi = round?.hint_hi;
  const hasHint = hintLo != null && hintHi != null && hintLo > 0 && hintHi > 0;
  const tier = reveal ? rarityFor(reveal.timed_out ? null : reveal.pct_off) : null;
  const opp = m.opp;

  return (
    <View style={{ flex: 1 }} testID="screen-sd-play">
      <Sky />
      <View style={{ paddingTop: ins.top + 6, paddingHorizontal: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          {ph === 'grace' || ph === 'over' ? <BackButton testID="sd-play-back" onPress={() => go('showdown', { reset: true })} /> : <View style={{ width: 8 }} />}
          <Side name="YOU" character={m.me.character} score={m.me.score} answered={m.me.answered} total={m.item_count} lives={myLives} color={C.glowA} testID="sd-me" />
          <View style={{ width: 8 }} />
          <Side name={opp?.name ?? '…'} character={opp?.character} score={opp?.score ?? 0} answered={opp?.answered ?? 0} total={m.item_count} lives={oppLives} color={C.glowB} online={online} right testID="sd-opp" />
        </View>
        {ph === 'playing' && !out ? (
          <View style={{ marginTop: 8 }} testID="sd-ride-timer">
            <TimerBar startedAt={null} now={serverNow} onExpire={() => {}} totalMs={guessMs} leftMs={leftMs} testID="sd-ride-timer-bar" />
          </View>
        ) : null}
      </View>
      <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: bottomPad + BOTTOM_MARGIN }}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {item && (playing || reveal) ? (
            <>
              <Text testID="sd-qnum" style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1.5, color: C.textDim }}>{tx('ITEM {i}/{n}', { i: showIdx + 1, n: m.item_count })}</Text>
              <View style={{ height: img, justifyContent: 'center' }}>
                <Pop key={showIdx} from={0.5} ms={380}><HoverItem size={img * 0.86} shadowGap={2}><Image source={SD_IMG[item.img] ?? ITEM_IMG[item.img] ?? SD_IMG.package} testID={`sd-item-${item.id}`} accessibilityLabel={item.name} style={[{ width: img * 0.86, height: img * 0.86 }, web ? { filter: `drop-shadow(0 8px 12px rgba(0,0,0,0.55)) drop-shadow(0 0 10px ${hexA(C.glowA, 0.35)})` } as any : null]} /></HoverItem></Pop>
              </View>
              <Text testID="sd-name" numberOfLines={2} style={[{ fontFamily: F.display, fontSize: tiny ? 16 : 19, color: C.glowA, textAlign: 'center', marginTop: 4 }, textGlow(C.glowA, 6, 0.5)]}>{item.name}</Text>
              <Text testID="sd-prompt" style={{ fontFamily: F.bodyHeavy, fontSize: tiny ? 12 : 14, color: '#fff', textAlign: 'center', marginTop: 2 }}>{PRICE_PROMPT}</Text>
              <View style={{ minHeight: tiny ? 36 : 42, justifyContent: 'center', alignItems: 'center', marginTop: 2 }}>
                {reveal ? (
                  <>
                    <Text testID="sd-reveal" style={[{ fontFamily: F.display, fontSize: tiny ? 16 : 18, color: reveal.exact ? C.win : reveal.points > 0 ? C.gold : C.lose }, textGlow(reveal.exact ? C.win : C.lose, 6, 0.6)]}>
                      {reveal.timed_out ? tx("Time's Up!") + ' ' : reveal.exact ? tx('Correct!') + ' ' : (tier ? tier.label + ' ' : '')}{reveal.points > 0 ? '+' : ''}{reveal.points}
                    </Text>
                    <Text testID="sd-reveal-price" numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#fff' }}>{AVG_LABEL}: {formatMoney(reveal.price)}</Text>
                  </>
                ) : (
                  <Text testID="sd-ride-typed" style={[{ fontFamily: F.display, fontSize: tiny ? 26 : 30, color: '#fff' }, textGlow(C.glowA, 6, 0.5)]}>${typed ? Number(typed).toLocaleString('en-US') : ''}</Text>
                )}
              </View>
              {hasHint && !reveal ? <Text testID="sd-ride-hint" style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1, color: '#CFC4F2', marginTop: 2 }}>{tx('RANGE')} {formatMoney(hintLo!)}–{formatMoney(hintHi!)}</Text> : null}
            </>
          ) : ph === 'countdown' ? (
            <View style={{ alignItems: 'center' }} testID="sd-countdown">
              <Text style={{ fontFamily: F.hud, fontSize: 13, letterSpacing: 2, color: C.textDim }}>{tx('GET READY')}</Text>
              <Pop key={Math.ceil((Date.parse(m.start_at!) - now) / 1000)} from={1.6} ms={400}><NeonText size={96} color={C.gold}>{Math.max(1, Math.ceil((Date.parse(m.start_at!) - now) / 1000))}</NeonText></Pop>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: C.text, textAlign: 'center' }}>{tx('{n} items, {s} seconds each, {lives} lives. Same items for both of you.', { n: m.item_count, s: ROAD_QUESTION_SECONDS, lives: ROAD_LIVES })}{'\n'}{tx('Highest points wins!')}</Text>
            </View>
          ) : ph === 'grace' || ph === 'over' ? (
            <View style={{ alignItems: 'center' }} testID="sd-timeup"><NeonText size={40} color={C.lose}>{tx("Time's Up!")}</NeonText><Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, marginTop: 6 }}>{tx('Tallying the results…')}</Text><ActivityIndicator color={C.glowA} style={{ marginTop: 10 }} /></View>
          ) : out && !reveal ? (
            <View style={{ alignItems: 'center' }} testID="sd-all-done">
              <NeonText size={26} color={myLives <= 0 ? C.lose : C.win}>{myLives <= 0 ? tx('Out of lives') : tx('All {n} done!', { n: m.item_count })}</NeonText>
              <Text testID="sd-done-score" style={{ fontFamily: F.display, fontSize: 22, color: '#fff', marginTop: 6 }}>{tx('{n} pts', { n: m.me.score })}</Text>
              <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, marginTop: 6, textAlign: 'center' }}>{tx('Waiting for {name}', { name: opp?.name ?? tx('your opponent') })} ({opp?.answered ?? 0}/{m.item_count})…</Text>
            </View>
          ) : <ActivityIndicator color={C.glowA} />}
        </View>
        {item && (playing || reveal) ? (
          <View style={{ alignSelf: 'stretch' }} testID="sd-ride-keys">
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 6 }}>
              {KEYS.map((k) => (
                <Pressable key={k} testID={`sd-ride-key-${k === '⌫' ? 'del' : k}`} accessibilityRole="button" accessibilityLabel={k === '⌫' ? tx('Delete') : k} disabled={!playing}
                  onPress={() => press(k)}
                  style={({ pressed }) => [{ width: '31.5%', height: tiny ? 36 : 42, borderRadius: 12, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.45), backgroundColor: 'rgba(10,14,42,0.94)', alignItems: 'center', justifyContent: 'center', opacity: playing ? 1 : 0.45, transform: [{ scale: pressed ? 0.97 : 1 }] },
                    boxGlow(C.glowA, 6, 0.35), pressWeb('transform 140ms ease')]}>
                  <Text style={{ fontFamily: F.display, fontSize: tiny ? 16 : 18, color: '#fff' }}>{k}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable testID="sd-ride-submit" accessibilityRole="button" accessibilityLabel={tx('SUBMIT')} disabled={!playing || typedValue <= 0} onPress={submit}
              style={({ pressed }) => [{ marginTop: 8, height: tiny ? 42 : 48, borderRadius: 14, borderWidth: 2, borderColor: C.gold, backgroundColor: hexA(C.gold, typedValue > 0 && playing ? 0.22 : 0.08), alignItems: 'center', justifyContent: 'center', opacity: typedValue > 0 && playing ? 1 : 0.5, transform: [{ scale: pressed ? 0.98 : 1 }] },
                boxGlow(C.gold, 10, 0.55), pressWeb('transform 140ms ease')]}>
              <Text style={[{ fontFamily: F.hud, fontSize: 16, letterSpacing: 2, color: C.gold }, textGlow(C.gold, 6, 0.6)]}>{tx('SUBMIT')}</Text>
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}
