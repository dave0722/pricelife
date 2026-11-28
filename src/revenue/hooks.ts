/**
 * Revenue hook. The app is still free: ads are wired but the AdSense flag stays OFF,
 * so nothing here collects data or touches the network in production today.
 *
 * Natural breaks (after a finished run or 1v1 result) call `revenue.afterScoreBreak(...)`,
 * which shows an interstitial only after every three finished games (all modes combined), never mid-round
 * or after a rematch. A reserved bottom-anchor slot sits above the tab bar on menu screens.
 * Both are no-ops until the flag is on or `?adsMock=` is set.
 * Implement a `RevenueProvider` and pass it to `setRevenueProvider()` only if you need
 * to swap the default AdSense path. Update docs/PRIVACY.md, the in-game policy, a CMP,
 * store privacy labels and the age rating before enabling ads.
 */
import { showInterstitial, showRewardAd, initAds, hydrateAdsCadence, isAdsMock, adsLive, type InterstitialPlacement, type RewardPlacement, type AdBreakStatus } from './ads';

export type RevenueEvent =
  | { type: 'app_open' }
  | { type: 'run_finished'; mode: 'daily' | 'practice' | 'archive'; points: number }
  | { type: 'tier_upgrade'; tier: string }
  | { type: 'showdown_finished' };

export interface RevenueProvider {
  onEvent(e: RevenueEvent): void;
  /** Return true if an optional placement (e.g. a rewarded bonus offer) may be shown now. */
  canOffer(placement: 'summary_bonus' | 'shop'): boolean;
  afterScoreBreak?(placement: InterstitialPlacement): Promise<AdBreakStatus>;
  showReward?(placement: RewardPlacement): Promise<AdBreakStatus>;
}

const noop: RevenueProvider = {
  onEvent() {},
  canOffer(p) { return p === 'summary_bonus' && (adsLive() || isAdsMock()); },
  afterScoreBreak: (placement) => showInterstitial(placement),
  showReward: (placement) => showRewardAd(placement),
};
let provider: RevenueProvider = noop;

export function setRevenueProvider(p: RevenueProvider) { provider = p; }
export const revenue = {
  onEvent(e: RevenueEvent) { try { provider.onEvent(e); } catch {} },
  canOffer(p: 'summary_bonus' | 'shop') { try { return provider.canOffer(p); } catch { return false; } },
  afterScoreBreak(placement: InterstitialPlacement): Promise<AdBreakStatus> {
    try {
      return Promise.resolve(provider.afterScoreBreak ? provider.afterScoreBreak(placement) : showInterstitial(placement))
        .catch(() => 'error' as AdBreakStatus);
    } catch {
      return Promise.resolve('error');
    }
  },
  showReward(placement: RewardPlacement): Promise<AdBreakStatus> {
    try {
      return Promise.resolve(provider.showReward ? provider.showReward(placement) : showRewardAd(placement))
        .catch(() => 'error' as AdBreakStatus);
    } catch {
      return Promise.resolve('error');
    }
  },
  init() { try { initAds(); hydrateAdsCadence(); } catch {} },
};
