jest.mock('../../src/game/extraItemsGate', () => ({ EXTRA_ITEMS_SERVER_READY: true, EXTRA_ITEMS_ON: true })); // t1099u: these tests describe the "extras on" pools (prod keeps them off until the SQL is applied)
import { ITEMS, ITEM_BY_ID, Item } from '../../src/game/items';
import { PRACTICE_ITEMS, PRICE_ITEMS_V3, SHOWDOWN_PRACTICE_ITEMS } from '../../src/game/practicePool';
import { ROAD_EXTRA2_ITEMS } from '../../src/game/itemsRoadExtra2';
import { ROAD_EXTRA3_PRICE_ITEMS } from '../../src/game/itemsRoadExtra3';
const XN = ROAD_EXTRA2_ITEMS.length + ROAD_EXTRA3_PRICE_ITEMS.length;
import { dealPracticeItems, emptyPracticeBag, practicePoolRev, PracticeBag } from '../../src/game/practiceBag';
import { dailyItemIds } from '../../src/game/daily';
import { mulberry32 } from '../../src/game/rng';
import * as G from '../../src/game/state';
import * as fs from 'fs';
import * as path from 'path';

const toy = (n: number, prefix = 't'): Item[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i}`,
    name: `${prefix}${i}`,
    description: 'x',
    image: 'coin',
    price: i + 1,
    priceType: 'average',
    basis: 'test price basis text',
    status: 'unverified',
    verifiedOn: null,
    difficulty: 'easy',
    category: 'everyday',
    fact: 'fact',
  }));

function dealAll(bag: PracticeBag | null, rand: () => number, items: Item[], exclude: string[] = [], count = 10) {
  const out: string[][] = [];
  let b = bag;
  const total = items.length;
  // enough runs to finish one cycle and start the next
  const runs = Math.ceil(total / count) + 2;
  for (let i = 0; i < runs; i++) {
    const d = dealPracticeItems(b, rand, exclude, items, count);
    out.push(d.itemIds);
    b = d.bag;
  }
  return { runs: out, bag: b! };
}

test('practice pool is the catalog-v3 price pool (359 items) plus the batch-2 extras; the 74 originals and 400 Showdown products stay registered', () => {
  expect(ITEMS.length).toBe(74);
  expect(SHOWDOWN_PRACTICE_ITEMS.length).toBe(400);
  expect(PRICE_ITEMS_V3.length).toBe(359); // price pool (Higher-or-Lower items have their own pool)
  expect(PRACTICE_ITEMS.length).toBe(359 + XN); // + the sourced batch-2 extras
  expect(PRACTICE_ITEMS.every((i) => i.id.startsWith('v3-'))).toBe(true);
  for (const i of [...ITEMS, ...SHOWDOWN_PRACTICE_ITEMS]) expect(ITEM_BY_ID[i.id]).toBe(i);
  const ids = PRACTICE_ITEMS.map((i) => i.id);
  expect(new Set(ids).size).toBe(359 + XN);
  for (const i of PRACTICE_ITEMS) {
    expect(i.price).toBeGreaterThan(0);
    expect(ITEM_BY_ID[i.id]).toBe(i);
  }
  for (const i of SHOWDOWN_PRACTICE_ITEMS) {
    expect(i.priceType).toBe('average');
    expect(i.status).toBe('verified');
    const show = path.join(__dirname, '../../assets/showdown', i.image + '.webp');
    const hd = path.join(__dirname, '../../assets/items-hd', i.image + '.webp');
    expect(fs.existsSync(show) || fs.existsSync(hd)).toBe(true);
  }
});

test('no item repeats within a practice session', () => {
  const r = mulberry32(7);
  let bag: PracticeBag | null = null;
  for (let n = 0; n < 80; n++) {
    const d = dealPracticeItems(bag, r, dailyItemIds('2026-11-20'), PRACTICE_ITEMS, 10);
    expect(d.itemIds).toHaveLength(10);
    expect(new Set(d.itemIds).size).toBe(10);
    bag = d.bag;
  }
});

test('a full cycle is dealt before any item repeats, then the bag reshuffles', () => {
  const items = toy(25);
  const r = mulberry32(99);
  const { runs } = dealAll(null, r, items, [], 10);
  const first = [...runs[0], ...runs[1]]; // 20
  const firstCycle = [...first, ...runs[2].slice(0, 5)]; // 25
  expect(new Set(firstCycle).size).toBe(25);
  expect(new Set(firstCycle)).toEqual(new Set(items.map((i) => i.id)));
  // 3rd run: 5 leftover + 5 from the next cycle
  const leftover = runs[2].slice(0, 5);
  const nextHead = runs[2].slice(5);
  expect(new Set(leftover).size).toBe(5);
  // New cycle may reuse earlier-cycle items, but not ones already in this run, and not start with the last of the old cycle.
  expect(nextHead.some((id) => leftover.includes(id))).toBe(false);
  expect(nextHead[0]).not.toBe(leftover[4]);
});

test('the last item of one cycle is never the first of the next', () => {
  const items = toy(10);
  for (let seed = 1; seed <= 80; seed++) {
    const r = mulberry32(seed);
    const a = dealPracticeItems(null, r, [], items, 10);
    expect(a.itemIds).toHaveLength(10);
    expect(new Set(a.itemIds).size).toBe(10);
    const b = dealPracticeItems(a.bag, r, [], items, 10);
    expect(b.itemIds[0]).not.toBe(a.itemIds[9]);
    expect(new Set(b.itemIds).size).toBe(10);
  }
});

test('bag persistence across reloads: a serialized bag continues the cycle with no early repeats', () => {
  const items = toy(30);
  const r = mulberry32(123);
  let bag: PracticeBag | null = null;
  const seen: string[] = [];
  for (let i = 0; i < 2; i++) {
    const d = dealPracticeItems(bag, r, [], items, 10);
    seen.push(...d.itemIds);
    bag = JSON.parse(JSON.stringify(d.bag));
  }
  expect(new Set(seen).size).toBe(20);
  const d = dealPracticeItems(bag, r, [], items, 10);
  const firstCycle = [...seen, ...d.itemIds];
  expect(new Set(firstCycle).size).toBe(30);
});

test("today's Daily Run items are skipped in Practice when the pool is large enough", () => {
  const r = mulberry32(5);
  const daily = dailyItemIds('2026-11-20');
  let bag = emptyPracticeBag();
  const seen: string[] = [];
  // one full cycle of the eligible pool (474 - 10 daily)
  const eligible = PRACTICE_ITEMS.length - daily.length;
  const runs = Math.floor(eligible / 10);
  for (let i = 0; i < runs; i++) {
    const d = dealPracticeItems(bag, r, daily, PRACTICE_ITEMS, 10);
    expect(d.itemIds.some((id) => daily.includes(id))).toBe(false);
    seen.push(...d.itemIds);
    bag = d.bag;
  }
  expect(new Set(seen).size).toBe(runs * 10);
  expect(seen.some((id) => daily.includes(id))).toBe(false);
});

test('startRun persists the bag on the save; hydrate continues it after a reload', () => {
  const now = Date.UTC(2026, 10, 20, 17, 0, 0); // noon-ish NY on 2026-11-20
  const rand = mulberry32(11);
  let s = G.startRun(G.newSave(now), 'practice', now, rand);
  expect(new Set(s.run!.itemIds).size).toBe(10);
  expect(s.practice.bag?.length).toBe(PRACTICE_ITEMS.length - 10); // 10 daily excluded stay in the bag, 10 dealt
  // Daily items are excluded, so remaining should be 474 - 10 dealt; the 10 daily stay in remaining.
  expect(s.practice.bag!.length + 10).toBe(PRACTICE_ITEMS.length);
  const first = s.run!.itemIds.slice();
  const raw = JSON.parse(JSON.stringify(s));
  let s2 = G.hydrate(raw, now + 1000);
  expect(s2.practice.bag).toEqual(s.practice.bag);
  expect(s2.practice.last).toBe(s.practice.last);
  s2 = G.clearFinishedRun({ ...s2, run: { ...s2.run!, finished: true } });
  s2 = G.startRun(s2, 'practice', now + 2000, rand);
  const second = s2.run!.itemIds;
  expect(new Set(second).size).toBe(10);
  expect(second.some((id) => first.includes(id))).toBe(false);
});

test('Daily Run and Archive have no repeats within a run', () => {
  for (const date of ['2026-11-19', '2026-11-20', '2026-12-01', '2026-01-01']) {
    const ids = dailyItemIds(date);
    expect(new Set(ids).size).toBe(ids.length);
  }
});

test('practicePoolRev tracks pool size so a new catalog starts a fresh bag', () => {
  expect(practicePoolRev(PRACTICE_ITEMS)).toBe('v3-' + (359 + XN));
  // a bag saved against the old 474-item pool resets and never deals a stale id
  const old: PracticeBag = { remaining: ['bread', 'eggs'], last: 'bread', rev: 'v1-474' };
  const fresh = dealPracticeItems(old, mulberry32(3), [], PRACTICE_ITEMS, 10);
  expect(fresh.bag.rev).toBe('v3-' + (359 + XN));
  expect(fresh.itemIds.every((id) => id.startsWith('v3-'))).toBe(true);
  const stale: PracticeBag = { remaining: ['nope'], last: 'nope', rev: 'old' };
  const d = dealPracticeItems(stale, mulberry32(1), [], toy(12), 10);
  expect(d.itemIds).toHaveLength(10);
  expect(d.itemIds.includes('nope')).toBe(false);
  expect(d.bag.rev).toBe('v1-12');
});
