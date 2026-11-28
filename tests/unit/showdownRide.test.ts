/**
 * Road to Riches 1v1 (mode 'ride') — client rules and the SQL that enforces them
 * (supabase/migrations/20261126200000_showdown_road_ride.sql).
 */
import * as fs from 'fs';
import * as path from 'path';
import { MATCH_SECONDS, pickerLabelSize } from '../../src/showdown/logic';
import {
  decideWinner,
  ITEMS_PER_MATCH,
  rideFinished,
  rideLivesLeft,
  ridePickPoints,
  rideTimeoutPoints,
  RIDE_MATCH_SECONDS,
  RIDE_TIMER_GRACE_MS,
  ROAD_LIVES,
  ROAD_QUESTION_MS,
  ROAD_QUESTION_SECONDS,
  ROAD_QUESTIONS,
} from '../../src/showdown/rideRules';
import { isWayOff } from '../../src/road/road';
import { t, _setLangForTest, getLang, LANGS } from '../../src/i18n';

const root = path.resolve(__dirname, '../..');
const sqlPath = [path.join(root, 'supabase/migrations/20261126200000_showdown_road_ride.sql'), path.join(root, 'supabase/pending/20261126200000_showdown_road_ride.sql')].find((f) => fs.existsSync(f))!;
const sql = fs.readFileSync(sqlPath, 'utf8');

test('ride 1v1 uses Road lives, Road per-question timer, and 10 shared items', () => {
  expect(ROAD_LIVES).toBe(3);
  expect(ROAD_QUESTION_SECONDS).toBe(15);
  expect(ROAD_QUESTION_MS).toBe(15_000);
  expect(ROAD_QUESTIONS).toBe(10);
  expect(ITEMS_PER_MATCH).toBe(10);
  expect(RIDE_MATCH_SECONDS).toBe(600);
  expect(RIDE_MATCH_SECONDS).not.toBe(MATCH_SECONDS);
  expect(RIDE_TIMER_GRACE_MS).toBe(1500);
});

test('typed exact = exact dollar; closeness bands match price 1v1; score never drops below 0', () => {
  expect(ridePickPoints(100, 100, 0)).toEqual({ points: 100, exact: true, pctOff: 0, wayOff: false });
  expect(ridePickPoints(110, 100, 0).exact).toBe(false);
  expect(ridePickPoints(110, 100, 0).points).toBe(60); // 10% off
  expect(ridePickPoints(200, 100, 0).wayOff).toBe(true);
  expect(ridePickPoints(200, 100, 0).points).toBe(0); // raw -25, clipped so the running score never drops below 0
  expect(ridePickPoints(200, 100, 10).points).toBe(-10); // clipped to the running score
  expect(ridePickPoints(200, 100, 80).points).toBe(-25);
  expect(rideTimeoutPoints(80)).toBe(-25);
  expect(rideTimeoutPoints(10)).toBe(-10);
});

test('a miss of more than 50% or a timeout costs a life; three lives ends the run', () => {
  const miss = { pctOff: 60, pick: 1 };
  const close = { pctOff: 10, pick: 110 };
  const timeout = { timedOut: true as const };
  expect(isWayOff(miss)).toBe(true);
  expect(isWayOff(close)).toBe(false);
  expect(isWayOff(timeout)).toBe(true);
  expect(rideLivesLeft([close, miss])).toBe(2);
  expect(rideLivesLeft([miss, timeout, miss])).toBe(0);
  expect(rideFinished(4, 0)).toBe(true);
  expect(rideFinished(10, 2)).toBe(true);
  expect(rideFinished(4, 1)).toBe(false);
});

test('winner is still highest points, then more exact answers, else a tie', () => {
  expect(decideWinner({ score: 200, correct: 1, answered: 5 }, { score: 180, correct: 3, answered: 10 })).toBe('host');
  expect(decideWinner({ score: 200, correct: 1, answered: 5 }, { score: 200, correct: 3, answered: 10 })).toBe('guest');
  expect(decideWinner({ score: 200, correct: 2, answered: 5 }, { score: 200, correct: 2, answered: 10 })).toBe('tie');
});

test('pending SQL registers ride, 15 s guesses, 3 lives, no price leak, and the same winner rule', () => {
  expect(sql).toMatch(/mode in \('price', 'hol', 'ride'\)/);
  expect(sql).toMatch(/ride_guess_ms\(\)[\s\S]*15000/);
  expect(sql).toMatch(/ride_lives\(\)[\s\S]*3/);
  expect(sql).toMatch(/duration_s = 600/);
  expect(sql).toMatch(/p_mode = 'ride'/);
  expect(sql).toMatch(/create or replace function showdown\.ride_answer/);
  expect(sql).toMatch(/create or replace function showdown\.ride_timeout/);
  expect(sql).toMatch(/create or replace function public\.showdown_ride_answer/);
  expect(sql).toMatch(/create or replace function public\.showdown_ride_timeout/);
  // rounds must not leak the real price (or the 6 options) before the player answers
  const rounds = sql.match(/if m\.mode = 'ride' then[\s\S]*?end if;/);
  expect(rounds?.[0]).toMatch(/price.*answered|answered.*price/s);
  expect(rounds?.[0]).not.toMatch(/to_jsonb\(r\.options\)/);
  expect(sql).toMatch(/when h\.score > g\.score then 'host'/);
  expect(sql).toMatch(/when h\.correct > g\.correct then 'host'/);
});

test('picker button uses ROAD TO RICHES in all 6 locales and shrinks long labels instead of truncating', () => {
  const src = fs.readFileSync(path.join(root, 'src/screens/ShowdownHol.tsx'), 'utf8');
  expect(src).toMatch(/opt\('ride', tx\('ROAD TO RICHES'\)/);
  expect(src).not.toMatch(/opt\('ride', tx\('PRICE RIDE'\)/);
  expect(src).toMatch(/pickerLabelSize/);
  expect(src).toMatch(/numberOfLines=\{1\}/);
  const prev = getLang();
  try {
    for (const lang of LANGS) {
      _setLangForTest(lang);
      const ride = t('ROAD TO RICHES');
      const holLabel = t('HIGHER OR LOWER');
      expect(ride.length).toBeGreaterThan(0);
      expect(holLabel.length).toBeGreaterThan(0);
      // full translation, not a sliced / ellipsized string
      expect(ride.includes('…') || ride.includes('...')).toBe(false);
      expect(holLabel.includes('…') || holLabel.includes('...')).toBe(false);
      const rideFs = pickerLabelSize(ride);
      const holFs = pickerLabelSize(holLabel);
      expect(rideFs).toBeGreaterThanOrEqual(8);
      expect(holFs).toBeGreaterThanOrEqual(8);
      if (lang === 'en') {
        expect(ride).toBe('ROAD TO RICHES');
        expect(rideFs).toBe(12);
        expect(holFs).toBe(12);
      } else {
        expect(ride).not.toBe('ROAD TO RICHES');
      }
    }
  } finally {
    _setLangForTest(prev);
  }
});
