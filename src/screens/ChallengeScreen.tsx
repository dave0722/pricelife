import React from 'react';
import { View, Text } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore, actions } from '../store/game';
import { dailyNumber } from '../game/share';
import { dailyLength } from '../game/daily';
import { maxPointsFor, QUESTION_SECONDS } from '../game/scoring';
import { nyDateKey } from '../game/time';
import { now } from '../store/clock';
import { C, F } from '../ui/theme';
import { NeonCard, NeonButton, NeonText } from '../ui/neon/kit';
import { Pop, Float, PulseRing } from '../ui/neon/motion';
import { IconBadge } from '../ui/neon/kit';
import { useBottomInset } from '../ui/bottomInset';
import { t as tx } from '../i18n';

const WHY: Record<string, string> = {
  invalid: "That challenge link looks broken.",
  future: tx("That day's prices aren't out yet. No peeking!"),
  'too-old': tx('That challenge is from before PriceLife launched.'),
};

/** Landing page for a friend's challenge link (?c=date&s=points&n=name). Everything is client-side. */
export function ChallengeScreen() {
  const ui = useStore((s) => s.ui);
  const bottom = useBottomInset(); // safe area / Netlify corner badge
  const c = ui.challenge;
  const today = nyDateKey(now());
  const accept = () => { actions.acceptChallenge(); };
  return (
    <ScreenShell title={tx('Challenge!')} titleColor={C.glowB} onBack={false} footer={150} testID="screen-challenge">
      <View style={{ flex: 1, justifyContent: 'center', paddingBottom: 60 + bottom }}>
        <Pop>
          <NeonCard color={C.glowB} style={{ alignItems: 'center', padding: 18 }}>
            {c ? (
              <>
                <Float amp={4}><View style={{ alignItems: 'center', justifyContent: 'center' }}><PulseRing color={C.glowB} size={64} /><IconBadge name="trophy" color={C.gold} size={56} /></View></Float>
                <Text style={{ fontFamily: F.hud, fontSize: 12, letterSpacing: 2, color: C.glowA, marginTop: 10 }} testID="challenge-number">PRICELIFE #{dailyNumber(c.date)}</Text>
                <NeonText size={24} style={{ marginTop: 8 }} testID="challenge-headline">
                  {c.name ? tx('{name} challenges you!', { name: c.name }) : tx('A friend challenges you!')}
                </NeonText>
                {c.points != null && <Text style={{ fontFamily: F.black, fontSize: 30, color: C.gold, marginTop: 8 }} testID="challenge-score">{c.points} / {maxPointsFor(dailyLength(c.date))}</Text>}
                <Text style={{ fontFamily: F.body, fontSize: 14, color: C.text, textAlign: 'center', marginTop: 10, lineHeight: 20 }}>
                  {tx('Same {n} items, 6 price choices, {s} seconds each.', { n: dailyLength(c.date), s: QUESTION_SECONDS })} {c.date === today ? tx("It's today's daily!") : tx('From {date} (archive, no streak).', { date: c.date })}
                </Text>
                <NeonButton testID="btn-accept-challenge" title={c.points != null ? tx('Beat That Score') : tx('Play It')} icon="play" pulse style={{ marginTop: 16, alignSelf: 'stretch' }} onPress={accept} />
              </>
            ) : (
              <>
                <NeonText size={22} color={C.lose} testID="challenge-error">{WHY[ui.challengeError ?? 'invalid'] ?? WHY.invalid}</NeonText>
                <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, textAlign: 'center', marginTop: 8 }}>{tx("You can still play today's daily.")}</Text>
              </>
            )}
            <NeonButton testID="btn-skip-challenge" title={c ? tx('Not now') : tx('Go to game')} variant="ghost" size="sm" style={{ marginTop: 12, alignSelf: 'stretch' }} onPress={() => actions.dismissChallenge()} />
          </NeonCard>
        </Pop>
      </View>
    </ScreenShell>
  );
}
