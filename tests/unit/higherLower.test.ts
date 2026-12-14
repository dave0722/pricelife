import * as fs from 'fs';
import * as path from 'path';
import { HOL_GUESS_MS, HOL_LIVES, HOL_MIN_RATIO, HOL_MAX_RATIO_START, HOL_MAX_RATIO_END, HOL_RAMP_STEPS, maxRatioAt, holOk, isRight, livesLeft, isOut, newHolRun, newHolRunSeeded, holAnswer, pickNext, holWeight, isMilestone, holShareText, pickHolSeed, holChainIds, rememberHolRecent, HOL_RECENT_MAX } from '../../src/game/holRules';
import { HOL_POOL, EXOTIC_ITEMS, HOL_REPLACED, holItem } from '../../src/game/holPool';
import { ITEM_IMG } from '../../src/ui/itemImages';
import { newSave, recordHol, hydrate } from '../../src/game/state';
import { showdownShareCard } from '../../src/game/share';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const MIG = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261121210000_showdown_higher_lower.sql'), 'utf8');
const LADDER_MIG = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261122100000_daily_ladder.sql'), 'utf8');

describe('Higher or Lower 10 s guess clock (Nov 21 8:19 PM)', () => {
  test('10 s per guess; no answer in time = a miss that costs a life', () => {
    expect(HOL_GUESS_MS).toBe(10_000);
    let run = newHolRun(HOL_POOL, rng(7));
    for (let i = 0; i < HOL_LIVES; i++) {
      const st = holAnswer(run, null, holItem, HOL_POOL, rng(i));
      expect(st.right).toBe(false); expect(st.run.streak).toBe(0);
      expect(livesLeft(st.run.answered, st.run.score)).toBe(HOL_LIVES - i - 1);
      run = st.run;
    }
    expect(run.over).toBe(true); expect(run.score).toBe(0);
  });
  test('the 1v1 server enforces the same 10 s itself (timeouts stored as misses)', () => {
    expect(MIG).toMatch(/function showdown\.hol_guess_ms\(\)[\s\S]*?10000/);
    expect(MIG).toMatch(/function showdown\.hol_expire/);
    expect(MIG).toMatch(/function public\.showdown_hol_timeout/);
  });
});

describe('Higher or Lower rules', () => {
  test('pair window: >= 1.3x, cap 10x narrowing log-linearly to 4x over 20 answers', () => {
    expect([HOL_MIN_RATIO, HOL_MAX_RATIO_START, HOL_MAX_RATIO_END, HOL_RAMP_STEPS]).toEqual([1.3, 10, 4, 20]);
    expect(maxRatioAt(0)).toBeCloseTo(10); expect(maxRatioAt(20)).toBeCloseTo(4); expect(maxRatioAt(99)).toBeCloseTo(4);
    expect(maxRatioAt(10)).toBeCloseTo(Math.sqrt(40), 6); // log-linear midpoint
    expect(holOk(10, 12)).toBe(false); expect(holOk(10, 13)).toBe(true); expect(holOk(10, 101)).toBe(false); expect(holOk(10, 100)).toBe(true);
    expect(holOk(10, 50, maxRatioAt(20))).toBe(false);
  });
  test('server mirrors the same numbers', () => {
    expect(MIG).toContain('>= 1.3'); expect(MIG).toContain('ln(10.0)'); expect(MIG).toContain('ln(4.0)'); expect(MIG).toContain('/ 20.0');
    expect(MIG).toMatch(/hol_lives\(\) returns int language sql immutable set search_path = '' as \$\$ select 3 \$\$/);
    expect(HOL_LIVES).toBe(3);
  });
  test('right / wrong and lives', () => {
    expect(isRight('higher', 5, 9)).toBe(true); expect(isRight('lower', 5, 9)).toBe(false); expect(isRight('lower', 9, 5)).toBe(true);
    expect(livesLeft(0, 0)).toBe(3); expect(livesLeft(5, 4)).toBe(2); expect(isOut(7, 4)).toBe(true); expect(livesLeft(9, 2)).toBe(0);
  });
  test('a run: no repeats, every pair inside its window, ends on the third miss, score = right answers', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const r = rng(seed); let run = newHolRun(HOL_POOL, r); let misses = 0; let steps = 0;
      while (!run.over && steps < 400) {
        const a = holItem(run.ids[run.idx])!, b = holItem(run.ids[run.idx + 1])!;
        // inside the window, or (rare: the very top/bottom of the price range) no unused item fit it and the next tier was used
        const fits = holOk(a.price, b.price, maxRatioAt(run.idx));
        if (!fits) expect(HOL_POOL.some((x) => !run.ids.slice(0, run.idx + 1).includes(x.id) && holOk(a.price, x.price, maxRatioAt(run.idx)))).toBe(false);
        const dir = r() < 0.75 ? (b.price > a.price ? 'higher' : 'lower') : (b.price > a.price ? 'lower' : 'higher');
        const st = holAnswer(run, dir, holItem, HOL_POOL, r);
        if (!st.right) misses++;
        run = st.run; steps++;
      }
      expect(misses).toBe(HOL_LIVES);
      expect(run.score).toBe(steps - HOL_LIVES);
      expect(new Set(run.ids).size).toBe(run.ids.length);
    }
  });
  test('draws lean wild / exotic but still mix in everyday items', () => {
    const r = rng(7); let exotic = 0, everyday = 0;
    for (let i = 0; i < 400; i++) { const it = pickNext(HOL_POOL, new Set(), null, r)!; if (holWeight(it) > 1) exotic++; else everyday++; }
    const share = HOL_POOL.filter((x) => holWeight(x) > 1).length / HOL_POOL.length;
    expect(exotic / 400).toBeGreaterThan(share + 0.15);
    expect(everyday).toBeGreaterThan(40);
  });
  test('exotic set: real sourced prices + existing art', () => {
    expect(EXOTIC_ITEMS.length).toBeGreaterThanOrEqual(8);
    for (const it of EXOTIC_ITEMS) {
      expect(it.price).toBeGreaterThan(0);
      expect(it.basis).toMatch(/\d{4}/); // a dated source note
      expect(ITEM_IMG[it.image]).toBeTruthy();
      expect(MIG + LADDER_MIG).toContain(`'${it.id}'`); // seeded on the server too (the ladder items: 20261122100000_daily_ladder.sql)
    }
  });
  test('no real-world duplicates (Nov 21 9:38 PM): each exotic sale that was also a v3 item is merged into the v3 item', () => {
    const DEDUPE = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261121234000_item_dedupe.sql'), 'utf8');
    const merged = ['v3-record-painting', 'v3-record-car-sale', 'v3-record-pink-diamond', 'v3-record-race-car', 'v3-stegosaurus-skeleton', 'v3-trip-to-space-station'];
    const gone = ['hol-salvator-mundi', 'hol-uhlenhaut-coupe', 'hol-pink-star', 'hol-iss-seat', 'hol-ferrari-gto', 'hol-stegosaurus'];
    expect(HOL_REPLACED.size).toBe(0);
    for (const id of merged) {
      const it = HOL_POOL.find((i) => i.id === id)!;
      expect(it).toBeTruthy(); expect(holWeight(it)).toBe(4); // drawn like the exotic it absorbed
      expect(DEDUPE).toContain(`hol_weight = 4 where id = '${id}'`);
    }
    for (const id of gone) { expect(HOL_POOL.some((i) => i.id === id)).toBe(false); expect(DEDUPE).toContain(`'${id}'`); }
    expect(DEDUPE).toContain('set active = false, hol_weight = 0 where id in (');
    expect(MIG).toContain('where it.hol_weight > 0 and (it.active or it.hol_weight > 1)');
    expect(new Set(HOL_POOL.map((i) => i.id)).size).toBe(HOL_POOL.length);
  });
  test('milestones + share text', () => {
    expect(isMilestone(5)).toBe(true); expect(isMilestone(6)).toBe(false);
    expect(holShareText(12, 7, 15, 'https://x')).toBe('PriceLife · Higher or Lower\n⬆️⬇️ 12 right · best streak 7 🔥\nMy best: 15\nhttps://x');
    expect(showdownShareCard({ opponent: 'Sam', myPoints: 9, theirPoints: 4, outcome: 'win', mode: 'hol', link: 'L' })).toBe('PriceLife Higher or Lower 1v1: I beat Sam 9–4 🏆\nL');
  });
});

describe('Higher or Lower save', () => {
  test('personal best and best streak only go up; old saves load', () => {
    let s = newSave(0);
    let r = recordHol(s, 7, 4); expect(r.newBest).toBe(true); s = r.state;
    r = recordHol(s, 3, 6); expect(r.newBest).toBe(false); s = r.state;
    expect(s.hol).toEqual({ best: 7, bestStreak: 6, plays: 2 });
    const back = hydrate(JSON.parse(JSON.stringify(s)), 0); expect(back.hol).toEqual({ best: 7, bestStreak: 6, plays: 2 });
    expect(hydrate(JSON.parse(JSON.stringify(newSave(0))), 0).hol).toBeUndefined();
  });
  test('finished runs remember recent item ids (newest first, capped); old saves without recent still load', () => {
    let s = newSave(0);
    s = recordHol(s, 2, 2, ['a', 'b', 'c']).state;
    expect(s.hol?.recent).toEqual(['a', 'b', 'c']);
    s = recordHol(s, 1, 1, ['c', 'd']).state;
    expect(s.hol?.recent?.slice(0, 4)).toEqual(['c', 'd', 'a', 'b']);
    expect(rememberHolRecent(['z'], Array.from({ length: HOL_RECENT_MAX + 5 }, (_, i) => 'n' + i))).toHaveLength(HOL_RECENT_MAX);
    const back = hydrate(JSON.parse(JSON.stringify(s)), 0);
    expect(back.hol?.recent?.slice(0, 2)).toEqual(['c', 'd']);
    expect(back.hol?.best).toBe(2);
  });
});

describe('Higher or Lower: no repeats across back-to-back games', () => {
  test('pickHolSeed prefers a chain that misses recently seen items; a challenge seed is unchanged', () => {
    const first = newHolRunSeeded(HOL_POOL, 1);
    const avoid = new Set(holChainIds(HOL_POOL, 1));
    expect(avoid.size).toBeGreaterThan(2);
    const nextSeed = pickHolSeed(HOL_POOL, avoid, rng(99));
    const overlap = holChainIds(HOL_POOL, nextSeed).filter((id) => avoid.has(id));
    expect(overlap).toEqual([]);
    // friend challenges stay a pure function of the shared seed
    expect(newHolRunSeeded(HOL_POOL, 1).ids).toEqual(first.ids);
  });
});
