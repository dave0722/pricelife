/**
 * Server gate for the sourced extra items (Dec 12 2026, t1099u): itemsRoadExtra2.ts (30) + itemsRoadExtra3.ts (174).
 * lb_road_submit / lb_submit_run score every answer against a showdown.items row (missing row = `bad_items`, the run is not
 * booked), and Higher or Lower needs pool='hol' rows. Those rows are NOT in the live DB yet (applied on gsbijqcjykwrrwqmeevp:
 * 20261127064459 road_extra_items only). So prod must not deal these items until BOTH files are applied:
 *   supabase/migrations/20261205224500_road_extra2_items.sql   (30 price items)
 *   supabase/migrations/20261206230000_road_extra3_items.sql   (153 price items)
 *   supabase/migrations/20261212180000_hol_extra3_items.sql    (19 Higher or Lower items)
 * Flip EXTRA_ITEMS_SERVER_READY to true in the same commit that records those migrations as applied (David approves first).
 * Preview builds never write to Supabase (rpcAllowed), so they deal the items for review.
 */
import { IS_PREVIEW } from '../config/preview';

export const EXTRA_ITEMS_SERVER_READY = false;
export const EXTRA_ITEMS_ON: boolean = IS_PREVIEW || EXTRA_ITEMS_SERVER_READY;
