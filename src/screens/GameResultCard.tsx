/**
 * Shared end-of-game essentials card (David, t435u / first-visit 9:38 AM):
 * mode-specific score block, optional "Make Profile" for new players (wealth
 * already auto-saves; hidden once they have a profile), Share + Home, and the
 * slim animated wealth bar.
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { C, F } from '../ui/theme';
import { NeonButton, NeonCard } from '../ui/neon/kit';
import { WealthBar } from '../ui/WealthBar';
import { FirstNamePrompt } from './FirstNamePrompt';
import { WEALTH_BAR_DELAY_MS } from '../game/wealthBar';
import { useStore } from '../store/game';
import { SAVE_SCORE_BUTTON, shouldShowSaveScoreButton } from '../game/firstVisit';
import { sfx } from '../ui/feedback';
import { t } from '../i18n';

export function GameResultCard({
  color,
  compact,
  tight,
  children,
  namePercentile,
  onNameVisibleChange,
  onShare,
  onHome,
  shareTestID = 'btn-share',
  homeTestID = 'btn-summary-continue',
  countdown,
  fortune,
  earned,
  potEmpty,
  shared,
  showShared = true,
  barDelay = WEALTH_BAR_DELAY_MS,
  testID = 'share-card',
  cardStyle,
}: {
  color: string;
  compact?: boolean;
  tight?: boolean;
  children: React.ReactNode;
  namePercentile: number | null;
  onNameVisibleChange?: (visible: boolean) => void;
  onShare: () => void | Promise<void>;
  onHome: () => void;
  shareTestID?: string;
  homeTestID?: string;
  countdown?: string | null;
  fortune: number;
  earned: number;
  potEmpty?: boolean;
  shared?: string | null;
  showShared?: boolean;
  barDelay?: number;
  testID?: string;
  cardStyle?: object;
}) {
  const profile = useStore((s) => s.game.profile);
  const canSave = shouldShowSaveScoreButton({ onboarded: profile.onboarded, nickname: profile.nickname });
  const [saveOpen, setSaveOpen] = useState(false);
  const prompt = !!(tight || saveOpen);
  const packed = !!(tight || (compact && prompt));
  const cardPad = packed ? 12 : compact ? 16 : 22;
  const setOpen = (v: boolean) => { setSaveOpen(v); onNameVisibleChange?.(v); };
  return (
    <NeonCard color={color} pad={cardPad} radius={24} style={[{ alignItems: 'center', alignSelf: 'stretch', flex: compact ? undefined : 1, justifyContent: 'center', paddingVertical: packed ? 10 : compact ? 16 : 28 }, cardStyle]} testID={testID}>
      {children}
      {canSave && !saveOpen ? (
        <NeonButton
          testID="btn-save-score"
          title={SAVE_SCORE_BUTTON}
          variant="gold"
          size={compact ? 'md' : 'lg'}
          style={{ alignSelf: 'stretch', marginTop: packed ? 10 : compact ? 14 : 20 }}
          onPress={() => { sfx('tap'); setOpen(true); }}
        />
      ) : null}
      {saveOpen ? (
        <FirstNamePrompt
          percentile={namePercentile}
          compact={!!compact}
          onClose={() => setOpen(false)}
        />
      ) : null}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: packed ? 10 : compact ? 16 : 28, alignSelf: 'stretch' }}>
        <NeonButton testID={shareTestID} title={t('Share')} variant="green" size={compact ? 'md' : 'lg'} style={{ flex: 1 }} onPress={() => { void onShare(); }} />
        <NeonButton testID={homeTestID} title={t('Home')} icon="home" size={compact ? 'md' : 'lg'} variant="ghost" style={{ flex: 1 }} onPress={onHome} />
      </View>
      <WealthBar fortune={fortune} earned={earned} compact={packed || compact} delay={barDelay} potEmpty={potEmpty} />
      {countdown && !packed ? <Text style={{ fontFamily: F.hud, fontSize: 10, letterSpacing: 1.5, color: C.textDim, textAlign: 'center', marginTop: compact ? 8 : 12 }} testID="next-daily">{countdown}</Text> : null}
      {showShared && shared ? <Text selectable testID="share-text" style={{ fontFamily: F.body, fontSize: 12, color: C.text, marginTop: 10, alignSelf: 'stretch', backgroundColor: 'rgba(255,255,255,0.06)', padding: 10, borderRadius: 10 }}>{shared}</Text> : null}
    </NeonCard>
  );
}
