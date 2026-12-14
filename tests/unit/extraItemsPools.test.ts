/**
 * t1099u (Dec 12 2026): the 30 batch-2 + 172 batch-3 sourced items in every mode that deals items, behind the server gate
 * (src/game/extraItemsGate.ts), with the no-repeat shuffle bag. Pure unit checks only; nothing here talks to Supabase.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SaveState } from '../../src/game/state';
import { mulberry32 } from '../../src/game/rng';
import { mergeRecent, RECENT_ITEMS_MAX, readRecentItems, rememberRecentItems, RECENT_ITEMS_KEY } from '../../src/game/recentItems';
import { ROAD_EXTRA2_ITEMS } from '../../src/game/itemsRoadExtra2';
import { ROAD_EXTRA3_ITEMS, ROAD_EXTRA3_HOL_ITEMS, ROAD_EXTRA3_PRICE_ITEMS } from '../../src/game/itemsRoadExtra3';
import { ITEM_IMG } from '../../src/ui/itemImages';
import { pickNext } from '../../src/game/holRules';

type Mods = { road: typeof import('../../src/road/items'); practice: typeof import('../../src/game/practicePool'); hol: typeof import('../../src/game/holPool'); ladder: typeof import('../../src/game/ladderRules'); state: typeof import('../../src/game/state') };
function load(preview: boolean): Mods {
  const prev = process.env.EXPO_PUBLIC_PREVIEW;
  process.env.EXPO_PUBLIC_PREVIEW = preview ? '1' : '';
  let m!: Mods;
  jest.isolateModules(() => {
    m = { road: require('../../src/road/items'), practice: require('../../src/game/practicePool'), hol: require('../../src/game/holPool'), ladder: require('../../src/game/ladderRules'), state: require('../../src/game/state') };
  });
  if (prev === undefined) delete process.env.EXPO_PUBLIC_PREVIEW; else process.env.EXPO_PUBLIC_PREVIEW = prev;
  return m;
}
const OFF = load(false), ON = load(true);
const G = ON.state; // the game state module wired to the extras-on pools
const PRICE_EXTRA = [...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_PRICE_ITEMS];

test('pool sizes per mode, before (prod gate closed) and after (extras on)', () => {
  const row = (M: Mods) => ({
    road: M.road.ROAD_POOL_ITEMS.length, roadCommon: M.road.ROAD_COMMON_ITEMS.length, roadLuxury: M.road.ROAD_LUXURY_ITEMS.length,
    practice: M.practice.PRACTICE_ITEMS.length, hol: M.hol.HOL_POOL.length, ladder: M.hol.HOL_BASE_POOL.length,
  });
  const before = row(OFF), after = row(ON);
  console.log('pool sizes before:', JSON.stringify(before), 'after:', JSON.stringify(after));
  expect(before).toEqual({ road: 400, roadCommon: 373, roadLuxury: 27, practice: 359, hol: 280, ladder: 280 });
  expect(after.road).toBe(400 + PRICE_EXTRA.length);
  expect(after.roadLuxury).toBe(27);
  expect(after.practice).toBe(359 + PRICE_EXTRA.length);
  expect(after.hol).toBe(280 + ROAD_EXTRA3_HOL_ITEMS.length);
  expect(after.ladder).toBe(280); // the Daily Ladder keeps its frozen pool
  expect(PRICE_EXTRA.length).toBe(30 + 153);
  expect(ROAD_EXTRA3_HOL_ITEMS.length).toBe(19);
  expect(ROAD_EXTRA2_ITEMS.length + ROAD_EXTRA3_ITEMS.length).toBe(30 + 172);
});

test('prod gate closed: none of the extras reach Road, Practice or Higher or Lower', () => {
  const all = new Set([...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_ITEMS].map((i) => i.id));
  for (const list of [OFF.road.ROAD_POOL_ITEMS, OFF.practice.PRACTICE_ITEMS, OFF.hol.HOL_POOL]) expect(list.filter((i) => all.has(i.id))).toEqual([]);
});

test('extras on: every extra is in exactly one mode pool; Road and Practice share the price pool, Higher or Lower has its own', () => {
  const road = new Set(ON.road.ROAD_POOL_ITEMS.map((i) => i.id)), prac = new Set(ON.practice.PRACTICE_ITEMS.map((i) => i.id)), hol = new Set(ON.hol.HOL_POOL.map((i) => i.id));
  for (const i of PRICE_EXTRA) { expect(road.has(i.id)).toBe(true); expect(prac.has(i.id)).toBe(true); expect(hol.has(i.id)).toBe(false); }
  for (const i of ROAD_EXTRA3_HOL_ITEMS) { expect(hol.has(i.id)).toBe(true); expect(road.has(i.id)).toBe(false); expect(prac.has(i.id)).toBe(false); }
  expect(new Set(ON.road.ROAD_POOL_ITEMS.map((i) => i.id)).size).toBe(ON.road.ROAD_POOL_ITEMS.length);
});

test('friend-challenge item codes of the old Road pool do not move (new items are appended)', () => {
  const o = OFF.road.ROAD_POOL_ITEMS.map((i) => i.id), n = ON.road.ROAD_POOL_ITEMS.map((i) => i.id);
  expect(n.slice(0, o.length)).toEqual(o);
});

test('no missing images: every extra item has art that exists on disk', () => {
  const ui = path.join(__dirname, '../../src/ui');
  const src = ['itemImages.ts', 'itemImagesV3.ts', 'itemImagesExtra3.ts'].map((f) => fs.readFileSync(path.join(ui, f), 'utf8')).join('\n');
  const fileOf = new Map([...src.matchAll(/^\s*([a-z0-9_]+):\s*require\('([^']+)'\)/gm)].map((m) => [m[1], m[2]]));
  const missing: string[] = [];
  for (const i of [...ROAD_EXTRA2_ITEMS, ...ROAD_EXTRA3_ITEMS]) {
    const rel = fileOf.get(i.image);
    if (!ITEM_IMG[i.image] || !rel || !fs.existsSync(path.resolve(ui, rel))) missing.push(i.id + ' -> ' + i.image);
  }
  expect(missing).toEqual([]);
});

describe('shuffle bag (Classic Road deal, shared by Practice and the Road runner)', () => {
  const T0 = Date.UTC(2026, 10, 26, 17, 0, 0);
  const finish = (s: SaveState) => G.clearFinishedRun(s.run && !s.run.finished ? { ...s, run: { ...s.run, finished: true } } : s);
  const lux = new Set(ON.road.ROAD_LUXURY_ITEMS.map((i) => i.id));

  test('cycles fully: every item exactly once per cycle, every run exactly 10 unique items (also across the cycle boundary)', () => {
    const POOL = ON.road.ROAD_POOL_ITEMS.length; // 583, not a multiple of 10: the boundary run must still have 10 items
    const rand = mulberry32(11);
    let bags: any = null; const dealt: string[] = [];
    const runs = Math.ceil((2 * POOL) / 10);
    for (let r = 0; r < runs; r++) {
      const d = ON.road.dealRoadRun(bags, rand, []);
      expect(d.itemIds).toHaveLength(10); expect(new Set(d.itemIds).size).toBe(10);
      bags = { bag: d.bag.remaining, last: d.bag.last, bagRev: d.bag.rev, lux: d.lux.remaining, luxLast: d.lux.last, luxRev: d.lux.rev };
      dealt.push(...d.itemIds);
    }
    const first = dealt.slice(0, Math.floor(POOL / 10) * 10);
    expect(new Set(first).size).toBe(first.length); // no repeat until the pool is (all but < 10 items) exhausted
    const seen = new Set(dealt.slice(0, POOL));
    expect(seen.size).toBe(POOL); // the first POOL deals cover the whole pool: every item seen once
    for (const i of ON.road.ROAD_POOL_ITEMS) expect(dealt.filter((x) => x === i.id).length).toBeGreaterThanOrEqual(1);
    expect(dealt.filter((id) => ROAD_EXTRA2_ITEMS.some((i) => i.id === id)).length).toBeGreaterThan(0);
  });

  test('the Road runner path: private run + bag handed back (saveRoadBag) + device recent list = no repeats across runs and across Classic', () => {
    // mirrors rrRunner.startNow: deal from a copy of the saved game, then copy ONLY the bag fields back into the saved game
    let saved = G.newSave(T0); let recent: string[] = [];
    const seen = new Set<string>(); const rand = mulberry32(5); const per: string[][] = [];
    const N = 50; // 50 runner runs + 7 Classic runs = 57 runs = 570 of the 583 items, all from one cycle
    for (let r = 1; r <= N; r++) {
      const copy = JSON.parse(JSON.stringify(saved)) as SaveState; copy.run = null; copy.pausedModes = {};
      const s = G.startRun(copy, 'practice', T0 + r * 60_000, rand, { road: true, avoid: recent });
      const ids = s.run!.itemIds; per.push(ids);
      recent = mergeRecent(recent, [...ids].reverse());
      const p = s.practice; saved = { ...saved, practice: { ...saved.practice, bag: p.bag, last: p.last, bagRev: p.bagRev, lux: p.lux, luxLast: p.luxLast, luxRev: p.luxRev } };
      if (r % 7 === 0) { // a Classic run in between uses the same saved bag
        const c = G.startRun(finish(saved), 'practice', T0 + r * 60_000 + 5, rand, { road: true, avoid: recent });
        per.push(c.run!.itemIds); recent = mergeRecent(recent, [...c.run!.itemIds].reverse()); saved = { ...c, run: null, pausedModes: {} } as SaveState;
      }
    }
        for (const ids of per) { expect(ids).toHaveLength(10); expect(ids.filter((id) => seen.has(id))).toEqual([]); ids.forEach((id) => seen.add(id)); }
    expect(per.flat().some((id) => PRICE_EXTRA.some((i) => i.id === id))).toBe(true);
  });

  test('1-2 famous luxury items per run while the luxury deck lasts', () => {
    let s = G.newSave(T0);
    for (let r = 1; r <= 15; r++) { s = G.startRun(finish(s), 'practice', T0 + r * 60_000, mulberry32(r), { road: true }); const n = s.run!.itemIds.filter((id) => lux.has(id)).length; expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(2); }
  });
});

test('recent-items list: newest first, unique, capped, localStorage only', () => {
  expect(mergeRecent(['a', 'b'], ['c', 'a'])).toEqual(['c', 'a', 'b']);
  expect(mergeRecent([], Array.from({ length: 200 }, (_, i) => 'i' + i))).toHaveLength(RECENT_ITEMS_MAX);
  const store = new Map<string, string>();
  (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
  expect(readRecentItems()).toEqual([]);
  rememberRecentItems(['x', 'y']); rememberRecentItems(['z']);
  expect(readRecentItems()).toEqual(['z', 'y', 'x']);
  expect([...store.keys()]).toEqual([RECENT_ITEMS_KEY]);
  expect(readRecentItems()).toContain('x'); expect(readRecentItems()).toContain('z');
  delete (globalThis as any).localStorage;
});

test('Higher or Lower deals the new fee items, and the Daily Ladder is unchanged by them', () => {
  const holNew = new Set(ROAD_EXTRA3_HOL_ITEMS.map((i) => i.id));
  let hits = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const r = mulberry32(seed); let prev = null as any; const used = new Set<string>();
    for (let k = 0; k < 30; k++) { const it = pickNext(ON.hol.HOL_POOL, used, prev, r, k); if (!it) break; used.add(it.id); prev = it; if (holNew.has(it.id)) hits++; }
  }
  expect(hits).toBeGreaterThan(0);
  const day = (i: number) => new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10);
  for (let i = 0; i < 40; i++) expect(ON.ladder.dailyLadder(day(i)).ids).toEqual(OFF.ladder.dailyLadder(day(i)).ids);
});

describe('server rows: the unapplied SQL matches the client items exactly', () => {
  const mig = (f: string) => fs.readFileSync(path.join(__dirname, '../../supabase/migrations', f), 'utf8');
  const parse = (sql: string) => [...sql.matchAll(/^\('([^']+)', '((?:[^']|'')*)', ([0-9.]+), '((?:[^']|'')*)', DATE '([0-9-]+)', (true|false), '(price|hol)', (\d+)\)/gm)]
    .map((m) => ({ id: m[1], name: m[2].replace(/''/g, "'"), price: Number(m[3]), active: m[6] === 'true', pool: m[7], w: Number(m[8]) }));
  const r2 = parse(mig('20261205224500_road_extra2_items.sql')), r3 = parse(mig('20261206230000_road_extra3_items.sql')), rh = parse(mig('20261212180000_hol_extra3_items.sql'));
  test('price rows (batch 2 + batch 3 price items): same ids, names, prices; pool=price, active, hol_weight 0', () => {
    const rows = [...r2, ...r3];
    expect(rows.map((r) => r.id).sort()).toEqual(PRICE_EXTRA.map((i) => i.id).sort());
    const by = new Map(PRICE_EXTRA.map((i) => [i.id, i]));
    for (const r of rows) { const i = by.get(r.id)!; expect(r.name).toBe(i.name); expect(r.price).toBe(i.price); expect([r.pool, r.active, r.w]).toEqual(['price', true, 0]); }
  });
  test('Higher or Lower rows: same ids, names, prices; pool=hol, not active, hol_weight 2 (client weight 1 x 2)', () => {
    expect(rh.map((r) => r.id).sort()).toEqual(ROAD_EXTRA3_HOL_ITEMS.map((i) => i.id).sort());
    const by = new Map(ROAD_EXTRA3_HOL_ITEMS.map((i) => [i.id, i]));
    for (const r of rh) { const i = by.get(r.id)!; expect(r.name).toBe(i.name); expect(r.price).toBe(i.price); expect([r.pool, r.active, r.w]).toEqual(['hol', false, 2]); }
    expect(new Set([...r2, ...r3, ...rh].map((r) => r.id)).size).toBe(r2.length + r3.length + rh.length);
  });
});
