import React from 'react';
import { Text } from 'react-native';
import { ScreenShell } from '../ui/Shell';
import { useStore } from '../store/game';
import { PRIVACY, TERMS, CREDITS } from '../legal/texts';
import { C, F } from '../ui/theme';
import { NeonCard } from '../ui/neon/kit';
import { t } from '../i18n';

export function LegalScreen() {
  const doc = useStore((s) => s.ui.legalDoc);
  const title = doc === 'privacy' ? t('Privacy Policy') : doc === 'terms' ? t('Terms of Use') : t('Credits');
  const text = doc === 'privacy' ? PRIVACY : doc === 'terms' ? TERMS : CREDITS;
  return (
    <ScreenShell title={title} titleSize={22} testID="screen-legal" scroll right={<></>}>
      <NeonCard color={C.glowA} glow={false}><Text style={{ fontFamily: F.body, fontSize: 14, lineHeight: 21, color: C.text }} testID="legal-text">{text}</Text></NeonCard>
    </ScreenShell>
  );
}
