import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions } from '../store/game';
import { dailyNumber } from '../game/share';
import { isLadderDay, ladderNumber } from '../game/ladderRules';
import { nyDateKey } from '../game/time';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { NeonButton, NeonText, textGlow } from '../ui/neon/kit';
import { Pop } from '../ui/neon/motion';
import { sfx } from '../ui/feedback';
import { useBottomInset } from '../ui/bottomInset';
import { t as tx } from '../i18n';

const WHY: Record<string, string> = {
  invalid: tx('That challenge link looks broken.'),
  future: tx("That day's prices aren't out yet. No peeking!"),
  'too-old': tx('That challenge is from before PriceLife launched.'),
};

/**
 * Landing page for a friend's challenge link, after the Title (Nov 29 2026, "clean but punchy"): their score huge,
 * one line saying who and which game, one short punch line, ONE button. Daily sets (?c=date&s=&n=) and Higher or Lower
 * chains (?h=seed&s=&n=). Everything is client-side; the score shown is exactly the one in the link.
 */
export function ChallengeScreen() {
  const ui = useStore((s) => s.ui);
  const bottom = useBottomInset();
  const c = ui.challenge; const h = ui.holChallenge; const rd = ui.roadChallenge;
  const today = nyDateKey(now());
  const name = (rd?.name ?? h?.name ?? c?.name) || null;
  const points = rd ? rd.points : h ? h.points : c ? c.points : null;
  const game = rd ? tx('Road to Riches · score') : h ? tx('Higher or Lower') : c ? (isLadderDay(c.date) ? tx('Daily Ladder #{n}', { n: ladderNumber(c.date) }) : `Daily #${dailyNumber(c.date)}`) : '';
  const ok = !!(rd || h || c);
  return (
    <ScreenShell title={tx('Challenge!')} titleColor={C.glowB} onBack={false} footer={150} testID="screen-challenge">
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 22, paddingBottom: 60 + bottom }}>
        {ok ? (
          <>
            <Text testID="challenge-number" style={{ fontFamily: F.hud, fontSize: 12, letterSpacing: 3, color: C.textDim }}>{game.toUpperCase()}</Text>
            <Text testID="challenge-headline" style={{ fontFamily: F.bodyHeavy, fontSize: 18, color: '#fff', marginTop: 16, textAlign: 'center' }}>
              {name ? tx('{name} scored', { name }) : tx('Your friend scored')}
            </Text>
            <Pop from={0.6} ms={520}>
              <Text testID="challenge-score" style={[{ fontFamily: F.black, fontSize: points != null ? 110 : 56, lineHeight: points != null ? 124 : 66, color: C.gold, textAlign: 'center' }, textGlow(C.gold, 22, 0.9)]}>
                {points != null ? points : '?'}
              </Text>
            </Pop>
            <NeonText size={26} color={C.glowB} style={{ marginTop: 6 }}>{tx('Think you can beat that?')}</NeonText>
            {rd ? <Text testID="challenge-note" style={{ fontFamily: F.body, fontSize: 12, color: C.textDim, marginTop: 8, textAlign: 'center' }}>{tx('Same road, same ride. Score = how close you guess + coins grabbed.')}</Text> : null}
            {c && !h && !rd && c.date !== today ? <Text testID="challenge-note" style={{ fontFamily: F.body, fontSize: 12, color: C.textDim, marginTop: 8, textAlign: 'center' }}>{isLadderDay(c.date) ? tx("That ladder has closed. Play today's instead.") : tx('From {date} (archive, no streak).', { date: c.date })}</Text> : null}
            <NeonButton testID="btn-accept-challenge" title={tx('Beat it')} icon="play" variant="magenta" pulse style={{ marginTop: 36, alignSelf: 'stretch' }} onPress={() => { sfx('whoosh'); actions.acceptChallenge(); }} />
          </>
        ) : (
          <>
            <NeonText size={22} color={C.lose} testID="challenge-error">{WHY[ui.challengeError ?? 'invalid'] ?? WHY.invalid}</NeonText>
            <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, textAlign: 'center', marginTop: 8 }}>{tx("You can still play today's daily.")}</Text>
          </>
        )}
        <Pressable testID="btn-skip-challenge" accessibilityRole="button" onPress={() => actions.dismissChallenge()} hitSlop={10} style={{ marginTop: 18, padding: 6 }}>
          <Text style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: C.textDim, textDecorationLine: 'underline' }}>{ok ? tx('Not now') : tx('Go to game')}</Text>
        </Pressable>
      </View>
    </ScreenShell>
  );
}
