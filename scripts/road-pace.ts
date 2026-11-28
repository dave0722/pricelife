// Road to Riches vs the other modes: wealth per run and per minute (David, Nov 25 6:38 PM). Real game formulas.
import { pointsForWholeGuess, pointsForGuess } from '../src/game/scoring';
import { earningsFor } from '../src/game/tiers';
import { rightBonusMult, holPointsForRight, HOL_PAYOUT, holCashFor, PRACTICE_PAYOUT } from '../src/game/payouts';
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pctDraw = (median: number) => -Math.log(Math.max(1e-9, rnd())) * median / Math.LN2;
function priceRun(fortune: number, pay: number, daily: boolean, median: number, whole: boolean) {
  let total = 0, earned = 0, combo = 0, rights = 0;
  for (let q = 0; q < 10; q++) {
    const price = 1000; const p = pctDraw(median); const guess = price * (1 + (rnd() < 0.5 ? -1 : 1) * p / 100);
    const a = (whole ? pointsForWholeGuess : pointsForGuess)(guess > 0 ? guess : 1, price, total);
    total = Math.max(0, total + a.points); combo = a.hit ? combo + 1 : 0; if (a.hit) rights++;
    const mult = combo <= 1 ? 1 : Math.min(2, 1 + 0.25 * (combo - 1));
    earned += earningsFor(Math.max(0, a.points) * pay, fortune, daily, a.hit ? mult : 1);
  }
  return { earned: earned * rightBonusMult(rights), pts: total };
}
function holRun(fortune: number, pRight: number) {
  let earned = 0, lives = 3, streak = 0, calls = 0;
  while (lives > 0 && calls < 60) { calls++; if (rnd() < pRight) { streak++; earned += holCashFor(holPointsForRight(streak) * HOL_PAYOUT, fortune); } else { lives--; streak = 0; } }
  return { earned, calls };
}
const N = 4000; const med = 20;
const avg = (f: () => number) => { let s = 0; for (let i = 0; i < N; i++) s += f(); return s / N; };
// minutes per run: Daily / practice 10 x (6 s answer + 4 s reveal) = 1.7 min; Road 10 x (10 s answer + 1 s lock +
// 3.5 s reveal + 2.5 s rush + 1.1 s drive) = 3.0 min; Higher or Lower ~4 s per call
const MIN = { daily: 1.7, practice: 1.7, road: 3.0 };
for (const fortune of [0, 50_000, 5_000_000, 1_000_000_000]) {
  const daily = avg(() => priceRun(fortune, 1, true, med, false).earned);
  const prac = avg(() => priceRun(fortune, PRACTICE_PAYOUT, false, med, false).earned);
  const road = avg(() => priceRun(fortune, PRACTICE_PAYOUT, false, med, true).earned);
  let hc = 0; const hol = avg(() => { const r = holRun(fortune, 0.72); hc += r.calls; return r.earned; }); const holMin = (hc / N) * 4 / 60;
  const f = (v: number) => '$' + Math.round(v).toLocaleString('en-US');
  console.log(`fortune ${f(fortune)}: Daily ${f(daily)}/run ${f(daily / MIN.daily)}/min | Guess practice ${f(prac)}/run ${f(prac / MIN.practice)}/min | Road (now) ${f(road)}/run ${f(road / MIN.road)}/min | High/Low ${f(hol)}/run ${f(hol / holMin)}/min (${holMin.toFixed(1)} min)`);
}
