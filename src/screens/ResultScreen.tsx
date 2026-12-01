/**
 * Result (NEON-SPEC screen 3): slot-machine price reveal, then a neon result card
 * with "SO CLOSE!" / grade slam-in, guess line, points, and a chest that opens on a win.
 * Layout B is the default (David, t413u).
 */
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useStore, actions, go } from '../store/game';
import { ITEM_BY_ID } from '../game/items';
import { gradeFor, gradeTone } from '../game/scoring';
import { runPoints } from '../game/state';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { Sky, TopBar, NeonButton, hexA, StatusPill } from '../ui/neon/kit';
import { useReduced } from '../ui/neon/motion';
import { soClose } from '../ui/neon/PriceReels';
import { SLOT_FAILSAFE_MS } from '../ui/neon/slotReveal';
import { IS_E2E } from '../store/clock';
import { LayoutResultCard, type ResultBits } from './ResultLayouts';
import { t } from '../i18n';

export function ResultScreen() {
  const g = useStore((s) => s.game);
  const run = g.run;
  const last = run?.guesses[run.guesses.length - 1];
  const item = last ? ITEM_BY_ID[last.itemId] : null;
  const timedOut = !!last?.timedOut;
  const grade = last ? gradeFor(last.raw ?? last.points, timedOut, last.pick != null) : 'Way Off';
  const { width: W, height: H } = useWindowDimensions();
  const reduced = useReduced();
  const forceSlot = IS_E2E && typeof globalThis !== 'undefined' && !!(globalThis as any).__pricelifeSlotForce;
  const skipSlot = reduced || (IS_E2E && !forceSlot);
  const [revealed, setRevealed] = useState(skipSlot);
  const pctOffEarly = last?.pick == null ? null : (last.pctOff ?? (Math.abs((last.pick ?? 0) - (item?.price ?? 0)) / Math.max(1, item?.price ?? 1)) * 100);
  const nearMiss = soClose(pctOffEarly, !!last?.timedOut);
  useEffect(() => {
    setRevealed(skipSlot);
    if (skipSlot) return;
    // Fail-safe: Next (and the rest of the card) must be tappable even if the reel onDone never fires.
    const id = setTimeout(() => setRevealed(true), SLOT_FAILSAFE_MS);
    return () => clearTimeout(id);
  }, [last?.itemId, skipSlot]);
  useEffect(() => {
    if (!last || !revealed) return;
    if (nearMiss) { sfx('great'); haptic('success'); setTimeout(() => sfx('coin'), 180); }
    else if (last.correct && last.combo >= 3) { sfx('perfect'); haptic('success'); }
    else if (last.correct) { sfx('great'); haptic('success'); }
    else { sfx('miss'); haptic('warning'); }
    if (!nearMiss && last.correct) setTimeout(() => sfx('coin'), 350);
  }, [last?.itemId, revealed, nearMiss]);
  if (!run || !last || !item) return <View style={{ flex: 1 }}><Sky /><NeonButton title={t('Back to Map')} onPress={() => go('map', { reset: true })} style={{ margin: 40 }} /></View>;
  const tone = gradeTone(last.raw ?? last.points);
  const col = tone === 'good' ? C.win : tone === 'meh' ? C.gold : C.lose;
  const isLast = run.index + 1 >= run.itemIds.length;
  const pctOff = last.pick == null ? null : (last.pctOff ?? (Math.abs(last.pick - item.price) / item.price) * 100);
  const off = pctOff == null ? 0 : Math.round(pctOff);
  const raw = last.raw ?? last.points;
  const sign = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
  const ptsCol = raw > 0 ? C.win : raw < 0 ? C.lose : '#fff';
  const opts = last.options?.length ? last.options : [];
  const compact = H < 760 || W <= 360;
  const slamFs = Math.min(compact ? 32 : 40, (W - 36 - 52) / (Math.max((nearMiss ? t('SO CLOSE!') : t(grade)).length, 8) * 0.8));
  const titleH = compact ? 48 : 56;
  const ptsFs = compact ? 36 : 44;
  const pickCol = ptsCol === '#fff' ? C.gold : ptsCol;
  const accLabel = pctOff == null ? 'No guess' : t('{range}% off', { range: off === 0 && pctOff > 0 ? '<1' : off });
  const topBar = (
    <View style={{ zIndex: 3 }}>
      <TopBar left={<View style={{ borderRadius: 999, borderWidth: 1, borderColor: hexA(C.glowA, 0.6), paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' }}><Text testID="run-points" style={{ fontFamily: F.hud, fontSize: 11, color: C.glowA }}>{t('{n} pts', { n: runPoints(run) })}</Text></View>} right={<StatusPill />} />
    </View>
  );
  const bits: ResultBits = {
    compact, revealed, nearMiss, grade, col, slamFs, titleH,
    itemPrice: item.price, itemId: item.id, pick: last.pick ?? null,
    pickIndex: last.pickIndex ?? (last.pick == null ? -1 : opts.indexOf(last.pick)),
    pickCol, accLabel, pctOff, raw, points: last.points, combo: last.combo,
    ptsFs, ptsCol, sign, opts, isLast, setRevealed, topBar,
  };
  return <LayoutResultCard bits={bits} />;
}
