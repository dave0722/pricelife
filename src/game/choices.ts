/**
 * Every round is multiple choice (David, Nov 20 2026, 10:51 AM): 6 prices = the exact real price + 5 distractors.
 * Rules (unit tested in tests/unit/choices.test.ts):
 *  - deterministic for a seed (the Daily Run shows every player the same options for an item that day)
 *  - never duplicated and never identical on screen; styled like real prices (round numbers / "...99" / cents)
 *  - COVERAGE: some near, some mid, exactly one far (see below)
 *  - the real price's spot is not guessable from the sorted prices (anti-tell layout, v2 - Nov 20 11:43 AM)
 *  - the correct answer lands on every button equally often (shuffled)
 */
import { hashString, mulberry32, seededShuffle } from './rng';
import { formatMoney } from './format';

export const CHOICE_COUNT = 6;
export const MIN_RATIO = 1.25;
const MIN_PRICE = 0.05;
const MAX_PRICE = 100_000_000_000;

function sigDigits(p: number): number {
  const cents = Math.round(p * 100);
  const s = String(cents).replace(/0+$/, '');
  return Math.max(1, Math.min(4, s.length));
}

type Style = { kind: 'cents99' | 'cents49' | 'cents95' | 'int99' | 'int95' | 'plain'; sig: number; cents: boolean; half?: boolean };
export function priceStyle(p: number): Style {
  const cents = Math.round(p * 100) % 100;
  const hasCents = p < 1000 && cents !== 0;
  if (hasCents && cents === 99) return { kind: 'cents99', sig: 0, cents: true };
  if (hasCents && cents === 49) return { kind: 'cents49', sig: 0, cents: true };
  if (hasCents && cents === 95) return { kind: 'cents95', sig: 0, cents: true };
  const int = Math.round(p);
  if (!hasCents && int >= 100 && int % 100 === 99) return { kind: 'int99', sig: 0, cents: false };
  if (!hasCents && int >= 100 && int % 100 === 95) return { kind: 'int95', sig: 0, cents: false };
  const sig = sigDigits(p);
  // 2-digit prices whose 2nd digit is 0 or 5 ($150, $2,500, $1.50) get distractors on the same half-steps
  const lead = p / Math.pow(10, Math.floor(Math.log10(p)));
  const half = sig === 2 && Math.abs(lead * 2 - Math.round(lead * 2)) < 1e-6;
  return { kind: 'plain', sig, cents: hasCents, half };
}

const NICE1 = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 7.5, 8, 9, 10];
function roundSig(x: number, sig: number) {
  if (x <= 0) return x;
  const e = Math.floor(Math.log10(x));
  const f = Math.pow(10, e - sig + 1);
  return Math.round(x / f) * f;
}
function nice1(x: number) {
  const e = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / e;
  let best = NICE1[0];
  for (const n of NICE1) if (Math.abs(Math.log(n / m)) < Math.abs(Math.log(best / m))) best = n;
  return best * e;
}
/** Make a distractor look like it belongs next to the real price. */
export function styleLike(x: number, st: Style): number {
  let v: number;
  switch (st.kind) {
    case 'cents99': v = Math.max(1, Math.round(x)) - 0.01; break;
    case 'cents49': v = Math.max(1, Math.round(x)) - 0.51; break;
    case 'cents95': v = Math.max(1, Math.round(x)) - 0.05; break;
    case 'int99': v = Math.max(1, Math.round(x / 100)) * 100 - 1; break;
    case 'int95': v = Math.max(1, Math.round(x / 100)) * 100 - 5; break;
    default:
      if (st.half) { const unit = Math.pow(10, Math.floor(Math.log10(x))) / 2; v = Math.round(x / unit) * unit; }
      else v = st.sig <= 1 ? nice1(x) : roundSig(x, st.sig);
      if (!st.cents) v = Math.max(1, Math.round(v));
  }
  v = Math.round(v * 100) / 100;
  return Math.min(MAX_PRICE, Math.max(MIN_PRICE, v));
}

export function wellSpaced(values: number[], minRatio = MIN_RATIO): boolean {
  const s = [...values].sort((a, b) => a - b);
  if (s[0] <= 0) return false;
  for (let i = 1; i < s.length; i++) if (s[i] / s[i - 1] < minRatio - 1e-9) return false;
  return new Set(values.map((v) => formatMoney(v))).size === values.length;
}

export interface Choices { options: number[]; correctIndex: number }

/**
 * Option-set coverage relative to the real price (David, Nov 20 11:43 AM: "keep the band coverage - some near, some mid, one far"):
 *  - near: at least one distractor within 10% (scores 80 or 60 if picked)
 *  - mid:  at least one distractor 10-35% off (40 or 20)
 *  - far:  exactly one distractor more than 50% off (-25), at most ~72% under / 150% over
 *  - every other distractor 1.5-45% off, no two options within 1.5% of each other, distinct as formatted.
 */
export const COVERAGE = { nearMax: 10, midMin: 10, midMax: 35, farMin: 50, farMaxUnder: 72, farMaxOver: 150, otherMax: 45 } as const;
/** @deprecated kept for older imports: the closeness bands an option can fall in (percent off). */
export const DISTRACTOR_BANDS = [
  { id: 'b5', lo: 1, hi: 5 }, { id: 'b10', lo: 5, hi: 10 }, { id: 'b20', lo: 10, hi: 20 }, { id: 'b35', lo: 20, hi: 35 }, { id: 'far', lo: 50, hi: Infinity },
] as const;
const MIN_OPTION_RATIO = 1.015; // no two options within 1.5% of each other

function pctOff(o: number, price: number) { return (Math.abs(o - price) / price) * 100; }
/** Candidate renderings of x, most "price-like" first: the real price's style, then finer roundings, then plain cents. */
function renderings(x: number, st: Style): number[] {
  const out = [styleLike(x, st)];
  if (st.kind === 'plain') { out.push(styleLike(x, { ...st, sig: st.sig + 1, half: false })); out.push(styleLike(x, { ...st, sig: st.sig + 2, half: false })); out.push(styleLike(x, { ...st, sig: st.sig + 3, half: false })); }
  out.push(x >= 100 ? Math.round(x) : Math.round(x * 100) / 100, Math.round(x * 100) / 100);
  return out.filter((v) => v >= MIN_PRICE && v <= MAX_PRICE);
}
function okSet(vals: number[]) {
  const all = [...vals].sort((x, y) => x - y);
  if (all.some((v, i) => i > 0 && v / all[i - 1] < MIN_OPTION_RATIO - 1e-9)) return false;
  return new Set(vals.map((v) => formatMoney(v))).size === vals.length;
}
/** Does a full option set (real price + 5 distractors) meet COVERAGE? */
export function meetsCoverage(price: number, distractors: number[]): boolean {
  const offs = distractors.map((o) => pctOff(o, price));
  const far = distractors.filter((o, i) => offs[i] > COVERAGE.farMin);
  if (far.length !== 1) return false;
  const f = far[0];
  if (f < price ? pctOff(f, price) >= COVERAGE.farMaxUnder : pctOff(f, price) >= COVERAGE.farMaxOver) return false;
  const rest = offs.filter((e) => e <= COVERAGE.farMin);
  if (rest.some((e) => e < 1.5 || e > COVERAGE.otherMax)) return false;
  return rest.some((e) => e <= COVERAGE.nearMax) && rest.some((e) => e > COVERAGE.midMin && e <= COVERAGE.midMax);
}

/**
 * Anti-tell layout (David, Nov 20 11:43 AM). The 6 options are built from a CLUSTER of 5 prices (log-spaced with
 * independent random gaps, so the tightest pair / triple is anywhere in it) plus ONE far price beyond one end of the
 * cluster at an independent random distance. The real price is dropped into a random cluster slot; the cluster shape and the
 * far gap never depend on which slot it is, so sorted-price heuristics (median, middle of the tightest pair/cluster,
 * the end away from the outlier...) can't find it. The slot is drawn so the real price's rank among all 6 sorted prices is
 * close to uniform (FAR_END_BIAS trades exact rank uniformity against an "end opposite the outlier" tell; see
 * tests/unit/choices.test.ts for the measured numbers).
 */
const GAP = [0.03, 0.09]; // log gap between neighbouring cluster prices (~3-9.4%)
const FAR_GAP_ABOVE = [0.44, 0.58]; // log gap from the cluster's top to the far price (far over: 55-146% over the real price)
const FAR_GAP_BELOW = [0.74, 0.9]; // log gap from the cluster's bottom to the far price (far under: 52-71% under)
export const FAR_END_BIAS = 0.4;
function pickSlot(rand: () => number): number {
  // slot 0 = the cluster end away from the far price. Weights: (1-b)/5 + b/3 for slot 0, (1-b)/5 + b/6 for slots 1-4.
  const b = FAR_END_BIAS, w0 = (1 - b) / 5 + b / 3;
  const u = rand();
  return u < w0 ? 0 : 1 + Math.min(3, Math.floor(((u - w0) / (1 - w0)) * 4));
}

const CACHE = new Map<string, Choices>();
/** Memoised: the round screen re-renders every timer tick. Returns a copy so callers can't mutate the cache. */
export function generateChoices(price: number, seed: string): Choices {
  const key = price + '|' + seed;
  let c = CACHE.get(key);
  if (!c) { c = buildChoices(price, seed); if (CACHE.size > 200) CACHE.clear(); CACHE.set(key, c); }
  return { options: c.options.slice(), correctIndex: c.correctIndex };
}

function buildChoices(price: number, seed: string): Choices {
  if (!(price > 0)) throw new Error('price must be positive');
  const rand = mulberry32(hashString('pricelife-pick6-v2-' + seed));
  const st = priceStyle(price);
  const correctIndex = Math.floor(rand() * CHOICE_COUNT); // which on-screen button holds the real price
  const farAbove = rand() < 0.5;
  const slotFromAway = pickSlot(rand); // 0 = end away from the far price
  const slot = farAbove ? slotFromAway : 4 - slotFromAway; // cluster index from the bottom
  for (let attempt = 0; attempt < 400; attempt++) {
    const t = [0];
    for (let k = 0; k < 4; k++) t.push(t[k] + GAP[0] + rand() * (GAP[1] - GAP[0]));
    const g = farAbove ? FAR_GAP_ABOVE : FAR_GAP_BELOW;
    const farT = farAbove ? t[4] + g[0] + rand() * (g[1] - g[0]) : -(g[0] + rand() * (g[1] - g[0]));
    const logs = [...t.filter((_, i) => i !== slot), farT].map((x) => x - t[slot]);
    const ds: number[] = [];
    for (const l of logs) {
      const x = price * Math.exp(l);
      const v = renderings(x, st).find((r) => r !== price && !ds.includes(r) && Math.abs(Math.log(r / x)) < 0.02 && (r > price) === (l > 0));
      if (v == null) break;
      ds.push(v);
    }
    if (ds.length !== 5) continue;
    // Roundness: the real price must not be the one "roundest" number on screen. Snap up to 2 distractors (the ones
    // closest to such a number, within ~5%) to values at least as round as the real price (same or fewer significant
    // digits), then require 2 such distractors, relaxing to 1 and then 0 only where the price's neighbourhood has none.
    const ps = sigDigits(price);
    if (st.kind === 'plain') {
      const cand = ds.map((v, i) => {
        if (sigDigits(v) <= ps) return { i, v, d: 0 };
        const r = ps <= 1 ? [nice1(v), roundSig(v, 1)] : [roundSig(v, ps)];
        const best = r.filter((x) => x > 0 && x !== price && (x > price) === (v > price)).sort((a, b) => Math.abs(Math.log(a / v)) - Math.abs(Math.log(b / v)))[0];
        return { i, v: best ?? v, d: best ? Math.abs(Math.log(best / v)) : 9 };
      }).sort((a, b) => a.d - b.d);
      for (const c of cand.slice(0, 2)) if (c.d < 0.05 && !ds.includes(c.v)) ds[c.i] = c.v;
    }
    if (!okSet([price, ...ds]) || !meetsCoverage(price, ds)) continue;
    const need = attempt < 12 ? 2 : attempt < 24 ? 1 : 0;
    if (ds.filter((v) => sigDigits(v) <= ps).length < need) continue;
    const options = seededShuffle(ds, rand);
    options.splice(correctIndex, 0, price);
    return { options, correctIndex };
  }
  // Fallback (never hit for the shipped catalog; covered by tests).
  const ks = [1.04, 0.915, 1.17, 0.71, 1.9];
  const options = ks.map((k) => Math.round(price * k * 100) / 100);
  options.splice(correctIndex, 0, price);
  return { options, correctIndex };
}

/** Seed for a run question: identical for everyone on a daily set (live, archive or challenge), unique per practice run. */
export function choiceSeed(run: { mode: string; date: string; startedAt: number; index: number }, itemId: string) {
  return run.mode === 'practice' ? `practice|${run.startedAt}|${run.index}|${itemId}` : `daily|${run.date}|${itemId}`;
}
