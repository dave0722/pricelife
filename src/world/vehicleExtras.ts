/** t974u: the 2 World-added (✦) vehicles per wealth level are sold at the dealerships: you must reach the level AND pay the
 * unlock price once (World cash). The 20 original Road to Riches rides stay free by wealth level. Borrowed vehicles (police,
 * fire, ambulance, dealer test drives, traffic) never become owned. Prices mirror supabase/pending/*_world_vehicle_extras.sql.
 * Ownership lives on this device until server sync is enabled; ?unlockAll=1 (preview only) owns everything for the session. */
import { UNLOCK_ALL } from '../config/preview';
import type { WorldVehicle } from './vehicles';

/** unlock price per wealth level 0..9 (World cash), ~6-month pace like repairs */
export const EXTRA_PRICE_BY_TIER = [2_500, 9_000, 30_000, 90_000, 250_000, 750_000, 2_000_000, 5_000_000, 12_000_000, 30_000_000] as const;
export const isExtra = (v: WorldVehicle | undefined): boolean => !!v && v.source === 'new' && !v.emergency;
export const extraPrice = (v: WorldVehicle): number => EXTRA_PRICE_BY_TIER[Math.max(0, Math.min(9, v.tier))];
const KEY = 'pricelife.world.extras.v1';
let session: Set<string> | null = null;
export function loadOwnedExtras(all: WorldVehicle[]): Set<string> {
  if (UNLOCK_ALL) return new Set(all.filter(isExtra).map((v) => v.id));
  if (session) return new Set(session);
  try { const a = JSON.parse((globalThis as any).localStorage?.getItem(KEY) ?? '[]'); session = new Set(Array.isArray(a) ? a.filter((x) => typeof x === 'string') : []); } catch { session = new Set(); }
  return new Set(session);
}
export function saveOwnedExtra(id: string): void {
  if (UNLOCK_ALL) return; // session-only override never touches saved progress
  session = session ?? new Set(); session.add(id); try { (globalThis as any).localStorage?.setItem(KEY, JSON.stringify([...session])); } catch { /* storage off */ }
}
