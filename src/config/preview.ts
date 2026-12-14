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

/**
 * t964u: PREVIEW-ONLY "everything unlocked" mode: open the preview with `?unlockAll=1`.
 * Inert on prod: IS_PREVIEW is a build-time constant (false in the pricelife.app build, so this folds to `false` and is
 * dead code there), and it also requires the preview worker host (or localhost QA). Session-only: the flag lives in
 * sessionStorage for this tab, unlocks are an in-memory override, and nothing is written to saved progress or any server.
 */
export const PREVIEW_HOST_RE = /^(pricelife-preview-[a-z0-9-]+\.pricelife\.workers\.dev|localhost|127\.0\.0\.1)$/;
function readUnlockAll(): boolean {
  if (!IS_PREVIEW) return false;
  try {
    const loc = (globalThis as any).location; if (!loc || !PREVIEW_HOST_RE.test(loc.hostname)) return false;
    const ss = (globalThis as any).sessionStorage as Storage | undefined; const q = new URLSearchParams(loc.search).get('unlockAll');
    if (q === '1') ss?.setItem('pricelife.preview.unlockAll', '1'); else if (q === '0') ss?.removeItem('pricelife.preview.unlockAll');
    return q === '1' || ss?.getItem('pricelife.preview.unlockAll') === '1';
  } catch { return false; }
}
export const UNLOCK_ALL: boolean = IS_PREVIEW && readUnlockAll();
/** display net worth in unlock-all mode: above every district, the airport and every vehicle tier */
export const UNLOCK_ALL_NET_WORTH = 1e15;
