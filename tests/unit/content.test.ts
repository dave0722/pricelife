import { ITEMS, ITEM_BY_ID } from '../../src/game/items';
import { ITEMS_V3 } from '../../src/game/itemsV3';
import { ITEM_IMG } from '../../src/ui/itemImages';
import { dailyItemIds, practiceItemIds, RUN_SHAPE, runShapeFor, dailyLength } from '../../src/game/daily';
import { addDays } from '../../src/game/time';
import { mulberry32 } from '../../src/game/rng';
import * as fs from 'fs';
import * as path from 'path';

test('item database is well formed', () => {
  const ids = new Set<string>();
  for (const i of ITEMS) {
    expect(ids.has(i.id)).toBe(false);
    ids.add(i.id);
    expect(i.price).toBeGreaterThan(0);
    expect(i.name.length).toBeGreaterThan(2);
    expect(i.basis.length).toBeGreaterThan(5);
    expect(i.status).toBe('unverified');
    expect(fs.existsSync(path.join(__dirname, '../../assets/items', i.image + '.png'))).toBe(true);
  }
  expect(ITEMS.length).toBeGreaterThanOrEqual(70);
  for (const d of ['easy', 'medium', 'hard']) expect(ITEMS.filter((i) => i.difficulty === d).length).toBeGreaterThanOrEqual(14);
});

test('no brand names in item text', () => {
  const brands = /\b(apple|iphone|samsung|sony|playstation|ps5|xbox|nintendo|tesla|rolex|gucci|louis vuitton|nike|adidas|starbucks|steinway|cessna|robinson|gulfstream|spacex|falcon|ferrari|lamborghini|ford|chevy|toyota|honda|harley|dyson|roomba|bose|canon|nikon|dell|hp|lego|disney|nfl|nba)\b/i;
  for (const i of ITEMS) expect(`${i.name} ${i.description} ${i.basis} ${i.fact}`).not.toMatch(brands);
});

test('daily selection is deterministic, unique, follows the run shape of its content version (v1: 7, v2: 10 from 2026-11-20, v3 catalog from 2026-11-21)', () => {
  const byId = Object.fromEntries([...ITEMS, ...ITEMS_V3].map((i) => [i.id, i]));
  let d = '2026-01-01';
  for (let n = 0; n < 800; n++, d = addDays(d, 1)) {
    const a = dailyItemIds(d);
    expect(a).toEqual(dailyItemIds(d));
    expect(new Set(a).size).toBe(dailyLength(d));
    expect(a.map((id) => byId[id].difficulty)).toEqual(runShapeFor(d));
  }
});

test('consecutive days do not repeat items', () => {
  let d = '2026-11-01';
  for (let n = 0; n < 200; n++, d = addDays(d, 1)) {
    const today = new Set(dailyItemIds(d));
    const tomorrow = dailyItemIds(addDays(d, 1));
    expect(tomorrow.filter((x) => today.has(x)).length).toBe(0);
  }
});

test('dates before the epoch still work', () => {
  expect(new Set(dailyItemIds('2025-06-01')).size).toBe(7);
});

test('practice never includes today\'s daily items and has no duplicates', () => {
  const r = mulberry32(42);
  for (let n = 0; n < 200; n++) {
    const daily = dailyItemIds('2026-11-19');
    const p = practiceItemIds(r, daily);
    expect(new Set(p).size).toBe(10);
    expect(p.some((x) => daily.includes(x))).toBe(false);
  }
});

test('content v2: 4 easy / 3 medium / 3 hard; v1 dailies before 2026-11-20 are unchanged (7 items, same ids)', () => {
  const byId = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
  const v2 = dailyItemIds('2026-11-20').map((id) => byId[id].difficulty);
  expect(v2.filter((d) => d === 'easy')).toHaveLength(4); expect(v2.filter((d) => d === 'medium')).toHaveLength(3); expect(v2.filter((d) => d === 'hard')).toHaveLength(3);
  expect(dailyItemIds('2026-11-19')).toEqual(['popcorn', 'robotvac', 'puppy', 'ticket', 'homebattery', 'racecar', 'bus']); // the live 7-item set from before the switch
  expect(dailyLength('2026-11-19')).toBe(7); expect(dailyLength('2026-11-20')).toBe(10);
});

test('catalog v3: 540 unique short items with art, real prices and a source; Daily switches on 2026-11-21 (NY) only', () => {
  expect(ITEMS_V3).toHaveLength(540);
  expect(new Set(ITEMS_V3.map((i) => i.id)).size).toBe(540);
  expect(new Set(ITEMS_V3.map((i) => i.name)).size).toBe(540);
  for (const i of ITEMS_V3) {
    expect(i.id.startsWith('v3-')).toBe(true);
    expect(i.name.length).toBeLessThanOrEqual(22);
    expect(i.description).toBe('');
    expect(i.price).toBeGreaterThan(0);
    expect(i.basis.length).toBeGreaterThan(3);
    expect(ITEM_IMG[i.image]).toBeTruthy();
    expect(fs.existsSync(path.join(__dirname, '../../assets/items-v3', i.image.slice(3) + '.webp'))).toBe(true);
    expect(ITEM_BY_ID[i.id]).toBe(i);
  }
  for (const d of ['easy', 'medium', 'hard']) expect(ITEMS_V3.filter((i) => i.difficulty === d).length).toBeGreaterThanOrEqual(20);
  const v3 = new Set(ITEMS_V3.map((i) => i.id));
  // Nov 20 and earlier: unchanged original catalog
  for (const d of ['2026-11-19', '2026-11-20', '2026-06-01']) expect(dailyItemIds(d).some((id) => v3.has(id))).toBe(false);
  for (const d of ['2026-11-21', '2026-12-25', '2027-06-01']) expect(dailyItemIds(d).every((id) => v3.has(id))).toBe(true);
  expect(dailyLength('2026-11-21')).toBe(10);
  expect(runShapeFor('2026-11-21')).toEqual(RUN_SHAPE);
});
