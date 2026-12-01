/**
 * Head-to-head result for a friend challenge (Nov 29 2026, "clean but punchy"): one huge WIN / LOSE / TIE, score vs
 * score, and ONE clear call to action (Challenge back = the share card + a link with this player's score). A quiet
 * text link continues to the normal result. Real scores only: the friend's number is the one in their link.
 */
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { C, F } from '../ui/theme';
import { NeonButton, textGlow } from '../ui/neon/kit';
import { Pop } from '../ui/neon/motion';
import { sfx } from '../ui/feedback';
import type { ShowdownOutcome } from '../game/share';
import { t } from '../i18n';

export function HeadToHead({ outcome, me, them, opponent, tag, onChallengeBack, onContinue, continueLabel, detail, testID = 'h2h' }: {
  outcome: ShowdownOutcome; me: number; them: number; opponent: string | null; tag: string;
  onChallengeBack: () => Promise<unknown> | void; onContinue: () => void; continueLabel?: string; testID?: string; /** one short breakdown line under the scores, e.g. "Avg 8% off · 42/50 coins" */ detail?: string;
}) {
  const [busy, setBusy] = useState(false);
  const col = outcome === 'win' ? C.win : outcome === 'loss' ? C.lose : C.gold;
  const head = outcome === 'win' ? t('YOU WIN') : outcome === 'loss' ? t('YOU LOSE') : t("IT'S A TIE");
  const opp = (opponent || '').trim() || t('Your friend');
  return (
    <View testID={testID} style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22 }}>
      <Text style={{ fontFamily: F.hud, fontSize: 12, letterSpacing: 3, color: C.textDim }}>{tag.toUpperCase()}</Text>
      <Pop from={0.6} ms={520}>
        <Text testID={`${testID}-outcome`} numberOfLines={1} adjustsFontSizeToFit style={[{ fontFamily: F.black, fontSize: head.length > 9 ? 44 : head.length > 7 ? 52 : 64, lineHeight: head.length > 9 ? 56 : 76, color: col, marginTop: 18, paddingHorizontal: 8, textAlign: 'center' }, textGlow(col, 18, 0.9)]}>{head}</Text>
      </Pop>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', marginTop: 26, gap: 18 }}>
        <Side n={me} label={t('You')} color="#fff" testID={`${testID}-me`} />
        <Text style={{ fontFamily: F.hud, fontSize: 16, color: C.textDim, paddingBottom: 26 }}>{t('VS')}</Text>
        <Side n={them} label={opp} color={C.textDim} testID={`${testID}-them`} />
      </View>
      {detail ? <Text testID={`${testID}-detail`} style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: C.textDim, marginTop: 14, textAlign: 'center' }}>{detail}</Text> : null}
      <NeonButton testID={`${testID}-challenge-back`} title={t('Challenge back')} icon="bolt" variant={outcome === 'loss' ? 'magenta' : 'green'} pulse disabled={busy}
        style={{ alignSelf: 'stretch', marginTop: 40 }}
        onPress={async () => { sfx('tap'); setBusy(true); try { await onChallengeBack(); } finally { setBusy(false); } }} />
      <Pressable testID={`${testID}-continue`} accessibilityRole="button" onPress={() => { sfx('tap'); onContinue(); }} hitSlop={10} style={{ marginTop: 18, padding: 6 }}>
        <Text style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: C.textDim, textDecorationLine: 'underline' }}>{continueLabel ?? t('Continue')}</Text>
      </Pressable>
    </View>
  );
}

function Side({ n, label, color, testID }: { n: number; label: string; color: string; testID: string }) {
  return (
    <View style={{ alignItems: 'center', minWidth: 96 }}>
      <Text testID={testID} style={[{ fontFamily: F.display, fontSize: 48, lineHeight: 56, color }, textGlow(color === '#fff' ? C.glowA : color, 8, 0.5)]}>{n}</Text>
      <Text numberOfLines={1} style={{ fontFamily: F.bodyHeavy, fontSize: 13, color: C.textDim, marginTop: 2, maxWidth: 120 }}>{label}</Text>
    </View>
  );
}
