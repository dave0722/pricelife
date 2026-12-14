/**
 * MINI GAMES (David, Nov 25 2026 7:46 AM): Road to Riches is the main mode on Home; every other game lives here:
 * the Daily Price Ladder (or the Daily Run on non-ladder days), Higher or Lower, Showdown 1v1 and the Archive.
 */
import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useWindowDimensions } from '../ui/frame';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStore, actions, go, back } from '../store/game';
import { isLadderDay } from '../game/ladderRules';
import { dailyStatus, ladderStreak, todayLadderMarks } from '../game/state';
import { holSession, resumeTitle, sessionFor, sessionLeftMs } from '../game/resume';
import { nyDateKey } from '../game/time';
import { now } from '../store/clock';
import { useSd } from '../showdown/store';
import { C, F } from '../ui/theme';
import { Sky, TopBar, NeonButton, textGlow } from '../ui/neon/kit';
import { BackButton } from '../ui/components';
import { LadderTile } from './MapScreen';
import { t as tx } from '../i18n';

export function MiniGamesScreen() {
  const ins = useSafeAreaInsets();
  const { height: H } = useWindowDimensions();
  const g = useStore((s) => s.game);
  const today = nyDateKey(now());
  const ladderOn = isLadderDay(today);
  const status = dailyStatus(g, now());
  const t = now();
  const hol = holSession(g);
  const holTitle = hol ? `${tx('High/Low')} · ${resumeTitle(hol.remainingMs)}` : tx('Higher or Lower');
  const sdLive = useSd((s) => s.match?.status === 'live');
  const doneTitle = tx('Done · {n} pts', { n: g.daily.history[today]?.points ?? 0 });
  const dailyLeft = sessionLeftMs(g, 'daily', t);
  return (
    <View testID="screen-minigames" style={{ flex: 1 }}>
      <Sky />
      {/* back to the previous screen (the Road menu, Home, ...): David, Nov 25 6:26 PM */}
      <TopBar left={<BackButton testID="minigames-back" onPress={() => { if (!back()) go('map', { reset: true }); }} />} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: ins.bottom + 24 }}>
        <Text style={[{ fontFamily: F.black, fontSize: 30, color: '#fff', textAlign: 'center', marginTop: 4 }, textGlow(C.glowA, 12, 0.9)]}>{tx('MINI GAMES')}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.textDim, textAlign: 'center', marginBottom: 6 }}>{tx('Every game pays into the same fortune and moves you down the Road to Riches.')}</Text>
        {/* the ladder takes the top slot: Price Ride is reached from Road to Riches on Home only (David, Nov 25 10:38 PM) */}
        {ladderOn
          ? <View style={{ marginTop: 10 }}><LadderTile small={H < 700} status={status} points={g.daily.history[today]?.points ?? null} doneTitle={doneTitle} leftMs={dailyLeft} marks={todayLadderMarks(g, now())} streak={ladderStreak(g, now())} /></View>
          : <NeonButton testID="btn-daily" style={{ marginTop: 10 }} size="lg" icon={status === 'done' ? undefined : 'play'} variant={status === 'done' ? 'ghost' : 'magenta'} disabled={status === 'done'}
              title={status === 'done' ? doneTitle : status === 'in-progress' ? resumeTitle(dailyLeft) : tx('Play Daily Run')} onPress={() => actions.startRun('daily')} />}
        <NeonButton testID="nav-hol" style={{ marginTop: 12 }} variant="green" icon="updown" title={holTitle} onPress={() => go('hol')} />
        <NeonButton testID="nav-showdown" style={{ marginTop: 12 }} variant="gold" icon="bolt" title={sdLive ? tx('Rejoin 1v1') : tx('Showdown 1v1')} onPress={() => go('showdown')} />
        <NeonButton testID="nav-archive" style={{ marginTop: 12 }} variant="ghost" icon="archive" title={tx('Archive')} onPress={() => go('archive')} />
        {/* t938u (David): no World button in Mini Games; World is on Home, in Road to Riches and in the World pause menu */}
      </ScrollView>
    </View>
  );
}
