/** Higher or Lower item pool: catalog v3 (Practice / 1v1 items) + the wild & exotic set (src/game/itemsExotic.json). */
import { Item, registerItems, ITEM_BY_ID } from './items';
import { HOL_ITEMS_V3 } from './practicePool';
import raw from './itemsExotic.json';

/** 7th field (the Nov 22 ladder items): category; older rows are all 'records'. */
type Row = [id: string, name: string, image: string, price: number, priceType: Item['priceType'], basis: string, category?: Item['category']];
export const EXOTIC_ITEMS: Item[] = (raw as unknown as { items: Row[] }).items.map(([id, name, image, price, priceType, basis, category]) => ({
  id, name, description: name, image, price, priceType, basis, status: 'verified', verifiedOn: category ? '2026-11-22' : '2026-11-21', difficulty: 'hard', category: category ?? 'records', fact: basis,
}));
registerItems(EXOTIC_ITEMS);
/** Exotics taken out of the draw by the Nov 21 2026 de-dupe (same thing as a catalog item at another price): registered
 *  only so saved runs and old 1v1 rounds still show them; never drawn. */
export const RETIRED_EXOTIC_ITEMS: Item[] = ((raw as unknown as { retired_items?: Row[] }).retired_items ?? []).map(([id, name, image, price, priceType, basis]) => ({
  id, name, description: name, image, price, priceType, basis, status: 'verified', verifiedOn: '2026-11-21', difficulty: 'hard', category: 'records', fact: basis,
}));
registerItems(RETIRED_EXOTIC_ITEMS);
/** v3 items that are the same real-world sale as an exotic item (or conflict with it): never both in one run */
export const HOL_REPLACED: ReadonlySet<string> = new Set((raw as unknown as { replaces?: string[] }).replaces ?? []);
/** Its own pool (src/game/itemPools.json + the exotics): no item or picture is shared with Daily / Practice / price 1v1. */
export const HOL_POOL: Item[] = [...HOL_ITEMS_V3.filter((i) => !HOL_REPLACED.has(i.id)), ...EXOTIC_ITEMS];
/** Merged-away exotic ids (Nov 21 2026 de-dupe) -> the v3 item that is the same sale, so saved runs and old 1v1 rounds still show it. */
const RETIRED: Record<string, string> = (raw as unknown as { retired?: Record<string, string> }).retired ?? {};
export const holItem = (id: string): Item | undefined => ITEM_BY_ID[id] ?? ITEM_BY_ID[RETIRED[id] ?? ''];
