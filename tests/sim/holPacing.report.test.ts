/**
 * Focused pacing report: challenge rewards (option a/b) plus the higher High/Low floor,
 * with a typical session including some Higher or Lower.
 * Run: npx jest tests/sim/holPacing.report.test.ts --roots=tests --testTimeout=300000
 */
import { PLAYERS, simulate, firstDayAt, median, Player } from './pacing';
import { setChallengeCurveTrim } from '../../src/game/tiers';

jest.setTimeout(300_000);
const seeds = Number(process.env.SIM_SEEDS || 5);
// 5-min every other day, but a typical session now includes one High/Low as well as the ladder.
const eod: Player = { ...PLAYERS[5], hol: 1, name: '5-min every other day + 1 High/Low' };
const mid = PLAYERS[6]; // already Daily Ladder + 2 Guess Game + 1 High/Low

function tagDays(pl: Player) {
  const runs = Array.from({ length: seeds }, (_, i) => simulate(pl, i + 1));
  const at = (dollars: number) => median(runs.map((r) => firstDayAt(r.fortuneAt, dollars)));
  return { milly: at(1_000_000), billy: at(1_000_000_000), trilly: at(1_000_000_000_000) };
}

test('report option (a) and (b) with HOL in a typical session', () => {
  setChallengeCurveTrim(false);
  const aEod = tagDays(eod);
  const aMid = tagDays(mid);
  console.log(`option A + HOL: EOD #Milly=${aEod.milly} #Billy=${aEod.billy} #Trilly=${aEod.trilly}; 15min #Billy=${aMid.billy} #Trilly=${aMid.trilly}`);

  setChallengeCurveTrim(true);
  const bEod = tagDays(eod);
  const bMid = tagDays(mid);
  setChallengeCurveTrim(false);
  console.log(`option B + HOL: EOD #Milly=${bEod.milly} #Billy=${bEod.billy} #Trilly=${bEod.trilly}; 15min #Billy=${bMid.billy} #Trilly=${bMid.trilly}`);

  expect(aEod.milly).toBeGreaterThan(0);
  expect(aEod.billy).toBeGreaterThan(0);
  expect(aEod.trilly).toBeGreaterThan(0);
  expect(bEod.milly).toBeGreaterThan(0);
  expect(bEod.billy).toBeGreaterThan(0);
  expect(bEod.trilly).toBeGreaterThan(0);
});
