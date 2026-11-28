/** The three ride upgrades (David, Nov 25 6:31 / 6:32 PM): Power, Cash Boost (% of run earnings), Time Boost (+1 s / level). */
import * as R from '../../src/road/road';
import { questionMsFor, ROAD_QUESTION_MS } from '../../src/game/scoring';
import * as G from '../../src/game/state';

describe('Cash Boost: +5% of the run earnings per level, credited as Road Cash at the end', () => {
  it('levels 0-5 = 0, 5, 10, 15, 20, 25 %', () => { expect([0, 1, 2, 3, 4, 5, 9].map(R.boostPct)).toEqual([0, 5, 10, 15, 20, 25, 25]); });
  it('pays pct of the earnings once, whole dollars', () => {
    expect(R.roadRunBoost({ road: true, roadPerks: { boostPct: 15 } }, 40_000)).toEqual({ pct: 15, cash: 6_000 });
    expect(R.roadRunBoost({ road: true, roadPerks: { boostPct: 5 } }, 333)).toEqual({ pct: 5, cash: 17 });
    expect(R.roadRunBoost({ road: true, roadPerks: { boostPct: 25 } }, -50)).toEqual({ pct: 25, cash: 0 });
    expect(R.roadRunBoost({ road: true, roadPerks: { boostPct: 10 }, roadBoost: { pct: 10, cash: 1 } }, 40_000)).toBeNull(); // paid once
    expect(R.roadRunBoost({ road: true }, 40_000)).toBeNull();
    expect(R.roadRunBoost({ road: false, roadPerks: { boostPct: 10 } }, 40_000)).toBeNull();
    expect(R.roadRunBoost({ road: true, roadPerks: { boostPct: 999 } }, 1_000)!.pct).toBe(25); // capped
  });
});

describe('Time Boost: +1 s on every question per level', () => {
  it('levels 0-5 = 25 ... 30 s on the road clock', () => {
    for (let l = 0; l <= 5; l++) expect(questionMsFor({ road: true, roadPerks: { timeMs: R.timeBonusMs(l) } })).toBe(ROAD_QUESTION_MS + l * 1000);
    expect(questionMsFor({ road: true, roadPerks: { timeMs: 60_000 } })).toBe(ROAD_QUESTION_MS + 5000); // capped
    expect(questionMsFor({ road: false, roadPerks: { timeMs: 3000 } } as any)).not.toBe(ROAD_QUESTION_MS + 3000);
  });
  it('the live clock really runs longer', () => {
    const t0 = 1_000_000;
    const base = { run: { mode: 'practice', road: true, itemIds: ['a', 'b'], index: 0, guesses: [], finished: false, qStartedAt: t0, startedAt: t0 } } as any as G.SaveState;
    expect(G.timeLeftMs(base, t0 + 15_000)).toBe(0);
    const boosted = { ...base, run: { ...base.run!, roadPerks: { boostPct: 0, timeMs: 3000 } } } as G.SaveState;
    expect(G.timeLeftMs(boosted, t0 + 15_000)).toBe(3000);
    expect(G.timeLeftMs(boosted, t0 + 18_000)).toBe(0);
  });
});

describe('perks and the auto ride', () => {
  it('ridePerks reads the ride you drive', () => {
    const r = { ...R.newRoadSave(), garage: { suv: { turbo: 2, time: 3 } } };
    expect(R.ridePerks(r, 'suv')).toEqual({ boostPct: 10, timeMs: 3000, ride: 'suv' });
    expect(R.ridePerks(r, 'muscle')).toEqual({ boostPct: 0, timeMs: 0, ride: 'muscle' });
  });
  it('reaching the next ride applies it and resets every upgrade to 0', () => {
    const start = R.autoRide(R.newRoadSave(), 0, 'walk'); expect(start.newRide).toBeNull(); expect(start.road.lastRide).toBe('walk');
    const up = { ...start.road, cash: 9, ride: 'walk' as const, garage: { walk: { engine: 3, turbo: 2, time: 1 } } };
    const same = R.autoRide(up, 1_500, 'walk'); expect(same.road).toBe(up); expect(same.newRide).toBeNull();
    const next = R.autoRide(up, 2_000, 'walk');
    expect(next.newRide?.id).toBe('kick'); expect(next.road.garage).toEqual({}); expect(next.road.ride).toBeUndefined(); expect(next.road.cash).toBe(9);
    expect(R.activeRide(next.road, 2_000, 'walk')).toBe('kick');
    // an old save without lastRide just records it (nothing wiped)
    const old = { ...R.newRoadSave(), garage: { egt: { engine: 2 } } }; const o = R.autoRide(old, 400_000_000, 'sports');
    expect(o.newRide).toBeNull(); expect(o.road.garage).toEqual(old.garage);
  });
  it('upgrade costs rise with level (1-5% of current wealth)', () => {
    for (const m of R.RIDES) for (const sid of R.STAT_IDS) for (let l = 1; l < R.MAX_LEVEL; l++) expect(R.upgradeCost(m.id, sid, l, 1_000_000)).toBeGreaterThan(R.upgradeCost(m.id, sid, l - 1, 1_000_000));
  });
});
