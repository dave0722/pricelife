import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView, Image } from 'react-native';
import { useWindowDimensions, useFrame } from '../ui/frame';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions } from '../store/game';
import { runScore, runMarks, runEarned, runPoints, ladderScore, ladderRunMarks, ladderStreak, ladderElapsedMs } from '../game/state';
import { ladderNumber, ladderRungRecap } from '../game/ladderRules';
import { dailyNumber, MARK_EMOJI, LADDER_MARK_EMOJI, ladderPercentileLine, formatLadderTime, LadderRungMark, SITE_URL } from '../game/share';
import { now, IS_E2E } from '../store/clock';
import { bonusRoom } from '../game/payouts';
import { msUntilNextNyMidnight, formatCountdown } from '../game/time';
import { C, F } from '../ui/theme';
import { sfx } from '../ui/feedback';
import { Icon } from '../ui/neon/icons';
import { Pop, CoinBurst, useFx } from '../ui/neon/motion';
import { boxGlow, hexA } from '../ui/neon/glow';
import { lbApi } from '../leaderboard/api';
import { ladderSaveStatus, retryLadderSave, onSyncChange } from '../leaderboard/sync';
import { wealthSyncNow, lastServerWealth } from '../leaderboard/wealthSync';
import type { LadderSave } from '../leaderboard/queue';
import { NeonButton } from '../ui/neon/kit';
import { formatShort, formatMoney } from '../game/format';
import { holItem } from '../game/holPool';
import { ITEM_IMG } from '../ui/itemImages';
import { GameResultCard } from './GameResultCard';
import { todayBeatPercentile } from '../leaderboard/namePrompt';
import { tagForWealth } from '../game/wealthTags';
import { renderLadderCardDataUrl } from '../game/shareImage';
import { HeadToHead } from './HeadToHead';
import { h2hOutcome } from '../game/share';
import { t } from '../i18n';

const MARK_COL = () => ({ right: C.win, wrong: C.lose, timeout: '#B9C0E0' });

/** Ladder result: the wealth earned, big, only once the server has the run; a clear error + Retry when it does not. Never silent. */
export function LadderEarned({ save, earned, serverWealth, short, onRetry }: { save: LadderSave; earned: number; serverWealth: number | null; short: boolean; onRetry: () => void }) {
  if (save.state === 'saving') {
    return <Text testID="ladder-saving" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 13 : 14, color: C.textDim, marginTop: short ? 10 : 16, textAlign: 'center' }}>{t('Saving your score…')}</Text>;
  }
  if (save.state === 'failed') {
    const offline = save.code === 'offline' || save.code === 'server' || save.code === 'request';
    return (
      <View testID="ladder-save-error" style={{ alignSelf: 'stretch', marginTop: short ? 10 : 16, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: hexA(C.lose, 0.7), backgroundColor: hexA(C.lose, 0.12), alignItems: 'center' }}>
        <Text style={{ fontFamily: F.black, fontSize: short ? 15 : 17, color: C.lose, textAlign: 'center' }}>{t('Score not saved yet')}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 12, color: C.text, textAlign: 'center', marginTop: 4 }}>{offline ? t('Couldn’t reach the leaderboard. Your run is safe on this device.') : t('The leaderboard couldn’t accept this run yet. Your run is safe on this device.')}</Text>
        <NeonButton testID="btn-ladder-retry" title={t('Retry')} variant="gold" size="md" style={{ alignSelf: 'stretch', marginTop: 10 }} onPress={onRetry} />
      </View>
    );
  }
  if (earned <= 0 || serverWealth == null) return null;
  return (
    <View testID="ladder-earned" style={{ alignItems: 'center', marginTop: short ? 10 : 16 }}>
      <Text testID="ladder-earned-amount" style={{ fontFamily: F.black, fontSize: short ? 34 : 44, color: C.win, letterSpacing: 0.5 }}>{`+${formatShort(earned)}`}</Text>
    </View>
  );
}


/** Rung-by-rung breakdown for the ladder results "View results" tab (priciest at the top, like the live ladder). */
function LadderResultsBreakdown({ answer, attempts, compact }: { answer: readonly string[]; attempts: readonly (readonly (string | null)[])[]; compact: boolean }) {
  const rows = ladderRungRecap(answer, attempts);
  const h = compact ? 40 : 48;
  return (
    <ScrollView testID="ladder-recap" style={{ alignSelf: 'stretch', maxHeight: compact ? 280 : 360, marginTop: compact ? 8 : 12 }} contentContainerStyle={{ gap: compact ? 6 : 8, paddingBottom: 4 }}>
      {[...rows].reverse().map((row) => {
        const item = holItem(row.itemId);
        const pick = row.pickId ? holItem(row.pickId) : undefined;
        const col = row.mark === 'right' ? C.win : row.mark === 'near' ? C.gold : C.lose;
        return (
          <View key={row.index} testID={`ladder-recap-row-${row.index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 14, borderWidth: 1, borderColor: hexA(col, 0.55), backgroundColor: hexA(col, 0.1) }}>
            {item ? <Image source={ITEM_IMG[item.image]} accessibilityLabel={item.name} style={{ width: h, height: h }} /> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: compact ? 13 : 15, color: C.text }}>{item?.name ?? row.itemId}</Text>
              <Text testID={`ladder-recap-price-${row.index}`} style={{ fontFamily: F.hud, fontSize: compact ? 11 : 12, color: C.textDim, marginTop: 2 }}>{formatMoney(item?.price ?? 0)}</Text>
              {row.pickId && row.pickId !== row.itemId ? (
                <Text testID={`ladder-recap-pick-${row.index}`} numberOfLines={1} style={{ fontFamily: F.body, fontSize: compact ? 11 : 12, color: C.textDim, marginTop: 2 }}>{t('Your pick: {name}', { name: pick?.name ?? row.pickId })}</Text>
              ) : !row.pickId ? (
                <Text testID={`ladder-recap-pick-${row.index}`} style={{ fontFamily: F.body, fontSize: compact ? 11 : 12, color: C.textDim, marginTop: 2 }}>{t('No pick')}</Text>
              ) : null}
            </View>
            <Text testID={`ladder-recap-verdict-${row.index}`} style={{ fontFamily: F.black, fontSize: compact ? 12 : 13, letterSpacing: 0.5, color: col }}>{row.right ? t('Right') : t('Wrong')}</Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

/** End of run, essentials only (David t424u / t432u / t435u): marks + right/total score, rank/hashtag when they apply,
 *  a real-data percentile, the first-game name prompt, Share + Home, a slim wealth bar, and a small countdown if one applies. */
export function SummaryScreen() {
  const g = useStore((s) => s.game);
  const run = g.run;
  const fx = useFx();
  const [shared, setShared] = useState<string | null>(null);
  const [todayRank, setTodayRank] = useState<number | null>(null);
  const [todayCount, setTodayCount] = useState<number | null>(null);
  const [rankReady, setRankReady] = useState(false);
  const [shareImg, setShareImg] = useState<string | null>(null);
  const [firstPrompt, setFirstPrompt] = useState(false);
  const [save, setSave] = useState<LadderSave>({ state: 'saving' });
  const [ladderRecap, setLadderRecap] = useState(false);
  const [srvWealth, setSrvWealth] = useState<number | null>(null);
  const h2hToday = useStore((s) => s.ui.h2hToday);
  const [h2hDone, setH2hDone] = useState(false);
  useEffect(() => { sfx('fanfare'); }, []);
  const isLadderRun = !!g.run?.ladder;
  const runDay = g.run?.date ?? '';
  // Ladder: follow the real server save (saving / saved / failed) instead of guessing; the rank and wealth lines wait for it.
  useEffect(() => {
    if (!isLadderRun) return;
    let alive = true;
    const refresh = () => { void ladderSaveStatus(runDay).then((v) => { if (alive) setSave((p) => (p.state === v.state && (p as any).code === (v as any).code ? p : v)); }); };
    refresh();
    const off = onSyncChange(refresh);
    const iv = setInterval(refresh, 2000);
    return () => { alive = false; off(); clearInterval(iv); };
  }, [isLadderRun, runDay]);
  useEffect(() => {
    if (!isLadderRun || save.state === 'saving') { if (isLadderRun && save.state === 'failed') setRankReady(true); return; }
    if (save.state !== 'saved') { setRankReady(true); return; }
    let alive = true;
    lbApi.board('today').then((b) => {
      if (!alive) return;
      setTodayCount(typeof b.count === 'number' ? b.count : null);
      setTodayRank(b.me?.listed && b.me.rank != null && b.me.rank > 0 ? b.me.rank : null);
      setRankReady(true);
    }).catch(() => { if (alive) setRankReady(true); });
    // The server has the run: pull the official wealth once so the screen shows what the server booked.
    void wealthSyncNow(true).then(() => { if (alive) { const w = lastServerWealth(); setSrvWealth(w ? w.wealth : null); } });
    return () => { alive = false; };
  }, [isLadderRun, save.state]);
  useEffect(() => {
    if (!g.run || g.run.ladder || g.run.mode !== 'daily') return;
    let alive = true;
    lbApi.board('today').then((b) => {
      if (!alive) return;
      setTodayCount(typeof b.count === 'number' ? b.count : null);
      setTodayRank(b.me?.listed && b.me.rank != null && b.me.rank > 0 ? b.me.rank : null);
      setRankReady(true);
    }).catch(() => { if (alive) setRankReady(true); });
    return () => { alive = false; };
  }, [g.run?.mode, !!g.run?.ladder]);
  useEffect(() => {
    if (!g.run?.ladder) return;
    try {
      const url = renderLadderCardDataUrl({
        number: ladderNumber(g.run.date),
        marks: ladderRunMarks(g.run as any),
        timeMs: ladderElapsedMs(g.run as any),
        streak: ladderStreak(g, now()),
        rank: todayRank,
        tag: tagForWealth(g.fortune).tag,
        link: SITE_URL,
      });
      setShareImg(url);
      if (IS_E2E) (globalThis as any).__pricelifeLadderShareCard = url;
    } catch { setShareImg(null); }
  }, [!!g.run?.ladder, todayRank, g.fortune, g.run, rankReady]);
  const { width: W, height: H } = useWindowDimensions();
  const tablet = useFrame().tablet; // iPad: the result card hugs its content and sits centred instead of stretching to the column height
  const tabletCard = tablet ? ({ flexGrow: 0, flexShrink: 0, flexBasis: 'auto', paddingVertical: 36, maxWidth: 560, alignSelf: 'center', width: '100%' } as const) : undefined;
  if (h2hToday) {
    return (
      <ScreenShell title={t('Daily Ladder #{n}', { n: ladderNumber(h2hToday.date) })} titleColor={C.gold} onBack={false} scroll={false} footer={0} testID="screen-summary">
        <HeadToHead outcome={h2hOutcome(h2hToday.me, h2hToday.them)} me={h2hToday.me} them={h2hToday.them} opponent={h2hToday.name} tag={t('Daily Ladder #{n}', { n: ladderNumber(h2hToday.date) })}
          onChallengeBack={() => actions.challengeFriend()} onContinue={() => { void actions.finishRun(); }} continueLabel={t('Home')} />
      </ScreenShell>
    );
  }
  if (!run) return null;
  if (run.vs && run.finished && !h2hDone) {
    const me = runScore(run);
    const tag = run.ladder ? t('Daily Ladder #{n}', { n: ladderNumber(run.date) }) : run.mode === 'archive' ? t('Archive #{n}', { n: dailyNumber(run.date) }) : `Daily #${dailyNumber(run.date)}`;
    return (
      <ScreenShell title={tag} titleColor={C.gold} onBack={false} scroll={false} footer={0} testID="screen-summary">
        <HeadToHead outcome={h2hOutcome(me, run.vs.points)} me={me} them={run.vs.points} opponent={run.vs.name} tag={tag}
          onChallengeBack={() => actions.challengeFriend()} onContinue={() => setH2hDone(true)} />
      </ScreenShell>
    );
  }
  const pts = runScore(run);
  const marks = runMarks(run);
  const ladder = run.ladder ? ladderScore(run as any) : null;
  const isLadder = !!ladder;
  const lMarks: LadderRungMark[] = isLadder && run.ladder ? ladderRunMarks(run as any) : [];
  const lRight = lMarks.filter((m) => m === 'right').length;
  const perfect = isLadder && lRight === 6;
  const lStreak = isLadder ? ladderStreak(g, now()) : 0;
  const lTime = isLadder && run.ladder ? ladderElapsedMs(run as any) : null;
  const wealthTag = tagForWealth(g.fortune).tag;
  const earned = runEarned(run) + (run.rewardBonusEarned ?? 0);
  const potEmpty = run.mode !== 'daily' && !isLadder && earned <= 0 && runPoints(run) > 0 && bonusRoom(g.bonusPot, now()) <= 0;
  const pct = isLadder || run.mode === 'daily' ? todayBeatPercentile(todayRank, todayCount) : null;
  const title = isLadder
    ? (perfect ? t('PERFECT LADDER!') + ' 🏆' : t('Daily Ladder #{n}', { n: ladderNumber(run.date) }))
    : run.mode === 'daily' ? t('Daily #{n} Done!', { n: dailyNumber(run.date) }) : run.mode === 'archive' ? t('Archive #{n}', { n: dailyNumber(run.date) }) : t('Road to Riches Done!'); // mode id 'practice' = the Guess Game
  const vs = run.vs;
  if (isLadder) {
    const short = H < 700;
    const tight = short && firstPrompt;
    const side = 8;
    const cardPad = tight ? 12 : short ? 16 : 22;
    const gap = tight ? 5 : short ? 6 : 8;
    const inner = Math.max(200, W - side * 2 - cardPad * 2);
    const sq = Math.max(tight ? 36 : 42, Math.min(tight ? 42 : short ? 50 : 58, Math.floor((inner - gap * 5) / 6)));
    const scorePx = tight ? 48 : short ? 58 : 84;
    return (
      <ScreenShell title={title} titleColor={C.gold} titleIcon="trophy" titleSize={short ? 20 : 24} onBack={false} scroll={false} footer={0} contentStyle={{ paddingHorizontal: side, flexGrow: 1 }} testID="screen-summary">
        {fx !== 'off' && <CoinBurst count={perfect ? 72 : 40} originY={0.28} testID="fx-confetti" />}
        <Pop style={{ flex: 1, alignSelf: 'stretch', justifyContent: short || tablet ? 'center' : 'flex-start', marginTop: short ? 0 : 8, marginBottom: short ? 0 : 12 }}>
          <GameResultCard color={perfect ? C.gold : C.glowB} compact={short} tight={tight} namePercentile={pct} onNameVisibleChange={setFirstPrompt} onShare={async () => setShared(await actions.challengeFriend())} shareTitle={t('Challenge a friend')} onHome={() => actions.finishRun()} countdown={tight ? null : t('NEXT LADDER IN {time}', { time: formatCountdown(msUntilNextNyMidnight(now())) })} fortune={g.fortune} earned={earned} shared={shared} cardStyle={tabletCard} hideBarEarned>
            <View style={{ flexDirection: 'row', alignSelf: 'stretch', gap: 8, marginBottom: tight ? 6 : short ? 8 : 12 }} accessibilityRole="tablist">
              {([{ id: 'score', on: !ladderRecap, label: t('Score') }, { id: 'results', on: ladderRecap, label: t('View results') }] as const).map((tab) => (
                <Pressable key={tab.id} testID={`tab-ladder-${tab.id}`} accessibilityRole="tab" accessibilityState={{ selected: tab.on }} onPress={() => { sfx('tick'); setLadderRecap(tab.id === 'results'); }}
                  style={[{ flex: 1, paddingVertical: 8, borderRadius: 999, backgroundColor: tab.on ? hexA(C.glowA, 0.18) : 'transparent', borderWidth: 1.5, borderColor: tab.on ? C.glowA : hexA(C.textDim, 0.35), alignItems: 'center' }, tab.on ? boxGlow(C.glowA, 8, 0.6) : null]}>
                  <Text style={{ fontFamily: F.bodyHeavy, fontSize: short ? 12 : 14, color: tab.on ? C.text : C.textDim }}>{tab.label}</Text>
                </Pressable>
              ))}
            </View>
            {ladderRecap ? (
              <LadderResultsBreakdown answer={run.itemIds} attempts={run.ladder!.attempts} compact={short} />
            ) : (
              <>
                {perfect ? <Text testID="summary-perfect" style={{ fontFamily: F.hud, fontSize: short ? 12 : 13, letterSpacing: 2, color: C.gold, marginBottom: short ? 10 : 14, textAlign: 'center' }}>🏆 {t('PERFECT')} 🏆</Text> : null}
                <View style={{ flexDirection: 'row', gap, justifyContent: 'center' }} accessibilityLabel={lMarks.map((m) => LADDER_MARK_EMOJI[m]).join('')} testID="share-marks">
                  {lMarks.map((m, i) => {
                    const col = m === 'right' ? C.win : m === 'near' ? C.gold : C.lose;
                    return (
                      <View key={i} testID={`ladder-mark-${i}`} style={[{ width: sq, height: sq, borderRadius: Math.round(sq * 0.28), backgroundColor: hexA(col, 0.95), alignItems: 'center', justifyContent: 'center' }, boxGlow(col, 10, 0.8)]}>
                        <Text style={{ fontSize: Math.round(sq * 0.58), lineHeight: Math.round(sq * 0.7) }}>{LADDER_MARK_EMOJI[m]}</Text>
                      </View>
                    );
                  })}
                </View>
                <Text testID="summary-ladder-score" style={{ fontFamily: F.black, fontSize: scorePx, color: perfect ? C.gold : C.text, marginTop: tight ? 8 : short ? 12 : 22, letterSpacing: 1 }}>{lRight}/6</Text>
                <View style={{ flexDirection: 'row', gap: 18, marginTop: tight ? 6 : short ? 10 : 16, justifyContent: 'center', flexWrap: 'wrap' }}>
                  {lTime != null ? <Text testID="summary-ladder-time" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 16 : 18, color: C.text }}>⏱ {formatLadderTime(lTime)}</Text> : null}
                  {lStreak > 0 ? <Text testID="summary-ladder-streak" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 16 : 18, color: C.gold }}>🔥{lStreak}</Text> : null}
                </View>
                {rankReady && save.state !== 'saving' ? (
                  <Text testID="summary-ladder-rank" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: todayRank != null ? C.gold : C.textDim, marginTop: short ? 10 : 18, textAlign: 'center' }}>
                    {save.state === 'failed' ? t('Not ranked yet') : todayRank != null ? t('#{n} today', { n: todayRank }) : t('Unranked')}{wealthTag ? `  ·  #${wealthTag}` : ''}
                  </Text>
                ) : wealthTag ? <Text testID="summary-ladder-tag" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: C.gold, marginTop: short ? 10 : 14, textAlign: 'center' }}>#{wealthTag}</Text> : null}
                {pct != null && !firstPrompt ? <Text testID="summary-ladder-percentile" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 12 : 14, color: C.glowA, marginTop: 6, textAlign: 'center' }}>{ladderPercentileLine(pct)}</Text> : null}
              </>
            )}
            {!firstPrompt ? <LadderEarned save={save} earned={earned} serverWealth={srvWealth} short={short} onRetry={() => { setSave({ state: 'saving' }); void retryLadderSave(run.date); }} /> : null}
          </GameResultCard>
        </Pop>
      </ScreenShell>
    );
  }
  const right = marks.filter((m) => m === 'right').length;
  const short = H < 700;
  const tight = short && firstPrompt;
  const side = 8;
  const cardPad = tight ? 12 : short ? 16 : 22;
  const n = Math.max(1, marks.length);
  const gap = tight ? 4 : short ? 5 : 6;
  const inner = Math.max(200, W - side * 2 - cardPad * 2);
  const sq = Math.max(24, Math.min(tight ? 32 : short ? 36 : 42, Math.floor((inner - gap * (n - 1)) / n)));
  const scorePx = tight ? 48 : short ? 58 : 84;
  const showTodayRank = run.mode === 'daily';
  const countdown = run.mode === 'daily' ? t('NEXT DAILY IN {time}', { time: formatCountdown(msUntilNextNyMidnight(now())) }) : null;
  return (
      <ScreenShell title={title} titleColor={C.gold} titleIcon="trophy" titleSize={short ? 20 : 24} onBack={false} scroll={false} footer={0} contentStyle={{ paddingHorizontal: side, flexGrow: 1 }} testID="screen-summary">
        {(right === marks.length || right >= marks.length * 0.6) && fx !== 'off' && <CoinBurst count={right === marks.length ? 72 : 36} originY={0.28} testID="fx-confetti" />}
        <Pop style={{ flex: 1, alignSelf: 'stretch', justifyContent: short || tablet ? 'center' : 'flex-start', marginTop: short ? 0 : 8, marginBottom: short ? 0 : 12 }}>
          <GameResultCard color={right === marks.length ? C.gold : C.glowB} compact={short} tight={tight} namePercentile={run.mode === 'daily' ? pct : null} onNameVisibleChange={setFirstPrompt} onShare={async () => setShared(await actions.challengeFriend())} shareTitle={t('Challenge a friend')} onHome={() => actions.finishRun()} countdown={countdown} fortune={g.fortune} earned={earned} potEmpty={potEmpty} shared={shared} cardStyle={tabletCard}>
            <View style={{ flexDirection: 'row', gap, justifyContent: 'center', flexWrap: 'nowrap' }} accessibilityLabel={marks.map((m) => MARK_EMOJI[m]).join('')} testID="share-marks">
              {marks.map((m, i) => {
                const col = MARK_COL()[m];
                return (
                  <View key={i} testID={`run-mark-${i}`} style={[{ width: sq, height: sq, borderRadius: Math.round(sq * 0.28), backgroundColor: hexA(col, m === 'timeout' ? 0.22 : 0.95), alignItems: 'center', justifyContent: 'center' }, m !== 'timeout' ? boxGlow(col, 8, 0.75) : null]}>
                    <Icon name={m === 'right' ? 'check' : m === 'wrong' ? 'cross' : 'calendar'} size={Math.round(sq * 0.58)} color={m === 'timeout' ? 'rgba(255,255,255,0.6)' : '#0B0A1E'} stroke={2.6} />
                  </View>
                );
              })}
            </View>
            <Text testID="summary-run-score" style={{ fontFamily: F.black, fontSize: scorePx, color: right === marks.length ? C.gold : C.text, marginTop: tight ? 8 : short ? 12 : 22, letterSpacing: 1 }}>{right}/{marks.length}</Text>
            {vs ? (
              <Text style={{ fontFamily: F.bodyHeavy, fontSize: short ? 14 : 16, marginTop: tight ? 6 : 10, textAlign: 'center', color: pts > vs.points ? C.win : pts === vs.points ? C.gold : C.lose }} testID="vs-result">
                {pts > vs.points ? t('You beat {name}!', { name: vs.name }) : pts === vs.points ? t('Tied with {name}', { name: vs.name }) : t('{name} wins', { name: vs.name })}
              </Text>
            ) : null}
            {showTodayRank && rankReady ? (
              <Text testID="summary-run-rank" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: todayRank != null ? C.gold : C.textDim, marginTop: tight ? 8 : short ? 10 : 18, textAlign: 'center' }}>
                {todayRank != null ? t('#{n} today', { n: todayRank }) : t('Unranked')}{wealthTag ? `  ·  #${wealthTag}` : ''}
              </Text>
            ) : wealthTag ? (
              <Text testID="summary-run-tag" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: C.gold, marginTop: tight ? 8 : short ? 10 : 14, textAlign: 'center' }}>#{wealthTag}</Text>
            ) : null}
            {pct != null && !firstPrompt ? <Text testID="summary-run-percentile" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 12 : 14, color: C.glowA, marginTop: 6, textAlign: 'center' }}>{ladderPercentileLine(pct)}</Text> : null}
          </GameResultCard>
        </Pop>
      </ScreenShell>
    );
}
