/**
 * Persisted shuffle-bag for Practice: no item repeats until every eligible item
 * has been seen, then the bag is reshuffled. The last item of one cycle is never
 * the first of the next. Today's Daily Run items are skipped when possible.
 */
import { PRACTICE_ITEMS } from './practicePool';
import { Item } from './items';
import { seededShuffle } from './rng';
import { QUESTIONS_PER_RUN } from './scoring';

export interface PracticeBag {
  remaining: string[];
  last: string | null;
  rev: string;
}

export function practicePoolRev(items: readonly Item[] = PRACTICE_ITEMS): string {
  // 'v3' once the pool is catalog v3, so bags saved against the older 474-item pool start fresh
  const v3 = items.length > 0 && items.every((i) => i.id.startsWith('v3-'));
  return `${v3 ? 'v3' : 'v1'}-${items.length}`;
}

export function emptyPracticeBag(items: readonly Item[] = PRACTICE_ITEMS): PracticeBag {
  return { remaining: [], last: null, rev: practicePoolRev(items) };
}

export function shuffleAvoidingFirst(ids: readonly string[], rand: () => number, avoidFirst?: string | null): string[] {
  const next = seededShuffle(ids, rand);
  if (avoidFirst && next.length > 1 && next[0] === avoidFirst) {
    const j = 1 + Math.floor(rand() * (next.length - 1));
    [next[0], next[j]] = [next[j], next[0]];
  }
  return next;
}

function activeIds(items: readonly Item[]): string[] {
  return items.filter((i) => (i.status as string) !== 'retired').map((i) => i.id);
}

/**
 * Deal `count` practice items from a persisted bag, returning the updated bag.
 * Excluded ids (typically today's Daily Run) are left in the bag for later.
 */
export function dealPracticeItems(
  bag: PracticeBag | null | undefined,
  rand: () => number,
  excludeIds: readonly string[] = [],
  items: readonly Item[] = PRACTICE_ITEMS,
  count: number = QUESTIONS_PER_RUN,
): { itemIds: string[]; bag: PracticeBag } {
  const poolIds = activeIds(items);
  const poolSet = new Set(poolIds);
  const rev = practicePoolRev(items);
  const exclude = new Set(excludeIds);
  let remaining = (bag && bag.rev === rev ? bag.remaining : []).filter((id) => poolSet.has(id));
  let last = bag?.last && poolSet.has(bag.last) ? bag.last : null;
  if (remaining.length === 0) remaining = shuffleAvoidingFirst(poolIds, rand, last);

  const itemIds: string[] = [];
  const takeNext = (): string | null => {
    for (let guard = 0; guard < poolIds.length + 2; guard++) {
      const idx = remaining.findIndex((id) => !exclude.has(id) && !itemIds.includes(id));
      if (idx >= 0) {
        const id = remaining[idx];
        remaining.splice(idx, 1);
        return id;
      }
      const reserved = remaining.filter((id) => !itemIds.includes(id));
      const refillSrc = poolIds.filter((id) => !itemIds.includes(id) && !exclude.has(id));
      if (refillSrc.length === 0) {
        remaining = reserved;
        return null;
      }
      remaining = shuffleAvoidingFirst(refillSrc, rand, itemIds[itemIds.length - 1] ?? last).concat(
        reserved.filter((id) => exclude.has(id) || !refillSrc.includes(id)),
      );
    }
    return null;
  };

  while (itemIds.length < count) {
    const id = takeNext();
    if (!id) break;
    itemIds.push(id);
  }

  // If exclusions left us short, fall back to excluded items not already in this run.
  if (itemIds.length < count) {
    for (const id of poolIds) {
      if (itemIds.length >= count) break;
      if (!itemIds.includes(id)) itemIds.push(id);
    }
    remaining = remaining.filter((id) => !itemIds.includes(id));
  }

  return { itemIds, bag: { remaining, last: itemIds[itemIds.length - 1] ?? last, rev } };
}
