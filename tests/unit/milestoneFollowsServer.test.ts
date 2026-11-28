// Nov 27 2026 10:53 PM: a Higher or Lower game's unbooked gains showed $40M (Rich) and the milestone stuck at Rich after the
// server wealth ($27.7M) was adopted. The milestone, ride and outfit must follow the server wealth.
import * as G from '../../src/game/state';
import { tierFor, travelModeFor } from '../../src/game/tiers';
import { shouldAdopt, emptyWealth } from '../../src/leaderboard/wealthQueue';

const NOW = Date.UTC(2026, 10, 28, 3, 53);
test('adopting a lower server wealth takes back a milestone only the unbooked gains reached', () => {
  const s0 = { ...G.newSave(NOW), fortune: 40_500_000, highestTierSeen: tierFor(40_500_000).index };
  expect(tierFor(40_500_000).id).toBe('rich');
  const s = G.adoptServerWealth(s0, 27_701_388);
  expect(s.fortune).toBe(27_701_388);
  expect(s.highestTierSeen).toBe(tierFor(27_701_388).index);
  expect(tierFor(s.fortune).id).toBe('comfortable');
  expect(travelModeFor(s.fortune)).toBe('moped');
});
test('adopting a higher server wealth still raises the milestone', () => {
  const s = G.adoptServerWealth({ ...G.newSave(NOW), fortune: 1_000, highestTierSeen: 0 }, 50_000_000);
  expect(s.highestTierSeen).toBe(tierFor(50_000_000).index);
});
test('reconcileMilestone drops an unconfirmed milestone once, then never again', () => {
  const stale = { ...G.newSave(NOW), fortune: 27_701_388, highestTierSeen: 4 };
  const r = G.reconcileMilestone(stale, 27_701_388);
  expect(r.highestTierSeen).toBe(tierFor(27_701_388).index);
  expect(r.tierFixRev).toBe(1);
  const later = G.hydrate(JSON.parse(JSON.stringify({ ...r, highestTierSeen: 4 })), NOW); // earned after the fix: stays earned
  expect(G.reconcileMilestone(later, 27_701_388).highestTierSeen).toBe(4);
});
test('server wealth is not adopted while a run (or a solo Higher or Lower game) is active', () => {
  const s = { ...emptyWealth(), seeded: true, server: { wealth: 27_701_388, today: 0, week: 0, all: 0, day: '2026-11-27', at: 1 } };
  expect(shouldAdopt(s, 40_500_000, false)).toBe(true);
  expect(shouldAdopt(s, 40_500_000, true)).toBe(false);
});
