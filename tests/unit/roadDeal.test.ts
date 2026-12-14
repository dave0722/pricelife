/**
 * Road to Riches dealing: no item repeats until the combined everyday+luxury pool is exhausted.
 * (David, Nov 26 10:22 PM: "Got some repeats already in price ride" — luxury used to recycle on its own bag.)
 */
import * as G from '../../src/game/state';
import {
  ROAD_COMMON_ITEMS,
  ROAD_LUXURY_ITEMS,
  ROAD_POOL_ITEMS,
  dealRoadRun,
} from '../../src/road/items';
import { practicePoolRev } from '../../src/game/practiceBag';
import { PRACTICE_ITEMS } from '../../src/game/practicePool';

const T0 = Date.UTC(2026, 10, 26, 17, 0, 0);
const POOL = ROAD_COMMON_ITEMS.length + ROAD_LUXURY_ITEMS.length;
const LUX = new Set(ROAD_LUXURY_ITEMS.map((i) => i.id));

function finish(s: G.SaveState): G.SaveState {
  if (s.run && !s.run.finished) s = { ...s, run: { ...s.run, finished: true } };
  return G.clearFinishedRun(s);
}

function playRuns(n: number, rand: () => number = Math.random, hydrateEach = false) {
  let s = G.newSave(T0);
  const runs: string[][] = [];
  for (let r = 1; r <= n; r++) {
    s = G.startRun(finish(s), 'practice', T0 + r * 60_000, rand, { road: true });
    runs.push([...s.run!.itemIds]);
    if (hydrateEach) s = G.hydrate(JSON.parse(JSON.stringify(s)), T0 + r * 60_000 + 1);
  }
  return { s, runs };
}

test('road pool has at least 400 sourced everyday + luxury items (40 full runs)', () => {
  expect(ROAD_COMMON_ITEMS.length).toBeGreaterThan(ROAD_LUXURY_ITEMS.length);
  expect(ROAD_LUXURY_ITEMS.length).toBeGreaterThanOrEqual(22);
  expect(ROAD_POOL_ITEMS).toHaveLength(POOL);
  expect(POOL).toBeGreaterThanOrEqual(400);
  expect(new Set(ROAD_POOL_ITEMS.map((i) => i.id)).size).toBe(POOL);
  for (const i of ROAD_POOL_ITEMS) {
    expect(i.price).toBeGreaterThan(0);
    expect(i.basis.length).toBeGreaterThan(3);
    expect(i.name.length).toBeLessThanOrEqual(22);
  }
});

test('within a run the 10 items are unique and come from the road pool', () => {
  const { runs } = playRuns(5);
  for (const ids of runs) {
    expect(ids).toHaveLength(10);
    expect(new Set(ids).size).toBe(10);
    expect(ids.every((id) => ROAD_POOL_ITEMS.some((i) => i.id === id))).toBe(true);
    const lux = ids.filter((id) => LUX.has(id)).length;
    expect(lux).toBeGreaterThanOrEqual(1);
    expect(lux).toBeLessThanOrEqual(2);
  }
});

test('no cross-run repeats until the full pool is exhausted (at least 40 unique runs)', () => {
  const uniqueRuns = Math.floor(POOL / 10);
  expect(uniqueRuns).toBeGreaterThanOrEqual(40);
  const { runs, s } = playRuns(uniqueRuns);
  const seen = new Set<string>();
  let firstRepeat = 0;
  runs.forEach((ids, i) => {
    const overlap = ids.filter((id) => seen.has(id));
    if (overlap.length && !firstRepeat) firstRepeat = i + 1;
    ids.forEach((id) => seen.add(id));
  });
  expect(firstRepeat).toBe(0);
  expect(seen.size).toBe(uniqueRuns * 10);
  // next run starts a new cycle and may repeat
  const next = G.startRun(finish(s), 'practice', T0 + (uniqueRuns + 1) * 60_000, Math.random, { road: true });
  expect(next.run!.itemIds.some((id) => seen.has(id))).toBe(true);
  expect(new Set(next.run!.itemIds).size).toBe(10);
});

test('luxury is not recycled early while everyday items are still unseen', () => {
  // The old two-bag refill repeated a luxury item around run 16, with 60+ common still left.
  const uniqueRuns = Math.floor(POOL / 10);
  const { runs } = playRuns(uniqueRuns);
  const seenLux = new Set<string>();
  let earlyLuxRepeat = 0;
  const seenAll = new Set<string>();
  runs.forEach((ids, i) => {
    for (const id of ids.filter((x) => LUX.has(x))) {
      if (seenLux.has(id) && !earlyLuxRepeat) earlyLuxRepeat = i + 1;
      seenLux.add(id);
    }
    ids.forEach((id) => seenAll.add(id));
  });
  expect(earlyLuxRepeat).toBe(0);
  expect(seenLux.size).toBeGreaterThanOrEqual(ROAD_LUXURY_ITEMS.length - (POOL % 10)); // the last POOL % 10 items are dealt with the next cycle's run
  expect(seenAll.size).toBe(uniqueRuns * 10);
});

test('the local bags survive hydrate (reload / local storage) with no repeats', () => {
  const { runs } = playRuns(12, Math.random, true);
  const seen = new Set<string>();
  for (const ids of runs) {
    expect(ids.some((id) => seen.has(id))).toBe(false);
    ids.forEach((id) => seen.add(id));
  }
  expect(seen.size).toBe(120);
});

test('dealRoadRun does not reshuffle a stale full-practice bag as if it were the road bag', () => {
  const stale = {
    bag: ['v3-banana', 'v3-horse'],
    last: 'v3-banana',
    bagRev: practicePoolRev(PRACTICE_ITEMS),
  };
  const a = dealRoadRun(stale, Math.random, []);
  expect(a.itemIds).toHaveLength(10);
  expect(a.bag.rev).toBe(practicePoolRev(ROAD_COMMON_ITEMS));
  expect(a.bag.remaining.length).toBeGreaterThan(100);
  const b = dealRoadRun({ bag: a.bag.remaining, last: a.bag.last, bagRev: a.bag.rev, lux: a.lux.remaining, luxLast: a.lux.last, luxRev: a.lux.rev }, Math.random, []);
  expect(b.itemIds.some((id) => a.itemIds.includes(id))).toBe(false);
});
