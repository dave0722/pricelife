/**
 * DAILY PRICE LADDER (David, Nov 22 2026 2:15 AM, t265u). Replaces the Daily Run from LADDER_START.
 * Today's 6 items wait in the tray with hidden prices; drag each one onto a step (cheapest at the bottom, priciest at
 * the top). Submit works as soon as 1 item is placed (David t275u: "check as you're doing it"): only the placed items
 * are checked; each one on its exact step locks and shows its price (150 / 100 / 50 points for submit 1 / 2 / 3+, +100
 * for all 6 on the first submit), wrong ones fly back to the tray and the submit costs a heart (one per submit).
 * 2:00 for the whole ladder (the clock stops ~1 s for each reveal), 3 hearts. Every submit is booked in the save
 * (state.submitLadder) and replayed by the server (lb_ladder_submit), so reloading never gives free time or tries.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Image } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import Svg, { Circle } from 'react-native-svg';
import { actions, useStore } from '../store/game';
import { IS_E2E, now } from '../store/clock';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { BackButton } from '../ui/components';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { Sky, TopBar, NeonButton, NeonText, textGlow, boxGlow, hexA } from '../ui/neon/kit';
import { Icon } from '../ui/neon/icons';
import { kf, SPRING, web } from '../ui/neon/motion';
import { CountUp } from '../ui/fx';
import { ITEM_IMG } from '../ui/itemImages';
import { HolLives, useHolReduced } from '../ui/hol/HolKit';
import { fitItemNameFont } from '../ui/itemNameFit';
import { holItem } from '../game/holPool';
import { formatShort } from '../game/format';
import { isLadderRun, ladderScore, ladderTimeLeftMs } from '../game/state';
import { ladderNumber, trayOrder as trayOrderFor, LADDER_RUNGS, LADDER_LIVES, LADDER_MS, REVEAL_PAUSE_MS, isWild } from '../game/ladderRules';
import { t as tx } from '../i18n';

type Rect = { x: number; y: number; w: number; h: number };
const rectOf = (el: any): Rect | null => { const r = el?.getBoundingClientRect?.(); return r ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
const inside = (r: Rect | null, x: number, y: number, pad = 10) => !!r && x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;

export function LadderDragScreen() {
  const run = useStore((s) => s.game.run);
  if (!isLadderRun(run)) return <View style={{ flex: 1 }} testID="screen-ladder"><Sky /></View>;
  return <LadderPlay key={run.date + ':' + run.startedAt} />;
}

function LadderPlay() {
  const { width: W, height: H } = useWindowDimensions();
  const reduced = useHolReduced();
  const run0 = useStore((s) => s.game.run);
  const run = isLadderRun(run0) ? run0 : null;
  const answer = run?.itemIds ?? [];
  const date = run?.date ?? '';
  const tray = useMemo(() => trayOrderFor({ date, ids: answer }), [date, answer.join('|')]);
  const score = run ? ladderScore(run) : null;
  const locked = (score?.lockedOn ?? []).map((k) => k != null);
  // a resumed ladder starts with its locked steps in place and the rest back in the tray
  const [slots, setSlots] = useState<(string | null)[]>(() => answer.map((id, i) => (locked[i] ? id : null)));
  const [flying, setFlying] = useState<Record<string, { dx: number; dy: number; n: number }>>({});
  const [justLocked, setJustLocked] = useState<number[]>([]);
  /** how the last submit went (for the hint): steps it locked, and whether it cost a heart */
  const [lastCheck, setLastCheck] = useState<{ locked: number; wrong: number } | null>(null);
  /** steps shown red during the reveal (wrong items stay on them for the clock pause, then fly home) */
  const [wrongShown, setWrongShown] = useState<number[]>([]);
  const [revealing, setRevealing] = useState(false);
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: number | null } | null>(null);
  const [, tick] = useState(0);
  useEffect(() => { const id = setInterval(() => tick((x) => x + 1), 200); return () => clearInterval(id); }, []);
  const finished = !!run?.finished;
  const clockHeld = run?.ladder.pausedLeftMs != null;
  const left = run && !finished ? ladderTimeLeftMs(run, now()) : run ? Math.max(0, ladderTimeLeftMs(run, (run.ladder.at[run.ladder.at.length - 1] ?? 0) + run.startedAt)) : 0;
  // the reveal pause: the clock shows the time at the submit until the pause is over
  const lastAt = run?.ladder.at[run.ladder.at.length - 1];
  const inPause = !clockHeld && run != null && lastAt != null && now() < run.startedAt + lastAt + REVEAL_PAUSE_MS;
  const shownLeft = inPause && run ? ladderTimeLeftMs(run, run.startedAt + lastAt! + REVEAL_PAUSE_MS) : left;
  const stepEls = useRef<any[]>([]);
  const placedCount = slots.filter(Boolean).length;
  /** items placed on steps that are not locked yet: what the next Submit checks */
  const toCheck = slots.filter((id, i) => id && !locked[i]).length;
  const timedOut = !!run?.ladder.timedOut;

  // buzzer: the clock ran out before the ladder was done
  useEffect(() => { if (run && !finished && !clockHeld && left <= 0 && !revealing) { if (actions.ladderTimeout()) { sfx('miss'); haptic('warning'); } } }, [left <= 0, finished, revealing, clockHeld]);
  // finished: let the last reveal play, then the results
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(() => actions.ladderResults(), reduced ? 700 : timedOut ? 1500 : 1700);
    return () => clearTimeout(t);
  }, [finished]);

  const drop = (id: string, x: number, y: number) => {
    const target = stepEls.current.findIndex((el, i) => !locked[i] && inside(rectOf(el), x, y));
    setSlots((s) => {
      const n = [...s]; const from = n.indexOf(id);
      if (from >= 0) n[from] = null;
      if (target >= 0) { if (n[target] && from >= 0) n[from] = n[target]; n[target] = id; }
      return n;
    });
    if (target >= 0) { sfx('tap'); haptic('tap'); }
  };
  const submit = () => {
    if (!run || toCheck < 1 || revealing || finished) return;
    const order = [...slots];
    const after = actions.ladderSubmit(order);
    if (!after) return;
    const right = after.lockedOn.map((k) => k != null);
    // only placed items were checked: empty steps are neither right nor wrong
    const wrong = right.map((r, i) => (r || order[i] == null ? -1 : i)).filter((i) => i >= 0);
    const fresh = right.map((r, i) => (r && !locked[i] ? i : -1)).filter((i) => i >= 0);
    setJustLocked(fresh);
    setLastCheck({ locked: fresh.length, wrong: wrong.length });
    setWrongShown(wrong);
    setRevealing(true);
    if (wrong.length) { sfx('miss'); haptic('warning'); } else { sfx('great'); haptic('success'); }
    // after the pause the wrong items fly back to the tray (the clock pauses for the same second)
    setTimeout(() => {
      const fl: typeof flying = {};
      for (const i of wrong) { const r = rectOf(stepEls.current[i]); fl[order[i]!] = { dx: r ? r.x : 0, dy: r ? r.y : 0, n: Date.now() }; }
      setSlots(order.map((id, i) => (right[i] ? id : null)));
      setWrongShown([]);
      setFlying(after.over ? {} : fl);
      setRevealing(false);
    }, reduced ? Math.min(REVEAL_PAUSE_MS, 600) : REVEAL_PAUSE_MS);
  };
  if (IS_E2E) (globalThis as any).__pricelifeLadder = () => ({ ids: answer, slots, locked, tray: tray.filter((id) => !slots.includes(id)), left, revealing, lives: score?.lives ?? LADDER_LIVES });

  // proportions: 6 steps across the content width, square-ish steps, a rise that fills the space above the tray
  const padX = 16; const gap = 6;
  const stepW = Math.floor((Math.min(W, 520) - padX * 2 - gap * (LADDER_RUNGS - 1)) / LADDER_RUNGS);
  /*
   * FIT THE SCREEN (David, Nov 22 10:35 AM: "Not working in private, no submit bar"). Phones show 550..750 px once the
   * browser's URL bar and toolbars take their share, and the app never scrolls, so the old sizing (from the width, for an
   * ~844 px window) pushed the Submit bar under the bottom edge. Now: the Submit bar is pinned to the bottom (above the
   * safe area / home indicator), and the staircase takes whatever height is left (measured), shrinking its pictures and
   * rise to fit. Header, timer and tray compact on short screens.
   */
  const bottomInset = useBottomInset();
  const [rootH, setRootH] = useState(0);
  const [stepsH, setStepsH] = useState(0);
  const Hs = rootH || H;
  const short = Hs < 700, tiny = Hs < 600;
  const btnH = short ? 48 : 58;
  const barH = btnH + 8 + Math.max(BOTTOM_MARGIN + 2, bottomInset + 6);
  const maxImg = Math.round(stepW * 0.86);
  const LABEL = 14; // the CHEAPEST / PRICIEST line under the steps
  const minRise = tiny ? 8 : 12;
  const img = Math.max(22, Math.min(maxImg, Math.floor((stepsH - LABEL - 4 - minRise * (LADDER_RUNGS - 1)) / 1.58)));
  const boxH = Math.max(20, Math.round(img * 0.58));
  const rise = Math.round(Math.max(minRise, Math.min(img * 1.1, (stepsH - LABEL - 4 - boxH - img) / (LADDER_RUNGS - 1))));
  const areaH = stepsH;
  const gi = Math.max(img, 44); // the picture under the finger while dragging
  const trayCardW = Math.floor((Math.min(W, 520) - padX * 2 - 8 * 2) / 3);
  const trayCardH = Math.max(50, Math.round(trayCardW * (tiny ? 0.5 : short ? 0.6 : 0.82)));
  const trayImg = Math.max(18, Math.min(trayCardH * 0.56, trayCardH - 34));
  const nameBase = short ? 10.5 : 12;
  /** inner text width of a tray card (card minus padding and border) */
  const nameWidth = Math.max(40, trayCardW - 6 - 12);
  const secs = Math.ceil(shownLeft / 1000);
  const lives = score?.lives ?? LADDER_LIVES;
  const canDrag = !revealing && !finished;

  // pointer drag (mouse, touch, pen): pointerdown on an item, window move/up; reads the latest state through a ref
  const live = useRef({ slots, locked, drop, canDrag }); live.current = { slots, locked, drop, canDrag };
  const dragId = useRef<string | null>(null);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const over = (x: number, y: number) => { const L = live.current; const i = stepEls.current.findIndex((el, k) => !L.locked[k] && inside(rectOf(el), x, y)); return i >= 0 ? i : null; };
    const move = (e: PointerEvent) => { if (!dragId.current) return; e.preventDefault(); setDrag({ id: dragId.current, x: e.clientX, y: e.clientY, over: over(e.clientX, e.clientY) }); };
    const up = (e: PointerEvent) => { const id = dragId.current; if (!id) return; dragId.current = null; setDrag(null); live.current.drop(id, e.clientX, e.clientY); };
    window.addEventListener('pointermove', move, { passive: false }); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
  }, []);
  const pan = (id: string) => ({
    ref: (el: any) => { if (el && !el.__ladderDown) { el.__ladderDown = true; el.addEventListener('pointerdown', (e: PointerEvent) => {
      const L = live.current; if (!L.canDrag) return; const i = L.slots.indexOf(el.__ladderId); if (i >= 0 && L.locked[i]) return;
      e.preventDefault(); dragId.current = el.__ladderId; sfx('tap'); setDrag({ id: el.__ladderId, x: e.clientX, y: e.clientY, over: null }); }); } if (el) el.__ladderId = id; },
  });

  const hint = finished ? (timedOut ? tx("TIME'S UP!") : lives <= 0 ? tx('OUT OF HEARTS') : score?.bonus ? tx('PERFECT LADDER! +100 BONUS') : tx('LADDER COMPLETE!'))
    : wrongShown.length ? tx('{n} WRONG · −1 HEART · BACK TO THE TRAY', { n: wrongShown.length }) : lastCheck && lastCheck.wrong ? tx('{n} LOCKED · {w} BACK IN THE TRAY · −1 HEART', { n: lastCheck.locked, w: lastCheck.wrong })
    : lastCheck ? tx('{n} RIGHT! LOCKED IN · KEEP GOING', { n: lastCheck.locked }) : tx('DRAG ITEMS ONTO STEPS · CHEAPEST AT THE BOTTOM · CHECK ANY TIME');
  return (
    <View style={[{ flex: 1 }, web ? { userSelect: 'none', touchAction: 'none' } as any : null]} testID="screen-ladder" onLayout={(e) => setRootH(Math.round(e.nativeEvent.layout.height))}>
      <Sky />
      <TopBar left={<BackButton onPress={() => actions.leaveMode()} />} right={
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={[{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{tx('POINTS')}</Text>
          <Text testID="ladder-score" style={[{ fontFamily: F.display, fontSize: 16, color: '#fff' }, textGlow(C.glowB, 6, 0.8)]}>{score?.total ?? 0}</Text>
        </View>} />
      <View style={{ flex: 1, minHeight: 0, paddingHorizontal: padX, paddingBottom: barH + (tiny ? 4 : 8), width: '100%', maxWidth: 520, alignSelf: 'center' }}>
        <View style={{ alignItems: 'center', marginTop: short ? -12 : -8 }}>
          <Text testID="ladder-number" style={[{ fontFamily: F.hud, fontSize: 11, letterSpacing: 2, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{tx('DAILY LADDER #{n}', { n: ladderNumber(date) })}</Text>
          <NeonText size={tiny ? 16 : short ? 19 : 24} color={C.glowB} font="display" upper testID="screen-title">{tx('Price Ladder')}</NeonText>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <View style={{ width: 90 }}><HolLives left={lives} total={LADDER_LIVES} testID="ladder-lives" /></View>
          <RingTimer left={shownLeft} secs={secs} size={tiny ? 44 : short ? 50 : 62} paused={inPause || revealing} />
          <View style={{ width: 90, alignItems: 'flex-end' }}>
            <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1, color: C.textDim }}>{tx('ON LADDER')}</Text>
            <Text testID="ladder-count" style={[{ fontFamily: F.display, fontSize: 16, color: '#fff' }, textGlow(C.glowA, 5, 0.6)]}>{placedCount}/6</Text>
          </View>
        </View>

        {/* staircase: step 1 (cheapest) bottom-left, step 6 top-right */}
        <View style={{ flex: 1, minHeight: 0, marginTop: short ? 2 : 6 }} testID="ladder-steps" onLayout={(e) => setStepsH(Math.round(e.nativeEvent.layout.height))}>
          <Text style={{ position: 'absolute', left: 0, bottom: 0, fontFamily: F.hud, fontSize: 9, letterSpacing: 1, color: C.textDim }}>{tx('▲ CHEAPEST')}</Text>
          <Text style={{ position: 'absolute', right: 0, bottom: 0, fontFamily: F.hud, fontSize: 9, letterSpacing: 1, color: C.gold }}>{tx('PRICIEST ▲')}</Text>
          {stepsH > 0 && Array.from({ length: LADDER_RUNGS }).map((_, i) => {
            const x = i * (stepW + gap);
            const top = areaH - LABEL - boxH - i * rise;
            const id = slots[i]; const it = id ? holItem(id)! : null;
            const isLocked = locked[i]; const over = drag?.over === i; const bad = wrongShown.includes(i);
            const col = isLocked ? C.win : bad ? C.lose : over ? C.glowA : it ? C.glowB : hexA(C.glowB, 0.5);
            const fresh = justLocked.includes(i);
            // when the run ended, steps never locked show the right item's price ghosted (the answer)
            const missed = finished && !isLocked;
            return (
              <View key={i} style={{ position: 'absolute', left: x, top: top - img - 4, width: stepW, alignItems: 'center' }}>
                <View ref={(el) => { stepEls.current[i] = el; }} testID={`ladder-step-${i}`} style={{ width: stepW, height: img + 4 + boxH, alignItems: 'center', justifyContent: 'flex-end' }}>
                  <View style={{ width: img, height: img, alignItems: 'center', justifyContent: 'flex-end', marginBottom: 4 }} ref={it && !isLocked ? pan(it.id).ref : undefined}>
                    {it && drag?.id !== it.id ? (
                      <Image source={ITEM_IMG[it.image]} accessibilityLabel={it.name} testID={`ladder-on-${i}`} style={[{ width: img, height: img }, web ? { filter: `drop-shadow(0 5px 6px rgba(0,0,0,.55)) drop-shadow(0 0 8px ${hexA(col, 0.5)})`, cursor: isLocked || !canDrag ? 'default' : 'grab' } as any : null,
                        fresh && !reduced ? kf({ '0%': { transform: [{ scale: 1 }] }, '45%': { transform: [{ scale: 1.18 }] }, '100%': { transform: [{ scale: 1 }] } }, 520, { ease: SPRING.bouncy, delay: i * 90 }) : null,
                        bad && !reduced ? kf({ '0%': { transform: [{ translateX: 0 }] }, '25%': { transform: [{ translateX: -4 }] }, '50%': { transform: [{ translateX: 4 }] }, '75%': { transform: [{ translateX: -2 }] }, '100%': { transform: [{ translateX: 0 }] } }, 360) : null]} />
                    ) : missed ? <Image source={ITEM_IMG[holItem(answer[i])!.image]} accessibilityLabel={holItem(answer[i])!.name} style={{ width: img, height: img, opacity: 0.35 }} />
                      : over ? <View style={[{ width: img * 0.8, height: img * 0.8, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: C.glowA }, boxGlow(C.glowA, 10, 0.7)]} /> : null}
                  </View>
                  <View style={[{ width: stepW, height: boxH, borderRadius: 10, borderWidth: 2, borderColor: col, backgroundColor: isLocked ? hexA(C.win, 0.14) : bad ? hexA(C.lose, 0.16) : over ? hexA(C.glowA, 0.14) : 'rgba(18,10,44,0.9)', alignItems: 'center', justifyContent: 'center' }, boxGlow(col, isLocked || over || bad ? 12 : 6, isLocked || over || bad ? 0.85 : 0.5)]}>
                    {isLocked && it ? (fresh ? <CountUp to={it.price} from={0} duration={reduced ? 0 : 600} format={(v) => formatShort(v)} testID={`ladder-price-${i}`} style={[{ fontFamily: F.display, fontSize: stepW < 50 ? 11 : 13, color: C.gold }, textGlow(C.gold, 6, 0.8)]} />
                      : <Text testID={`ladder-price-${i}`} style={[{ fontFamily: F.display, fontSize: stepW < 50 ? 11 : 13, color: C.gold }, textGlow(C.gold, 6, 0.8)]}>{formatShort(it.price)}</Text>)
                      : bad ? <Icon name="cross" size={16} color={C.lose} stroke={3} />
                      : missed ? <Text testID={`ladder-price-${i}`} style={{ fontFamily: F.display, fontSize: stepW < 50 ? 11 : 13, color: hexA(C.gold, 0.6) }}>{formatShort(holItem(answer[i])!.price)}</Text>
                      : <Text style={[{ fontFamily: F.display, fontSize: 15, color: it ? '#fff' : hexA(C.glowB, 0.85) }, textGlow(C.glowB, 5, 0.6)]}>{it ? '?' : i + 1}</Text>}
                  </View>
                </View>
                {isLocked ? <View style={[{ position: 'absolute', top: -2, right: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: C.win, alignItems: 'center', justifyContent: 'center' }, boxGlow(C.win, 8, 0.8)]}><Icon name="check" size={11} color="#06210F" stroke={3} /></View> : null}
              </View>
            );
          })}
        </View>

        <Text style={[{ fontFamily: F.hud, fontSize: tiny ? 9.5 : short ? 10.5 : 11.5, letterSpacing: tiny ? 0.6 : 1.1, color: wrongShown.length || (finished && !score?.total) ? C.lose : '#fff', textAlign: 'center', marginTop: tiny ? 3 : short ? 5 : 10 }, textGlow(wrongShown.length ? C.lose : C.glowA, 5, 0.6)]} numberOfLines={2} testID="ladder-hint">{hint}</Text>
        {/* tray: 3 x 2, centred; an empty spot stays where a placed item came from */}
        <View testID="ladder-tray" style={[{ marginTop: 8, padding: 8, borderRadius: 18, borderWidth: 1.5, borderColor: hexA(C.glowA, 0.35), backgroundColor: 'rgba(8,12,34,0.7)', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }]}>
          {tray.map((id) => {
            const it = holItem(id)!; const here = !slots.includes(id);
            const fl = flying[id];
            return (
              <View key={id + (fl?.n ?? '')} style={{ width: trayCardW - 6, minHeight: trayCardH }}>
                {fl && !reduced ? <FlyHome from={fl} id={id} /> : null}
                {here && drag?.id !== id && !finished ? (() => {
                  const fit = fitItemNameFont(it.name, { width: nameWidth, base: nameBase, min: 8, maxLines: 3 });
                  return (
                  <View ref={pan(id).ref} testID={`ladder-tray-${id}`} style={[{ flex: 1, borderRadius: 14, borderWidth: 1.5, borderColor: fl ? C.lose : hexA(C.glowA, 0.6), backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: tiny ? 3 : 5 },
                    boxGlow(fl ? C.lose : C.glowA, 6, 0.45), web ? { cursor: 'grab', touchAction: 'none' } as any : null]}>
                    <Image source={ITEM_IMG[it.image]} accessibilityLabel={it.name} style={{ width: trayImg, height: trayImg }} />
                    <Text testID={`ladder-tray-name-${id}`} numberOfLines={3} style={{ fontFamily: F.display, fontSize: fit.fontSize, lineHeight: fit.lineHeight, color: '#fff', textAlign: 'center', marginTop: tiny ? 0 : 2, width: '100%' }}>{it.name}</Text>
                    <Text style={{ fontFamily: F.hud, fontSize: 9.5, color: isWild(it) ? C.gold : C.glowB }}>{isWild(it) ? '★ $ ? ? ?' : '$ ? ? ?'}</Text>
                  </View>
                  );
                })() : <View style={{ flex: 1, minHeight: trayCardH, borderRadius: 14, borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.12)' }} />}
              </View>
            );
          })}
        </View>
      </View>
      {/* the Submit bar: pinned to the bottom of the screen, above the safe area, never below the fold (t275u / 10:35 AM fix) */}
      <View testID="ladder-submit-bar" pointerEvents="box-none" style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 8, paddingBottom: barH - btnH - 8, paddingHorizontal: padX, alignItems: 'center', backgroundColor: 'rgba(10,6,30,0.78)', borderTopWidth: 1, borderTopColor: hexA(C.glowA, 0.18) }]}>
        <View style={{ width: '100%', maxWidth: 520 - padX * 2 }}>
          {/* Submit (David t275u): works from 1 placed item, says how many it will check; full width, centred, above the fold */}
          <NeonButton testID="ladder-submit" title={finished ? 'Scoring…' : revealing ? 'Checking…' : toCheck < 1 ? tx('Place an item to check') : toCheck === LADDER_RUNGS ? tx('Check all 6') : tx('Check {n} placed', { n: toCheck })}
            icon={toCheck < 1 || revealing || finished ? undefined : 'check'} variant="green" size={short ? 'md' : 'lg'}
            disabled={toCheck < 1 || revealing || finished} pulse={placedCount === LADDER_RUNGS && toCheck > 0 && !revealing && !finished && !reduced} onPress={submit} style={{ alignSelf: 'stretch' }} />
        </View>
      </View>
      {drag ? (
        <View pointerEvents="none" testID="ladder-dragging" style={[{ position: 'absolute', left: drag.x - gi * 0.75, top: drag.y - gi * 0.9, width: gi * 1.5, height: gi * 1.5, alignItems: 'center', justifyContent: 'center' }]}>
          <View style={[{ position: 'absolute', width: gi * 1.3, height: gi * 1.3, borderRadius: gi, backgroundColor: hexA(C.glowA, 0.16) }, boxGlow(C.glowA, 18, 0.7)]} />
          <Image source={ITEM_IMG[holItem(drag.id)!.image]} style={[{ width: gi * 1.25, height: gi * 1.25 }, web ? { filter: 'drop-shadow(0 14px 12px rgba(0,0,0,.6))', transform: reduced ? 'none' : 'rotate(-6deg)' } as any : null]} />
        </View>
      ) : null}
    </View>
  );
}

/** FLIP: on mount, the tray card's parent is moved back to where its step was, then springs home (900 ms). */
function FlyHome({ from, id }: { from: { dx: number; dy: number }; id: string }) {
  const ref = useRef<any>(null);
  React.useLayoutEffect(() => {
    const card = ref.current?.parentNode as HTMLElement | undefined; const r = rectOf(card); if (!card || !r) return;
    card.style.transition = 'none'; card.style.zIndex = '5';
    card.style.transform = `translate(${from.dx - r.x}px, ${from.dy - r.y}px) scale(0.55) rotate(-10deg)`;
    void card.offsetWidth;
    card.style.transition = `transform 900ms ${SPRING.smooth}`; card.style.transform = 'none';
  }, [id]);
  return <View ref={ref} style={{ position: 'absolute', width: 0, height: 0 }} />;
}

function RingTimer({ left, secs, size, paused }: { left: number; secs: number; size: number; paused?: boolean }) {
  const S = size, R = S / 2 - 5, L = 2 * Math.PI * R;
  const col = paused ? C.glowA : secs <= 10 ? C.lose : secs <= 20 ? C.gold : C.win;
  const m = Math.floor(secs / 60), s = secs % 60;
  return (
    <View testID="ladder-timer" accessibilityRole="timer" accessibilityLabel={tx('{n} seconds left', { n: secs })} style={{ width: S, height: S, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={S} height={S} style={{ position: 'absolute' }}>
        <Circle cx={S / 2} cy={S / 2} r={R} stroke="rgba(255,255,255,0.1)" strokeWidth={5} fill="rgba(10,14,40,0.85)" />
        <Circle cx={S / 2} cy={S / 2} r={R} stroke={col} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${L}`} strokeDashoffset={L * (1 - left / LADDER_MS)} transform={`rotate(-90 ${S / 2} ${S / 2})`} />
      </Svg>
      <View pointerEvents="none" style={[{ position: 'absolute', width: S - 6, height: S - 6, borderRadius: S }, boxGlow(col, 10, 0.5)]} />
      <Text style={[{ fontFamily: F.display, fontSize: S * 0.24, color: '#fff' }, textGlow(col, 6, 0.9)]}>{m}:{String(s).padStart(2, '0')}</Text>
    </View>
  );
}
