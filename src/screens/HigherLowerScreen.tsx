/**
 * HIGHER OR LOWER (David, Nov 21 2026 4:14 PM): an item with its price and a second item; tap the up arrow if the
 * second costs more, the down arrow if it costs less. 3 lives (src/game/holRules.ts); score = right answers in the run;
 * the personal best and best streak are kept on this device. Pairs: no repeats in a run (recent items avoided across back-to-back games when the pool allows), 1.3x..10x price gap narrowing
 * to 4x, weighted toward wild / exotic items. Reveal: arrow zoom -> price count-up -> verdict -> the mystery item slides
 * up to become the known one. Every step collapses to an instant change with Reduced motion.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Image, LayoutChangeEvent } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { ITEM_IMG } from '../ui/itemImages';
import { useStore, actions, newRunId, setHolVisibilityHooks, flushSave, getStore, setUi } from '../store/game';
import { IS_E2E, now } from '../store/clock';
import { TimerBar } from '../ui/neon/TimerBar';
import { C, F } from '../ui/theme';
import { sfx, haptic } from '../ui/feedback';
import { BackButton } from '../ui/components';
import { Sky, TopBar, NeonCard, NeonButton, NeonText, textGlow, hexA } from '../ui/neon/kit';
import { kf, SPRING, Pop } from '../ui/neon/motion';
import { CountUp } from '../ui/fx';
import { useBottomInset, BOTTOM_MARGIN } from '../ui/bottomInset';
import { HolItemCard, HolVs, HolArrows, HolLives, HolStreak, HolMilestone, useHolReduced, CardVerdict } from '../ui/hol/HolKit';
import { HOL_LIVES, HOL_GUESS_MS, HolDir, HolRun, newHolRunSeeded, holNextRng, holAnswer, livesLeft, isMilestone, pickHolSeed } from '../game/holRules';
import { HeadToHead } from './HeadToHead';
import { challengeDone, markChallengeDone, holDoneKey } from '../game/roadChallenge';
import { h2hOutcome, type HolChallenge } from '../game/share';
import { holSession, holPauseSnapshot, type HolPending } from '../game/resume';
import { nyDateKey } from '../game/time';
import { formatShort, formatMoney } from '../game/format';
import { HOL_POOL, holItem } from '../game/holPool';
import { GameResultCard } from './GameResultCard';
import { WEALTH_BAR_HOL_DELAY_MS } from '../game/wealthBar';
import { t as tx } from '../i18n';

type Phase = 'ask' | 'zoom' | 'count' | 'verdict' | 'over';
const T = { zoom: 260, count: 720, verdict: 950 };
const TR = { zoom: 0, count: 0, verdict: 650 }; // reduced motion

export function HigherLowerScreen() {
  const { height: H } = useWindowDimensions();
  const bottom = useBottomInset();
  const reduced = useHolReduced();
  const hol = useStore((s) => s.game.hol);
  const best = hol?.best ?? 0;
  // friend challenge (?h=seed): same item chain as the friend's run, their score to beat (read once, then cleared)
  const ch = useRef<HolChallenge | null>(getStore().ui.holStart ?? null);
  useEffect(() => { if (getStore().ui.holStart) setUi({ holStart: null }); }, []);
  const [h2hDone, setH2hDone] = useState(false);
  // a challenge link this device already finished pays no wealth (local list only); a first play pays as usual
  const unpaid = useRef(!!ch.current && challengeDone(holDoneKey(ch.current.seed)));
  const parked0 = holSession(useStore((s) => s.game));
  const parked = ch.current ? null : parked0;
  const restored = useRef(!!(parked && !parked.run.over));
  const freshRun = () => newHolRunSeeded(HOL_POOL, pickHolSeed(HOL_POOL, new Set(getStore().game.hol?.recent ?? [])));
  const [run, setRun] = useState<HolRun>(() => (ch.current ? newHolRunSeeded(HOL_POOL, ch.current.seed) : parked && !parked.run.over ? parked.run : freshRun()));
  const [shown, setShown] = useState(() => (parked && !parked.run.over ? parked.shown : 0)); // pair on screen (lags run.idx during the reveal)
  const [phase, setPhase] = useState<Phase>('ask');
  const [picked, setPicked] = useState<HolDir | null>(null);
  const [zoom, setZoom] = useState<{ dir: HolDir; n: number } | null>(null);
  const [verdict, setVerdict] = useState<CardVerdict>(null);
  const [rightBonus, setRightBonus] = useState<{ mult: number; rights: number; earned: number } | null>(null);
  const cashRef = React.useRef(parked && !parked.run.over ? parked.runCash : 0);
  const [runCash, setRunCash] = useState(() => (parked && !parked.run.over ? parked.runCash : 0)); // wealth this game earned (payouts.ts)
  // the server wealth ledger re-scores the run from its chain + picks (wealthSync.ts)
  const rid = useRef(parked && !parked.run.over && parked.rid ? parked.rid : newRunId()); const dirs = useRef<(HolDir | null)[]>(parked && !parked.run.over ? [...parked.dirs] : []);
  useEffect(() => { if (!restored.current && !unpaid.current) actions.holStart(rid.current); }, []);
  const [milestone, setMilestone] = useState(0);
  const [moved, setMoved] = useState(false); // the current top card arrived by sliding up
  const [newBest, setNewBest] = useState(false);
  const [shareText, setShareText] = useState<string | null>(null);
  const [gap, setGap] = useState(0);
  const [askAt, setAskAt] = useState(() => {
    if (parked && !parked.run.over && parked.remainingMs != null) return now() - (HOL_GUESS_MS - parked.remainingMs);
    return now();
  }); // when this pair's 10 s clock started
  const [clockHeld, setClockHeld] = useState(false);
  const [heldLeft, setHeldLeft] = useState<number | null>(null);
  const [timedOut, setTimedOut] = useState(false);
  const timers = useRef<any[]>([]);
  const later = (ms: number, f: () => void) => { const t = setTimeout(f, ms); timers.current.push(t); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  // answer in flight (zoom / count / verdict): settled by holPauseSnapshot if the player leaves mid-reveal
  const pending = useRef<HolPending | null>(null);
  const ended = useRef(false);
  const snapshot = (held?: boolean, remaining?: number | null) => {
    if (ended.current) return;
    if (!pending.current && run.over) { actions.clearHolPause(); return; }
    const left = remaining != null ? remaining : Math.max(0, HOL_GUESS_MS - (now() - askAt));
    const snap = holPauseSnapshot({ date: nyDateKey(now()), run, shown, askLeftMs: (held ?? clockHeld) || phase === 'ask' ? left : null, runCash: cashRef.current, rid: rid.current, dirs: dirs.current, pending: pending.current });
    if (snap.creditStreak != null && pending.current) { pending.current.credited = true; const cash = unpaid.current ? 0 : actions.holRight(snap.creditStreak); if (cash > 0) { cashRef.current += cash; setRunCash((c) => c + cash); } }
    if (snap.finished) { // the answer that ended the game was still revealing: book the game as over (no pause)
      ended.current = true; pending.current = null;
      if (!unpaid.current) actions.holRightBonus(cashRef.current, snap.run.score);
      actions.clearHolPause();
      actions.holFinish(snap.run.score, snap.run.bestStreak, unpaid.current ? undefined : { rid: rid.current, ids: snap.run.ids, dirs: [...dirs.current] });
      return;
    }
    actions.saveHolPause({ ...snap.pause!, runCash: cashRef.current });
  };
  // every exit route (edge swipe, browser / Android back, mode switch, reload) saves the game, not just the Back button
  const snapRef = useRef(snapshot); snapRef.current = snapshot;
  useEffect(() => {
    const onHide = () => { snapRef.current(); flushSave(); };
    const w: any = typeof window !== 'undefined' ? window : null;
    w?.addEventListener?.('pagehide', onHide); w?.addEventListener?.('beforeunload', onHide);
    return () => { w?.removeEventListener?.('pagehide', onHide); w?.removeEventListener?.('beforeunload', onHide); snapRef.current(); flushSave(); };
  }, []);
  const leave = () => { snapshot(); actions.leaveMode(); };
  useEffect(() => {
    setHolVisibilityHooks(
      () => { // hide: freeze
        if (phase !== 'ask' || run.over) { snapshot(); return; }
        const left = Math.max(0, HOL_GUESS_MS - (now() - askAt));
        setHeldLeft(left);
        setClockHeld(true);
        snapshot(true, left);
      },
      () => { // show: continue with the same time left
        if (phase !== 'ask' || run.over) return;
        setHeldLeft((left) => {
          if (left == null) return left;
          setAskAt(now() - (HOL_GUESS_MS - left));
          setClockHeld(false);
          return null;
        });
      },
    );
    return () => setHolVisibilityHooks(null, null);
  }, [phase, run, shown, askAt, clockHeld]);
  // decode the next mystery item's art while this pair is on screen, so it never pops in late
  useEffect(() => { decodeItem(run.ids[run.ids.length - 1]); }, [run.ids.length]);
  const small = H < 700, tiny = H < 600;
  const img = Math.round(Math.max(72, Math.min(124, H * 0.14)));
  const t = reduced ? TR : T;
  const a = holItem(run.ids[shown])!; const b = holItem(run.ids[shown + 1])!;
  const revealing = phase === 'count' || phase === 'verdict' || phase === 'over';
  if (IS_E2E) (globalThis as any).__pricelifeHol = () => ({ a: a.price, b: b.price, phase, score: run.score, lives: livesLeft(run.answered, run.score), ids: run.ids.slice(0, shown + 2) });

  /** `dir` null: the 10 s ran out (a miss, a lost life). */
  const pick = (dir: HolDir | null) => {
    if (phase !== 'ask' || run.over) return;
    if (dir) { sfx('whoosh'); haptic('tap'); setPicked(dir); setZoom((z) => ({ dir, n: (z?.n ?? 0) + 1 })); }
    else setTimedOut(true);
    setPhase('zoom');
    dirs.current.push(dir);
    const step = holAnswer(run, dir, holItem, HOL_POOL, holNextRng(run));
    if (!unpaid.current && rid.current) actions.holProgress({ rid: rid.current, ids: step.run.ids, dirs: [...dirs.current] });
    actions.noteGuestPlayed();
    pending.current = { run: step.run, right: step.right, credited: false };
    later(t.zoom, () => {
      setRun(step.run); setPhase('count');
      later(t.count, () => {
        setVerdict(step.right ? 'right' : 'wrong'); setPhase('verdict');
        if (step.right) { if (pending.current && !pending.current.credited) { pending.current.credited = true; const cash = unpaid.current ? 0 : actions.holRight(step.run.streak); if (cash > 0) { cashRef.current += cash; setRunCash((c) => c + cash); } } sfx(isMilestone(step.run.streak) ? 'great' : 'good'); haptic('success'); if (isMilestone(step.run.streak)) setMilestone(step.run.streak); }
        else { sfx('miss'); haptic('warning'); }
        later(t.verdict + (isMilestone(step.run.streak) && step.right ? 450 : 0), () => {
          setMilestone(0);
          if (step.run.over) {
            if (!unpaid.current) { const rb = actions.holRightBonus(cashRef.current, step.run.score); setRightBonus(rb); if (rb.earned > 0) setRunCash((c) => c + rb.earned); }
            if (step.run.seed != null) markChallengeDone(holDoneKey(step.run.seed));
            pending.current = null; ended.current = true;
            actions.clearHolPause();
            setNewBest(actions.holFinish(step.run.score, step.run.bestStreak, unpaid.current ? undefined : { rid: rid.current, ids: step.run.ids, dirs: [...dirs.current] }));
            setPhase('over'); sfx(step.run.score > 0 ? 'fanfare' : 'miss');
            return;
          }
          pending.current = null;
          setShown(step.run.idx); setVerdict(null); setPicked(null); setTimedOut(false); setMoved(true); setPhase('ask'); setAskAt(now());
        });
      });
    });
  };
  const restart = () => {
    timers.current.forEach(clearTimeout); timers.current = [];
    ch.current = null; unpaid.current = false; setH2hDone(false); setRun(freshRun()); setShown(0); setPhase('ask'); setPicked(null); setVerdict(null); setMilestone(0); setMoved(false); setNewBest(false); setShareText(null); setTimedOut(false); setAskAt(now()); cashRef.current = 0; setRunCash(0);
    pending.current = null; ended.current = false;
    rid.current = newRunId(); dirs.current = []; actions.clearHolPause(); actions.holStart(rid.current);
  };
  // ad break between games only (every 3 finished games, all modes; a no-op while ads are off)
  const breaking = useRef(false);
  const between = async (next: () => void) => { if (breaking.current) return; breaking.current = true; try { await actions.holBreak(); } finally { breaking.current = false; next(); } };
  const lives = livesLeft(run.answered, run.score);
  // slide distance for "the mystery item moves up": bottom card's top minus top card's top
  const topY = useRef(0);
  const onTop = (e: LayoutChangeEvent) => { topY.current = e.nativeEvent.layout.y; };
  const onBot = (e: LayoutChangeEvent) => { const d = Math.round(e.nativeEvent.layout.y - topY.current); if (d > 0 && Math.abs(d - gap) > 1) setGap(d); };
  return (
    <View style={{ flex: 1 }} testID="screen-hol">
      <Sky />
      <TopBar left={<BackButton onPress={() => { if (phase === 'over') { actions.clearHolPause(); void between(() => actions.holHome()); } else leave(); }} />}
        right={
          <View style={{ alignItems: 'flex-end' }} accessible accessibilityLabel={tx('Score {n}, best {b}', { n: run.score, b: Math.max(best, run.score) })}>
            <Text testID="hol-best-top" style={[{ fontFamily: F.hud, fontSize: 10.5, letterSpacing: 1, color: C.glowA }, textGlow(C.glowA, 5, 0.6)]}>{tx('BEST {n}', { n: best })}</Text>
            <View key={run.score} style={reduced || run.score === 0 ? null : kf({ '0%': { transform: [{ scale: 1.35 }] }, '100%': { transform: [{ scale: 1 }] } }, 380, { ease: SPRING.bouncy })}>
              <Text testID="hol-score" style={[{ fontFamily: F.display, fontSize: 17, color: '#fff' }, textGlow(C.glowA, 6, 0.8)]}>{tx('SCORE {n}', { n: run.score })}</Text>
            </View>
          </View>
        } />
      <View style={{ flex: 1, paddingHorizontal: 18, paddingBottom: bottom + BOTTOM_MARGIN + 4 }}>
        <View style={{ alignItems: 'center', marginTop: -4 }}>
          <NeonText size={tiny ? 18 : 22} color={C.glowB} font="display" upper testID="screen-title">{tx('Higher or Lower')}</NeonText>
          {ch.current && ch.current.points != null ? <Text testID="hol-to-beat" style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1.2, color: C.gold, marginTop: 2 }}>{tx('{name} TO BEAT: {n}', { name: (ch.current.name || tx('Your friend')).toUpperCase(), n: ch.current.points })}</Text> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 8, marginBottom: small ? 6 : 10 }}>
          <HolLives left={lives} total={HOL_LIVES} />
          <HolStreak streak={run.streak} />
        </View>
        <View style={{ marginBottom: small ? 4 : 8 }}>
          <TimerBar testID="hol-timer" startedAt={phase === 'over' || clockHeld ? null : askAt} leftMs={clockHeld ? (heldLeft ?? 0) : undefined} paused={phase !== 'ask' || clockHeld} totalMs={HOL_GUESS_MS} now={now} onExpire={() => pick(null)} />
        </View>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <View onLayout={onTop}>
            <HolItemCard key={a.id + '-top'} item={a} price={a.price} verdict={null} img={img} compact={small} testID="hol-known" enter={moved ? 'shift' : 'rise'} shiftDist={gap > 0 ? gap : 160} />
          </View>
          <HolVs text={timedOut && phase !== 'ask' ? tx("TIME'S UP!") : revealing ? (verdict === 'right' ? tx('CORRECT!') : verdict === 'wrong' ? tx('NOT QUITE') : tx('AND IT COSTS…')) : tx('DOES THIS COST MORE OR LESS?')} />
          <View onLayout={onBot}>
            <HolItemCard key={b.id + '-bot'} item={b} price={revealing ? b.price : null} reveal={revealing && !reduced ? t.count : undefined} verdict={verdict} img={img} compact={small} testID="hol-mystery" enter="rise" />
          </View>
        </View>
        {phase === 'over' ? null : <View style={{ marginTop: small ? 10 : 16 }}>
          <HolArrows onPick={pick} disabled={phase !== 'ask'} zoom={zoom} picked={picked} h={tiny ? 54 : small ? 58 : 66} />
        </View>}
      </View>
      {milestone ? <HolMilestone streak={milestone} /> : null}
      {phase === 'over' && ch.current && ch.current.points != null && !h2hDone ? (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#05060F' }}>
          <HeadToHead testID="hol-h2h" outcome={h2hOutcome(run.score, ch.current.points)} me={run.score} them={ch.current.points} opponent={ch.current.name} tag={tx('Higher or Lower')}
            onChallengeBack={() => actions.holChallengeFriend(run.score, run.bestStreak, run.seed, { name: ch.current?.name ?? null, points: ch.current?.points ?? 0 })} onContinue={() => setH2hDone(true)} />
        </View>
      ) : phase === 'over' ? <GameOver earned={runCash} score={run.score} bestStreak={run.bestStreak} newBest={newBest}
        onAgain={() => { void between(restart); }}
        onShare={() => { void actions.holChallengeFriend(run.score, run.bestStreak, run.seed, ch.current && ch.current.points != null ? { name: ch.current.name, points: ch.current.points } : null); }} /> : null}
    </View>
  );
}

const decoded: any[] = [];
function decodeItem(id: string | undefined) {
  const src = id ? ITEM_IMG[holItem(id)?.image ?? ''] : null; const Ctor = (globalThis as any).Image;
  if (!src || !Ctor || typeof document === 'undefined') return;
  try { const uri = (Image as any).resolveAssetSource?.(src)?.uri ?? src?.uri ?? src; if (typeof uri !== 'string') return; const im = new Ctor(); im.decoding = 'async'; im.src = uri; im.decode?.().catch(() => {}); decoded.push(im); if (decoded.length > 8) decoded.shift(); } catch {}
}

function GameOver({ earned, score, bestStreak, newBest, onAgain, onShare }: { earned: number; score: number; bestStreak: number; newBest: boolean; onAgain: () => void; onShare: () => void }) {
  const reduced = useHolReduced();
  const fortune = useStore((s) => s.game.fortune);
  const { height: H } = useWindowDimensions();
  const compact = H < 700;
  return (
    <View testID="hol-over" style={[{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(5,6,22,0.92)', justifyContent: 'center', paddingHorizontal: 16 },
      reduced ? null : kf({ '0%': { opacity: 0 }, '100%': { opacity: 1 } }, 260, { ease: 'ease-out' })]}>
      <Pop from={0.85} ms={560} style={{ alignSelf: 'stretch' }}>
        <GameResultCard color={C.glowB} compact={compact} namePercentile={null} onShare={onShare} onAgain={onAgain} onHome={() => { actions.clearHolPause(); actions.holHome(); }} fortune={fortune} earned={earned} potEmpty={earned <= 0 && score > 0} barDelay={WEALTH_BAR_HOL_DELAY_MS} shareTestID="hol-share" shareTitle={tx('Challenge a friend')} againTestID="hol-again" againTitle={tx('PLAY AGAIN') + ' ▸'} homeTestID="hol-home" showShared={false} testID="hol-over-card" cardStyle={{ backgroundColor: 'rgba(10,12,36,0.98)' }}>
          <NeonText size={compact ? 28 : 34} color={C.glowB} font="display" upper style={{ marginTop: 2 }}>{tx('Game Over')}</NeonText>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: compact ? 12 : 13, color: C.textDim, marginTop: compact ? 6 : 10 }}>{tx('Right answers')}</Text>
          <CountUp to={score} from={0} duration={reduced ? 0 : 700} format={(v) => String(Math.round(v))} testID="hol-final-score" style={[{ fontFamily: F.display, fontSize: compact ? 52 : 64, lineHeight: compact ? 58 : 72, color: '#fff' }, textGlow(C.glowA, 14, 0.9)]} />
          {newBest ? <View testID="hol-new-best" style={[{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: 999, backgroundColor: hexA(C.gold, 0.16), borderWidth: 1.5, borderColor: C.gold, marginTop: 4 }, reduced ? null : kf({ '0%': { opacity: 0, transform: [{ scale: 0.6 }] }, '100%': { opacity: 1, transform: [{ scale: 1 }] } }, 520, { delay: 650, ease: SPRING.bouncy })]}><Text style={[{ fontFamily: F.hud, fontSize: 11, color: C.gold }, textGlow(C.gold, 6, 0.7)]}>{tx('NEW PERSONAL BEST')}</Text></View> : null}
          <Text testID="hol-total-label" style={{ fontFamily: F.hud, fontSize: 9, letterSpacing: 1.6, color: '#CFC4F2', marginTop: compact ? 8 : 12 }}>{tx('TOTAL EARNED')}</Text>
          <Text testID="hol-total-earned" numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: compact ? 22 : 26, color: '#2BD46A' }, textGlow('#2BD46A', 6, 0.6)]}>+{earned >= 1_000_000 ? formatShort(earned) : formatMoney(earned)}</Text>
          {bestStreak > 0 ? <Text testID="hol-best-streak" style={{ fontFamily: F.bodyHeavy, fontSize: compact ? 13 : 14, color: C.gold, marginTop: 6 }}>🔥 {tx('Best streak {n}', { n: bestStreak })}</Text> : null}
        </GameResultCard>
      </Pop>
    </View>
  );
}
