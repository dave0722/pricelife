/**
 * Anti-tell check (David, Nov 20 11:43 AM): over every catalog item x many seeds, the real price's rank among the 6 sorted
 * options is ~uniform, and sorted-price heuristics ("pick the median", "pick the middle of the tightest cluster", ...) hit
 * the exact price about as often as a blind guess (1/6) and don't score much better than one.
 */
import { generateChoices } from '../../src/game/choices';
import { pointsForGuess } from '../../src/game/scoring';
import { ITEMS } from '../../src/game/items';

const SEEDS = Number(process.env.TELL_SEEDS || 150);
type Strat = (sorted: number[]) => number[]; // indices into sorted (equal weight)
const L = (s: number[]) => s.map(Math.log);
const tightestPair: Strat = (s) => { const l = L(s); let b = 1; for (let i = 1; i < 6; i++) if (l[i] - l[i - 1] < l[b] - l[b - 1]) b = i; return [b - 1, b]; };
const tightestTriple: Strat = (s) => { const l = L(s); let b = 1; for (let i = 1; i < 5; i++) if (l[i + 1] - l[i - 1] < l[b + 1] - l[b - 1]) b = i; return [b]; };
const outlierEnd = (s: number[]) => { const l = L(s); return l[1] - l[0] > l[5] - l[4] ? 'low' : 'high'; };
export const STRATEGIES: Record<string, Strat> = {
  'random pick, never the outlier': (s) => (outlierEnd(s) === 'low' ? [1, 2, 3, 4, 5] : [0, 1, 2, 3, 4]),
  'median (lower)': () => [2],
  'median (upper)': () => [3],
  'median (either)': () => [2, 3],
  'tightest pair (either)': tightestPair,
  'middle of tightest triple': tightestTriple,
  'closest to the geometric mean': (s) => { const l = L(s), m = l.reduce((a, b) => a + b) / 6; let b = 0; l.forEach((x, i) => { if (Math.abs(x - m) < Math.abs(l[b] - m)) b = i; }); return [b]; },
  'drop outlier, median of 5': (s) => (outlierEnd(s) === 'low' ? [3] : [2]),
  'drop outlier, middle of tightest triple of 5': (s) => { const lo = outlierEnd(s) === 'low' ? 1 : 0; const l = L(s).slice(lo, lo + 5); let b = 1; for (let i = 1; i < 4; i++) if (l[i + 1] - l[i - 1] < l[b + 1] - l[b - 1]) b = i; return [b + lo]; },
  'end opposite the outlier': (s) => (outlierEnd(s) === 'low' ? [5] : [0]),
  'next to the outlier': (s) => (outlierEnd(s) === 'low' ? [1] : [4]),
  // not sorted-position, but the other obvious tell: the "roundest" price (fewest significant digits), ties shared
  'roundest price (fewest significant digits)': (s) => { const sig = s.map((v) => String(Math.round(v * 100)).replace(/0+$/, '').length); const m = Math.min(...sig); return s.map((_, i) => i).filter((i) => sig[i] === m); },
};

export function analyse(seeds = SEEDS) {
  const ranks = Array(6).fill(0);
  const hits: Record<string, number> = {}, pts: Record<string, number> = {};
  let n = 0, randomPts = 0;
  for (const k of Object.keys(STRATEGIES)) { hits[k] = 0; pts[k] = 0; }
  for (const it of ITEMS) for (let i = 0; i < seeds; i++) {
    const c = generateChoices(it.price, `${it.id}|tell|${i}`);
    const s = [...c.options].sort((a, b) => a - b), r = s.indexOf(it.price);
    ranks[r]++; n++;
    randomPts += s.reduce((a, o) => a + pointsForGuess(o, it.price).raw, 0) / 6;
    for (const [k, f] of Object.entries(STRATEGIES)) {
      const picks = f(s);
      hits[k] += picks.filter((p) => p === r).length / picks.length;
      pts[k] += picks.reduce((a, p) => a + pointsForGuess(s[p], it.price).raw, 0) / picks.length;
    }
  }
  return { n, rank: ranks.map((x) => x / n), random: randomPts / n, hit: Object.fromEntries(Object.entries(hits).map(([k, v]) => [k, v / n])), pts: Object.fromEntries(Object.entries(pts).map(([k, v]) => [k, v / n])) };
}

describe('the correct price is not guessable from where it sits', () => {
  const a = analyse();
  test('report', () => {
    const f = (x: number) => (100 * x).toFixed(1) + '%';
    const lines = [`${a.n} option sets (${ITEMS.length} items x ${SEEDS} seeds)`, `rank of the real price among the 6 sorted (low->high): ${a.rank.map(f).join(' / ')}`, `blind guess: hit 16.7%, ${a.random.toFixed(1)} pts/question`];
    for (const k of Object.keys(STRATEGIES)) lines.push(`  ${k.padEnd(46)} hit ${f(a.hit[k]).padStart(6)}   ${a.pts[k].toFixed(1).padStart(5)} pts`);
    console.log(lines.join('\n'));
  });
  test('rank among the sorted prices is ~uniform (each 1/6 +- 5 points)', () => {
    for (const r of a.rank) { expect(r).toBeGreaterThan(1 / 6 - 0.05); expect(r).toBeLessThan(1 / 6 + 0.05); }
  });
  test('"pick the median" and "middle of the tightest cluster" hit no more than chance + 3 points', () => {
    for (const k of ['median (lower)', 'median (upper)', 'median (either)', 'tightest pair (either)', 'middle of tightest triple', 'closest to the geometric mean'])
      expect(a.hit[k]).toBeLessThan(1 / 6 + 0.03);
  });
  // Points: the one far (>50% off, -25) price is always an obvious outlier, so the fair "chance" baseline for points is a
  // random pick among the other 5; the heuristics must not beat it by more than 5 pts per question.
  test('...and score no more than a random non-outlier pick + 5 pts per question', () => {
    const base = a.pts['random pick, never the outlier'];
    for (const k of ['median (lower)', 'median (upper)', 'median (either)', 'tightest pair (either)', 'middle of tightest triple'])
      expect(a.pts[k]).toBeLessThan(base + 5);
  });
  test('no sorted-price heuristic (incl. outlier-aware ones) hits more than ~1 in 4', () => {
    for (const k of Object.keys(STRATEGIES)) if (!k.startsWith('roundest')) expect(a.hit[k]).toBeLessThan(0.27);
  });
  // Known residual tell (unchanged from the f968f0e layout, ~28%): prices like $2 / $5,000,000 have no equally round
  // neighbours within 35%, so the exact price is sometimes the roundest number. Guard it from getting worse.
  test('"pick the roundest price" stays at or below the old layout (~28%)', () => {
    expect(a.hit['roundest price (fewest significant digits)']).toBeLessThan(0.3);
  });
});
