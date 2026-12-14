jest.mock('../../src/game/extraItemsGate', () => ({ EXTRA_ITEMS_SERVER_READY: true, EXTRA_ITEMS_ON: true })); // t1099u: these tests describe the "extras on" pools (prod keeps them off until the SQL is applied)
import fs from 'node:fs';
import path from 'node:path';
import { ROAD_EXTRA2_ITEMS } from '../../src/game/itemsRoadExtra2';
import { ROAD_EXTRA_ITEMS } from '../../src/game/itemsRoadExtra';
import { PRACTICE_ITEMS } from '../../src/game/practicePool';
import { ITEM_IMG } from '../../src/ui/itemImages';

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261205224500_road_extra2_items.sql'), 'utf8');

describe('Road extra2 items', () => {
  it('has 30 sourced items, each with an icon, price > 0, and a source note', () => {
    expect(ROAD_EXTRA2_ITEMS.length).toBe(30);
    for (const i of ROAD_EXTRA2_ITEMS) {
      expect(i.price).toBeGreaterThan(0);
      expect(i.basis.length).toBeGreaterThan(10);
      expect(i.image in ITEM_IMG).toBe(true);
    }
  });
  it('does not duplicate earlier catalog ids or names', () => {
    const norm = (s: string) => s.trim().toLowerCase();
    const ids = new Set(ROAD_EXTRA_ITEMS.map((i) => i.id));
    const names = new Set(ROAD_EXTRA_ITEMS.map((i) => norm(i.name)));
    expect(ROAD_EXTRA2_ITEMS.filter((i) => ids.has(i.id) || names.has(norm(i.name))).map((i) => i.name)).toEqual([]);
    expect(new Set(ROAD_EXTRA2_ITEMS.map((i) => i.id)).size).toBe(30);
  });
  it('is in the Practice pool and the pending SQL lists every id', () => {
    const prac = new Set(PRACTICE_ITEMS.map((i) => i.id));
    expect(ROAD_EXTRA2_ITEMS.filter((i) => !prac.has(i.id)).map((i) => i.id)).toEqual([]);
    expect(ROAD_EXTRA2_ITEMS.filter((i) => !SQL.includes(`'${i.id}'`)).map((i) => i.id)).toEqual([]);
  });
});
