import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions } from '../store/game';
import { archiveDates, dailyNumber } from '../game/share';
import { nyDateKey } from '../game/time';
import { resumeTitle, sessionFor, sessionLeftMs } from '../game/resume';
import { dailyLength } from '../game/daily';
import { maxPointsFor } from '../game/scoring';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { NeonCard } from '../ui/neon/kit';
import { Icon } from '../ui/neon/icons';
import { boxGlow, hexA } from '../ui/neon/glow';
import { SPRING, web } from '../ui/neon/motion';
import { t as tx } from '../i18n';

/** Past daily sets, newest first. Replays use the same items and choices as that day but never touch the streak. */
export function ArchiveScreen() {
  const g = useStore((s) => s.game);
  const today = nyDateKey(now());
  const dates = archiveDates(today);
  const blocked = false;
  const parked = sessionFor(g, 'archive');
  return (
    <ScreenShell title={tx('Archive')} titleIcon="archive" scroll footer={110} testID="screen-archive">
      <NeonCard color={C.glowA} glow={false} style={{ marginBottom: 12 }}>
        <Text style={{ fontFamily: F.body, fontSize: 13, color: C.text, textAlign: 'center', lineHeight: 19 }}>{tx("Replay any past daily: the same items everyone got that day. Archive runs don't count toward your streak.")}</Text>
        {blocked && <Text style={{ fontFamily: F.bodyHeavy, fontSize: 12, color: C.gold, textAlign: 'center', marginTop: 6 }} testID="archive-blocked">{tx("Finish today's daily run first.")}</Text>}
      </NeonCard>
      {dates.length === 0 && <NeonCard><Text style={{ fontFamily: F.body, color: C.text, textAlign: 'center' }} testID="archive-empty">{tx('No past days yet. Come back tomorrow!')}</Text></NeonCard>}
      {dates.map((d) => {
        const rec = g.archive?.[d] ?? null;
        const day = g.daily.history[d]; const played = !!day;
        const max = maxPointsFor(dailyLength(d));
        const resuming = parked && parked.date === d;
        const col = rec || played || resuming ? C.glowA : C.glowB;
        const left = resuming ? sessionLeftMs(g, 'archive', now()) : null;
        const cta = resuming ? resumeTitle(left).toUpperCase() : tx('PLAY');
        return (
          <Pressable key={d} testID={`archive-${d}`} accessibilityRole="button" accessibilityLabel={resuming ? tx('Resume daily number {n}, {date}', { n: dailyNumber(d), date: d }) : tx('Play daily number {n}, {date}', { n: dailyNumber(d), date: d })}
            disabled={blocked} onPress={() => actions.startRun('archive', { date: d })}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.card, borderRadius: 14, borderWidth: 1.5, borderColor: hexA(col, 0.7), paddingVertical: 12, paddingHorizontal: 14, marginBottom: 10, opacity: blocked ? 0.5 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] }, boxGlow(col, pressed ? 14 : 6, pressed ? 0.7 : 0.35), web ? ({ transition: `transform 260ms ${SPRING.bouncy}, box-shadow 200ms ease-out` } as any) : null]}>
            <View style={{ width: 62 }}><Text style={{ fontFamily: F.black, fontSize: 15, color: C.gold }}>#{dailyNumber(d)}</Text></View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 15, color: C.text }}>{d}</Text>
              <Text numberOfLines={1} style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, marginTop: 2 }}>{rec ? (rec.plays === 1 ? tx('Best {b}/{max} · 1 play', { b: rec.best, max }) : tx('Best {b}/{max} · {n} plays', { b: rec.best, max, n: rec.plays })) : played ? tx('Played on the day · {p}/{max}', { p: (day as any).points ?? '', max }) : tx('Not played yet · {n} questions', { n: dailyLength(d) })}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Text style={{ fontFamily: F.hud, fontSize: 11, letterSpacing: 1, color: C.glowA }}>{cta}</Text>
              <Icon name="play" size={14} color={C.glowA} />
            </View>
          </Pressable>
        );
      })}
    </ScreenShell>
  );
}
