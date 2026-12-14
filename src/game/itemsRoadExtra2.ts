/**
 * Extra Road / Practice items, batch 2 (Dec 5 2026). First batch of sourced staples.
 * Prices are official only: USDA AMS FVWRETAIL wtd avg ads 11/28–12/10 2026 (national conventional,
 * report dated Fri Dec 4 2026) or BLS APU US city average (Oct 2026, or latest published month).
 * Same format as itemsRoadExtra.ts. Art is Microsoft Fluent Emoji 3D (MIT) or existing catalog-v3 art.
 * Dealt in Practice. Not added to the live Road deal until the pending catalog seed is applied.
 */
import type { Item } from './items';
import { registerItems } from './items';

type R = [id: string, name: string, image: string, price: number, basis: string, category: Item['category']];
const ROWS: R[] = [
  ["v3-honeycrisp-apples-lb", "Honeycrisp Apples (lb)", "v3_red_apple", 1.86, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Honeycrisp, per lb, 2,558 ads, $1.86)", "everyday"],
  ["v3-fuji-apples-lb", "Fuji Apples (lb)", "v3_red_apple", 1.72, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Fuji, per lb, 2,574 ads, $1.72)", "everyday"],
  ["v3-gala-apples-lb", "Gala Apples (lb)", "v3_red_apple", 1.49, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Gala/Royal Gala, per lb, 1,900 ads, $1.49)", "everyday"],
  ["v3-cosmic-crisp-apples-lb", "Cosmic Crisp (lb)", "v3_red_apple", 2.04, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (COSMIC CRISP, per lb, 2,001 ads, $2.04)", "everyday"],
  ["v3-3-lb-granny-smith", "Granny Smith 3-lb Bag", "v3_red_apple", 3.11, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Granny Smith, 3 lb bag, 2,835 ads, $3.11)", "everyday"],
  ["v3-white-grapes-lb", "White Grapes (lb)", "v3_grapes", 2.96, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (white seedless type, per lb, 3,261 ads, $2.96)", "everyday"],
  ["v3-4-lb-navel-oranges", "4-lb Navel Oranges", "v3_tangerine", 3.54, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Navel, 4 lb bag, 4,616 ads, $3.54)", "everyday"],
  ["v3-navel-orange", "Navel Orange", "v3_tangerine", 0.93, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Navel, each, 1,785 ads, $0.93)", "everyday"],
  ["v3-2-lb-lemons", "2-lb Bag of Lemons", "v3_lemon", 3.44, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 lb bag, 1,752 ads, $3.44)", "everyday"],
  ["v3-2-lb-limes", "2-lb Bag of Limes", "v3_lime", 3.73, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 pound bags, 1,680 ads, $3.73)", "everyday"],
  ["v3-dekopon-lb", "Dekopon (lb)", "v3_tangerine", 3.79, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Dekopon/Shiranui, per lb, 1,195 ads, $3.79)", "everyday"],
  ["v3-2-lb-satsumas", "2-lb Satsumas", "v3_tangerine", 3.11, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (2 lb bag, 1,536 ads, $3.11)", "everyday"],
  ["v3-bosc-pears-lb", "Bosc Pears (lb)", "v3_pear", 1.85, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Bosc, per lb, 3,243 ads, $1.85)", "everyday"],
  ["v3-garden-cucumber", "Garden Cucumber", "v3_cucumber", 0.71, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (cucumber, each, 4,050 ads, $0.71)", "everyday"],
  ["v3-5-lb-russet-potatoes", "5-lb Russet Potatoes", "v3_potato", 3.49, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (Russet, 5 lb bag, 4,197 ads, $3.49)", "everyday"],
  ["v3-5-lb-red-potatoes", "5-lb Red Potatoes", "v3_potato", 4.97, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (round red, 5 lb bag, 2,904 ads, $4.97)", "everyday"],
  ["v3-5-lb-yellow-potatoes", "5-lb Yellow Potatoes", "v3_potato", 3.78, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (yellow type, 5 lb bag, 3,282 ads, $3.78)", "everyday"],
  ["v3-3-lb-yellow-onions", "3-lb Yellow Onions", "v3_onion", 3.28, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (yellow, 3 lb bag, 2,809 ads, $3.28)", "everyday"],
  ["v3-white-onions-lb", "White Onions (lb)", "v3_onion", 1.16, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (white, per lb, 2,488 ads, $1.16)", "everyday"],
  ["v3-broccoli-bunch", "Broccoli Bunch", "v3_broccoli", 3, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (per bunch, 1,907 ads, $3.00)", "everyday"],
  ["v3-cremini-mushrooms-8-oz", "Cremini Mushrooms", "v3_mushroom", 2.47, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (cremini, 8 oz package, 1,650 ads, $2.47)", "everyday"],
  ["v3-green-bell-pepper", "Green Bell Pepper", "v3_bell_pepper", 0.92, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (green bell type, each, 2,765 ads, $0.92)", "everyday"],
  ["v3-romaine-hearts-3", "Romaine Hearts", "v3_leafy_green", 3.02, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (romaine hearts, 3 count, 1,132 ads, $3.02)", "everyday"],
  ["v3-vine-tomatoes-lb", "Vine Tomatoes (lb)", "v3_tomato", 2.49, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (vine ripes, per lb, 1,195 ads, $2.49)", "everyday"],
  ["v3-honey-16-oz", "16-oz Honey", "v3_honey_pot", 7.37, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (16 oz, 2,074 ads, $7.37)", "everyday"],
  ["v3-head-of-cauliflower", "Head of Cauliflower", "v3_broccoli", 3.04, "ams.usda.gov FVWRETAIL wtd avg ads 11/28-12/10 2026 (each, 776 ads, $3.04)", "everyday"],
  ["v3-pound-of-dried-beans", "Pound of Dried Beans", "v3_beans", 1.68, "bls.gov Oct 2026 avg (dried, any type, all sizes, APU0000714233, $1.680/lb)", "everyday"],
  ["v3-chicken-legs-lb", "Chicken Legs (lb)", "v3_poultry_leg", 1.75, "bls.gov Oct 2026 avg (bone-in, APU0000706212, $1.747/lb)", "everyday"],
  ["v3-sirloin-steak-lb", "Sirloin Steak (lb)", "v3_cut_of_meat", 13.85, "bls.gov Oct 2026 avg (USDA Choice boneless, APU0000703613, $13.848/lb)", "everyday"],
  ["v3-whole-wheat-bread-lb", "Whole Wheat Bread (lb)", "v3_bread", 2.81, "bls.gov May 2026 avg (latest published; whole wheat pan, APU0000702212, $2.814/lb)", "everyday"],
];

function difficulty(p: number): Item["difficulty"] { return p < 100 ? "easy" : p < 10000 ? "medium" : "hard"; }
export const ROAD_EXTRA2_ITEMS: Item[] = ROWS.map(([id, name, image, price, basis, category]) => ({
  id, name, description: '', image, price, priceType: 'average' as const, basis, status: 'verified' as const,
  verifiedOn: null, difficulty: difficulty(price), category, fact: basis,
}));
export const ROAD_EXTRA2_COMMON_ITEMS: Item[] = ROAD_EXTRA2_ITEMS.filter((i) => i.category !== "luxury");
export const ROAD_EXTRA2_LUXURY_ITEMS: Item[] = ROAD_EXTRA2_ITEMS.filter((i) => i.category === "luxury");
registerItems(ROAD_EXTRA2_ITEMS);
