import { newSave, hydrate } from '../../src/game/state';
import { compactCoins, fortuneLabel } from '../../src/game/format';
import { playerStatus } from '../../src/game/progress';
import { tierFor, travelModeFor, nextTravel, TRAVEL_LABEL, TRAVEL_MODES, perPointLabel } from '../../src/game/tiers';
import { formatShort } from '../../src/game/format';

const T = Date.UTC(2026, 10, 26, 17, 0, 0);

function withFortune(fortune: number, extra: Record<string, unknown> = {}) {
  const s = { ...newSave(T), fortune, ...extra };
  return s;
}

test('compact coin labels are shared (header and Total Earned)', () => {
  expect(compactCoins(0)).toBe('0');
  expect(fortuneLabel(0)).toBe('$0');
  expect(compactCoins(21_850)).toBe('21,850');
  expect(fortuneLabel(21_850)).toBe('$21,850');
  expect(compactCoins(185_000)).toBe('185K');
  expect(fortuneLabel(185_000)).toBe('$185K');
  expect(compactCoins(2_400_000_000)).toBe('2.4B');
  expect(fortuneLabel(2_400_000_000)).toBe('$2.4B');
});

test('a fresh player is Broke, on foot, $0, starting outfit — Home/Profile/Journey all read this', () => {
  const st = playerStatus(newSave(T));
  expect(st.fortune).toBe(0);
  expect(st.coins).toBe('0');
  expect(st.coinsLabel).toBe('$0');
  expect(st.tier.name).toBe('Broke');
  expect(st.mode).toBe('walk');
  expect(st.rideLabel).toBe('Lamborfeeties');
  expect(st.nextRide?.mode).toBe('skate');
  expect(st.nextRideText).toBe('Next: Skateboard at $5K');
  expect(st.nextGoal).toBe('Next: Starter at $5,000');
  expect(st.perPoint).toBe('$6.30/pt'); // $21 floor x PACE_SCALE 0.3
  expect(st.outfit).toBe(0);
  expect(st.level.level).toBe(1);
  expect(st.topMilestone).toBe('Broke');
});

test('mid fortune ($21,850) is Starter on a skateboard (rides respaced Nov 22 9:25 PM), not at Comfortable', () => {
  const st = playerStatus(withFortune(21_850, { highestTierSeen: 0 }));
  expect(st.tier.name).toBe('Starter');
  expect(st.mode).toBe('skate');
  expect(st.rideLabel).toBe('Skateboard');
  expect(st.coins).toBe('21,850');
  expect(st.coinsLabel).toBe('$21,850');
  expect(st.nextGoal).toBe('Next: Getting By at $600,000');
  expect(st.perPoint).toBe('$6.30/pt'); // max($6.30 floor, wealth x WEALTH_RATE / 1000)
  expect(st.nextRide?.mode).toBe('bike');
  // selector still reports the current tier as the top milestone when the save's highestTierSeen is stale
  expect(st.topMilestone).toBe('Starter');
});

test('Comfortable / moped, Rich / SUV and Wealthy / sports car follow the same selector (one ride per level)', () => {
  const mid = playerStatus(withFortune(5_850_000, { highestTierSeen: 3 }));
  expect(mid.tier.name).toBe('Comfortable');
  expect(mid.mode).toBe('moped');
  expect(mid.rideLabel).toBe('Moped scooter');
  expect(mid.coins).toBe('5.8M');
  const rich = playerStatus(withFortune(41_000_000, { highestTierSeen: 4 }));
  expect(rich.tier.name).toBe('Rich'); expect(rich.rideLabel).toBe('SUV');
  const high = playerStatus(withFortune(2_400_000_000, { highestTierSeen: 5 }));
  expect(high.tier.name).toBe('Wealthy');
  expect(high.mode).toBe('sports'); // $2.4B: limo (Elite) is $2.5B
  expect(high.rideLabel).toBe('Electric GT');
  // an older save keeps the ride it had under the old thresholds ($1B = jet)
  expect(playerStatus(withFortune(2_400_000_000, { highestTierSeen: 5, rideFloor: 8 })).mode).toBe('jet');
  expect(high.coins).toBe('2.4B');
  expect(high.coinsLabel).toBe('$2.4B');
});

test('playerStatus ride and tier always match travelModeFor / tierFor (one source of truth)', () => {
  for (const f of [0, 1, 2_999, 3_000, 4_999, 5_000, 9_999, 10_000, 21_850, 39_999, 40_000, 100_000, 1_000_000, 1e9, 1e12]) {
    const st = playerStatus(withFortune(f));
    expect(st.tier.id).toBe(tierFor(f).id);
    expect(st.mode).toBe(travelModeFor(f));
    expect(st.rideLabel).toBe(TRAVEL_LABEL[travelModeFor(f)]);
    expect(st.nextRide?.mode ?? null).toBe(nextTravel(f)?.mode ?? null);
  }
  // on foot only below the skateboard, never a bike at Broke
  expect(playerStatus(withFortune(0)).mode).toBe('walk');
  expect(playerStatus(withFortune(4_999)).mode).toBe('walk');
  expect(playerStatus(withFortune(5_000)).mode).toBe('skate');
  expect(playerStatus(withFortune(9_999)).mode).toBe('skate');
});

test('hydrate + playerStatus: a stale highestTierSeen on an old save is raised so Profile matches Home', () => {
  const raw: any = { ...newSave(T), fortune: 21_850, highestTierSeen: 0 };
  delete raw.rideFloor; // a save from before the rides were respaced: keeps its bicycle ($10K under the old thresholds)
  const s = hydrate(JSON.parse(JSON.stringify(raw)), T);
  expect(s.rideFloor).toBe(2);
  expect(playerStatus(hydrate(JSON.parse(JSON.stringify({ ...raw, rideFloor: 0 })), T)).rideLabel).toBe('Skateboard'); // a new save
  expect(s.highestTierSeen).toBe(1);
  const st = playerStatus(s);
  expect(st.tier.name).toBe('Starter');
  expect(st.topMilestone).toBe('Starter');
  expect(st.rideLabel).toBe('Bicycle');
  expect(st.coinsLabel).toBe('$21,850');
});

test('3-month road (Nov 22 10:18 PM): a save from the 8-month road never loses a ride; new saves use the new thresholds', () => {
  // $3.6M on the 8-month road = moped ($3.5M); the new moped is $5M, so without the floor it would drop to a bicycle
  const v2: any = { ...newSave(T), fortune: 3_600_000, rideFloor: 1 }; delete v2.rideRev;
  const s = hydrate(JSON.parse(JSON.stringify(v2)), T);
  expect(s.rideFloor).toBe(3); expect(s.rideRev).toBe(3);
  expect(playerStatus(s).mode).toBe('moped');
  expect(travelModeFor(3_600_000)).toBe('bike');
  // floors are raised once: a save already on rev 3 keeps exactly what it earned
  const fresh: any = { ...newSave(T), fortune: 3_600_000, rideFloor: 0 };
  expect(playerStatus(hydrate(JSON.parse(JSON.stringify(fresh)), T)).mode).toBe('bike');
  // a pre-Nov 22 save (no rideFloor, no rideRev) keeps the larger of its old and 8-month rides
  const old: any = { ...newSave(T), fortune: 3_600_000 }; delete old.rideFloor; delete old.rideRev;
  expect(hydrate(JSON.parse(JSON.stringify(old)), T).rideFloor).toBe(5); // legacy: $1M = sports car
  // never lowered by a later hydrate
  expect(hydrate(JSON.parse(JSON.stringify(s)), T).rideFloor).toBe(3);
});

test('10 levels (Nov 22 10:38 PM): an old save keeps the milestone title it reached (remapped by name, never lowered)', () => {
  const old: any = { ...newSave(T), fortune: 1_200_000, highestTierSeen: 3, pendingUpgrade: { from: 2, to: 3 } }; delete old.tierRev; // old index 3 = Rich
  const s = hydrate(JSON.parse(JSON.stringify(old)), T);
  expect(s.tierRev).toBe(2);
  expect(s.highestTierSeen).toBe(4); // Rich is level 4 now
  expect(s.pendingUpgrade).toEqual({ from: 3, to: 4 }); // Comfortable -> Rich
  expect(playerStatus(s).topMilestone).toBe('Rich');
  expect(playerStatus(s).tier.name).toBe('Getting By'); // the current level follows the new thresholds
  expect(hydrate(JSON.parse(JSON.stringify(s)), T).highestTierSeen).toBe(4); // remapped once only
  const fresh: any = { ...newSave(T), fortune: 1_200_000, highestTierSeen: 2 };
  expect(hydrate(JSON.parse(JSON.stringify(fresh)), T).highestTierSeen).toBe(2);
});
