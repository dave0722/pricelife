/**
 * Preview-only Road to Riches ride links (?ride=rocket|jet|heli|…). Dead when IS_PREVIEW is false
 * (production builds ignore the param and never seed or persist this path).
 */
import { IS_PREVIEW } from './preview';
import { isRide, type RideId, RIDE, newRoadSave } from '../road/road';
import { hydrate, type SaveState } from '../game/state';
import { tierFor } from '../game/tiers';

/** Friendly aliases for the URL param (real ids also work: walk, jet, rocket, heli, …). */
const ALIAS: Record<string, RideId> = {
  plane: 'jet',
  private: 'jet',
  privatejet: 'jet',
  'private-jet': 'jet',
  privateplane: 'jet',
  helicopter: 'heli',
  rocketship: 'rocket',
  'rocket-ship': 'rocket',
};

/** The ride named in `?ride=` when this is a preview build; otherwise null (ignored in production). */
export function previewRideFromSearch(search: string, preview = IS_PREVIEW): RideId | null {
  if (!preview) return null;
  let q: URLSearchParams;
  try { q = new URLSearchParams(search.startsWith('?') || search === '' ? search : `?${search}`); } catch { return null; }
  const raw = (q.get('ride') || '').trim().toLowerCase();
  if (!raw) return null;
  const id = ALIAS[raw] ?? raw;
  return isRide(id) ? id : null;
}

/** True on a preview build whose current URL asks for a test ride. Production is always false. */
export function isPreviewRideTest(): boolean {
  if (!IS_PREVIEW) return false;
  if (typeof location === 'undefined') return false;
  try { return previewRideFromSearch(location.search) != null; } catch { return false; }
}

/** Preview-only `&power=0..5`: the ride's Power (engine) level for a test ride (QA of the fast drives); production never reads it. */
export function previewPowerFromSearch(search: string, preview = IS_PREVIEW): number {
  if (!preview) return 0;
  try { const n = Math.floor(Number(new URLSearchParams(search.startsWith('?') || search === '' ? search : `?${search}`).get('power'))); return Number.isFinite(n) ? Math.max(0, Math.min(5, n)) : 0; } catch { return 0; }
}

/** In-memory save for a preview ride link: the ride is equipped and fortune sits on its unlock (matching zone). */
export function seedPreviewRide(base: SaveState, ride: RideId, now = Date.now()): SaveState {
  const fortune = RIDE[ride].threshold;
  return hydrate({
    ...base,
    version: 2,
    createdAt: base.createdAt || now,
    profile: { characterId: 'char1', nickname: 'Preview', onboarded: true },
    fortune,
    highestTierSeen: tierFor(fortune).index,
    road: { ...newRoadSave(), cash: 0, garage: { [ride]: { engine: typeof location !== 'undefined' ? previewPowerFromSearch(location.search) : 0 } }, runs: 1, bestKm: 0, rarity: {}, ride, lastRide: ride, maxRide: ride },
  }, now);
}
