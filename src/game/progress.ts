/**
 * One shared status for Home, Profile and Journey: fortune, wealth tier, ride, outfit and the header coin label
 * all come from the same save fields (fortune for cash/ride/tier; daily points for outfit and XP level).
 */
import type { SaveState } from './state';
import { compactCoins, fortuneLabel, formatMoney, formatShort } from './format';
import { TIERS, Tier, TravelMode, TRAVEL_LABEL, TRAVEL_MODES, tierFor, nextTier, tierProgress, travelModeFor, nextTravel, travelIndexFor, rideIndexFor, perPointLabel } from './tiers';
import { outfitFor, levelInfo } from '../ui/neon/player';
import { t } from '../i18n';

export interface PlayerStatus {
  fortune: number;
  /** Header chip text (no $): "0", "21,850", "185K". */
  coins: string;
  /** Profile / Journey money text: "$0", "$21,850", "$185K". */
  coinsLabel: string;
  tier: Tier;
  next: Tier | null;
  progress: number;
  perPoint: string;
  nextGoal: string;
  mode: TravelMode;
  rideLabel: string;
  nextRide: (typeof TRAVEL_MODES)[number] | null;
  rideFrac: number;
  nextRideText: string;
  outfit: number;
  level: ReturnType<typeof levelInfo>;
  /** Highest milestone reached (never below the current fortune's tier). */
  topMilestone: string;
}

/** The one selector every screen should use for "where is this player on the road?". */
export function playerStatus(s: Pick<SaveState, 'fortune' | 'stats' | 'highestTierSeen'> & { rideFloor?: number }): PlayerStatus {
  const fortune = Number.isFinite(s.fortune) && s.fortune > 0 ? s.fortune : 0;
  const tier = tierFor(fortune);
  const next = nextTier(fortune);
  const mi = rideIndexFor(fortune, s.rideFloor); // never below a ride an older save had (rides respaced Nov 22 9:25 PM)
  const mode = TRAVEL_MODES[mi].mode;
  const nextRide = TRAVEL_MODES[mi + 1] ?? null;
  const lo = TRAVEL_MODES[mi].threshold;
  const hi = nextRide ? nextRide.threshold : lo;
  const rideFrac = nextRide ? Math.max(0, Math.min(1, (fortune - lo) / Math.max(1, hi - lo))) : 1;
  const seen = Math.max(0, Math.min(TIERS.length - 1, Math.max(s.highestTierSeen ?? 0, tier.index)));
  return {
    fortune,
    coins: compactCoins(fortune),
    coinsLabel: fortuneLabel(fortune),
    tier,
    next,
    progress: next ? tierProgress(fortune) : 1,
    perPoint: perPointLabel(tier, fortune),
    nextGoal: next ? t('Next: {name} at {amount}', { name: next.name, amount: formatMoney(next.threshold) }) : t('Top of the road. Keep growing!'),
    mode,
    rideLabel: TRAVEL_LABEL[mode],
    nextRide,
    rideFrac,
    nextRideText: nextRide ? t('Next: {name} at {amount}', { name: TRAVEL_LABEL[nextRide.mode], amount: formatShort(nextRide.threshold) }) : t('Top ride unlocked!'),
    outfit: outfitFor(s),
    level: levelInfo(s.stats.dailyPoints ?? 0),
    topMilestone: TIERS[seen].name,
  };
}
