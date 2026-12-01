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
// HASHTAG ROAD after PACE 60 DAYS (Nov 29 2026, PACE_SCALE 0.3 on every $/pt): every tag is ~3x further on the calendar than
// the old 3-week road (5-min every other day was #Milly ~day 6, #Billy ~day 10, #Trilly ~day 23). Measured at 5 seeds:
// 5-min every other day #Milly 25 / #Billy 111 / #Trilly 787; 15-min daily #Billy 15 / #Trilly 98; heavy daily #Billy 17 / #Trilly 120.
// Daily and heavy players are still far faster on the calendar but cannot reach #Trilly in a couple of days.
test('hashtag road (pace 60): 5 min every other day hits #Milly in ~3-4 weeks, #Billy in ~4 months, #Trilly in ~2 years', () => {
  const milly = medianTagDay(casual5Pl, 1_000_000, seeds);
  const billy = medianTagDay(casual5Pl, 1_000_000_000, seeds);
  const trilly = medianTagDay(casual5Pl, 1_000_000_000_000, seeds);
  expect(milly).toBeGreaterThanOrEqual(18); expect(milly).toBeLessThanOrEqual(32);
  expect(billy).toBeGreaterThanOrEqual(95); expect(billy).toBeLessThanOrEqual(130);
  expect(trilly).toBeGreaterThanOrEqual(700); expect(trilly).toBeLessThanOrEqual(880);
});
test('hashtag road (pace 60): 15-min daily and heavy daily are faster, but not #Trilly in a couple of days', () => {
  const midBilly = medianTagDay(mid15Pl, 1_000_000_000, seeds);
  const midTrilly = medianTagDay(mid15Pl, 1_000_000_000_000, seeds);
  const heavyBilly = medianTagDay(grinderPl, 1_000_000_000, seeds);
  const heavyTrilly = medianTagDay(grinderPl, 1_000_000_000_000, seeds);
  expect(midBilly).toBeGreaterThanOrEqual(11); expect(midBilly).toBeLessThanOrEqual(20);
  expect(midTrilly).toBeGreaterThanOrEqual(85); expect(midTrilly).toBeLessThanOrEqual(112);
  expect(heavyBilly).toBeGreaterThanOrEqual(2); expect(heavyBilly).toBeLessThanOrEqual(22);
  expect(heavyTrilly).toBeGreaterThanOrEqual(100); expect(heavyTrilly).toBeLessThanOrEqual(140);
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

// PACE 60 DAYS (David, Nov 29 2026 1:33 AM: "Need to make strong player 60 days"): at David's own mix (Daily + 3 Road with their
// coins + 1 Higher or Lower, no challenge set) a strong player reaches the rocket ($1T) in about 60 days; an average player later.
// Before the knob (PACE_SCALE 1) this sim gave strong day 19, average day 33.
test('pace 60: strong player reaches the rocket in about 60 days, average player later', () => {
  const rocket = TRAVEL_MODES[TRAVEL_MODES.length - 1].threshold;
  const strongPl = PLAYERS.find((p) => p.name.startsWith('david strong'))!;
  const avgPl = PLAYERS.find((p) => p.name.startsWith('david average'))!;
  const s = medianTagDay(strongPl, rocket, seeds);
  const a = medianTagDay(avgPl, rocket, seeds);
  console.log(`pace 60: rocket on day ${s} (strong), ${a} (average)`);
  expect(s).toBeGreaterThanOrEqual(55);
  expect(s).toBeLessThanOrEqual(65);
  expect(a).toBeGreaterThan(s);
});
