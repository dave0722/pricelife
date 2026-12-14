/**
 * ROAD TO RICHES item mix (David, Nov 25 2026 11:30 AM): "mostly common, everyday items an average person can roughly
 * price ... with only a few exotic/luxury ones per run (1-2 of 10) that are still guessable (well-known items). Avoid
 * obscure items." Items come from the sourced catalog v3 price pool plus sourced extras in itemsRoadExtra.ts (real US
 * average prices or official fees, each with a `basis` source); no prices are made up here. The cycle is at least 40
 * full 10-item runs (David, Nov 26 2026). Pay is by accuracy points, not item price, so the wealth pace is unchanged.
 */
import type { Item } from '../game/items';
import { PRICE_ITEMS_V3 } from '../game/practicePool';
import { QUESTIONS_PER_RUN } from '../game/scoring';
import { practicePoolRev, shuffleAvoidingFirst } from '../game/practiceBag';
import {
  ROAD_EXTRA_COMMON_ITEMS,
  ROAD_EXTRA_LUXURY_IDS,
  ROAD_EXTRA_LUXURY_ITEMS,
} from '../game/itemsRoadExtra';
import { ROAD_EXTRA2_ITEMS } from '../game/itemsRoadExtra2';
import { ROAD_EXTRA3_PRICE_ITEMS } from '../game/itemsRoadExtra3';
import { EXTRA_ITEMS_ON } from '../game/extraItemsGate';

/** Luxury / exotic but famous enough to guess: 1-2 per run. */
export const ROAD_LUXURY_IDS: readonly string[] = [
  'v3-diamond-ring-1-ct', 'v3-cartier-love-bracelet', 'v3-first-class-flight', 'v3-pearl-necklace', 'v3-wagyu-steak-1-lb',
  'v3-caviar-1-oz', 'v3-luxury-car', 'v3-supercar', 'v3-limousine', 'v3-yacht', 'v3-helicopter',
  'v3-private-island', 'v3-manhattan-apartment', 'v3-swimming-pool', 'v3-hot-tub', 'v3-sailboat', 'v3-rv-motorhome',
  'v3-gold-coin-1-oz', 'v3-tiny-house', 'v3-average-us-home', 'v3-wedding-dress', 'v3-horse',
  'v3-jet-charter-1-hr', 'v3-lab-diamond-1-ct', 'v3-upright-piano', 'v3-classic-car',
  ...ROAD_EXTRA_LUXURY_IDS,
];
/** Common categories and an everyday price range (groceries ... a family car). */
const COMMON_CATS = new Set(['everyday', 'home', 'fashion', 'tech', 'vehicles']);
const COMMON_MAX = 70_000;
/** Everyday-category items that are still obscure, odd or hard for an average person to price. */
const OBSCURE = new Set([
  'v3-baby-chick', 'v3-hamster', 'v3-parakeet', 'v3-pet-microchip',
    'v3-ambulance-ride', 'v3-braces', 'v3-hearing-aids-pair', 'v3-hunting-rifle',
  'v3-tattoo-small',
  'v3-arcade-cabinet', 'v3-air-hockey-table',
  'v3-purebred-puppy', 'v3-police-car', 'v3-tractor', 'v3-hot-air-balloon', 'v3-tow-truck',
    ]);
/** Well-known instruments filed under 'records' that an average person can still price. */
const COMMON_EXTRA = new Set(['v3-vinyl-record', 'v3-violin', 'v3-trumpet', 'v3-digital-piano', 'v3-drum-set', 'v3-saxophone']);

const LUX = new Set(ROAD_LUXURY_IDS);
export const ROAD_LUXURY_ITEMS: Item[] = [
  ...PRICE_ITEMS_V3.filter((i) => LUX.has(i.id)),
  ...ROAD_EXTRA_LUXURY_ITEMS,
];
/** The common deck before the Dec 12 extras (unchanged order). */
const ROAD_COMMON_BASE: Item[] = [
  ...PRICE_ITEMS_V3.filter((i) => !LUX.has(i.id) && !OBSCURE.has(i.id)
    && ((COMMON_CATS.has(i.category) && i.price <= COMMON_MAX) || COMMON_EXTRA.has(i.id))),
  ...ROAD_EXTRA_COMMON_ITEMS,
];
/** t1099u: the 30 + 153 sourced extras (itemsRoadExtra2 + the price part of itemsRoadExtra3). They need showdown.items rows to be scored (lb_road_submit `bad_items`), so prod deals them only after those rows are applied (extraItemsGate.ts). */
export const ROAD_NEW_ITEMS: Item[] = EXTRA_ITEMS_ON ? [...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_PRICE_ITEMS] : [];
export const ROAD_COMMON_ITEMS: Item[] = [...ROAD_COMMON_BASE, ...ROAD_NEW_ITEMS];
/** How many luxury items this run gets: 1 most runs, 2 about a third of the time. */
export function luxuryCount(rand: () => number): number { return rand() < 0.35 ? 2 : 1; }

/** Everyday + famous luxury items that can appear on a Road to Riches run. */
/** Order is a public contract (friend-challenge links code items by index): the legacy common deck, then luxury, then the new extras appended. */
export const ROAD_POOL_ITEMS: Item[] = [...ROAD_COMMON_BASE, ...ROAD_LUXURY_ITEMS, ...ROAD_NEW_ITEMS];

function activeIds(items: readonly Item[]): string[] {
  return items.filter((i) => (i.status as string) !== 'retired').map((i) => i.id);
}

function loadRemaining(saved: string[] | undefined, savedRev: string | undefined, items: readonly Item[]): string[] {
  const pool = new Set(activeIds(items));
  if (savedRev !== practicePoolRev(items)) return [];
  return (saved ?? []).filter((id) => pool.has(id));
}

export interface RoadDealBags {
  bag?: string[];
  last?: string | null;
  bagRev?: string;
  lux?: string[];
  luxLast?: string | null;
  luxRev?: string;
}

/**
 * Deal one Road to Riches run (10 items). Common and luxury share one cycle: nothing is
 * reshuffled until the combined remaining deck cannot fill the run. Luxury still prefers
 * 1–2 unseen famous items per run, but those luxury items do not recycle early (that was causing
 * repeats after ~15 runs while everyday items were still unseen). Local-only bags.
 */
export function dealRoadRun(
  bags: RoadDealBags | null | undefined,
  rand: () => number,
  excludeIds: readonly string[] = [],
  count: number = QUESTIONS_PER_RUN,
): { itemIds: string[]; bag: { remaining: string[]; last: string | null; rev: string }; lux: { remaining: string[]; last: string | null; rev: string } } {
  const commonIds = activeIds(ROAD_COMMON_ITEMS);
  const luxIds = activeIds(ROAD_LUXURY_ITEMS);
  const commonRev = practicePoolRev(ROAD_COMMON_ITEMS);
  const luxRev = practicePoolRev(ROAD_LUXURY_ITEMS);
  const exclude = new Set(excludeIds);
  let commonRem = loadRemaining(bags?.bag, bags?.bagRev, ROAD_COMMON_ITEMS);
  let luxRem = loadRemaining(bags?.lux, bags?.luxRev, ROAD_LUXURY_ITEMS);
  const lastKnown = bags?.last && (commonIds.includes(bags.last) || luxIds.includes(bags.last)) ? bags.last : null;

  const available = (list: string[], already: readonly string[] = []) =>
    list.filter((id) => !exclude.has(id) && !already.includes(id));

  const reshuffleAll = (avoid: string | null, already: readonly string[] = []) => {
    const skip = new Set(already);
    commonRem = shuffleAvoidingFirst(commonIds.filter((id) => !skip.has(id)), rand, avoid);
    luxRem = shuffleAvoidingFirst(luxIds.filter((id) => !skip.has(id)), rand, avoid);
  };

  // Only a truly empty deck starts a new cycle. Leftover daily-excluded items stay in the bag (and may fill a run as a last resort) so we do not reshuffle early.
  if (commonRem.length + luxRem.length === 0) reshuffleAll(lastKnown);

  const take = (list: string[], already: readonly string[]): string | null => {
    const idx = list.findIndex((id) => !exclude.has(id) && !already.includes(id));
    if (idx < 0) return null;
    const id = list[idx];
    list.splice(idx, 1);
    return id;
  };

  const luxPicked: string[] = [];
  const nLux = luxuryCount(rand);
  for (let i = 0; i < nLux; i++) {
    const id = take(luxRem, luxPicked);
    if (!id) break; // no unseen luxury left: do not start a new luxury-only cycle
    luxPicked.push(id);
  }

  const commonPicked: string[] = [];
  const already = () => [...luxPicked, ...commonPicked];
  while (commonPicked.length + luxPicked.length < count) {
    const id = take(commonRem, already()) ?? take(luxRem, already());
    if (id) { commonPicked.push(id); continue; }
    const left = [...commonRem, ...luxRem].filter((x) => !already().includes(x));
    if (left.length > 0 && left.every((x) => exclude.has(x))) break;
    if (available(commonRem, already()).length + available(luxRem, already()).length === 0) {
      reshuffleAll(already()[already().length - 1] ?? lastKnown, already());
      if (available(commonRem, already()).length + available(luxRem, already()).length === 0) break;
    } else {
      break;
    }
  }

  const itemIds = [...commonPicked];
  for (const id of luxPicked) {
    if (itemIds.includes(id)) continue;
    itemIds.splice(itemIds.length === 0 ? 0 : 1 + Math.floor(rand() * itemIds.length), 0, id);
  }
  // Last resort: items still in the bags that were held back (usually today's Daily).
  // Never fill with already-seen pool items — that would start a new cycle early.
  if (itemIds.length < count) {
    for (const id of [...commonRem, ...luxRem]) {
      if (itemIds.length >= count) break;
      if (!itemIds.includes(id)) itemIds.push(id);
    }
    commonRem = commonRem.filter((id) => !itemIds.includes(id));
    luxRem = luxRem.filter((id) => !itemIds.includes(id));
  }
  // Cycle boundary (t1099u): when the deck's size is not a multiple of the run length (or today's Daily items were the only
  // ones left), fewer than `count` unseen items remain. A Road run is always 10 questions (the server rejects any other
  // count), so finish this run from the next cycle: those few repeats are the unavoidable minimum, and the items just
  // dealt go to the back of the new cycle.
  if (itemIds.length < count) {
    const dealtOld = [...itemIds];
    reshuffleAll(itemIds[itemIds.length - 1] ?? lastKnown, dealtOld);
    while (itemIds.length < count) {
      const id = take(commonRem, itemIds) ?? take(luxRem, itemIds);
      if (!id) break;
      itemIds.push(id);
    }
    const luxSet = new Set(luxIds);
    for (const id of dealtOld) (luxSet.has(id) ? luxRem : commonRem).push(id);
    commonRem = commonRem.filter((id) => !itemIds.slice(dealtOld.length).includes(id));
    luxRem = luxRem.filter((id) => !itemIds.slice(dealtOld.length).includes(id));
  }

  const last = itemIds[itemIds.length - 1] ?? lastKnown;
  return {
    itemIds,
    bag: { remaining: commonRem, last, rev: commonRev },
    lux: { remaining: luxRem, last: luxPicked[luxPicked.length - 1] ?? bags?.luxLast ?? null, rev: luxRev },
  };
}
