/**
 * Recent-items list for Road to Riches (Classic + the Road runner), kept in this device's localStorage only (t1099u).
 * No account, no id, no network, no analytics: just the last few item ids this device was dealt, so a new cycle of the
 * shuffle bag (practiceBag.ts / dealRoadRun) and the other Road mode skip them while the pool still has fresh items.
 */
export const RECENT_ITEMS_KEY = 'pricelife.recentItems.v1';
export const RECENT_ITEMS_MAX = 60;

function ls(): Storage | null {
  try { const s = (globalThis as any).localStorage as Storage | undefined; return s ?? null; } catch { return null; }
}
/** Newest first, unique, capped. Pure helper (tests). */
export function mergeRecent(prev: readonly string[] | undefined, seen: readonly string[] | undefined, max = RECENT_ITEMS_MAX): string[] {
  const out: string[] = [];
  for (const id of [...(seen ?? []), ...(prev ?? [])]) if (typeof id === 'string' && id && !out.includes(id)) out.push(id);
  return out.slice(0, Math.max(0, max));
}
export function readRecentItems(): string[] {
  try {
    const raw = ls()?.getItem(RECENT_ITEMS_KEY); if (!raw) return [];
    const v = JSON.parse(raw); return Array.isArray(v) ? mergeRecent(v, []) : [];
  } catch { return []; }
}
/** Remember the items just dealt (call once per started run). */
export function rememberRecentItems(ids: readonly string[]): void {
  try { const s = ls(); if (!s || !ids.length) return; s.setItem(RECENT_ITEMS_KEY, JSON.stringify(mergeRecent(readRecentItems(), [...ids].reverse()))); } catch { /* storage full or blocked: no-repeat still works from the bag */ }
}
