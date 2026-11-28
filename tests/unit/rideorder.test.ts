/** David, Nov 25 6:26 PM: "Each vehicle should travel faster than the previous one" across the whole ride ladder. */
import { RIDES, MPH_RANGE, MAX_LEVEL, cruiseMps, streamMps, mphAt, AIR_STREAM, SPACE_STREAM, topMph, newRoadSave, RUSH, RUSH_MS, isStalled } from '../../src/road/road';

const ORDER = ['walk', 'kick', 'skate', 'longboard', 'bike', 'roadbike', 'moped', 'sportbike', 'suv', 'muscle', 'egt', 'sports', 'limo', 'gwagon', 'heli', 'propplane', 'fighter', 'jet', 'spaceplane', 'rocket'];

describe('every ride is faster than the one before it', () => {
  it('the ride ladder is in the order David listed', () => { expect(RIDES.map((r) => r.id)).toEqual(ORDER); });
  it('mph: each ride stock beats the previous ride fully upgraded, and Power raises it', () => {
    for (let i = 0; i < ORDER.length; i++) {
      const [lo, hi] = MPH_RANGE[ORDER[i] as keyof typeof MPH_RANGE]; expect(hi).toBeGreaterThan(lo);
      if (i) expect(lo).toBeGreaterThan(MPH_RANGE[ORDER[i - 1] as keyof typeof MPH_RANGE][1]);
    }
  });
  it('the speedometer (rounded mph) and the scene speed rise strictly ride after ride, at every Power level', () => {
    const road = newRoadSave();
    for (let i = 1; i < ORDER.length; i++) for (let l = 0; l <= MAX_LEVEL; l++) for (let k = 0; k <= MAX_LEVEL; k++) {
      const a = ORDER[i - 1] as any, b = ORDER[i] as any;
      expect(cruiseMps(b, k)).toBeGreaterThan(cruiseMps(a, l));
      expect(mphAt(b, k)).toBeGreaterThan(mphAt(a, l));
      expect(topMph({ ...road, garage: { [b]: { engine: k } } }, b)).toBeGreaterThan(topMph({ ...road, garage: { [a]: { engine: l } } }, a));
    }
  });
  it('aircraft: the ground streams past faster (speed and apparent speed / height) for each aircraft in turn', () => {
    const air = ORDER.filter((id) => AIR_STREAM[id as keyof typeof AIR_STREAM]);
    expect(air).toEqual(['heli', 'propplane', 'fighter', 'jet']);
    for (let i = 1; i < air.length; i++) {
      const a = AIR_STREAM[air[i - 1] as 'heli']!, b = AIR_STREAM[air[i] as 'heli']!;
      expect(streamMps(air[i] as any, 0)).toBeGreaterThan(streamMps(air[i - 1] as any, MAX_LEVEL));
      expect(b.v / b.alt).toBeGreaterThan((a.v / a.alt) * (cruiseMps(air[i - 1] as any, MAX_LEVEL) / cruiseMps(air[i - 1] as any, 0)));
    }
    expect(SPACE_STREAM.rocket!).toBeGreaterThan(SPACE_STREAM.spaceplane!);
  });
  it('a right answer rushes you farther the rarer it is; a miss stalls you until a right answer', () => {
    const ids = ['common', 'uncommon', 'rare', 'epic', 'legendary'] as const;
    for (let i = 1; i < ids.length; i++) { expect(RUSH[ids[i]]).toBeGreaterThan(RUSH[ids[i - 1]]); expect(RUSH_MS[ids[i]]).toBeGreaterThan(RUSH_MS[ids[i - 1]]); }
    expect(RUSH.miss).toBe(0);
    expect(isStalled({ guesses: [] })).toBe(false);
    expect(isStalled({ guesses: [{ pctOff: 80, pick: 1 }] })).toBe(true);
    expect(isStalled({ guesses: [{ pctOff: 80, pick: 1 }, { pctOff: null, timedOut: true, pick: null }] })).toBe(true);
    expect(isStalled({ guesses: [{ pctOff: 80, pick: 1 }, { pctOff: 12, pick: 1 }] })).toBe(false);
  });
});
