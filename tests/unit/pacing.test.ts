// Pacing guarantees, checked by driving the real game code (tests/sim/pacing.ts). Full table: SIM_SEEDS=9 npx jest pacing
import { PLAYERS, medianRun, medianTagDay } from '../sim/pacing';
import { TIERS, TRAVEL_MODES } from '../../src/game/tiers';
import { OUTFIT_WEALTH } from '../../src/ui/neon/player';

jest.setTimeout(600_000);
const seeds = Number(process.env.SIM_SEEDS || 5);
const res = PLAYERS.map((pl) => ({ pl, r: medianRun(pl, seeds) }));
const [strong, average, casual, grinder, strongEod, casual5, mid15] = res.map((x) => x.r);
const casual5Pl = PLAYERS[5];
const mid15Pl = PLAYERS[6];
const grinderPl = PLAYERS[3];
afterAll(() => {
  console.log(res.map(({ pl, r }) => `${pl.name}\n  outfits (wealth ${OUTFIT_WEALTH.join('/')}) on day: ${r.outfitDay.join(' / ')}\n  tiers ${TIERS.map((t) => t.name).join('/')} on day: ${r.tierDay.join(' / ')}\n  rides ${TRAVEL_MODES.map((m) => m.mode).join('/')} on day: ${r.modeDay.join(' / ')}\n  rode all 10: ${r.allModes}`).join('\n'));
});
// HASHTAG ROAD + bigger challenges on top of the day cap (option a, Nov 23 2026): a 5-min every-other-day
// player who finishes that day's set reaches #Billy in a bit under 2 weeks and #Trilly in ~3 weeks.
// Option (b) trims the cap (setChallengeCurveTrim) if we need the original ~2-week / ~6-week targets.
// Daily and heavy players are faster on the calendar but cannot reach #Trilly in a couple of days.
test('hashtag road: 5 min every other day hits #Milly around a week, #Billy in a bit under 2 weeks, #Trilly in ~3 weeks', () => {
  const milly = medianTagDay(casual5Pl, 1_000_000, seeds);
  const billy = medianTagDay(casual5Pl, 1_000_000_000, seeds);
  const trilly = medianTagDay(casual5Pl, 1_000_000_000_000, seeds);
  expect(milly).toBeGreaterThanOrEqual(3); expect(milly).toBeLessThanOrEqual(9); // ~2–5 sessions
  expect(billy).toBeGreaterThanOrEqual(7); expect(billy).toBeLessThanOrEqual(11); // ~5 sessions, just under 2 weeks
  expect(trilly).toBeGreaterThanOrEqual(19); expect(trilly).toBeLessThanOrEqual(27); // ~11–12 sessions, ~3 weeks
});
test('hashtag road: 15-min daily and heavy daily are faster, but not #Trilly in a couple of days', () => {
  const midBilly = medianTagDay(mid15Pl, 1_000_000_000, seeds);
  const midTrilly = medianTagDay(mid15Pl, 1_000_000_000_000, seeds);
  const heavyBilly = medianTagDay(grinderPl, 1_000_000_000, seeds);
  const heavyTrilly = medianTagDay(grinderPl, 1_000_000_000_000, seeds);
  expect(midBilly).toBeGreaterThanOrEqual(3); expect(midBilly).toBeLessThanOrEqual(8);
  expect(midTrilly).toBeGreaterThanOrEqual(9); expect(midTrilly).toBeLessThanOrEqual(15);
  expect(heavyBilly).toBeGreaterThanOrEqual(2); // no daily cap since Nov 27 2026: a grinder can reach $1B on day 2 expect(heavyBilly).toBeLessThanOrEqual(8);
  expect(heavyTrilly).toBeGreaterThanOrEqual(9); expect(heavyTrilly).toBeLessThanOrEqual(15);
  expect(heavyTrilly).toBeGreaterThan(3); // anti-farm: not a couple of days
});
test('every player rides all 10 travel modes, in order', () => {
  for (const r of [strong, average, casual, grinder, strongEod, casual5, mid15]) {
    expect(r.allModes).toBe(true);
    for (let i = 1; i < r.modeDay.length; i++) expect(r.modeDay[i]).toBeGreaterThanOrEqual(r.modeDay[i - 1]);
  }
});
test('the skateboard lands in the first sessions; later rides stay in order', () => {
  expect(casual5.modeDay[1]).toBeLessThanOrEqual(3);
  for (const r of [strong, average, grinder, mid15]) expect(r.modeDay[1]).toBe(1);
  for (const r of [strong, average, casual, grinder, strongEod, casual5, mid15]) {
    for (let i = 1; i < r.outfitDay.length; i++) {
      if (r.outfitDay[i] > 0 && r.outfitDay[i - 1] > 0) expect(r.outfitDay[i]).toBeGreaterThanOrEqual(r.outfitDay[i - 1]);
    }
  }
});
