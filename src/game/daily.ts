import { ITEMS, Item, Difficulty } from './items';
import { PRACTICE_ITEMS, PRICE_ITEMS_V3 } from './practicePool';
import { V3_SLOT_IDS } from './itemsV3Slots';
import { ITEMS_V3 } from './itemsV3';
import { PracticeBag, dealPracticeItems as dealFromBag } from './practiceBag';
import { hashString, mulberry32, seededShuffle } from './rng';
import { dayNumber, addDays } from './time';
import { QUESTIONS_PER_RUN, LEGACY_QUESTIONS_PER_RUN } from './scoring';

/** Composition of every run (content v2): 4 easy, 3 medium, 3 hard, in this difficulty order. */
export const RUN_SHAPE: Difficulty[] = ['easy', 'easy', 'medium', 'easy', 'medium', 'easy', 'hard', 'medium', 'hard', 'hard'];
/** Content v1 (dailies before CONTENT_V2_START): 3 easy, 2 medium, 2 hard. Kept so past dailies, archive replays and challenge links stay identical. */
export const RUN_SHAPE_V1: Difficulty[] = ['easy', 'easy', 'medium', 'easy', 'medium', 'hard', 'hard'];
/** First New York date dealt with the 10-question v2 shape. */
export const CONTENT_V2_START = '2026-11-20';
/** First New York date dealt from catalog v3 (540 items, same 10-question shape). Earlier dates keep the original 74. */
export const CONTENT_V3_START = '2026-11-21';
/** First New York date dealt from the price pool only (David, Nov 21 2026 10:14 PM: Higher-or-Lower items, whose prices
 *  that mode reveals, never appear in Daily / Practice / Archive / price 1v1). See src/game/itemPools.json. */
export const CONTENT_V4_START = '2026-11-23'; // Nov 23 (not 22): the deploy lands after midnight ET, so Nov 22's daily must not change mid-day
export type ContentVersion = 'v1' | 'v2' | 'v3' | 'v4';
export function contentVersionFor(dateKey: string): ContentVersion {
  const n = dayNumber(dateKey);
  return n < dayNumber(CONTENT_V2_START) ? 'v1' : n < dayNumber(CONTENT_V3_START) ? 'v2' : n < dayNumber(CONTENT_V4_START) ? 'v3' : 'v4';
}
/** Item catalog a date's daily is dealt from. */
export function dailyCatalogFor(dateKey: string): readonly Item[] {
  const v = contentVersionFor(dateKey);
  return v === 'v4' ? PRICE_ITEMS_V3 : v === 'v3' ? ITEMS_V3 : ITEMS;
}
/** Deck key of an item: its catalog-v3 slot id (stable when an item is replaced in place), else its own id. */
const V3_INDEX = new Map(ITEMS_V3.map((it, i) => [it.id, i]));
function dealKey(it: Item): string { const i = V3_INDEX.get(it.id); return i == null ? it.id : V3_SLOT_IDS[i]; }
export function runShapeFor(dateKey: string): Difficulty[] { return contentVersionFor(dateKey) === 'v1' ? RUN_SHAPE_V1 : RUN_SHAPE; }
/** Questions in the daily for a date (7 for v1 dailies, 10 from CONTENT_V2_START). */
export function dailyLength(dateKey: string): number { return contentVersionFor(dateKey) === 'v1' ? LEGACY_QUESTIONS_PER_RUN : QUESTIONS_PER_RUN; }
const EPOCH = dayNumber('2026-01-01');

function pool(d: Difficulty, items: readonly Item[]) {
  return items.filter((i) => i.difficulty === d && i.status !== ('retired' as any));
}

/**
 * Same items (7 before CONTENT_V2_START, 10 after) for every player on a New York calendar date.
 * Each difficulty pool is dealt from a seeded deck, so items do not repeat
 * until that pool is exhausted (~10 days), and never twice in one run.
 */
export function dailyItemIds(dateKey: string, items: readonly Item[] = dailyCatalogFor(dateKey)): string[] {
  const day = dayNumber(dateKey) - EPOCH;
  const CONTENT_VERSION = contentVersionFor(dateKey);
  const shape = runShapeFor(dateKey);
  const need: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
  shape.forEach((d) => need[d]++);
  const picked: Record<Difficulty, string[]> = { easy: [], medium: [], hard: [] };
  // The first price-pool day starts new decks: never repeat the day before it (Nov 21).
  const avoid = dateKey === CONTENT_V4_START && items === dailyCatalogFor(dateKey) ? new Set(dailyItemIds(addDays(dateKey, -1))) : null;
  (['easy', 'medium', 'hard'] as Difficulty[]).forEach((d) => {
    const byKey = new Map(pool(d, items).map((i) => [dealKey(i), i.id]));
    const p = [...byKey.keys()].sort();
    const P = p.length;
    const k = need[d];
    if (P < 5 * k) throw new Error(`not enough ${d} items`);
    // Internal deck seed salt: kept from the pre-rename build so every past daily set (and challenge link) stays identical.
    const raw = (n: number) => seededShuffle(p, mulberry32(hashString(`pricillion-${CONTENT_VERSION}-${d}-deck-${n}`)));
    // Only the head of a deck is ever rearranged, so the previous deck's tail is stable:
    // swap any head item that also ended the previous deck with one from the middle.
    const deck = (n: number) => {
      const cur = raw(n);
      const tail = new Set(raw(n - 1).slice(P - 2 * k));
      for (let i = 0; i < 2 * k; i++) {
        if (!tail.has(cur[i])) continue;
        for (let j = 2 * k; j < P - 2 * k; j++) {
          if (!tail.has(cur[j])) { [cur[i], cur[j]] = [cur[j], cur[i]]; break; }
        }
      }
      return cur;
    };
    let g = (((day * k) % (P * 1e6)) + P * 1e6) % (P * 1e6); // non-negative global index
    const out: string[] = [];
    let guard = 0;
    while (out.length < k && guard++ < 100) {
      const cur = deck(Math.floor(g / P));
      let id = byKey.get(cur[g % P])!;
      if (avoid?.has(id)) { // swap in an item from the far half of the deck (weeks away), never the day before's
        for (let j = Math.floor(P / 2); j < P; j++) { const alt = byKey.get(cur[(g % P + j) % P])!; if (!avoid.has(alt) && !out.includes(alt)) { id = alt; break; } }
      }
      if (!out.includes(id)) out.push(id);
      g++;
    }
    picked[d] = out;
  });
  const counters: Record<Difficulty, number> = { easy: 0, medium: 0, hard: 0 };
  return shape.map((d) => picked[d][counters[d]++]);
}

/**
 * Practice: deal from a persisted shuffle-bag (default pool = original items + Showdown catalog).
 * No duplicates in the run; excluded ids (today's Daily) are skipped when the pool allows it.
 */
export function dealPractice(
  bag: PracticeBag | null | undefined,
  rand: () => number,
  excludeIds: readonly string[],
  items: readonly Item[] = PRACTICE_ITEMS,
): { itemIds: string[]; bag: PracticeBag } {
  return dealFromBag(bag, rand, excludeIds, items);
}

/** Stateless helper (tests): one practice run from a fresh bag. */
export function practiceItemIds(rand: () => number, excludeIds: readonly string[], items: readonly Item[] = PRACTICE_ITEMS): string[] {
  return dealFromBag(null, rand, excludeIds, items).itemIds;
}
