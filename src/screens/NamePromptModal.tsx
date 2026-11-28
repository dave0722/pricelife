import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Body } from '../ui/components';
import { C, F } from '../ui/theme';
import { NeonButton, NeonCard, textGlow, hexA } from '../ui/neon/kit';
import {
  NAME_PROMPT_ADD, NAME_PROMPT_HEADLINE, NAME_PROMPT_LATER,
  dismissNamePrompt, markNamePromptShown,
} from '../leaderboard/namePrompt';
import { sfx } from '../ui/feedback';
import { t } from '../i18n';

export function NamePromptModal({ onAddName, onLater }: { onAddName: () => void; onLater?: () => void }) {
  const later = () => { sfx('tap'); dismissNamePrompt(); onLater?.(); };
  const add = () => { sfx('tap'); markNamePromptShown(); onAddName(); };
  return (
    <View testID="lb-name-prompt" accessibilityViewIsModal accessibilityRole="alert" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(3,4,20,0.82)', justifyContent: 'center', paddingHorizontal: 22, zIndex: 60 }}>
      <Pressable testID="btn-name-prompt-backdrop" onPress={later} style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }} />
      <NeonCard color={C.gold} pad={18} testID="lb-name-prompt-card">
        <Text testID="lb-name-prompt-headline" style={[{ fontFamily: F.display, fontSize: 22, color: '#fff', textAlign: 'center', lineHeight: 28 }, textGlow(C.gold, 12, 0.8)]}>
          {NAME_PROMPT_HEADLINE}
        </Text>
        <Body size={13} style={{ color: C.textDim, textAlign: 'center', marginTop: 10, marginBottom: 16, lineHeight: 19 }}>
          {t('Pick a unique name so friends can find you. Don’t use your real full name.')}
        </Body>
        <NeonButton testID="btn-name-prompt-add" size="md" variant="gold" title={NAME_PROMPT_ADD} onPress={add} />
        <Pressable testID="btn-name-prompt-later" accessibilityRole="button" onPress={later} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 4, borderRadius: 12, borderWidth: 1, borderColor: hexA(C.glowA, 0.35) }}>
          <Body heavy size={14} style={{ color: C.textDim }}>{NAME_PROMPT_LATER}</Body>
        </Pressable>
      </NeonCard>
    </View>
  );
}
