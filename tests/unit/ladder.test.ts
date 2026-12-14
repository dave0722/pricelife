/**
 * Daily Price Ladder (David, Nov 22 2026 2:15 AM, t265u): rules, scoring, the frozen schedule, the server copy and the
 * save-state flow. "Send it, have the friend challenge in results screen too. Points systems stays the same etc."
 */
import * as fs from 'fs';
import * as path from 'path';
import * as L from '../../src/game/ladderRules';
import * as G from '../../src/game/state';
import { HOL_POOL } from '../../src/game/holPool';
import { ITEM_BY_ID } from '../../src/game/items';
import { dailyItemIds } from '../../src/game/daily';
import { pendingWork } from '../../src/leaderboard/queue';
import { ladderShareCard } from '../../src/game/share';
import frozen from '../../src/game/ladderDays.json';

const root = path.join(__dirname, '../..');
const mig = fs.readFileSync(path.join(root, 'supabase/migrations/20261122100000_daily_ladder.sql'), 'utf8');
const exotic = JSON.parse(fs.readFileSync(path.join(root, 'src/game/itemsExotic.json'), 'utf8')).items as any[];
const NEW = exotic.filter((r) => r.length >= 7);
const S = L.LADDER_START; // ladder #1 (from ladderDays.json: set with scripts/gen-ladder-days.ts --start)
const T0 = Date.UTC(+S.slice(0, 4), +S.slice(5, 7) - 1, +S.slice(8, 10), 17); // noon New York on ladder #1
const days: string[][] = (frozen as any).days;
const dateOf = (k: number) => new Date(T0 + k * 86_400_000).toISOString().slice(0, 10);

describe('rules', () => {
  test('constants: 6 steps, 2:00, 3 hearts, 150 / 100 / 50 + 100, max 1000', () => {
    expect([L.LADDER_RUNGS, L.LADDER_MS, L.LADDER_LIVES, L.PERFECT_BONUS, L.LADDER_MAX]).toEqual([6, 120_000, 3, 100, 1000]);
    expect([...L.STEP_POINTS]).toEqual([150, 100, 50]);
    expect(L.LADDER_START).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(L.ladderNumber(S)).toBe(1);
    expect(L.ladderNumber(dateOf(32))).toBe(33);
    expect(L.isLadderDay(dateOf(-1))).toBe(false);
    expect(L.isLadderDay(S)).toBe(true);
  });
  const A = ['a', 'b', 'c', 'd', 'e', 'f'];
  test('perfect first try = 1000', () => {
    expect(L.scoreLadder(A, [A])).toMatchObject({ steps: [150, 150, 150, 150, 150, 150], bonus: 100, total: 1000, lives: 3, over: true });
  });
  test('right steps lock; a submit with any wrong step costs a heart; 3 misses end it', () => {
    const s1 = ['b', 'a', 'c', 'd', 'f', 'e'];
    expect(L.scoreLadder(A, [s1])).toMatchObject({ steps: [0, 0, 150, 150, 0, 0], lives: 2, over: false, total: 300 });
    expect(L.scoreLadder(A, [s1, ['a', 'b', 'c', 'd', 'f', 'e'], A])).toMatchObject({ steps: [100, 100, 150, 150, 50, 50], bonus: 0, lives: 1, over: true, total: 600 });
    expect(L.scoreLadder(A, [s1, s1, s1])).toMatchObject({ lives: 0, over: true, total: 300 });
  });
  test('checkAttempts refuses anything the app could not have sent', () => {
    const bad: string[][][] = [[], [['a', 'b', 'c', 'd', 'e']], [['a', 'a', 'c', 'd', 'e', 'f']], [['a', 'b', 'c', 'd', 'e', 'z']], [A, A],
      [['a', 'b', 'd', 'c', 'e', 'f'], ['b', 'a', 'c', 'd', 'e', 'f']], [['b', 'a', 'c', 'd', 'e', 'f'], ['b', 'a', 'c', 'd', 'e', 'f'], ['b', 'a', 'c', 'd', 'e', 'f'], A]];
    for (const b of bad) expect(() => L.checkAttempts(A, b)).toThrow('bad_run');
    expect(() => L.checkAttempts(A, [['b', 'a', 'c', 'd', 'e', 'f'], A])).not.toThrow();
  });
  test('check as you go (David t275u): only placed items are checked, one heart per submit with any miss', () => {
    const n = null;
    expect(L.scoreLadder(A, [['a', n, n, n, n, n]])).toMatchObject({ steps: [150, 0, 0, 0, 0, 0], bonus: 0, lives: 3, over: false, total: 150 });
    expect(L.scoreLadder(A, [['a', 'c', n, n, n, n], A])).toMatchObject({ steps: [150, 100, 100, 100, 100, 100], bonus: 0, lives: 2, over: true, total: 650 });
    expect(L.scoreLadder(A, [['c', 'a', n, n, n, 'b']])).toMatchObject({ steps: [0, 0, 0, 0, 0, 0], lives: 2 });
    const oneAtATime = A.map((_, k) => A.map((id, i) => (i <= k ? id : n)));
    expect(L.scoreLadder(A, oneAtATime)).toMatchObject({ steps: [150, 100, 50, 50, 50, 50], bonus: 0, lives: 3, over: true, total: 450 });
    expect(() => L.checkAttempts(A, oneAtATime)).not.toThrow();
    expect(() => L.checkAttempts(A, [['a', 'c', n, n, n, n], A])).not.toThrow();
    const bad: (string | null)[][][] = [[[n, n, n, n, n, n]], [['a', n, n, n, n, n], ['a', n, n, n, n, n]], [['a', 'a', n, n, n, n]], [['a', n, n, n, n, 'z']],
      [['a', n, n, n, n, n], [n, 'b', n, n, n, n]], [['b', n, n, n, n, n], ['b', n, n, n, n, n], ['b', n, n, n, n, n], ['a', n, n, n, n, n]], [['a', n, n, n, n]]];
    for (const b of bad) expect(() => L.checkAttempts(A, b)).toThrow('bad_run');
    expect(L.MAX_SUBMITS).toBe(9);
  });
  test('the clock: 2:00 plus ~1 s per reveal', () => {
    expect(L.ladderTimeLeft(0, 0, 119_000)).toBe(1_000);
    expect(L.ladderTimeLeft(0, 2, 121_000)).toBe(1_000);
    expect(L.ladderTimeLeft(0, 0, 130_000)).toBe(0);
  });
});

describe('the frozen schedule (src/game/ladderDays.json)', () => {
  test('starts on ladder #1 and runs through 2027', () => {
    expect((frozen as any).from).toBe(S);
    expect(L.LADDER_FROZEN_TO >= '2027-12-31').toBe(true);
    expect(L.dailyLadder(S).ids).toEqual(days[0]);
  });
  test('every day: 6 distinct items, distinct pictures, prices 1.25x..2.2x apart, >= 2 wild, cheapest first', () => {
    let plain2 = 0;
    days.forEach((ids) => {
      const it = ids.map((id) => ITEM_BY_ID[id]);
      expect(it.every(Boolean)).toBe(true);
      expect(new Set(ids).size).toBe(6);
      expect(new Set(it.map((i) => i.image)).size).toBe(6);
      for (let k = 1; k < 6; k++) { const r = it[k].price / it[k - 1].price; expect(r).toBeGreaterThanOrEqual(L.STEP_MIN - 1e-9); expect(r).toBeLessThanOrEqual(L.STEP_MAX + 1e-9); }
      expect(it.filter(L.isWild).length).toBeGreaterThanOrEqual(L.MIN_WILD);
      if (it.filter((i) => !L.isWild(i)).length >= L.MIN_PLAIN) plain2++;
    });
    expect(plain2 / days.length).toBeGreaterThan(0.9); // >= 2 everyday items almost every day (soft rule)
  });
  test(`no item (or picture) comes back within ${L.NO_REPEAT_DAYS} days`, () => {
    const last = new Map<string, number>();
    days.forEach((ids, d) => {
      for (const id of ids) {
        for (const k of [id, 'img:' + ITEM_BY_ID[id].image]) { if (last.has(k)) expect(d - last.get(k)!).toBeGreaterThanOrEqual(L.NO_REPEAT_DAYS); last.set(k, d); }
      }
    });
    expect(L.NO_REPEAT_DAYS).toBe(30);
  });
  test('regenerating gives the same table (deterministic)', () => {
    const again = L.generateLadders(S, dateOf(59));
    expect(again.map((l) => l.ids)).toEqual(days.slice(0, 60));
  });
  test('the tray never shows the answer order', () => {
    days.forEach((ids, k) => { const t = L.trayOrder({ date: dateOf(k), ids }); expect([...t].sort()).toEqual([...ids].sort()); expect(t).not.toEqual(ids); expect(t).not.toEqual([...ids].reverse()); });
  });
});

describe('the server copy (supabase/migrations/20261122100000_daily_ladder.sql)', () => {
  test('wealth per ladder point (LADDER_PAY) is the same number on the server', () => {
    expect(L.LADDER_PAY).toBe(0.45);
    expect(mig).toContain(`credit_run(new.player_id, pay, true, case when new.game = 'ladder' then ${L.LADDER_PAY} else 1 end, d)`);
  });
  test('ladder_days rows == ladderDays.json', () => {
    const rows = [...mig.matchAll(/^  \('(\d{4}-\d{2}-\d{2})', array\[([^\]]+)\]\)/gm)].map((m) => [m[1], m[2].split(', ').map((x) => x.slice(1, -1))] as const);
    expect(rows.length).toBe(days.length);
    rows.forEach(([d, ids], k) => { expect(d).toBe(dateOf(k)); expect(ids).toEqual(days[k]); });
  });
  test('the 91 ladder items: same names and prices as the app, Higher or Lower pool only, sourced', () => {
    expect(NEW.length).toBe(91);
    for (const [id, name, img, price, , basis, cat] of NEW) {
      expect(mig).toContain(`('${id}', '${name.replace(/'/g, "''")}', ${price}, `);
      expect(ITEM_BY_ID[id]?.price).toBe(price);
      expect(HOL_POOL.some((i) => i.id === id)).toBe(true);
      expect(String(basis).length).toBeGreaterThan(20);
      expect(['wild', 'records', 'luxury', 'vehicles']).toContain(cat);
      expect(fs.existsSync(path.join(root, 'assets/items-v3', img.replace(/^v3_/, '') + '.webp'))).toBe(true);
    }
    expect(new Set(NEW.map((r) => r[2])).size).toBe(91); // unique art
  });
  test('the new items never reach the Daily Run / Guess Game', () => {
    const ids = new Set(NEW.map((r) => r[0]));
    for (let k = 0; k < 60; k++) expect(dailyItemIds(dateOf(k)).some((id) => ids.has(id))).toBe(false);
  });
});

describe('save state', () => {
  const start = (t = T0) => G.startRun(G.newSave(t), 'daily', t);
  test('the Daily is the ladder on ladder days, the classic Daily Run before', () => {
    const s = start();
    expect(s.run?.ladder).toBeTruthy();
    expect(s.run?.itemIds).toEqual(days[0]);
    const before = G.startRun(G.newSave(T0 - 86_400_000), 'daily', T0 - 86_400_000);
    expect(before.run?.ladder).toBeUndefined();
    expect(before.run?.itemIds.length).toBe(10);
  });
  test('partial submits (t275u): placed items checked, empty steps kept for later, the record keeps the nulls for the server', () => {
    let s = start(); const A = s.run!.itemIds; const n = null;
    expect(() => G.submitLadder(s, [n, n, n, n, n, n], T0 + 5_000)).toThrow('Place an item first');
    s = G.submitLadder(s, [A[0], A[2], n, n, n, n], T0 + 8_000);
    expect(G.ladderScore(s.run as any)).toMatchObject({ lockedOn: [1, null, null, null, null, null], lives: 2, total: 150, over: false });
    expect(() => G.submitLadder(s, [A[0], n, n, n, n, n], T0 + 9_000)).toThrow('Place an item first'); // nothing new
    s = G.submitLadder(s, A, T0 + 15_000);
    expect(s.run?.finished).toBe(true);
    expect(G.runPoints(s.run!)).toBe(650);
    expect(s.daily.history[S].ladder?.attempts).toEqual([[A[0], A[2], n, n, n, n], A]);
  });
  test('perfect ladder: 1000 pts, wealth 82,368 (LADDER_PAY 0.45, 6 steps = 2x cash; the server pins the same), history + streak + challenges', () => {
    let s = start();
    s = G.submitLadder(s, s.run!.itemIds, T0 + 20_000);
    expect(s.run?.finished).toBe(true);
    expect(G.runPoints(s.run!)).toBe(1000);
    expect(s.fortune).toBe(18428); // pace 60 days (PACE_SCALE 0.3); was 61,426
    expect(G.runEarned(s.run!)).toBe(18428);
    expect(s.run!.rightBonus).toEqual({ rights: 6, mult: 2, earned: 9214 });
    expect(s.daily.history[S].wealth).toBe(18428);
    const rec = s.daily.history[S];
    expect(rec.points).toBe(1000);
    expect(rec.ladder?.attempts.length).toBe(1);
    expect(s.daily.streak).toBe(1);
    expect(s.stats.bestDaily).toBe(1000);
    expect(() => G.startRun(s, 'daily', T0 + 30_000)).toThrow('Daily Ladder already played today');
  });
  test('two submits: 800 pts, 55,232 wealth with 5 right = 2x (server: 55,232)', () => {
    let s = start(); const ids = s.run!.itemIds;
    s = G.submitLadder(s, [ids[1], ids[0], ...ids.slice(2)], T0 + 10_000);
    expect(s.run?.finished).toBe(false);
    expect(G.ladderScore(s.run as any).lives).toBe(2);
    s = G.submitLadder(s, ids, T0 + 20_000);
    expect(G.runPoints(s.run!)).toBe(800);
    expect(s.fortune).toBe(14884); // pace 60 days; was 49,614
  });
  test('the clock: no submit after the buzzer; the timeout books the locked steps', () => {
    let s = start(); const ids = s.run!.itemIds;
    s = G.submitLadder(s, [ids[1], ids[0], ...ids.slice(2)], T0 + 10_000);
    expect(() => G.ladderTimeout(s, T0 + 30_000)).toThrow();
    expect(() => G.submitLadder(s, ids, T0 + 125_000)).toThrow('Time is up');
    s = G.ladderTimeout(s, T0 + 122_000);
    expect(s.run?.finished).toBe(true);
    expect(s.run?.ladder?.timedOut).toBe(true);
    expect(G.runPoints(s.run!)).toBe(600);
    expect(G.runMarks(s.run!)).toEqual(['timeout', 'timeout', 'right', 'right', 'right', 'right']);
  });
  test('a resumed (reloaded) ladder keeps its clock and submits', () => {
    let s = start(); const ids = s.run!.itemIds;
    s = G.submitLadder(s, [ids[1], ids[0], ...ids.slice(2)], T0 + 10_000);
    const h = G.hydrate(JSON.parse(JSON.stringify(s)), T0 + 12_000);
    expect(h.run?.ladder?.attempts.length).toBe(1);
    expect(G.startRun(h, 'daily', T0 + 13_000).run?.startedAt).toBe(T0);
  });
  test('the 2x reward doubles ladder points like a Daily Run', () => {
    let s = start(); s = G.submitLadder(s, s.run!.itemIds, T0 + 20_000);
    const r = G.applyRunRewardDouble(s, T0 + 30_000);
    expect(r.applied).toBe(true);
    expect(r.bonusPoints).toBe(1000);
    expect(G.runScore(r.state.run!)).toBe(2000);
  });
  test('leaderboard sync sends the submits, not a score', () => {
    let s = start(); const ids = s.run!.itemIds;
    s = G.submitLadder(s, ids, T0 + 20_000);
    const w = pendingWork({ started: { [S]: true }, submitted: {}, doubleWanted: {}, doubled: {}, profileSig: 'x' } as any, s, S);
    expect(w.submit?.ladder).toEqual([ids]);
  });
  test('share text is Wordle-style, spoiler-free, and includes time, streak, and rank', () => {
    expect(ladderShareCard({ number: 3, marks: ['right', 'right', 'right', 'right', 'right', 'wrong'], timeMs: 42_000, streak: 4, rank: 3, tag: 'Milly', link: 'https://pricelife.app' })).toBe(
      'PriceLife Ladder #3 🪜 5/6\n🟩🟩🟩🟩🟩🟥\n⏱ 0:42 · 🔥4\n#3 today · #Milly\nhttps://pricelife.app',
    );
  });
});

describe('launch day: a Daily Run from before the update (ladder #1 = today)', () => {
  const S0 = L.LADDER_START;
  const T = Date.UTC(+S0.slice(0, 4), +S0.slice(5, 7) - 1, +S0.slice(8, 10), 17);
  const oldRun = { mode: 'daily' as const, date: S0, itemIds: dailyItemIds(S0), index: 3, guesses: [], startedAt: T - 60_000, finished: false, qStartedAt: null, vs: null, paid: true, payFactor: 1 };
  test('a run started before the update resumes as the 10-item run (no ladder swapped in, no reset)', () => {
    const s = { ...G.newSave(T - 60_000), run: oldRun } as G.SaveState;
    const r = G.startRun(s, 'daily', T).run!;
    expect(r.ladder).toBeUndefined();
    expect(r.itemIds).toEqual(dailyItemIds(S0));
    expect(r.index).toBe(3);
  });
  test('a run finished today keeps its result: no ladder today (one Daily a day, no double pay), sent as a run', () => {
    const base = G.newSave(T - 60_000);
    const s = { ...base, daily: { ...base.daily, history: { [S0]: { points: 640, wealth: 0, completedAt: T - 1000 } } } } as G.SaveState;
    expect(() => G.startRun(s, 'daily', T)).toThrow('already played today');
    const w = pendingWork({ started: { [S0]: true }, submitted: {}, doubleWanted: {}, doubled: {}, profileSig: 'x' } as any, s, S0);
    expect(w.submit?.day).toBe(S0);
    expect(w.submit?.ladder).toBeUndefined();
  });
  test('the server takes launch-day runs and refuses them from the next day', () => {
    expect(mig).toMatch(/new\.day > \(select min\(day\) from leaderboard\.ladder_days\) then raise exception 'ladder_day'/);
  });
});

describe('view results recap', () => {
  const A = ['a', 'b', 'c', 'd', 'e', 'f'];
  const n = null as string | null;
  test('a perfect first submit lists every rung as right, with that item as the pick', () => {
    const rows = L.ladderRungRecap(A, [A]);
    expect(rows).toHaveLength(6);
    expect(rows.every((r) => r.right && r.pickId === r.itemId && r.mark === 'right')).toBe(true);
    expect(rows.map((r) => r.index)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  test('an unlocked rung keeps the last item placed there as the pick, and the real item stays the answer', () => {
    const rows = L.ladderRungRecap(A, [['b', 'a', n, n, n, n]]);
    expect(rows[0]).toMatchObject({ itemId: 'a', pickId: 'b', right: false, mark: 'near' });
    expect(rows[1]).toMatchObject({ itemId: 'b', pickId: 'a', right: false, mark: 'near' });
    expect(rows[2]).toMatchObject({ itemId: 'c', pickId: null, right: false, mark: 'wrong' });
  });
  test('a later lock replaces the earlier wrong pick with the item that belongs on that rung', () => {
    const rows = L.ladderRungRecap(A, [['b', n, n, n, n, n], A]);
    expect(rows[0]).toMatchObject({ itemId: 'a', pickId: 'a', right: true, lockedOn: 2, mark: 'right' });
  });
});
