/**
 * Game-progress snapshot carried with a save code. Fortune in the snapshot is informational:
 * restore applies official server wealth (seeded + clamped like lb_wealth_seed).
 */
import type { SaveState } from '../game/state';
import { rideIndexFor, RIDE_REV, TIER_REV } from '../game/tiers';

export interface SaveSnapshot {
  version: number;
  profile: SaveState['profile'];
  fortune: number;
  stats: SaveState['stats'];
  daily: SaveState['daily'];
  practice: SaveState['practice'];
  challenges: SaveState['challenges'];
  archive: SaveState['archive'];
  showdown: SaveState['showdown'];
  hol?: SaveState['hol'];
  highestTierSeen: number;
  settings?: SaveState['settings'];
  bonusPot?: SaveState['bonusPot'];
  /** the ride this save shows (never lower after a restore) */
  rideFloor?: number;
  rideRev?: number;
  /** highestTierSeen is a TIERS index of this revision */
  tierRev?: number;
}

export function buildSnapshot(g: SaveState): SaveSnapshot {
  return {
    version: g.version,
    profile: { ...g.profile },
    fortune: Math.max(0, Math.floor(Number(g.fortune) || 0)),
    stats: { ...g.stats },
    daily: { ...g.daily, history: { ...(g.daily?.history ?? {}) } },
    practice: { ...g.practice },
    challenges: { ...g.challenges },
    archive: { ...(g.archive ?? {}) },
    showdown: { ...g.showdown, records: [...(g.showdown?.records ?? [])] },
    hol: g.hol ? { ...g.hol } : undefined,
    highestTierSeen: g.highestTierSeen,
    settings: { ...g.settings },
    bonusPot: g.bonusPot ? { ...g.bonusPot } : undefined,
    rideFloor: rideIndexFor(Math.max(0, Number(g.fortune) || 0), g.rideFloor),
    rideRev: RIDE_REV,
    tierRev: TIER_REV,
  };
}
