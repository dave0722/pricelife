/**
 * PRIVATE PREVIEW build flag (David, Nov 25 3:47 PM: private preview on its own worker, not live).
 * `EXPO_PUBLIC_PREVIEW=1 npm run build:web` -> the preview build. It plays normally and may READ the live Supabase
 * (boards, name checks, percentile, whoami), but sends NO writes that would land on the live leaderboard, wealth
 * ledger, Showdown lobby, push list or analytics: those calls fail fast as 'offline' and the game stays local.
 */
export const IS_PREVIEW = process.env.EXPO_PUBLIC_PREVIEW === '1';

/** Read-only RPCs the preview may call (they never register the device or change a row). */
export const PREVIEW_READ_RPCS: ReadonlySet<string> = new Set([
  'lb_board', 'lb_wealth_board', 'lb_percentile', 'lb_check_name', 'lb_whoami', 'road_item_rarity', 'showdown_server_now',
]);

/** True when this build may send `fn` (always outside the preview). */
export function rpcAllowed(fn: string, preview = IS_PREVIEW): boolean {
  return !preview || PREVIEW_READ_RPCS.has(fn);
}
