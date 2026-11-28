/**
 * Road to Riches server hooks: anonymous guess log + real rarity, gated OFF until
 * supabase/migrations/20261125080000_road_guesses.sql is applied (it is NOT applied yet: David approves first).
 * While ROAD_SERVER_READY is false nothing is sent and the reveal shows accuracy tiers only.
 */
import { lbApi } from '../leaderboard/api';
import type { RealRarity } from './road';
import { REAL_RARITY_MIN } from './road';

export const ROAD_SERVER_READY = true;

/** After a road run is booked by lb_run_submit: log its typed answers anonymously (item + % off only, no player link). */
export async function logRoadRun(run: string, items: string[], picks: (number | null)[]): Promise<void> {
  if (!ROAD_SERVER_READY) return;
  try { await lbApi.roadLog(run, items, picks); } catch { /* best effort: rarity is a nice-to-have */ }
}

const cache = new Map<string, RealRarity | null>();
/** Real "closer than X% of players" for this item and % off, only when the server has >= REAL_RARITY_MIN answers. */
export async function realRarity(item: string, pctOff: number | null): Promise<RealRarity | null> {
  if (!ROAD_SERVER_READY || pctOff == null) return null;
  const key = `${item}:${Math.round(pctOff * 10)}`;
  if (cache.has(key)) return cache.get(key)!;
  try {
    const r = await lbApi.roadRarity(item, pctOff);
    const v = r && typeof r.n === 'number' && r.n >= REAL_RARITY_MIN && typeof r.closer_pct === 'number' ? { n: r.n, closerThanPct: r.closer_pct } : null;
    cache.set(key, v); return v;
  } catch { return null; }
}
