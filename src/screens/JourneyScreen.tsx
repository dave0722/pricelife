/**
 * Journey Stats (NEON-SPEC screen 4): total wealth, a decorative curve on a log wealth axis
 * ($0 -> $1T, one tick per milestone) with your marker, today's Daily Run log, and the 7-tier road with its 10 rides.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Image } from 'react-native';
import Svg, { Defs, LinearGradient as SvgLinear, Stop, Path, Line, Circle, Text as SvgText } from 'react-native-svg';
import { ScreenShell } from '../ui/Shell';
import { useStore } from '../store/game';
import { TIERS, modesInTier, TRAVEL_LABEL } from '../game/tiers';
import { playerStatus } from '../game/progress';
import { formatMoney, formatShort } from '../game/format';
import { displayedStreak } from '../game/state';
import { dailyItemIds, dailyLength } from '../game/daily';
import { ITEM_BY_ID } from '../game/items';
import { nyDateKey, dayNumber } from '../game/time';
import { isLadderDay, dailyLadder } from '../game/ladderRules';
import { now } from '../store/clock';
import { lbApi, Percentile } from '../leaderboard/api';
import { percentileText } from '../leaderboard/percentile';
import { C, F } from '../ui/theme';
import { NeonCard, NeonProgress, Icon, hexA, boxGlow, textGlow } from '../ui/neon/kit';
import { useGid } from '../ui/neon/icons';
import { JOURNEY_THUMB, JOURNEY_ASPECT } from '../ui/neon/journeyThumbs';
import { Rise, Pop } from '../ui/neon/motion';
import { t as tx } from '../i18n';

// Decorative wealth-scale curve (log10 axis); it is not a player count or ranking (real ranks live on the Leaderboard).
const LO = 3, HI = 12.6; // axis: $1K .. ~$4T (log10)
function model(today: string) { const d = Math.max(0, dayNumber(today) - dayNumber('2026-11-01')); return { mu: 5.6 + Math.min(2.5, d * 0.02), sd: 1.45 }; }

export function JourneyScreen() {
  const g = useStore((s) => s.game);
  const st = playerStatus(g);
  const t = st.tier;
  const today = nyDateKey(now());
  return (
    <ScreenShell title={tx('Journey Stats')} testID="screen-journey" scroll tab="journey" footer={150} titleIcon="chart">
      <Rise>
        <View style={{ alignItems: 'center' }}>
          <Text testID="journey-fortune" numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: 46, color: '#fff' }, textGlow(C.glowA, 16, 0.7)]}>{formatMoney(Math.round(st.fortune))}</Text>
          <Text style={[{ fontFamily: F.hud, fontSize: 14, color: C.glowA, marginTop: -2, letterSpacing: 1 }, textGlow(C.glowA, 6, 0.6)]}>{tx('TOTAL WEALTH')}</Text>
        </View>
      </Rise>
      <Rise delay={80}>
        <NeonCard style={{ marginTop: 12 }} pad={12}>
          <Curve fortune={st.fortune} today={today} />
          <PercentileLine />
        </NeonCard>
      </Rise>
      <Rise delay={140}>
        <RunLog today={today} />
      </Rise>
      <Rise delay={200}>
        <NeonCard style={{ marginTop: 12 }} pad={12} testID="journey-next-goal">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Text style={{ fontFamily: F.hud, fontSize: 13, color: '#fff' }}>{st.next ? `Next: ${st.next.name}` : tx('Top of the road')}</Text>
            <Text style={{ fontFamily: F.bold, fontSize: 12, color: C.gold }}>{st.next ? formatMoney(st.next.threshold) : formatMoney(st.fortune)}</Text>
          </View>
          <View style={{ marginTop: 8 }}><NeonProgress value={st.progress} height={8} /></View>
          <Text testID="journey-ride" style={{ fontFamily: F.body, fontSize: 11.5, color: C.textDim, marginTop: 6 }}>{tx('Riding: {ride}', { ride: st.rideLabel })} · {st.perPoint}{st.next ? ' · ' + tx('{amount} to go', { amount: formatMoney(st.next.threshold - st.fortune) }) : ''}</Text>
        </NeonCard>
      </Rise>
      <Rise delay={240}>
        <NeonCard style={{ marginTop: 12 }} pad={10}>
          {[...TIERS].reverse().map((x) => {
            const done = st.fortune >= x.threshold; const cur = x.index === t.index;
            const col = x.index === TIERS.length - 1 ? C.gold : x.index === TIERS.length - 2 ? C.glowB : C.glowA;
            return (
              <View key={x.id} testID={`journey-tier-${x.id}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 7, opacity: done ? 1 : 0.6 }}>
                <View style={[{ width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: col, backgroundColor: done ? col : 'transparent' }, done ? boxGlow(col, 8, 0.8) : null]} />
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={{ fontFamily: F.hud, fontSize: 13.5, color: cur ? col : '#fff' }}>{x.name} <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: C.textDim }}>{formatShort(x.threshold)}</Text></Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.textDim }}>{[modesInTier(x.index).map((m) => TRAVEL_LABEL[m]).join(' → '), x.home].filter(Boolean).join(' · ')}</Text>
                </View>
                <View style={{ flexDirection: 'row' }}>{modesInTier(x.index).map((m) => <Image key={m} source={JOURNEY_THUMB[m]} style={{ height: 20, width: 20 * JOURNEY_ASPECT[m], marginLeft: 3 }} resizeMode="contain" />)}</View>
                {cur ? <View style={{ marginLeft: 8, borderRadius: 999, backgroundColor: C.glowB, paddingHorizontal: 7, paddingVertical: 2 }}><Text style={{ fontFamily: F.hud, fontSize: 10, color: '#fff' }}>{tx('YOU')}</Text></View> : null}
              </View>
            );
          })}
        </NeonCard>
      </Rise>
      <Rise delay={280}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
          <Stat label={tx('Day streak')} value={`${displayedStreak(g, now())}`} />
          <Stat label={tx('Best streak')} value={`${g.daily.bestStreak}`} />
          <Stat label={tx('Runs')} value={`${g.stats.runs}`} />
          <Stat label={tx('Picks right')} value={`${g.stats.correct}/${g.stats.rounds}`} />
          <Stat label={tx('Best combo')} value={`${g.stats.bestCombo}`} />
          <Stat label={tx('Best run')} value={`${g.stats.bestRun}`} />
          <Stat label={tx('Best daily')} value={`${g.stats.bestDaily}`} />
          <Stat label={tx('Top milestone')} value={st.topMilestone} />
        </View>
      </Rise>
    </ScreenShell>
  );
}

/**
 * "You're ahead of X% of PriceLife players" (David, Nov 21 8:04 PM), from REAL players only: a read-only aggregate RPC
 * (lb_percentile) over the server-validated all-time Daily Run totals (wealth itself lives on each device and is not
 * validated, so it can't be compared honestly). Too few players / no score yet: a plain note. Offline or error: hidden.
 */
function PercentileLine() {
  const [p, setP] = useState<Percentile | null>(null);
  const dailyDone = useStore((s) => Object.keys(s.game.daily.history).length);
  useEffect(() => {
    let alive = true;
    lbApi.percentile().then((r) => { if (alive) setP(r); }).catch(() => { if (alive) setP(null); });
    return () => { alive = false; };
  }, [dailyDone]);
  const t = percentileText(p);
  if (!t) return null;
  return (
    <View testID="journey-percentile" style={{ alignItems: 'center', marginTop: 6 }}>
      <Text style={[{ fontFamily: F.bodyHeavy, fontSize: t.sub ? 14 : 12, color: t.sub ? '#fff' : C.textDim, textAlign: 'center' }, t.sub ? textGlow(C.glowB, 5, 0.5) : null]}>{t.main}</Text>
      {t.sub ? <Text style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, marginTop: 1 }}>{t.sub}</Text> : null}
    </View>
  );
}

function Curve({ fortune, today }: { fortune: number; today: string }) {
  const id = useGid('curve');
  const W = 320, H = 120, padB = 18;
  const { mu, sd } = model(today);
  const X = (lg: number) => ((lg - LO) / (HI - LO)) * W;
  const pts: string[] = [];
  for (let i = 0; i <= 64; i++) { const lg = LO + (i / 64) * (HI - LO); const y = Math.exp(-0.5 * ((lg - mu) / sd) ** 2); pts.push(`${X(lg).toFixed(1)},${(H - padB - y * (H - padB - 10)).toFixed(1)}`); }
  const line = 'M' + pts.join(' L');
  const area = `${line} L${W},${H - padB} L0,${H - padB} Z`;
  const you = Math.max(LO, Math.min(HI, Math.log10(Math.max(1000, fortune))));
  const yy = H - padB - Math.exp(-0.5 * ((you - mu) / sd) ** 2) * (H - padB - 10);
  const ticks: [number, string][] = [[3, '$0'], [5, '$100K'], [6, '$1M'], [9, '$1B'], [12, '$1T']];
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} testID="journey-curve">
      <Defs><SvgLinear id={id} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor={C.glowA} stopOpacity={0.45} /><Stop offset="1" stopColor={C.glowA} stopOpacity={0.02} /></SvgLinear></Defs>
      <Path d={area} fill={`url(#${id})`} />
      <Path d={line} fill="none" stroke={C.glowA} strokeWidth={2.2} />
      <Line x1={0} x2={W} y1={H - padB} y2={H - padB} stroke="rgba(255,255,255,0.18)" strokeWidth={1} />
      {ticks.map(([lg, l]) => <SvgText key={l} x={Math.min(W - 8, Math.max(8, X(lg)))} y={H - 4} fill={C.textDim} fontSize={9.5} fontFamily={F.bold} textAnchor="middle">{l}</SvgText>)}
      <Line x1={X(you)} x2={X(you)} y1={yy} y2={H - padB} stroke={C.glowB} strokeWidth={2} strokeDasharray="3 3" />
      <Circle cx={X(you)} cy={yy} r={5.5} fill={C.glowB} stroke="#fff" strokeWidth={1.5} />
      <SvgText x={Math.min(W - 14, Math.max(14, X(you)))} y={Math.max(10, yy - 10)} fill={C.glowB} fontSize={11} fontFamily={F.hud} textAnchor="middle">You</SvgText>
    </Svg>
  );
}

function RunLog({ today }: { today: string }) {
  const g = useStore((s) => s.game);
  const rec = g.daily.history[today];
  const live = g.run && g.run.mode === 'daily' && g.run.date === today ? g.run : null;
  // launch day: a Daily Run played / started before the update stays a 10-question run log
  const ladder = isLadderDay(today) && !(rec && !rec.ladder) && !(live && !live.ladder);
  const n = ladder ? 6 : dailyLength(today);
  const ids = ladder ? dailyLadder(today).ids : dailyItemIds(today);
  const rows = Array.from({ length: n }, (_, i) => {
    const r = rec?.log?.[i] ?? (live?.guesses[i] ? { itemId: live.guesses[i].itemId, correct: live.guesses[i].correct, earned: live.guesses[i].earned, points: live.guesses[i].points, timedOut: live.guesses[i].timedOut } : null);
    return { i, r, item: r ? ITEM_BY_ID[r.itemId] : null };
  });
  const played = rows.filter((x) => x.r).length;
  return (
    <NeonCard style={{ marginTop: 12 }} pad={12} testID="run-log">
      <Text style={{ fontFamily: F.hud, fontSize: 14, color: '#fff', marginBottom: 6 }}>{ladder ? tx('Daily Ladder Log') : tx('Daily Run Log')} <Text style={{ color: C.textDim, fontFamily: F.bold, fontSize: 12 }}>({n} {ladder ? tx('Steps') : tx('Questions')})</Text></Text>
      {rec && !rec.log ? <Text style={{ fontFamily: F.body, fontSize: 12, color: C.textDim }}>{tx('Played before run logs were recorded: {n} points.', { n: rec.points })}</Text> : null}
      {rows.map(({ i, r, item }) => {
        const col = !r ? 'rgba(185,192,224,0.45)' : r.correct ? C.win : C.lose;
        return (
          <View key={i} testID={`log-q${i + 1}`} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 4 }}>
            <View style={{ alignItems: 'center', width: 26 }}>
              {i > 0 && <View style={{ position: 'absolute', top: -10, width: 2, height: 10, backgroundColor: i <= played ? hexA(C.glowA, 0.6) : 'rgba(255,255,255,0.12)' }} />}
              <View style={[{ width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: col, alignItems: 'center', justifyContent: 'center', backgroundColor: r ? hexA(col, 0.15) : 'transparent' }, r ? boxGlow(col, 6, 0.6) : null]}>
                {r ? <Icon name={r.correct ? 'check' : 'cross'} size={12} color={col} stroke={3} /> : <Text style={{ color: C.textDim, fontSize: 9, fontFamily: F.hud }}>{i + 1}</Text>}
              </View>
            </View>
            <Text numberOfLines={1} style={{ flex: 1, marginLeft: 8, fontFamily: F.bold, fontSize: 12.5, color: r ? '#fff' : C.textDim }}>Q{i + 1}{item ? ` · ${item.name}` : ''}</Text>
            <Text style={{ fontFamily: F.hud, fontSize: 12.5, color: !r ? C.textDim : r.correct ? C.win : C.lose }}>{!r ? '…' : r.correct ? `+${formatShort(r.earned)}` : `${r.timedOut ? tx('Time') + ' ' : ''}${tx('{n} pts', { n: (r as any).points < 0 ? (r as any).points : 0 })}`}</Text>
          </View>
        );
      })}
      {ids.length !== n ? null : null}
    </NeonCard>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={[{ width: '30%', flexGrow: 1, backgroundColor: C.card, borderRadius: 14, borderWidth: 1, borderColor: hexA(C.glowA, 0.35), alignItems: 'center', paddingVertical: 10 }]}>
      <Text numberOfLines={1} style={{ fontFamily: F.display, fontSize: value.length > 9 ? 13 : value.length > 7 ? 15 : 18, color: '#fff' }}>{value}</Text>
      <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, textAlign: 'center', marginTop: 1 }}>{label}</Text>
    </View>
  );
}
