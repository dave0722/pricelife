/**
 * PRICE HUNTS (David t926u): real products hidden around the city. Walk (or drive) up to a discovery point, inspect the
 * item, guess its price, see the reveal, get paid for accuracy. Every item and price comes from PriceLife's existing item
 * database (itemsV3.ts: checked US averages / list prices / record sales, each with its `basis`; itemsExotic.json: real
 * published sales). No price is invented here; the reveal shows the basis and labels averages as approximate and auction
 * records as historical sales.
 *
 * 6 district collections x 8 items. Rarity follows price inside each collection (3 common, 2 uncommon, rare, epic,
 * legendary). Each item pays once (ref = item id); completing a district's 8 pays a collection bonus once.
 * Server copy (pending): supabase/pending/20261203190000_world_economy.sql (world.hunt_items is generated from HUNTS).
 */
import { ITEMS_V3 } from '../game/itemsV3';
import exotic from '../game/itemsExotic.json';
import type { Item } from '../game/items';
import type { DistrictId } from './districts';
import { DISTRICT_ORDER } from './layout';
import { HUNT_SPOTS, type Spot } from './spots';

export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';
export const RARITY: Record<Rarity, { label: string; color: string; mult: number; glow: number }> = {
  common: { label: 'Common', color: '#B8C4D6', mult: 1, glow: 0.6 },
  uncommon: { label: 'Uncommon', color: '#4CD07D', mult: 1.25, glow: 0.8 },
  rare: { label: 'Rare', color: '#3DA9FF', mult: 1.6, glow: 1 },
  epic: { label: 'Epic', color: '#B45CFF', mult: 2.1, glow: 1.3 },
  legendary: { label: 'Legendary', color: '#FFB61F', mult: 3, glow: 1.7 },
};
const RARITY_BY_RANK: Rarity[] = ['common', 'common', 'common', 'uncommon', 'uncommon', 'rare', 'epic', 'legendary'];

/** Accuracy tiers (configurable): max % off -> points before the rarity multiplier. */
export interface HuntTier { id: 'legendary' | 'excellent' | 'great' | 'partial' | 'miss'; label: string; maxPct: number; points: number; color: string }
export const HUNT_TIERS: HuntTier[] = [
  { id: 'legendary', label: 'LEGENDARY GUESS', maxPct: 1, points: 100, color: '#FFB61F' },
  { id: 'excellent', label: 'EXCELLENT', maxPct: 5, points: 70, color: '#4CD07D' },
  { id: 'great', label: 'GREAT', maxPct: 10, points: 45, color: '#22E6FF' },
  { id: 'partial', label: 'PARTIAL', maxPct: 20, points: 20, color: '#B07BFF' },
  { id: 'miss', label: 'NICE TRY', maxPct: Infinity, points: 3, color: '#FF3B7A' },
];
export const COLLECTION_BONUS_POINTS = (ord: number) => Math.round(200 * (1 + ord * 0.25));

export interface HuntItem { id: string; itemId: string; name: string; image: string; price: number; priceType: Item['priceType']; basis: string; category: string; district: DistrictId; rarity: Rarity; spot: Spot }
const EX: Item[] = (exotic as any).items.map((r: any[]) => ({ id: r[0], name: r[1], image: r[2], price: r[3], priceType: r[4], basis: r[5], status: 'verified', verifiedOn: null, difficulty: 'hard', category: 'wild', description: '', fact: '' }));
const BY_NAME = new Map<string, Item>([...ITEMS_V3, ...EX].map((i) => [i.name, i]));
/** collections by item NAME in the existing database (district theme in the comment) */
export const COLLECTION_NAMES: Record<DistrictId, string[]> = {
  starter: ['Pack of Trading Cards', 'Vinyl Toy Figure', 'Streaming Stick', 'Video Game', 'Wireless Earbuds', 'Bluetooth Speaker', 'Budget Smartphone', 'Turkey (16 lb)'], // everyday, affordable electronics, common collectibles
  suburban: ['Running Shoes', 'Basketball Shoes', 'Gaming Console', '65-inch TV', 'Dishwasher', 'Refrigerator', 'Sofa', 'Dior Air Jordan 1s'], // appliances, sneakers, consumer electronics, furniture
  downtown: ['Flagship Smartphone', 'Apple Monitor Stand', 'Gaming PC', 'Balenciaga Blue Tote', 'Designer Handbag', 'Cartier Love Bracelet', 'Luxury Watch', '110-inch Micro LED TV'], // premium watches, luxury accessories, expensive tech
  hills: ['Pearl Necklace', 'Louis Vuitton Skateboard', 'Diamond Ring (1 ct)', 'Hermès Basketball', 'Rare Trading Card', 'Louis Vuitton Teddy Bear', "Steve Jobs' Sandals", '10-Carat Diamond'], // designer, luxury collectibles, jewelry, memorabilia
  island: ['Louis Vuitton Airplane Bag', 'Platinum Rolex Daytona', 'Gold Bar (1 kg)', 'Sealed 2007 iPhone', 'Gold Nintendo Cartridge', 'Lucid Air Sapphire', 'Hypercar', 'Record Watch'], // rare watches, exotic collectibles, cars
  elite: ['Apollo 11 Moon Dust Bag', 'Lamborghini Veneno Roadster', 'Shakespeare First Folio', 'Record Handbag', 'Record Coin', 'T. rex Skeleton', 'Record Picasso', 'Warhol Marilyn Portrait'], // legendary collectibles, rare luxury
};
function build(): HuntItem[] {
  const out: HuntItem[] = [];
  for (const d of DISTRICT_ORDER) {
    const items = COLLECTION_NAMES[d].map((n) => { const it = BY_NAME.get(n); if (!it) throw new Error(`hunt item missing from the PriceLife DB: ${n}`); return it; }).sort((a, b) => a.price - b.price);
    const spots = HUNT_SPOTS(d);
    items.forEach((it, i) => out.push({ id: `hunt-${it.id}`, itemId: it.id, name: it.name, image: it.image, price: it.price, priceType: it.priceType, basis: it.basis, category: it.category, district: d, rarity: RARITY_BY_RANK[i], spot: spots[i % spots.length] }));
  }
  return out;
}
export const HUNTS: HuntItem[] = build();
export const HUNT_BY_ID: Record<string, HuntItem> = Object.fromEntries(HUNTS.map((h) => [h.id, h]));
export const huntsIn = (d: DistrictId) => HUNTS.filter((h) => h.district === d);

/** how the price is labelled on the reveal (never presented as more exact than its source) */
export function priceLabel(h: Pick<HuntItem, 'priceType'>): string {
  switch (h.priceType) { case 'auction': return 'Historical sale'; case 'average': return 'US average price (approx.)'; case 'msrp': return 'List price (MSRP)'; case 'retail': return 'Typical retail price'; case 'procurement': return 'Reported cost'; default: return 'Approximate price'; }
}

export function pctOff(guess: number, price: number): number { if (!(price > 0) || !(guess >= 0)) return Infinity; return (Math.abs(guess - price) / price) * 100; }
export function tierFor(pct: number): HuntTier { return HUNT_TIERS.find((t) => pct <= t.maxPct) ?? HUNT_TIERS[HUNT_TIERS.length - 1]; }
/** points for a guess (before $ conversion): tier points x rarity multiplier */
export function huntPoints(h: Pick<HuntItem, 'price' | 'rarity'>, guess: number): { pct: number; tier: HuntTier; points: number } {
  const pct = pctOff(guess, h.price); const tier = tierFor(pct); return { pct, tier, points: Math.round(tier.points * RARITY[h.rarity].mult) };
}
/** collection progress from the set of claimed hunt ids */
export function collection(d: DistrictId, claimed: (id: string) => boolean): { found: number; total: number; done: boolean } {
  const l = huntsIn(d); const found = l.filter((h) => claimed(h.id)).length; return { found, total: l.length, done: found === l.length };
}
