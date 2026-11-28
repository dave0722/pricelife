import React from 'react';
import { View, Text } from 'react-native';
import { C, F } from './theme';
import { Slam } from './neon/motion';
import { boxGlow, hexA, textGlow } from './neon/glow';
import { formatShort } from '../game/format';
import { RIGHT_BONUS_EVERY } from '../game/payouts';
import { t } from '../i18n';

/** The results-screen celebration for 5 right = 2x cash (payouts.ts rightBonusMult). Nothing when no multiplier hit. */
export function RightBonusPop({ mult, rights, earned, testID = 'right-bonus-pop' }: { mult: number; rights: number; earned: number; testID?: string }) {
  if (!(mult > 1)) return null;
  const hit = (mult - 1) * RIGHT_BONUS_EVERY;
  return (
    <Slam color={C.gold} delay={500} style={{ alignSelf: 'stretch', marginTop: 10 }}>
      <View testID={testID} accessibilityLabel={t('{n} RIGHT = {m}x CASH!', { n: hit, m: mult })} style={[{ alignItems: 'center', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, borderWidth: 2, borderColor: C.gold, backgroundColor: hexA(C.gold, 0.14) }, boxGlow(C.gold, 12, 0.7)]}>
        <Text style={[{ fontFamily: F.display, fontSize: 24, color: C.gold, letterSpacing: 0.5 }, textGlow(C.gold, 10, 0.9)]}>{t('{n} RIGHT = {m}x CASH!', { n: hit, m: mult })}</Text>
        <Text style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: '#fff', marginTop: 2 }}>
          {earned > 0 ? t('+{amount} bonus cash', { amount: formatShort(earned) }) : t('Bonus capped at the next ride')}{' · ' + t('{n} right', { n: rights })}
        </Text>
        {mult < 3 ? <Text style={{ fontFamily: F.body, fontSize: 11, color: C.textDim, marginTop: 2 }}>{t('Get {n} right for {m}x', { n: RIGHT_BONUS_EVERY * mult, m: mult + 1 })}</Text> : null}
      </View>
    </Slam>
  );
}
