jest.mock('../../src/game/extraItemsGate', () => ({ EXTRA_ITEMS_SERVER_READY: true, EXTRA_ITEMS_ON: true })); // t1099u: these tests describe the "extras on" pools (prod keeps them off until the SQL is applied)
import fs from 'node:fs';
import path from 'node:path';
import { ROAD_EXTRA3_ITEMS, ROAD_EXTRA3_PRICE_ITEMS, ROAD_EXTRA3_HOL_ITEMS } from '../../src/game/itemsRoadExtra3';
import { ROAD_EXTRA2_ITEMS } from '../../src/game/itemsRoadExtra2';
import { ROAD_EXTRA_ITEMS } from '../../src/game/itemsRoadExtra';
import { ITEMS_V3 } from '../../src/game/itemsV3';
import { PRACTICE_ITEMS } from '../../src/game/practicePool';
import { ITEM_IMG } from '../../src/ui/itemImages';

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261206230000_road_extra3_items.sql'), 'utf8');
const norm = (n: string) => n.toLowerCase().replace(/[^a-z0-9]/g, '');

describe('Road/Practice extras batch 3', () => {
  it('every item has an icon, a price > 0 and a dated source note', () => {
    expect(ROAD_EXTRA3_ITEMS.length).toBeGreaterThanOrEqual(170);
    for (const i of ROAD_EXTRA3_ITEMS) {
      expect(ITEM_IMG[i.image]).toBeTruthy();
      expect(i.price).toBeGreaterThan(0);
      expect(i.basis).toMatch(/(ams\.usda\.gov|bls\.gov|usps\.com|nps\.gov|copyright\.gov|apple\.com|store\.google\.com)/);
      expect(i.basis).toMatch(/\$\d/);
      expect(i.basis).toMatch(/20\d\d/);
    }
  });
  it('no duplicate ids or names against the rest of the catalog', () => {
    const others = [...ITEMS_V3, ...ROAD_EXTRA_ITEMS, ...ROAD_EXTRA2_ITEMS];
    const ids = new Set(others.map((i) => i.id)), names = new Set(others.map((i) => norm(i.name)));
    expect(ROAD_EXTRA3_ITEMS.filter((i) => ids.has(i.id) || names.has(norm(i.name))).map((i) => i.name)).toEqual([]);
    expect(new Set(ROAD_EXTRA3_ITEMS.map((i) => i.id)).size).toBe(ROAD_EXTRA3_ITEMS.length);
    expect(new Set(ROAD_EXTRA3_ITEMS.map((i) => norm(i.name))).size).toBe(ROAD_EXTRA3_ITEMS.length);
  });
  it('price items are dealt in Practice and listed in the price SQL; fee items go to Higher or Lower and its SQL', () => {
    const prac = new Set(PRACTICE_ITEMS.map((i) => i.id));
    expect(ROAD_EXTRA3_PRICE_ITEMS.filter((i) => !prac.has(i.id)).map((i) => i.id)).toEqual([]);
    expect(ROAD_EXTRA3_HOL_ITEMS.filter((i) => prac.has(i.id)).map((i) => i.id)).toEqual([]);
    expect(ROAD_EXTRA3_PRICE_ITEMS.length + ROAD_EXTRA3_HOL_ITEMS.length).toBe(ROAD_EXTRA3_ITEMS.length);
    expect(ROAD_EXTRA3_PRICE_ITEMS.filter((i) => !SQL.includes(`'${i.id}'`)).map((i) => i.id)).toEqual([]);
    expect(ROAD_EXTRA3_HOL_ITEMS.filter((i) => SQL.includes(`'${i.id}'`)).map((i) => i.id)).toEqual([]);
    const HOLSQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261212180000_hol_extra3_items.sql'), 'utf8');
    expect(ROAD_EXTRA3_HOL_ITEMS.filter((i) => !HOLSQL.includes(`'${i.id}'`)).map((i) => i.id)).toEqual([]);
  });
  it('spans price tiers', () => {
    for (const d of ['easy', 'medium']) expect(ROAD_EXTRA3_ITEMS.some((i) => i.difficulty === d)).toBe(true);
  });
});
