import { formatDistance, rarityFor, rarityLine, revealSubtitle, RARITY_INFO, pctOffLabel, kmGained, roadKm, ROAD_KM, upgradeCost, buyUpgrade, newRoadSave, normalizeRoad, creditRoadAnswer, zoneFor, ZONES } from '../../src/road/road';
import { TIERS, roadPosition } from '../../src/game/tiers';
import * as G from '../../src/game/state';

test('accuracy tiers are honest labels, real rarity only from 50+ real answers', () => {
  expect(rarityFor(0.5).id).toBe('legendary');
  expect(rarityFor(4).id).toBe('epic');
  expect(rarityFor(9.9).id).toBe('rare');
  expect(rarityFor(60).id).toBe('miss');
  expect(rarityFor(null).id).toBe('miss');
  expect(rarityLine(4, null).real).toBe(false);
  expect(rarityLine(4, { n: 49, closerThanPct: 90 }).real).toBe(false);
  expect(rarityLine(4, { n: 50, closerThanPct: 90 }).head).toBe('Closer than 90% of players');
});

test('the road moves at the wealth pace: destinations are the wealth levels', () => {
  expect(ZONES).toHaveLength(TIERS.length);
  TIERS.forEach((t) => expect(zoneFor(t.threshold).tier).toBe(t.index));
  expect(roadKm(TIERS[TIERS.length - 1].threshold)).toBe(ROAD_KM);
  expect(kmGained(1e6, 2e6)).toBeCloseTo((roadPosition(2e6) - roadPosition(1e6)) * ROAD_KM, 6);
  expect(kmGained(2e6, 1e6)).toBe(0); // never backward
});

test('upgrades cost 1-5% of current wealth and are paid from wealth (David Nov 27 t661u)', () => {
  // formula: round-half-up of wealth * (level+1) / 100, $1 floor except level 1 at $0 is free
  expect(upgradeCost('walk', 'engine', 0, 0)).toBe(0);
  expect(upgradeCost('walk', 'turbo', 0, 0)).toBe(0);
  expect(upgradeCost('walk', 'time', 1, 0)).toBe(1); // later levels are not free at $0
  expect(upgradeCost('sports', 'engine', 0, 1_000_000)).toBe(10_000);
  expect(upgradeCost('skate', 'engine', 0, 1_000_000)).toBe(10_000); // ride no longer changes the price
  expect(upgradeCost('sports', 'turbo', 0, 1_000_000)).toBe(10_000); // stat neither
  expect(upgradeCost('suv', 'engine', 1, 1_000_000)).toBe(20_000);
  expect(upgradeCost('suv', 'engine', 4, 1_000_000)).toBe(50_000);
  expect(upgradeCost('walk', 'engine', 0, 15_000_000)).toBe(150_000);
  expect(upgradeCost('walk', 'engine', 4, 15_000_000)).toBe(750_000);
  expect(upgradeCost('walk', 'engine', 0, 49)).toBe(1); // 1% of $49 rounds down, $1 floor
  expect(upgradeCost('walk', 'engine', 0, 50)).toBe(1); // 1% of $50 = $0.50, rounds up
  expect(upgradeCost('walk', 'engine', 0, 149)).toBe(1);
  expect(upgradeCost('walk', 'engine', 0, 150)).toBe(2);
  const r = newRoadSave(); const c0 = upgradeCost('walk', 'engine', 0, 1_000_000);
  const b = buyUpgrade(r, 'walk', 'engine', 1_000_000);
  expect(b.ok).toBe(true); expect(b.cost).toBe(c0);
  expect(buyUpgrade(b.road, 'walk', 'engine', c0 - b.cost).reason).toBe('cash');
  const s = G.hydrate(JSON.parse(JSON.stringify({ ...G.newSave(0), fortune: 1234, road: b.road })), 0);
  expect(s.fortune).toBe(1234);
  expect(s.road?.garage.walk?.engine).toBe(1);
  expect(normalizeRoad({ cash: -5, garage: { walk: { engine: 99 } } })).toMatchObject({ cash: 0, garage: { walk: { engine: 5 } } });
});

describe('rides: one extra ride per wealth level (David, Nov 25 9:47 AM)', () => {
  const { RIDES, ridesUnlocked, activeRide, latestRide, upgradeCost, newRoadSave, normalizeRoad } = require('../../src/road/road');
  const { TIERS, TRAVEL_MODES } = require('../../src/game/tiers');
  test('20 rides in one ladder (no bonus rides), 2 per level, each unlocking inside its own level', () => {
    expect(RIDES).toHaveLength(20);
    expect(RIDES.map((r: any) => r.order)).toEqual([...Array(20).keys()]);
    expect(RIDES.some((r: any) => 'bonus' in r)).toBe(false);
    for (const t of TIERS) expect(RIDES.filter((r: any) => r.tier === t.index)).toHaveLength(2);
    for (const b of RIDES) {
      const lo = TIERS[b.tier].threshold, hi = TIERS[b.tier + 1]?.threshold ?? Infinity;
      expect(b.threshold).toBeGreaterThanOrEqual(lo); expect(b.threshold).toBeLessThan(hi);
    }
    expect(TRAVEL_MODES).toHaveLength(10); // home map / server ride thresholds unchanged
  });
  test('bonus rides unlock by fortune; a locked pick falls back to the level ride', () => {
    expect(ridesUnlocked(1_999).map((r: any) => r.id)).toEqual(['walk']);
    expect(ridesUnlocked(2_000).map((r: any) => r.id)).toEqual(['walk', 'kick']);
    const r = { ...newRoadSave(), ride: 'jet' as const };
    expect(activeRide(r, 1_000_000, 'bike')).toBe('bike');
    // David, Nov 25 6:26 PM: the next ride applies automatically once reached
    expect(activeRide(newRoadSave(), 2_000, 'walk')).toBe('kick');
    expect(latestRide(60_000, 'skate')).toBe('longboard');
    expect(activeRide(newRoadSave(), 1_000_000_000, 'sports')).toBe('sports');
    expect(activeRide(r, 500_000_000_000, 'jet')).toBe('jet');
    // David, Nov 25 12:14 PM: main rides per level are the EGT, the fighter jet and the spaceplane
    expect(activeRide(newRoadSave(), 400_000_000, 'sports')).toBe('egt');
    expect(activeRide(newRoadSave(), 200_000_000_000, 'jet')).toBe('fighter');
    expect(activeRide(newRoadSave(), 1_500_000_000_000, 'rocket')).toBe('spaceplane');
    expect(activeRide({ ...newRoadSave(), ride: 'sports' }, 400_000_000, 'sports')).toBe('egt'); // not reached yet
    expect(normalizeRoad({ ride: 'airliner' }).ride).toBeUndefined(); // removed ride: falls back to the level ride
    expect(normalizeRoad({ ride: 'nope' }).ride).toBeUndefined();
    expect(normalizeRoad({ ride: 'egt', garage: { egt: { engine: 2 } } })).toMatchObject({ ride: 'egt', garage: { egt: { engine: 2 } } });
  });
  test('upgrade price is the same on every ride at the same wealth (1-5% of current wealth)', () => {
    expect(upgradeCost('sports', 'engine', 0, 1_000_000)).toBe(upgradeCost('egt', 'engine', 0, 1_000_000));
    expect(upgradeCost('sports', 'engine', 0, 1_000_000)).toBe(upgradeCost('limo', 'engine', 0, 1_000_000));
    expect(upgradeCost('propplane', 'engine', 0, 15_000_000)).toBe(upgradeCost('heli', 'engine', 0, 15_000_000));
    expect(upgradeCost('propplane', 'engine', 4, 15_000_000)).toBe(upgradeCost('fighter', 'engine', 4, 15_000_000));
  });
});

describe('road rules: 10 questions, 3 lives, 15 s clock, completion bonus (David, Nov 25 11:2x AM)', () => {
  const R = require('../../src/road/road');
  const { ROAD_COMMON_ITEMS, ROAD_LUXURY_ITEMS } = require('../../src/road/items');
  const { questionMsFor, QUESTION_MS } = require('../../src/game/scoring');
  const T0 = Date.UTC(2026, 10, 25, 17, 0, 0);
  const start = () => { let s = G.startRun(G.newSave(T0), 'practice', T0, () => 0.42, { road: true }); s = G.startQuestion(s, T0); return s; };
  test('way off = MISS tier (>50% off) or no answer; lives count down from 3', () => {
    expect(R.isWayOff({ pick: 10, pctOff: 50 })).toBe(false);
    expect(R.isWayOff({ pick: 10, pctOff: 50.1 })).toBe(true);
    expect(R.isWayOff({ pick: null, timedOut: true })).toBe(true);
    expect(R.roadLivesLeft({ guesses: [{ pick: 1, pctOff: 80 }, { pick: 1, pctOff: 3 }] })).toBe(2);
  });
  test('road runs: 10 items, mostly everyday + 1-2 luxury, 15 s clock', () => {
    const s = start();
    expect(s.run!.itemIds).toHaveLength(10);
    expect(s.run!.road).toBe(true);
    const lux = s.run!.itemIds.filter((id: string) => ROAD_LUXURY_ITEMS.some((i: any) => i.id === id)).length;
    expect(lux).toBeGreaterThanOrEqual(1); expect(lux).toBeLessThanOrEqual(2);
    expect(s.run!.itemIds.every((id: string) => [...ROAD_COMMON_ITEMS, ...ROAD_LUXURY_ITEMS].some((i: any) => i.id === id))).toBe(true);
    expect(questionMsFor(s.run)).toBe(15_000);
    expect(questionMsFor({})).toBe(QUESTION_MS);
    expect(G.timeLeftMs(s, T0 + 10_000)).toBe(5_000);
    expect(() => G.timeoutQuestion(s, T0 + 10_000)).toThrow();
    expect(G.timeoutQuestion(s, T0 + 15_000).run!.guesses[0].timedOut).toBe(true);
  });
  test('3 way-off answers end the run early; wealth is kept; unreached questions book as unanswered', () => {
    const { runEvent } = require('../../src/leaderboard/wealthQueue');
    let s = start(); let t = T0;
    const f0 = s.fortune;
    for (let i = 0; i < 3; i++) {
      const price = G.currentItem(s)!.price;
      s = G.submitGuess(s, price * (i === 0 ? 1 : 5), t + 1000); // 1st right, then way off
      if (i < 2) { s = G.nextQuestion(s, t + 2000); t += 3000; s = G.startQuestion(s, t); }
    }
    expect(R.roadLivesLeft(s.run)).toBe(1);
    s = G.nextQuestion(s, t + 2000); s = G.startQuestion(s, t + 3000);
    s = G.timeoutQuestion(s, t + 3000 + 15_000);
    expect(R.roadLivesLeft(s.run)).toBe(0);
    const f1 = s.fortune;
    s = G.nextQuestion(s, t + 30_000);
    expect(s.run!.finished).toBe(true);
    expect(s.run!.endedEarly).toBe(true);
    expect(s.fortune).toBeGreaterThanOrEqual(f1); expect(f1).toBeGreaterThan(f0);
    const e = runEvent({ ...s.run, rid: 'r1' }, 0);
    expect(e.items).toHaveLength(10); expect(e.picks).toHaveLength(10);
    expect(e.picks.slice(4).every((p: any) => p === null)).toBe(true);
  });
  test('completion bonus: only for 10/10, double with no life lost, scales with wealth', () => {
    expect(R.roadCompletionBonus(1e6, 5000, 0, 10)).toBeNull();
    expect(R.roadCompletionBonus(1e6, 5000, 2, 7)).toBeNull();
    const c = R.roadCompletionBonus(1e6, 5000, 2, 10), f = R.roadCompletionBonus(1e6, 5000, 3, 10);
    expect(c.kind).toBe('complete'); expect(f.kind).toBe('flawless');
    expect(f.cash).toBeGreaterThan(c.cash * 1.8);
    expect(R.roadCompletionBonus(1e9, 0, 2, 10).cash).toBeGreaterThan(R.roadCompletionBonus(1e3, 0, 2, 10).cash);
  });
});

test('intro copy matches how you travel (David, Nov 25 12:03 PM)', () => {
  const { travelStyle, TRAVEL_COPY } = require('../../src/road/road');
  expect(TRAVEL_COPY[travelStyle('walk')].begins).toBe('RUN BEGINS!');
  for (const m of ['heli', 'propplane', 'fighter', 'jet', 'spaceplane', 'rocket']) expect(TRAVEL_COPY[travelStyle(m)].begins).toBe('FLIGHT BEGINS!');
  for (const m of ['moped', 'suv', 'sports', 'limo', 'muscle', 'egt', 'gwagon', 'sportbike']) expect(TRAVEL_COPY[travelStyle(m)].begins).toBe('DRIVE BEGINS!');
});

describe('whole numbers only on the Road (David, Nov 25 1:11 PM)', () => {
  const S = require('../../src/game/scoring');
  const { ITEM_BY_ID } = require('../../src/game/items');
  test('real price rounds to whole dollars; % off is a whole number; the tier matches what is shown', () => {
    expect(S.wholePrice(3.97)).toBe(4); expect(S.wholePrice(0.4)).toBe(1); expect(S.wholePrice(1299.5)).toBe(1300);
    expect(S.pointsForWholeGuess(4, 3.97).pctOff).toBe(0); // $4 vs $3.97 is exact once the price is whole
    const a = S.pointsForWholeGuess(1014, 1000); expect(a.pctOff).toBe(1); expect(a.points).toBe(100); expect(rarityFor(a.pctOff).id).toBe('legendary');
    const b = S.pointsForWholeGuess(1016, 1000); expect(b.pctOff).toBe(2); expect(b.points).toBe(80); expect(rarityFor(b.pctOff).id).toBe('legendary'); // widened rarity (6:38 PM): 2% is still LEGENDARY; pay bands unchanged
    expect(rarityFor(S.pointsForWholeGuess(1030, 1000).pctOff).id).toBe('epic');
    expect(S.pointsForWholeGuess(12.6, 10).pctOff).toBe(30); // a stray fraction is rounded to a whole-dollar guess ($13)
    expect(S.pointsForWholeGuess(null, 10).pctOff).toBeNull();
  });
  test('a road run books whole-dollar picks and whole % off', () => {
    const T0 = Date.UTC(2026, 10, 25, 18, 0, 0);
    let s = G.startRun(G.newSave(T0), 'practice', T0, () => 0.42, { road: true }); s = G.startQuestion(s, T0);
    const price = ITEM_BY_ID[s.run!.itemIds[0]].price;
    s = G.submitGuess(s, price * 1.0337 + 0.4, T0 + 1000);
    const rec = s.run!.guesses[0];
    expect(Number.isInteger(rec.pick)).toBe(true);
    expect(Number.isInteger(rec.pctOff)).toBe(true);
    expect(rec.pctOff).toBe(Math.round((Math.abs(rec.pick! - S.wholePrice(price)) / S.wholePrice(price)) * 100));
  });
  test('the main Guess game keeps its exact prices', () => {
    expect(S.pointsForGuess(4, 3.97).pctOff).toBeCloseTo(0.756, 2);
  });
});

describe('3 upgrades per ride + real mph (David, Nov 25 1:11-1:14 PM)', () => {
  const R = require('../../src/road/road');
  test('power, cash boost and time boost (David, Nov 25 6:31 PM); old paint / gold levels are ignored safely', () => {
    expect(R.STAT_IDS).toEqual(['engine', 'turbo', 'time']);
    const r = R.normalizeRoad({ cash: 5, garage: { sports: { engine: 2, style: 4, rims: 1, paint: 3, time: 2 }, egt: { style: 9 } } });
    expect(r.garage.sports).toEqual({ engine: 2, time: 2 });
    expect(r.garage.egt).toEqual({});
    expect(R.lookFor(r, 'sports')).toEqual({ paint: R.PAINTS[0], gold: false, goldLevel: 0 }); // no gold upgrade any more
    for (const m of R.RIDES) for (const sid of R.STAT_IDS) expect(R.upgradeCost(m.id, sid, 0, 1_000_000)).toBe(10_000);
  });
  test('upgrade names fit each vehicle', () => {
    const N = (m: string) => R.STAT_IDS.map((s: string) => R.STAT_NAMES[m][s].name);
    expect(N('egt')).toEqual(['MOTOR', 'CASH BOOST', 'TIME BOOST']);
    expect(N('fighter')).toEqual(['TURBOFAN', 'CASH BOOST', 'TIME BOOST']);
    expect(N('gwagon')[0]).toMatch(/V8/);
    for (const m of R.RIDES) expect(Object.keys(R.STAT_NAMES[m.id]).sort()).toEqual(['engine', 'time', 'turbo']);
  });
  test('the speedometer shows realistic mph for every ride, upgrades nudge within range', () => {
    const s = R.newRoadSave();
    expect(R.topMph(s, 'walk')).toBe(5); expect(R.topMph(s, 'heli')).toBe(285); expect(R.topMph(s, 'jet')).toBe(950);
    expect(R.topMph(s, 'fighter')).toBe(600); expect(R.topMph(s, 'rocket')).toBe(17000);
    const maxed = { ...s, garage: { walk: { engine: 5 }, fighter: { engine: 5 }, spaceplane: { engine: 5 } } };
    expect(R.topMph(maxed, 'walk')).toBe(8); expect(R.topMph(maxed, 'fighter')).toBe(900); expect(R.topMph(maxed, 'spaceplane')).toBe(3500);
    expect(R.topMph({ ...s, garage: { egt: { engine: 1 } } }, 'egt')).toBe(180);
  });
});

describe('price reel reveal on the Road (Guess Game reels, whole dollars)', () => {
  const { priceSymbols } = require('../../src/ui/neon/slotReveal');
  const { wholePrice: wp } = require('../../src/game/scoring');
  test('the reels only ever spin whole dollars', () => {
    for (const p of [0.49, 4.99, 59.6, 99.5, 1234.56, 2_500_000.4]) expect(priceSymbols(wp(p)).join('')).not.toContain('.');
    expect(priceSymbols(wp(59.6)).join('')).toBe('$60');
  });
  test('RoadScreen reveals with PriceReels and pops the tier / % off after they land', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../../src/screens/RoadScreen.tsx'), 'utf8');
    expect(src).toMatch(/<PriceReels [^>]*price=\{real\}[^>]*onDone=\{land\}/);
    expect(src).toMatch(/const real = wholePrice\(price\)/);
    expect(src).toMatch(/\{landed \? \(\s*<Slam/);
    expect(src).toMatch(/pctOffLabel\(last\.rec\.pctOff\)/);
  });
});

describe('Road results share text (same style as the other games, no names / tracking)', () => {
  const { roadShareText } = require('../../src/game/share');
  test('summary line, one square per question, best tier, plain link', () => {
    const t = roadShareText({ answered: 8, total: 10, lives: 0, maxLives: 3, earned: '$64,000', tiers: ['legendary', 'epic', 'rare', 'miss', 'uncommon', 'common', 'miss', 'miss'], best: 'LEGENDARY', link: 'https://pricelife.app' });
    expect(t).toBe('PriceLife · Road to Riches\n🛣️ 8/10 · 🖤🖤🖤 · +$64,000\n🟨🟪🟦🟥🟩⬜🟥🟥⬛⬛\nBest: LEGENDARY\nhttps://pricelife.app');
    expect(t).not.toMatch(/\?|utm|David/);
  });
});

test('reveal card subtitle is short; the tier explainer lives behind the (i)', () => {
  expect(revealSubtitle(3, false, null)).toBe('Within 7%');
  expect(revealSubtitle(0.5, false, null)).toBe('Within 2%');
  expect(revealSubtitle(80, false, null)).toBe('More than 50% off');
  expect(revealSubtitle(null, true, null)).toBe('The clock ran out');
  expect(revealSubtitle(3, false, { n: 120, closerThanPct: 91.6 })).toBe('Closer than 92% of players');
  expect(revealSubtitle(3, false, { n: 10, closerThanPct: 91.6 })).toBe('Within 7%');
  expect(RARITY_INFO).toMatch(/50\+ people/);
  expect([pctOffLabel(3.4), pctOffLabel(0.4), pctOffLabel(0), pctOffLabel(null)]).toEqual(['3% off', '<1% off', 'Exact!', '—']);
});

test('distances display in miles (2 decimals < 10 mi, 1 < 100, whole above); pace math stays in km', () => {
  expect(formatDistance(3.25)).toBe('2.02 mi');
  expect(formatDistance(24.71)).toBe('15.4 mi');
  expect(formatDistance(361.7)).toBe('225 mi');
  expect(formatDistance(ROAD_KM)).toBe('621 mi');
  expect(formatDistance(0)).toBe('0.00 mi');
  expect(formatDistance(0.005)).toBe('16 ft');
  expect(formatDistance(3.25)).not.toMatch(/km/);
});
