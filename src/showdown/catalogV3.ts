/* 1v1 client lookup for catalog v3 items (ids "v3-…", art keys "v3_…" in ITEM_IMG).
 * The server picks the round items (showdown.items, active = catalog v3 after migration
 * 20261121000000_showdown_catalog_v3) and reveals prices; older pool ids still resolve via SD_ITEM_BY_ID. */
import { ITEMS_V3 } from '../game/itemsV3';
import { SD_ITEM_BY_ID, SdItem } from './catalog';

export const SD_ITEM_BY_ID_V3: Record<string, SdItem> = Object.fromEntries(
  ITEMS_V3.map((i) => [i.id, { id: i.id, name: i.name, listing: i.name, seller: '', checked: i.verifiedOn ?? '', img: i.image, category: i.category }]),
);
// Retired v3 ids (deactivated on the server, never deleted) so old 1v1 rounds still show their item.
// Nov 21 2026: Pro Basketball Team was swapped for Pro Hockey Team (v3-pro-hockey-team).
SD_ITEM_BY_ID_V3['v3-pro-basketball-team'] = { id: 'v3-pro-basketball-team', name: 'Pro Basketball Team', listing: 'Pro Basketball Team', seller: '', checked: '2026-11-20', img: 'v3_gen_pro_basketball_team', category: 'wild' };

// Nov 21 2026 de-dupe (David: "No repeating items for different prices"): replaced in place by a different item.
for (const [id, name, img, category] of [
  ["v3-ounce-of-gold", "Ounce of Gold", "v3_gen_ounce_of_gold", "luxury"],
  ["v3-ounce-of-silver", "Ounce of Silver", "v3_gen_ounce_of_silver", "luxury"],
  ["v3-record-nba-jersey", "Record NBA Jersey", "v3_gen_record_nba_jersey", "records"],
  ["v3-record-nes-game", "Record NES Game", "v3_gen_record_nes_game", "records"],
  ["v3-vintage-arcade-game", "Vintage Arcade Game", "v3_gen_vintage_arcade_game", "records"],
  ["v3-record-nfl-team-sale", "Record NFL Team Sale", "v3_gen_record_nfl_team_sale", "wild"],
] as const) {
  SD_ITEM_BY_ID_V3[id] = { id, name, listing: name, seller: '', checked: '2026-11-21', img, category };
}

export function sdItemFor(id: string): SdItem {
  return SD_ITEM_BY_ID_V3[id] ?? SD_ITEM_BY_ID[id] ?? { id, name: 'Mystery Item', listing: 'Update the app for the latest items', seller: '', checked: '', img: 'package', category: '' };
}
