import React, { useEffect, useState } from 'react';
import { View, Text, useWindowDimensions } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions } from '../store/game';
import { runScore, runMarks, runEarned, runPoints, ladderScore, ladderRunMarks, ladderStreak, ladderElapsedMs } from '../game/state';
import { ladderNumber } from '../game/ladderRules';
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
import { GameResultCard } from './GameResultCard';
import { todayBeatPercentile } from '../leaderboard/namePrompt';
import { tagForWealth } from '../game/wealthTags';
import { renderLadderCardDataUrl } from '../game/shareImage';
import { t } from '../i18n';

const MARK_COL = () => ({ right: C.win, wrong: C.lose, timeout: '#B9C0E0' });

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
  useEffect(() => { sfx('fanfare'); }, []);
  useEffect(() => {
    if (!g.run?.ladder && g.run?.mode !== 'daily') return;
    let alive = true;
    lbApi.board('today').then((b) => {
      if (!alive) return;
      setTodayCount(typeof b.count === 'number' ? b.count : null);
      setTodayRank(b.me?.listed && b.me.rank != null && b.me.rank > 0 ? b.me.rank : null);
      setRankReady(true);
    }).catch(() => { if (alive) setRankReady(true); });
    return () => { alive = false; };
  }, [!!g.run?.ladder, g.run?.mode]);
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
  if (!run) return null;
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
        <Pop style={{ flex: 1, alignSelf: 'stretch', justifyContent: short ? 'center' : 'flex-start', marginTop: short ? 0 : 8, marginBottom: short ? 0 : 12 }}>
          <GameResultCard color={perfect ? C.gold : C.glowB} compact={short} tight={tight} namePercentile={pct} onNameVisibleChange={setFirstPrompt} onShare={async () => setShared(await actions.share())} onHome={() => actions.finishRun()} countdown={tight ? null : t('NEXT LADDER IN {time}', { time: formatCountdown(msUntilNextNyMidnight(now())) })} fortune={g.fortune} earned={earned} shared={shared}>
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
            {rankReady ? (
              <Text testID="summary-ladder-rank" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: todayRank != null ? C.gold : C.textDim, marginTop: short ? 10 : 18, textAlign: 'center' }}>
                {todayRank != null ? t('#{n} today', { n: todayRank }) : t('Unranked')}{wealthTag ? `  ·  #${wealthTag}` : ''}
              </Text>
            ) : wealthTag ? <Text testID="summary-ladder-tag" style={{ fontFamily: F.black, fontSize: short ? 18 : 22, color: C.gold, marginTop: short ? 10 : 14, textAlign: 'center' }}>#{wealthTag}</Text> : null}
            {pct != null && !firstPrompt ? <Text testID="summary-ladder-percentile" style={{ fontFamily: F.bodyHeavy, fontSize: short ? 12 : 14, color: C.glowA, marginTop: 6, textAlign: 'center' }}>{ladderPercentileLine(pct)}</Text> : null}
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
        <Pop style={{ flex: 1, alignSelf: 'stretch', justifyContent: short ? 'center' : 'flex-start', marginTop: short ? 0 : 8, marginBottom: short ? 0 : 12 }}>
          <GameResultCard color={right === marks.length ? C.gold : C.glowB} compact={short} tight={tight} namePercentile={run.mode === 'daily' ? pct : null} onNameVisibleChange={setFirstPrompt} onShare={async () => setShared(await actions.share())} onHome={() => actions.finishRun()} countdown={countdown} fortune={g.fortune} earned={earned} potEmpty={potEmpty} shared={shared}>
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
