import { ZONES, RIDES } from '../../src/road/road';
import { TIERS } from '../../src/game/tiers';

test('destinations list: one row per town, in wealth order, each unlocking its rides (David, Nov 25 11:05 PM)', () => {
  expect(ZONES.length).toBe(TIERS.length);
  for (let i = 1; i < TIERS.length; i++) expect(TIERS[i].threshold).toBeGreaterThan(TIERS[i - 1].threshold);
  for (let i = 0; i < ZONES.length; i++) {
    const rides = RIDES.filter((r) => r.tier === i);
    expect(rides.length).toBe(2);
    expect(rides[0].threshold).toBe(TIERS[i].threshold); // the town's main ride comes with the town; the extra one later in it
    expect(rides[1].threshold).toBeGreaterThan(TIERS[i].threshold);
  }
});
