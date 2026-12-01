// Server wealth ledger (David, Nov 21 2026 11:26 PM): the SQL must pay exactly what the app pays.
// Pins the dollar values asserted in qa/sql/wealth_ledger_test.sql and checks the migration's copied constants.
import * as fs from 'fs';
import * as path from 'path';
import * as G from '../../src/game/state';
import { creditRun, creditHol, creditMatch } from '../../src/leaderboard/wealthMath';
import { TIERS, LEGACY_TIERS, LEGACY_TRAVEL_THRESHOLDS, capDayGain, DAY_WEALTH_MULT, DAY_WEALTH_LATE_MULT, DAY_WEALTH_LATE_AT, DAY_WEALTH_FIRST_CAP } from '../../src/game/tiers';
import { CHALLENGE_POOL, challengesForDate } from '../../src/game/challenges';
import { addDays } from '../../src/game/time';
import { BONUS_PLAY_CAP_POINTS, PRACTICE_PAYOUT, PRACTICE_LATE_PAYOUT, PRACTICE_PAID_RUNS, HOL_PAYOUT, HOL_1V1_POINTS_PER_RIGHT } from '../../src/game/payouts';
import { SHOWDOWN_PAID_PER_DAY } from '../../src/showdown/payout';

const SQL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261122000000_wealth_ledger.sql'), 'utf8');
const T = Date.UTC(2026, 10, 22, 17);
const Z = { wealth: 0, pot: null, earned: 0 };
const DQ = [100, 100, 80, 60, 40, 100, 100, 100, -25, 100];

test('the dollar values the SQL test asserts', () => {
  const d = creditRun(Z, DQ, true, 1, T);
  expect(d.wealth).toBe(82846); // 7 right = 2x cash (no-cap curve: 20261127230000_no_day_cap_taper_pay.sql)
  expect(capDayGain(d.wealth, d.earned, 0)).toBe(165692); // no first-day ceiling any more: ride cap only
  const ten = Array(10).fill(100); let p = creditRun(Z, ten, false, 0.5, T); const ws = [p.wealth];
  p = creditRun(p, ten, false, 0.5, T); ws.push(p.wealth); p = creditRun(p, ten, false, 0.5, T); ws.push(p.wealth); p = creditRun(p, ten, false, 0.15, T); ws.push(p.wealth);
  expect(ws).toEqual([55128, 189222, 306525, 306525]); // no day ceiling; the 1,200-pt pot runs out in the 3rd run
  expect(creditHol(Z, [true, true, true, true], T).wealth).toBe(31_200); // still on the $21/pt floor (WEALTH_RATE 0.0007)
  expect(creditHol(Z, [true, false, true, true, false, false], T).wealth).toBe(19_200);
  let m = Z; const ms: number[] = []; for (let i = 0; i < 5; i++) { m = creditMatch(m, 'price', 700); ms.push(m.wealth); }
  expect(ms).toEqual([14700, 29400, 44100, 65709, 97906]); // rate compounds above the floor; no day ceiling
  expect(creditHol(Z, [true, true, true, true, true], T).wealth).toBe(84_864); // 5 right = 2x
  expect(creditMatch(Z, 'price', 700, 5).wealth).toBe(29400);
  expect(creditHol(Z, Array(10).fill(true), T).wealth).toBe(900_609); // 10-right from $0 = 3x, no first-day ceiling (ride cap is $5M)
});

test('wealthMath = what the game itself pays for a practice run (state.ts record)', () => {
  for (let seed = 1; seed <= 20; seed++) {
    let r = seed; const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
    let s = G.newSave(T - 3_600_000); s = { ...s, fortune: [0, 50_000, 2_000_000, 3e9][seed % 4] };
    const before = s.fortune;
    s = G.startRun(s, 'practice', T, rnd);
    for (let q = 0; q < 10; q++) { s = G.startQuestion(s, T + q * 20_000); s = G.submitChoice(s, Math.floor(rnd() * 6), T + q * 20_000 + 4000); s = G.nextQuestion(s, T + q * 20_000 + 9000); }
    const perQ = s.run!.guesses.map((g) => g.points);
    expect(creditRun({ wealth: before, pot: null, earned: 0 }, perQ, false, PRACTICE_PAYOUT, T).wealth).toBe(s.fortune);
  }
});

test('faster wealth migration = the app (wealth rate, 5 right = 2x, max 3x)', () => {
  const FW = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123000000_faster_wealth.sql'), 'utf8');
  const { WEALTH_RATE, WEALTH_RATE_CAP } = require('../../src/game/tiers');
  const { RIGHT_BONUS_EVERY, RIGHT_BONUS_MAX_MULT } = require('../../src/game/payouts');
  // rate lives in the hashtag-road migration (it redefines tier_mult); ride thresholds stay in the 3-month file
  const TM = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123200000_faster_hashtag_wealth.sql'), 'utf8');
  const NC = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261127230000_no_day_cap_taper_pay.sql'), 'utf8');
  const { WEALTH_TAPER_AT, WEALTH_TAPER2_AT } = require('../../src/game/tiers');
  const RIDES = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123040000_three_month_wealth.sql'), 'utf8');
  const { TRAVEL_MODES, BASE_RATE, V2_TRAVEL_THRESHOLDS } = require('../../src/game/tiers');
  // no daily cap (Nov 27 2026): tier_mult = max($21, eff_wealth x WEALTH_RATE / 1000), sqrt taper at $30M, x^0.75 past $1B
  expect(NC).toContain(`(leaderboard.eff_wealth(f) * ${WEALTH_RATE}::float8) / 1000::float8`);
  expect(NC).toContain(`greatest(${BASE_RATE}::float8,`);
  expect(NC).toContain(`when x.w <= ${WEALTH_TAPER_AT}::float8 then x.w`);
  expect(NC).toContain(`when x.w <= ${WEALTH_TAPER2_AT}::float8 then ${WEALTH_TAPER_AT}::float8 * sqrt(x.w / ${WEALTH_TAPER_AT}::float8)`);
  expect(NC).toContain(`least(greatest(f, 0), ${WEALTH_RATE_CAP})::float8 as w`);
  expect(NC).toContain('mult constant double precision := 1;');
  expect(NC).not.toMatch(/day_wealth_ceil\(day_start\)/);
  expect(TM).toContain(`when coalesce(p_start, 0) >= ${DAY_WEALTH_LATE_AT} then floor(coalesce(p_start, 0)::float8 * ${DAY_WEALTH_LATE_MULT}::float8)::bigint`);
  expect(TM).toContain(`when coalesce(p_start, 0) <= 0 then ${DAY_WEALTH_FIRST_CAP}`);
  expect(TM).toContain(`floor(coalesce(p_start, 0)::float8 * ${DAY_WEALTH_MULT}::float8)::bigint`);
  expect(RIDES).toContain(`th bigint[] := array[${TRAVEL_MODES.map((m: any) => m.threshold).join(', ')}]::bigint[]`);
  expect(FW).toContain(`th bigint[] := array[${V2_TRAVEL_THRESHOLDS.join(', ')}]::bigint[]`);
  // 10 levels (Nov 22 10:38 PM): the leaderboard tier index uses the same thresholds as the app's TIERS (= the rides)
  const ti = RIDES.match(/function leaderboard\.tier_index[\s\S]*?\$\$;/)![0];
  for (const t of TIERS.slice(1)) expect(ti).toContain(`when f >= ${t.threshold} then ${t.index}`);
  expect(TIERS.map((t: any) => t.threshold)).toEqual(TRAVEL_MODES.map((m: any) => m.threshold));
  expect(FW).toContain(`least(${RIGHT_BONUS_MAX_MULT}, 1 + greatest(0, coalesce(p_rights, 0)) / ${RIGHT_BONUS_EVERY})`);
});

test('migration constants = the app (tiers, rides, pot, practice, High/Low, 1v1 cap)', () => {
  const mult = SQL.match(/create function leaderboard\.tier_mult[\s\S]*?\$\$;/)![0];
  for (const t of LEGACY_TIERS.slice(1)) expect(mult).toContain(`when f >= ${t.threshold} then ${t.multiplier === 0.2 ? '0.20' : t.multiplier === 0.04 ? '0.040' : t.multiplier}::float8`);
  expect(mult).toContain(`else ${LEGACY_TIERS[0].multiplier}::float8`);
  expect(SQL).toContain(`array[${LEGACY_TRAVEL_THRESHOLDS.join(", ")}]::bigint[]`);
  expect(SQL).toContain(`least(p_pts, ${BONUS_PLAY_CAP_POINTS}::float8 - used)`);
  expect(SQL).toContain(`when runs <= ${PRACTICE_PAID_RUNS} then ${PRACTICE_PAYOUT}::float8 else ${PRACTICE_LATE_PAYOUT}::float8`);
  expect(SQL).toContain(`* ${HOL_PAYOUT}::float8);`);
  expect(SQL).toContain(`mp.correct * ${HOL_1V1_POINTS_PER_RIGHT} * ${HOL_PAYOUT}::float8`);
  const HOL = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261123240000_hol_payout.sql'), 'utf8');
  const { HOL_CASH_SCALE, HOL_MIN_PER_RIGHT } = require('../../src/game/payouts');
  expect(HOL).toContain('400::float8 / 7::float8');
  expect(HOL).toContain('js_round(6000::float8 * p_paid / 5::float8)');
  const P60 = fs.readFileSync(path.join(__dirname, '../../supabase/migrations/20261129070000_pace_60d.sql'), 'utf8');
  expect(P60).toContain(`js_round(${HOL_MIN_PER_RIGHT}::float8 * p_paid / 5::float8)`); // pace 60 days: $1,800
  expect(HOL).toContain('leaderboard.hol_gain(me, paid, t)');
  expect(HOL_CASH_SCALE).toBeCloseTo(400 / 7);
  expect(SQL).toContain(`if paidn >= ${SHOWDOWN_PAID_PER_DAY} then`);
});

test('migration challenge defs + daily sets = src/game/challenges.ts', () => {
  for (const c of CHALLENGE_POOL) expect(SQL).toContain(`('${c.id}','${c.tier}','${c.metric}',${c.target},${c.reward})`);
  for (let d = '2026-11-19'; d <= '2028-12-31'; d = addDays(d, 1)) expect(SQL).toContain(`('${d}','{${challengesForDate(d).map((c) => c.id).join(',')}}')`);
});
