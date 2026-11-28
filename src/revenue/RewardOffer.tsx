/**
 * Optional "Watch ad: 2x points" control. The bonus is applied only after showReward
 * resolves to `viewed` (or immediately in mock mode). Unavailable / dismissed ads
 * grant nothing.
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { NeonButton } from '../ui/neon/kit';
import { C, F } from '../ui/theme';
import { formatMoney } from '../game/format';
import { revenue } from './hooks';
import { adsLive, isAdsMock, type RewardPlacement, type AdBreakStatus } from './ads';
import { t as tx } from '../i18n';

export type RewardOfferState = 'idle' | 'loading' | 'claimed' | 'unavailable';

export function canShowRewardOffer(): boolean {
  return adsLive() || isAdsMock();
}

export function RewardOffer({
  placement, available, claimed, bonusPoints, bonusEarned, onViewed, testID = 'btn-reward-2x',
}: {
  placement: RewardPlacement;
  available: boolean;
  claimed: boolean;
  bonusPoints?: number;
  bonusEarned?: number;
  onViewed: () => Promise<boolean> | boolean;
  testID?: string;
}) {
  const [state, setState] = useState<RewardOfferState>(claimed ? 'claimed' : 'idle');
  const [fail, setFail] = useState<AdBreakStatus | null>(null);
  if (!canShowRewardOffer()) return null;
  if (!available && state !== 'claimed') return null;

  if (state === 'claimed' || claimed) {
    const pts = bonusPoints ?? 0;
    return (
      <View testID="reward-claimed" style={{ marginTop: 10, alignItems: 'center' }}>
        <Text style={{ fontFamily: F.bodyHeavy, fontSize: 14, color: C.win, textAlign: 'center' }}>
          {tx('2x applied! +{n} pts', { n: pts })}{bonusEarned != null && bonusEarned > 0 ? ' · ' + tx('+{amount} wealth', { amount: formatMoney(bonusEarned) }) : ''}
        </Text>
      </View>
    );
  }
  if (state === 'unavailable') {
    return (
      <View testID="reward-unavailable" style={{ marginTop: 10, alignItems: 'center' }}>
        <Text style={{ fontFamily: F.body, fontSize: 13, color: C.textDim, textAlign: 'center' }}>
          {fail === 'dismissed' ? 'Ad not available' : 'Ad not available'}
        </Text>
      </View>
    );
  }
  return (
    <NeonButton
      testID={testID}
      title={state === 'loading' ? 'Loading ad…' : 'Watch ad: 2x points'}
      icon="play"
      variant="gold"
      size="md"
      disabled={state === 'loading'}
      style={{ marginTop: 10 }}
      onPress={async () => {
        if (state !== 'idle') return;
        setState('loading');
        const status = await revenue.showReward(placement);
        if (status === 'viewed') {
          const ok = await Promise.resolve(onViewed());
          setState(ok ? 'claimed' : 'unavailable');
          if (!ok) setFail('error');
        } else {
          setFail(status);
          setState('unavailable');
        }
      }}
    />
  );
}
