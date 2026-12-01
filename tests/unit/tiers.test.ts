import { TIERS, tierFor, nextTier, tierProgress, roadPosition, earningsFor, FORTUNE_PER_POINT, perPointLabel, LEGACY_TIERS, rateFor, dayWealthCeil, capDayGain } from '../../src/game/tiers';

test('tier thresholds match the Road to Riches map', () => {
  expect(TIERS.map((t) => [t.name, t.threshold])).toEqual([
    // 10 levels, one ride each (David, Nov 22 2026 10:38 PM)
    ['Broke', 0], ['Starter', 5_000], ['Getting By', 600_000], ['Comfortable', 5_000_000], ['Rich', 40_000_000], ['Wealthy', 300_000_000],
    ['Elite', 2_500_000_000], ['Billionaire', 20_000_000_000], ['Mogul', 150_000_000_000], ['Trillionaire', 1_000_000_000_000],
  ]);
});
test('tierFor boundaries', () => {
  expect(tierFor(0).name).toBe('Broke');
  expect(tierFor(4_999).name).toBe('Broke');
  expect(tierFor(5_000).name).toBe('Starter');
  expect(tierFor(4_999_999).name).toBe('Getting By');
  expect(tierFor(5_000_000).name).toBe('Comfortable');
  expect(tierFor(40_000_000).name).toBe('Rich');
  expect(tierFor(2_499_999_999).name).toBe('Wealthy');
  expect(tierFor(2e10).name).toBe('Billionaire');
  expect(tierFor(1e12 - 1).name).toBe('Mogul');
  expect(tierFor(1e12).name).toBe('Trillionaire');
  expect(tierFor(1e15).name).toBe('Trillionaire');
  expect(nextTier(2e11)!.name).toBe('Trillionaire');
  expect(nextTier(1e12)).toBeNull();
  expect(nextTier(0)!.name).toBe('Starter');
});
test('progress is monotonic and bounded', () => {
  let last = -1;
  for (let v = 0; v < 2e12; v = v * 1.7 + 1000) {
    const p = roadPosition(v);
    expect(p).toBeGreaterThanOrEqual(last - 1e-12);
    expect(p).toBeLessThanOrEqual(1);
    expect(tierProgress(v)).toBeGreaterThanOrEqual(0);
    expect(tierProgress(v)).toBeLessThanOrEqual(1);
    last = p;
  }
  expect(roadPosition(1e12)).toBe(1);
  expect(roadPosition(0)).toBe(0);
});
test('earnings: points x $1,000 x the rate (rateFor) x the daily bonus x combo', () => {
  expect(FORTUNE_PER_POINT).toBe(1000); // 1 point = $1,000 base
  const { rateFor } = require('../../src/game/tiers');
  expect(earningsFor(80, 0, false)).toBe(Math.round(80 * 1000 * 0.021 * 0.3)); // $6.30/pt floor ($21 x PACE_SCALE 0.3, pace 60 days)
  expect(earningsFor(80, 0, true)).toBe(Math.round(80 * 1000 * 0.021 * 0.3 * 2));
  for (const f of [1_000_000, 10_000_000, 1e9]) expect(earningsFor(100, f, false, 1.5)).toBe(Math.round(100 * 1000 * rateFor(f) * 1.5));
  expect(earningsFor(0, 5e9, true, 2)).toBe(0);
});

test('$/pt at each Road to Riches stop (pay retuned Nov 22 10:18 PM for the 3-month road; the TIERS multipliers are no longer the pay)', () => {
  expect(FORTUNE_PER_POINT).toBe(1000);
  expect(LEGACY_TIERS.map((x) => x.multiplier)).toEqual([0.0027, 0.011, 0.040, 0.20, 4.8, 2600, 2600]); // old migrations only
  for (const t of TIERS) expect(t.multiplier).toBe(rateFor(t.threshold));
  expect(TIERS.map((t) => perPointLabel(t))).toEqual(['$21/pt', '$21/pt', '$420/pt', '$3.5K/pt', '$24.2K/pt', '$66.4K/pt', '$241K/pt', '$1.15M/pt', '$5.2M/pt', '$21.6M/pt']);
});

test('faster wealth: the $/pt rate grows with wealth, never below the $21 floor (rateFor, BASE_RATE)', () => {
  const { rateFor, WEALTH_RATE, BASE_RATE } = require('../../src/game/tiers');
  let prev = 0;
  for (const f of [0, 5_000, 50_000, 500_000, 5e6, 5e7, 5e8, 5e9, 5e11, 1e12, 5e12]) {
    const r = rateFor(f); expect(r).toBeGreaterThanOrEqual(BASE_RATE); expect(r).toBeGreaterThanOrEqual(prev); prev = r;
  }
  const { effectiveWealth } = require('../../src/game/tiers');
  expect(rateFor(2e7)).toBe((2e7 * WEALTH_RATE) / 1000); // linear up to $30M
  expect(effectiveWealth(5e8)).toBe(3e7 * Math.sqrt(5e8 / 3e7)); // sqrt taper $30M..$1B
  expect(rateFor(5e8)).toBe((effectiveWealth(5e8) * WEALTH_RATE) / 1000);
  const e1 = 3e7 * Math.sqrt(1e9 / 3e7); expect(effectiveWealth(1e10)).toBe(e1 * (Math.sqrt(10) * Math.sqrt(Math.sqrt(10)))); // x^0.75 past $1B
  expect(rateFor(5e12)).toBe(rateFor(1e12)); // flat past $1T
});

test('no daily cap any more: capDayGain is the ride cap only; dayWealthCeil only sizes challenge rewards', () => {
  expect(dayWealthCeil(0)).toBe(250_000);
  expect(dayWealthCeil(4_000)).toBe(24_000);
  expect(dayWealthCeil(50_000)).toBe(300_000);
  expect(dayWealthCeil(1_000_000_000)).toBe(1_660_000_000);
  expect(capDayGain(4_900, 1e12, 4_900)).toBe(599_999);
  expect(capDayGain(4_900, 1e12, 0)).toBe(599_999);
  expect(capDayGain(18_133_236, 7_120_000, 2_558_066)).toBe(25_253_236); // Dave's case: spends/restores no longer matter
});
