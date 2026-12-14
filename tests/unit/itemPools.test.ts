/**
 * David, Nov 21 2026 10:14 PM: "Make sure items on high/low don't end up on daily guess etc. Just so it stays random and
 * you don't see the prices." Higher or Lower reveals prices, so it has its own pool: no item and no picture in common
 * with Daily / Practice / Archive / price 1v1.
 */
import * as fs from 'fs';
import * as path from 'path';
import { HOL_POOL, EXOTIC_ITEMS, HOL_NEW_ITEMS } from '../../src/game/holPool';
import { PRACTICE_ITEMS, PRICE_ITEMS_V3, HOL_ITEMS_V3 } from '../../src/game/practicePool';
import { ITEMS_V3 } from '../../src/game/itemsV3';
import { V3_SLOT_IDS } from '../../src/game/itemsV3Slots';
import { dailyItemIds, dailyCatalogFor, CONTENT_V4_START } from '../../src/game/daily';
import { ITEM_BY_ID } from '../../src/game/items';
import { ROAD_EXTRA2_ITEMS } from '../../src/game/itemsRoadExtra2';
import { ROAD_EXTRA3_ITEMS } from '../../src/game/itemsRoadExtra3';
const X2 = new Set([...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_ITEMS].map((i) => i.id));

const src = ['itemImages.ts', 'itemImagesV3.ts'].map((f) => fs.readFileSync(path.join(__dirname, '../../src/ui', f), 'utf8')).join('\n');
const fileOf = new Map([...src.matchAll(/^\s*([a-z0-9_]+):\s*require\('([^']+)'\)/gm)].map((m) => [m[1], m[2]]));
const file = (img: string) => fileOf.get(img) ?? img;
const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');
function day(i: number) { return new Date(Date.UTC(2026, 10, 23 + i)).toISOString().slice(0, 10); } // from CONTENT_V4_START

test('pool sizes: Higher or Lower 150+, price pool big enough for Daily / Practice', () => {
  expect(HOL_POOL.length).toBeGreaterThanOrEqual(150);
  expect(PRACTICE_ITEMS.length).toBeGreaterThanOrEqual(300);
  expect(HOL_ITEMS_V3.length + PRICE_ITEMS_V3.length).toBe(ITEMS_V3.length);
  expect(HOL_POOL.length).toBe(HOL_ITEMS_V3.length + EXOTIC_ITEMS.length + HOL_NEW_ITEMS.length);
  console.log(`pools: Higher or Lower ${HOL_POOL.length} (${HOL_ITEMS_V3.length} catalog + ${EXOTIC_ITEMS.length} exotic), price ${PRICE_ITEMS_V3.length}`);
});

test('0 items, 0 names and 0 pictures in common between the two pools', () => {
  const hol = new Set(HOL_POOL.map((i) => i.id));
  expect(PRACTICE_ITEMS.filter((i) => hol.has(i.id))).toEqual([]);
  const holNames = new Set(HOL_POOL.map((i) => norm(i.name)));
  expect(PRACTICE_ITEMS.filter((i) => holNames.has(norm(i.name))).map((i) => i.name)).toEqual([]);
  const holFiles = new Set(HOL_POOL.map((i) => file(i.image)));
  expect(PRACTICE_ITEMS.filter((i) => holFiles.has(file(i.image))).map((i) => i.name)).toEqual([]);
});

test('inside each pool: 0 shared pictures, 0 duplicate items', () => {
  for (const pool of [HOL_POOL, PRACTICE_ITEMS]) {
    const ids = pool.map((i) => i.id), names = pool.map((i) => norm(i.name)), files = pool.filter((i) => !X2.has(i.id)).map((i) => file(i.image)); // batch-2 extras may share matching art (e.g. all apple varieties), like itemsRoadExtra.ts
    for (const list of [ids, names, files]) expect(list.filter((x, i) => list.indexOf(x) !== i)).toEqual([]);
  }
});

test('Daily from CONTENT_V4_START and Practice only deal price-pool items (400 days)', () => {
  expect(CONTENT_V4_START).toBe('2026-11-23');
  const price = new Set(PRICE_ITEMS_V3.map((i) => i.id));
  for (let i = 0; i < 400; i++) {
    const k = day(i);
    expect(dailyCatalogFor(k)).toBe(PRICE_ITEMS_V3);
    const ids = dailyItemIds(k);
    expect(ids).toHaveLength(10); expect(new Set(ids).size).toBe(10);
    for (const id of ids) expect(price.has(id)).toBe(true);
  }
});

test('Nov 22 Daily is exactly what the live build deals (the deploy lands after midnight ET, so it must not change mid-day)', () => {
  expect(dailyItemIds('2026-11-22')).toEqual(['v3-winter-gloves', 'v3-screwdriver-set', 'v3-rain-jacket', 'v3-water-bottle', 'v3-chest-freezer', 'v3-power-bank', 'v3-rare-trading-card', 'v3-lab-diamond-1-ct', 'v3-big-fireworks-show', 'v3-small-plane']);
});

test("today's Daily (Nov 21, already played) is unchanged by in-place item swaps and has no Higher-or-Lower item", () => {
  const ids = dailyItemIds('2026-11-21');
  expect(ids).toEqual(['v3-pound-of-coffee', 'v3-camping-stove', 'v3-blender', 'v3-taco', 'v3-violin', 'v3-razor-pack', 'v3-record-comic-book', 'v3-winter-coat', 'v3-stinger-missile', 'v3-theme-park']);
  const hol = new Set(HOL_POOL.map((i) => i.id));
  for (const id of ids) expect(hol.has(id)).toBe(false);
  expect(V3_SLOT_IDS).toHaveLength(ITEMS_V3.length);
  ITEMS_V3.forEach((it, i) => { if (it.id !== V3_SLOT_IDS[i]) expect(ITEM_BY_ID[it.id]).toBeTruthy(); });
});
