import fs from 'node:fs';
import path from 'node:path';
import { ROAD_EXTRA_ITEMS } from '../../src/game/itemsRoadExtra';

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261127013500_road_extra_items.sql'), 'utf8');

describe('Road extra items pending catalog seed', () => {
  it('lists every extra Road item id so lb_road_submit can resolve prices', () => {
    expect(ROAD_EXTRA_ITEMS.length).toBeGreaterThanOrEqual(142);
    const missing = ROAD_EXTRA_ITEMS.filter((i) => !SQL.includes(`'${i.id}'`));
    expect(missing.map((i) => i.id)).toEqual([]);
  });
});
