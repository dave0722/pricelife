/**
 * Focused pacing report for challenge rewards (option a default, option b trim).
 * Not under tests/unit, so `npx jest` does not run it by default.
 * Run: npx jest tests/sim/challengePacing.report.test.ts --roots=tests --testTimeout=300000
 */
import { PLAYERS, simulate, firstDayAt, median } from './pacing';
import { setChallengeCurveTrim } from '../../src/game/tiers';

jest.setTimeout(300_000);
const seeds = Number(process.env.SIM_SEEDS || 5);
const eod = PLAYERS[5];
const mid = PLAYERS[6];

function tagDays(pl: typeof eod) {
  const runs = Array.from({ length: seeds }, (_, i) => simulate(pl, i + 1));
  const at = (dollars: number) => median(runs.map((r) => firstDayAt(r.fortuneAt, dollars)));
  return { milly: at(1_000_000), billy: at(1_000_000_000), trilly: at(1_000_000_000_000) };
}

test('report option (a) and (b) hashtag days with completed challenges', () => {
  setChallengeCurveTrim(false);
  const aEod = tagDays(eod);
  const aMid = tagDays(mid);
  const a = `option A (challenges on top): EOD #Milly=${aEod.milly} #Billy=${aEod.billy} #Trilly=${aEod.trilly}; 15min #Billy=${aMid.billy} #Trilly=${aMid.trilly}`;
  console.log(a);

  setChallengeCurveTrim(true);
  const bEod = tagDays(eod);
  const bMid = tagDays(mid);
  setChallengeCurveTrim(false);
  const b = `option B (cap trimmed): EOD #Milly=${bEod.milly} #Billy=${bEod.billy} #Trilly=${bEod.trilly}; 15min #Billy=${bMid.billy} #Trilly=${bMid.trilly}`;
  console.log(b);

  expect(aEod.milly).toBeGreaterThan(0);
  expect(aEod.billy).toBeGreaterThan(0);
  expect(aEod.trilly).toBeGreaterThan(0);
  expect(bEod.milly).toBeGreaterThan(0);
  expect(bEod.billy).toBeGreaterThan(0);
  expect(bEod.trilly).toBeGreaterThan(0);
});
