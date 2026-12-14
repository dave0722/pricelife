/**
 * Practice item pool: catalog v3 (540 short generic items, src/game/itemsV3.ts).
 * The original 74 items and the 400 Showdown products stay registered in ITEM_BY_ID
 * so past dailies, archive replays and in-flight runs still resolve.
 */
import { ITEMS, Item, Difficulty, Category, registerItems } from './items';
import { ITEMS_V3 } from './itemsV3';
import raw from '../../supabase/showdown-pool.json';
import pools from './itemPools.json';
import { ROAD_EXTRA2_ITEMS } from './itemsRoadExtra2';
import { ROAD_EXTRA3_PRICE_ITEMS } from './itemsRoadExtra3';
import { EXTRA_ITEMS_ON } from './extraItemsGate';

const CAT: Record<string, Category> = {
  tech: 'tech',
  home: 'home',
  fashion: 'fashion',
  sports: 'everyday',
  toys: 'everyday',
  tools: 'home',
  music: 'everyday',
  pets: 'everyday',
};

/** Retail-scale bands for Showdown products (original items keep their own difficulties). */
function difficultyFor(price: number): Difficulty {
  if (price < 80) return 'easy';
  if (price < 400) return 'medium';
  return 'hard';
}

interface RawShowdownItem {
  id: string;
  name: string;
  listing: string;
  img: string;
  category: string;
  price: number;
  avg_of_retailers: number;
  checked_on: string;
}

const rows = (raw as { items: RawShowdownItem[] }).items;

export const SHOWDOWN_PRACTICE_ITEMS: Item[] = rows.map((i) => {
  const n = i.avg_of_retailers;
  const basis = n === 1
    ? `Average retail price from 1 US retailer listing, checked ${i.checked_on}`
    : `Average of ${n} US retailer prices, checked ${i.checked_on}`;
  const fact = n === 1
    ? `Price as listed by a US retailer on ${i.checked_on}.`
    : `Average of ${n} US retailer listings checked on ${i.checked_on}.`;
  return {
    id: i.id,
    name: i.name,
    description: i.listing,
    image: i.img,
    price: i.price,
    priceType: 'average',
    basis,
    status: 'verified',
    verifiedOn: i.checked_on,
    difficulty: difficultyFor(i.price),
    category: CAT[i.category] ?? 'everyday',
    fact,
  };
});

/** Previous Practice pool (before catalog v3). */
export const LEGACY_PRACTICE_ITEMS: Item[] = [...ITEMS, ...SHOWDOWN_PRACTICE_ITEMS];
/** Higher-or-Lower pool (David, Nov 21 2026 10:14 PM): never dealt in Daily / Practice / Archive / price 1v1. */
export const HOL_V3_IDS: ReadonlySet<string> = new Set((pools as { hol: string[] }).hol);
export const HOL_ITEMS_V3: Item[] = ITEMS_V3.filter((i) => HOL_V3_IDS.has(i.id));
/** Price pool: every other catalog-v3 item. */
export const PRICE_ITEMS_V3: Item[] = ITEMS_V3.filter((i) => !HOL_V3_IDS.has(i.id));
/** Practice also deals the sourced extras (itemsRoadExtra2.ts + the price part of itemsRoadExtra3.ts) once their server rows exist (extraItemsGate.ts). Daily stays on PRICE_ITEMS_V3 so its date-fixed decks do not move. */
export const PRACTICE_ITEMS: Item[] = [...PRICE_ITEMS_V3, ...(EXTRA_ITEMS_ON ? [...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_PRICE_ITEMS] : [])];

registerItems(SHOWDOWN_PRACTICE_ITEMS);
registerItems(ITEMS_V3);
