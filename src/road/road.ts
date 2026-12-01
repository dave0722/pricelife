/**
 * ROAD TO RICHES (David, Nov 25 2026 7:46 AM): the main mode. Your wealth IS your spot on the road: the destinations are
 * the 10 wealth levels (tiers.ts), so the road moves at exactly the same pace as wealth. Each answer is a normal
 * Guess-Game answer (same points, same $ pay, same server ledger); the metres it drives are the change in roadPosition()
 * that its real fortune gain caused. Nothing here makes up wealth or ever takes it away.
 *
 * Rarity: until an item has REAL_RARITY_MIN real typed answers on the server (road.item_rarity, migration
 * 20261125080000_road_guesses.sql), the rarity card is an ACCURACY tier (how close your guess was), labelled as such.
 * No simulated players, no invented percentages.
 *
 * Garage: upgrades are bought with Road Cash (= the fortune you earned on the road; your fortune itself is never spent),
 * priced per vehicle so a new ride never costs more than a few runs of what that ride's level pays.
 */
import { ROAD_ECONOMY_READY } from './gates';
import { t as tx } from '../i18n';
import { TIERS, TravelMode, TRAVEL_MODES, roadPosition, tierFor, tierProgress, rateFor } from '../game/tiers';

/** Total road length shown to the player (Broke = 0 km, Trillionaire = ROAD_KM). */
export const ROAD_KM = 1000;
/** Real answers an item needs before the reveal switches from accuracy tiers to a real "closer than X% of players". */
export const REAL_RARITY_MIN = 50;

export interface Zone { id: string; name: string; plate: string; tier: number }
/** One scenery zone per wealth level; the plate files live in public/road/plates/. */
export const ZONES: Zone[] = [
  { id: 'backroads', name: tx('Back Roads'), plate: 'backroads', tier: 0 },
  { id: 'town', name: tx('Small Town'), plate: 'road-town', tier: 1 },
  { id: 'suburbs', name: tx('Palm Suburbs'), plate: 'suburbs', tier: 2 },
  { id: 'coast', name: tx('Coastal Highway'), plate: 'coast', tier: 3 },
  { id: 'uptown', name: tx('Uptown'), plate: 'uptown', tier: 4 },
  { id: 'downtown', name: tx('Downtown Lights'), plate: 'road-city', tier: 5 },
  { id: 'blvd', name: tx('Billionaire Blvd'), plate: 'checkpoint', tier: 6 },
  { id: 'mansions', name: tx('Mansion District'), plate: 'mansion-menu', tier: 7 },
  { id: 'island', name: tx('Private Island'), plate: 'island', tier: 8 },
  { id: 'riches', name: tx('The Riches'), plate: 'riches', tier: 9 },
];
export function zoneFor(fortune: number): Zone { return ZONES[tierFor(fortune).index]; }

/** km along the road for a fortune (same curve as the home map's roadPosition). */
export function roadKm(fortune: number): number { return roadPosition(fortune) * ROAD_KM; }
/** km -> miles, for display only (the road's pace math stays in km). */
export const MI_PER_KM = 0.621371;
/**
 * Distance label in miles (David, Nov 25 3:47 PM "make distance in miles"): 2 decimals under 10 mi, 1 under 100,
 * whole (with commas) above; a sliver under 0.01 mi shows in feet so it never reads "0.00 mi". Display only.
 */
export function formatDistance(km: number): string {
  const mi = Math.abs(km) * MI_PER_KM;
  if (mi > 0 && mi < 0.01) return `${Math.max(1, Math.round(mi * 5280)).toLocaleString('en-US')} ft`;
  if (mi < 10) return `${mi.toFixed(2)} mi`;
  if (mi < 100) return `${mi.toFixed(1)} mi`;
  return `${Math.round(mi).toLocaleString('en-US')} mi`;
}
/** a mile-marker's number (3D distance markers, David 6:43 PM): miles along the road, 2 decimals under 10, 1 under 100 */
export function markerMi(km: number): string { const mi = Math.max(0, km) * MI_PER_KM; return mi < 10 ? mi.toFixed(2) : mi < 100 ? mi.toFixed(1) : Math.round(mi).toLocaleString('en-US'); }
export interface RoadSpot { km: number; zone: Zone; next: { name: string; zone: Zone; threshold: number; km: number } | null; progress: number }
export function roadSpot(fortune: number): RoadSpot {
  const t = tierFor(fortune);
  const n = TIERS[t.index + 1];
  return {
    km: roadKm(fortune),
    zone: ZONES[t.index],
    next: n ? { name: n.name, zone: ZONES[n.index], threshold: n.threshold, km: roadKm(n.threshold) } : null,
    progress: tierProgress(fortune),
  };
}

// ---------------- rarity ----------------
export type RarityId = 'legendary' | 'epic' | 'rare' | 'uncommon' | 'common' | 'miss';
export interface RarityTier { id: RarityId; label: string; maxPct: number; color: string; blurb: string }
/** Accuracy tiers (percent off the real price). Shown as "Within X% of the real price", never as a player percentage. */
/**
 * Widened Nov 25 6:38 PM (David: "make it easier to get close"): was 1 / 5 / 10 / 25 / 50. MISS stays "more than 50%
 * off" because that is where the shared server scoring turns negative (-25 pts) and a life is lost.
 */
export const RARITY: RarityTier[] = [
  { id: 'legendary', label: tx('LEGENDARY'), maxPct: 2, color: '#FFD23F', blurb: tx('Within {n}% of the real price', { n: 2 }) },
  { id: 'epic', label: tx('EPIC'), maxPct: 7, color: '#FF3FD0', blurb: tx('Within {n}% of the real price', { n: 7 }) },
  { id: 'rare', label: tx('RARE'), maxPct: 15, color: '#22E6FF', blurb: tx('Within {n}% of the real price', { n: 15 }) },
  { id: 'uncommon', label: tx('UNCOMMON'), maxPct: 30, color: '#4CD07D', blurb: tx('Within {n}% of the real price', { n: 30 }) },
  { id: 'common', label: tx('CLOSE'), /* David 8:58 PM: 'Common' reads as 'Close' everywhere */ maxPct: 50, color: '#C9B8F2', blurb: tx('Within {n}% of the real price', { n: 50 }) },
  { id: 'miss', label: tx('MISS'), maxPct: Infinity, color: '#8A84A8', blurb: tx('More than 50% off') },
];
/** a "nice" whole-dollar number near v (1, 2, 2.5, 5 x 10^n) */
function nice(v: number, up: boolean): number {
  if (!(v > 0)) return 1; const e = Math.pow(10, Math.floor(Math.log10(v))); const steps = [1, 2, 2.5, 5, 10];
  const m = v / e; const pickS = up ? steps.find((x) => x >= m - 1e-9) ?? 10 : [...steps].reverse().find((x) => x <= m + 1e-9) ?? 1;
  return Math.max(1, Math.round(pickS * e));
}
/**
 * Input help (David 6:38 PM): a price-range hint that always contains the real price, roughly 0.55x..1.9x around it with
 * an item-seeded skew (so the price is not simply the middle), rounded to nice whole dollars.
 */
export function priceHint(price: number, seed: string): [number, number] {
  let h = 0; for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  const a = (h % 1000) / 1000; const lo = nice(price * (0.45 + 0.25 * a), false); const hi = nice(price * (1.5 + 0.6 * (1 - a)), true);
  return [Math.min(lo, Math.floor(price)), Math.max(hi, Math.ceil(price))];
}
/** quick +/- nudge buttons: about 5% of the guess, a nice whole-dollar step, never below $1 */
export function nudgeGuess(v: number, dir: 1 | -1): number { const step = nice(Math.max(1, Math.abs(v) * 0.05), false); return Math.max(1, Math.round(v + dir * step)); }
export function rarityFor(pctOff: number | null | undefined): RarityTier {
  if (pctOff == null || !isFinite(pctOff)) return RARITY[RARITY.length - 1];
  const p = Math.abs(pctOff);
  return RARITY.find((r) => p <= r.maxPct) ?? RARITY[RARITY.length - 1];
}
// ---------------- lives, timer, completion bonus (David, Nov 25 2026 11:2x AM) ----------------
/** "Stay with 10 questions, if you're way off you lose 1 out of 3 lives. Add a 10/10 completion bonus. 25 sec for each one." */
export const ROAD_QUESTIONS = 10;
export const ROAD_LIVES = 3;
/**
 * Way off = the worst accuracy tier (MISS: more than 50% off the real price), or no answer before the 15 s clock ran
 * out. That is also exactly where the scoring turns negative (-25 pts), so a lost life always lines up with a miss.
 */
export function isWayOff(g: { pctOff?: number | null; timedOut?: boolean; pick?: number | null }): boolean {
  if (g.timedOut || g.pick == null) return true;
  return rarityFor(g.pctOff).id === 'miss';
}
export function roadLivesLeft(run: { guesses: { pctOff?: number | null; timedOut?: boolean; pick?: number | null }[] } | null | undefined): number {
  if (!run) return ROAD_LIVES;
  return Math.max(0, ROAD_LIVES - run.guesses.filter(isWayOff).length);
}
/**
 * ROAD PAY (David, Nov 25 6:38 PM: "earnings pace must match the other PriceLife games"). A road run is a practice run
 * (practice pay 0.5x for the first 3 runs a day, then 0.15x, drawn from the shared daily pot), but it takes ~3.0 min
 * against ~1.7 min for a Daily Run, and the Daily pays 2x. So per minute a road run earned ~1/7 of the Daily. With
 * ROAD_PAY_MULT = 7 a road minute pays about what a Daily minute pays (scripts/road-pace.ts). The daily pot is still
 * charged at the practice rate (points x 0.5), so it lasts the same number of runs, and the day / ride caps still apply.
 * Server-booked: it only switches on with the road economy migration (gates.ts ROAD_ECONOMY_READY).
 */
export const ROAD_PAY_MULT = 1; // was 18 only to fill the old daily cap; Road now pays like a practice run (Nov 27 2026, no daily cap)
/*
 * Raised 7 -> 18 (David, Nov 25 8:58 PM: "much more earned, to keep pace with players who play every day").
 * scripts/road-pace.ts at x1: a Price Ride run earns $4.6K at $0 / $1.83M at $5M; a daily player's day (1 Daily Run +
 * 3 Higher or Lower runs) earns $231K at $0 / $88.5M at $5M. A 3-run Price Ride session needs x16.8 (at $0) / x16.2
 * (at $5M) to match it; 18 beats it by ~7-11%. The day / ride caps (leaderboard.gain) still bound it server-side.
 */
export function roadPayMult(): number { return ROAD_ECONOMY_READY ? ROAD_PAY_MULT : 1; }
/** What one typical road answer (~40 pts at the 0.5x practice rate x ROAD_PAY_MULT) pays at this fortune: the unit for upgrade prices. */
export function typicalAnswerAt(fortune: number): number { return 40 * 1000 * rateFor(Math.max(0, fortune)) * 0.5 * roadPayMult(); }
/**
 * 10/10 completion bonus, paid in Road Cash (the garage currency), never as made-up wealth: the server ledger books the
 * fortune itself, so a client-only fortune bonus would be taken back on the next sync. Paced to the wealth economy:
 * finishing all 10 = +25% of what the run earned (at least 2 typical answers at your wealth); finishing with all 3
 * lives (no answer way off) = double that. A run that ended at 0 lives gets no bonus but keeps everything it earned.
 */
export function roadCompletionBonus(fortune: number, runEarned: number, livesLeft: number, answered: number): { kind: 'complete' | 'flawless'; cash: number } | null {
  if (answered < ROAD_QUESTIONS || livesLeft <= 0) return null;
  const base = Math.max(2 * typicalAnswerAt(fortune), 0.25 * Math.max(0, runEarned));
  const flawless = livesLeft >= ROAD_LIVES;
  return { kind: flawless ? 'flawless' : 'complete', cash: niceRound(Math.max(100, base * (flawless ? 2 : 1))) };
}
/** Real-data rarity for an item from the server (only when it has >= REAL_RARITY_MIN answers): share of players who were further off. */
export interface RealRarity { n: number; closerThanPct: number }
export function rarityLine(pctOff: number | null | undefined, real: RealRarity | null): { head: string; sub: string; real: boolean } {
  const t = rarityFor(pctOff);
  if (real && real.n >= REAL_RARITY_MIN) {
    return { head: tx('Closer than {n}% of players', { n: Math.round(real.closerThanPct) }), sub: tx('From {n} real PriceLife answers to this item', { n: real.n.toLocaleString('en-US') }), real: true };
  }
  return { head: pctOff == null ? tx('No answer in time') : `${t.blurb}`, sub: tx('Accuracy tier. Real player rarity unlocks once 50+ people have answered this item.'), real: false };
}

/** The accuracy-tier explainer, shown behind the reveal card's (i) tap (kept off the card itself: David, Nov 25 3:28 PM). */
export const RARITY_INFO = tx('Accuracy tier: how close your guess was to the real average price. Real player rarity unlocks once 50+ people have answered an item.');
/** Short subtitle under the reveal's tier badge: "Within 5%", "More than 50% off", "The clock ran out", or real-player rarity. */
export function revealSubtitle(pctOff: number | null | undefined, timedOut: boolean, real: RealRarity | null): string {
  if (timedOut || pctOff == null) return tx('The clock ran out');
  if (real && real.n >= REAL_RARITY_MIN) return tx('Closer than {n}% of players', { n: Math.round(real.closerThanPct) });
  const t = rarityFor(pctOff);
  return t.id === 'miss' ? tx('More than 50% off') : tx('Within {n}%', { n: t.maxPct });
}

/** "3% off"; under 1% but not exact reads "<1% off" (not a misleading "0% off"); exact is "Exact!"; a timeout is "—". */
export function pctOffLabel(p: number | null | undefined): string { if (p == null) return '—'; const r = Math.round(p); return p === 0 ? tx('Exact!') : r === 0 ? tx('<1% off') : tx('{n}% off', { n: r }); }

// ---------------- distance from a real fortune change ----------------
/** km driven by one answer = road position after the fortune gain - before. Same pace as wealth by construction. */
export function kmGained(before: number, after: number): number { return Math.max(0, roadKm(after) - roadKm(before)); }

// ---------------- garage ----------------
// ---------------- rides: a main ride + one extra ride per wealth level ----------------
/**
 * David, Nov 25 2026 9:47 AM: one more ride for every wealth level (Broke ... Trillionaire); 12:14 PM: lineup changes
 * (Electric GT is Downtown's main ride and the sports car its extra; a boxy luxury 4x4 replaces the classic coupe; a
 * personal propeller plane replaces the twin heli; a fighter jet is the Private Island main ride with the private jet as
 * its extra and the airliner gone; the spaceplane comes before the rocket). The main ride unlocks at the level's
 * threshold, the extra halfway (log scale) through the level. Road to Riches only: the home map / server ride thresholds
 * (tiers.ts TRAVEL_MODES, leaderboard.cap_gain) are untouched, so wealth pace and the server ledger don't change.
 */
export type BonusRide = 'kick' | 'longboard' | 'roadbike' | 'sportbike' | 'muscle' | 'egt' | 'gwagon' | 'propplane' | 'fighter' | 'spaceplane';
export type RideId = TravelMode | BonusRide;
/** `order`: 0-based place in the one ride ladder (walk ... rocket); every ride is simply the next ride (no 'bonus' rides: David, Nov 25 6:26 PM). */
export interface RideInfo { id: RideId; tier: number; threshold: number; label: string; kind: TravelMode; order: number }
/** Each level: [main ride, extra ride]; `kind` drives the upgrade names and how it travels (run / ride / drive / fly). */
const LEVEL_RIDES: { main: { id: RideId; label: string; kind: TravelMode }; extra: { id: RideId; label: string; kind: TravelMode; threshold: number } }[] = [
  { main: { id: 'walk', label: tx('Lamborfeeties'), kind: 'walk' }, extra: { id: 'kick', label: tx('E-kick scooter'), kind: 'skate', threshold: 2_000 } },
  { main: { id: 'skate', label: tx('Skateboard'), kind: 'skate' }, extra: { id: 'longboard', label: tx('Longboard'), kind: 'skate', threshold: 50_000 } },
  { main: { id: 'bike', label: tx('Bicycle'), kind: 'bike' }, extra: { id: 'roadbike', label: tx('Road bike'), kind: 'bike', threshold: 2_000_000 } },
  { main: { id: 'moped', label: tx('Moped scooter'), kind: 'moped' }, extra: { id: 'sportbike', label: tx('Sport bike'), kind: 'moped', threshold: 15_000_000 } },
  { main: { id: 'suv', label: tx('SUV'), kind: 'suv' }, extra: { id: 'muscle', label: tx('Muscle car'), kind: 'suv', threshold: 100_000_000 } },
  { main: { id: 'egt', label: tx('Electric GT'), kind: 'sports' }, extra: { id: 'sports', label: tx('Sports car'), kind: 'sports', threshold: 1_000_000_000 } },
  { main: { id: 'limo', label: tx('Stretch limo'), kind: 'limo' }, extra: { id: 'gwagon', label: tx('Luxury 4x4'), kind: 'suv', threshold: 7_500_000_000 } },
  { main: { id: 'heli', label: tx('Chinook'), kind: 'heli' }, extra: { id: 'propplane', label: tx('Personal plane'), kind: 'jet', threshold: 50_000_000_000 } },
  { main: { id: 'fighter', label: tx('Fighter jet'), kind: 'jet' }, extra: { id: 'jet', label: tx('Private jet'), kind: 'jet', threshold: 400_000_000_000 } },
  { main: { id: 'spaceplane', label: tx('Spaceplane'), kind: 'rocket' }, extra: { id: 'rocket', label: tx('Rocket ship'), kind: 'rocket', threshold: 3_000_000_000_000 } },
];
/** All 20 rides in unlock order: one ladder, each ride the next one up (walk, kick, skate, ... spaceplane, rocket). */
export const RIDES: RideInfo[] = LEVEL_RIDES.flatMap((l, tier) => [
  { ...l.main, tier, threshold: TRAVEL_MODES[tier].threshold },
  { ...l.extra, tier },
]).sort((a, b) => a.threshold - b.threshold).map((r, order) => ({ ...r, order }));
export const RIDE: Record<RideId, RideInfo> = Object.fromEntries(RIDES.map((r) => [r.id, r])) as Record<RideId, RideInfo>;
/** The main ride of the level whose home-map ride is `mode`. */
export function levelRide(mode: TravelMode): RideId { const i = TRAVEL_MODES.findIndex((m) => m.mode === mode); return LEVEL_RIDES[Math.max(0, i)].main.id; }
export function isRide(v: any): v is RideId { return typeof v === 'string' && v in RIDE; }
export function ridesUnlocked(fortune: number, floorMode?: TravelMode, maxRide?: RideId): RideInfo[] {
  const floor = floorMode ? (TRAVEL_MODES.find((m) => m.mode === floorMode)?.threshold ?? 0) : 0;
  const best = maxRide && isRide(maxRide) ? RIDE[maxRide].order : -1; // once unlocked, unlocked for good (David 8:58 PM)
  return RIDES.filter((r) => fortune >= r.threshold || r.threshold <= floor || r.order <= best);
}
/** The newest ride you have reached (rides apply automatically as you reach them: David, Nov 25 6:26 PM). */
export function latestRide(fortune: number, levelMode?: TravelMode, maxRide?: RideId): RideId { const u = ridesUnlocked(fortune, levelMode, maxRide); return u.length ? u[u.length - 1].id : 'walk'; }
/** The ride you drive: one you picked in the garage if it's unlocked, else the newest ride you've reached. */
export function activeRide(r: RoadSave, fortune: number, levelMode: TravelMode): RideId {
  const pick = r.ride;
  if (pick && ridesUnlocked(fortune, levelMode, reachedRide(r)).some((x) => x.id === pick)) return pick;
  return latestRide(fortune, levelMode, reachedRide(r));
}
/** Rides that unlocked between two fortunes (for the checkpoint card). */
export function ridesUnlockedBetween(before: number, after: number): RideInfo[] { return RIDES.filter((r) => r.threshold > before && r.threshold <= after); }

/**
 * THREE UPGRADES PER RIDE (David, Nov 25 2026 6:31 / 6:32 PM): 1) POWER: top speed (named for the ride's real power
 * source), 2) CASH BOOST: +BOOST_PCT_PER_LEVEL % on everything the run earns, credited as Road Cash when the run ends
 * (the same path as the completion bonus, since the server ledger books the fortune itself), 3) TIME BOOST:
 * +1 s on every question's 15 s clock per level (25 s until Nov 25 10:24 PM). Gold glow is no longer an upgrade. ALL levels reset to 0 when you
 * move up to a new ride (autoRide). The slots are a small table (UPGRADE_SLOTS) so swapping one is a one-line change.
 */
export type StatId = 'engine' | 'turbo' | 'time';
export const STAT_IDS: StatId[] = ['engine', 'turbo', 'time'];
export const MAX_LEVEL = 5;
/** Slot 2: % added to the run's earnings per level (5 levels: +5% ... +25%). */
export const BOOST_PCT_PER_LEVEL = 5;
/** Slot 3: seconds added to each question's clock per level (5 levels: +1 s ... +5 s). */
export const TIME_S_PER_LEVEL = 1;
export function boostPct(level: number): number { return BOOST_PCT_PER_LEVEL * Math.max(0, Math.min(MAX_LEVEL, Math.floor(level || 0))); }
export function timeBonusMs(level: number): number { return 1000 * TIME_S_PER_LEVEL * Math.max(0, Math.min(MAX_LEVEL, Math.floor(level || 0))); }
/** The extra Road Cash a run's cash boost pays at the end: pct of what the run earned (whole dollars, never negative). */
export function boostCash(runEarned: number, pct: number): number { return Math.max(0, Math.round((Math.max(0, runEarned) * Math.max(0, pct)) / 100)); }
type StatName = { name: string; perk: string };
const U = (engine: string, ep = tx('Higher top speed')): Record<StatId, StatName> =>
  ({ engine: { name: engine, perk: ep }, turbo: { name: tx('CASH BOOST'), perk: tx('+{n}% run earnings / level', { n: BOOST_PCT_PER_LEVEL }) }, time: { name: tx('TIME BOOST'), perk: tx('+{n} s per question / level', { n: TIME_S_PER_LEVEL }) } });
/** What each upgrade is called on each ride (Power is named per vehicle; David, Nov 25 1:12 PM). */
export const STAT_NAMES: Record<RideId, Record<StatId, StatName>> = {
  walk: U(tx('SNEAKERS'), tx('Faster stride')),
  kick: U(tx('MOTOR')),
  skate: U(tx('BEARINGS'), tx('Faster roll')),
  longboard: U(tx('BEARINGS'), tx('Faster roll')),
  bike: U(tx('GEARS'), tx('Faster pedalling')),
  roadbike: U(tx('CARBON GEARS'), tx('Faster pedalling')),
  moped: U(tx('BIG-BORE ENGINE')),
  sportbike: U(tx('1000cc ENGINE')),
  suv: U(tx('V6 ENGINE')),
  muscle: U(tx('BIG-BLOCK V8')),
  egt: U(tx('MOTOR')),
  sports: U(tx('V12 ENGINE')),
  limo: U(tx('V8 ENGINE')),
  gwagon: U(tx('V8 BITURBO')),
  heli: U(tx('TURBINE'), tx('Faster flight')),
  propplane: U(tx('PROPELLER'), tx('Faster cruise')),
  jet: U(tx('JET ENGINES'), tx('Faster flight')),
  fighter: U(tx('TURBOFAN'), tx('Faster flight')),
  spaceplane: U(tx('SCRAMJETS'), tx('Faster climb')),
  rocket: U(tx('MAIN ENGINES'), tx('Faster climb')),
};
/**
 * Realistic speedometer range per ride (mph): [stock, fully upgraded] (David, Nov 25 1:11 PM: MPH for ALL rides,
 * accurate). Each Power level adds a fifth of the gap, so upgrades nudge within what the real vehicle can do.
 */
export const MPH_RANGE: Record<RideId, [number, number]> = {
  // David, Nov 25 6:26 PM: every ride is faster than the one before it, across the whole ladder: each ride's stock
  // speed beats the previous ride fully upgraded (tests/unit/rideorder.test.ts), so the next ride always feels faster
  walk: [5, 8], kick: [10, 14], skate: [15, 18], longboard: [19, 23], bike: [24, 28], roadbike: [30, 36],
  moped: [40, 55], sportbike: [60, 95], suv: [100, 125], muscle: [130, 170], egt: [175, 200], sports: [205, 230],
  limo: [235, 250], gwagon: [255, 280], heli: [285, 320], propplane: [330, 380], fighter: [600, 900], jet: [950, 1200],
  spaceplane: [2000, 3500], rocket: [17000, 17500],
};
/** Stock top speed per ride (mph). */
export const BASE_MPH: Record<RideId, number> = Object.fromEntries(Object.entries(MPH_RANGE).map(([k, v]) => [k, v[0]])) as any;
export const PAINTS = [0x5b16c9, 0xd81b8a, 0x0fb5d8, 0xe0a100, 0x18a058, 0xe23b3b];

/**
 * Upgrade price as 1–5% of the player's CURRENT wealth (David, Nov 27 2026 t661u: "Make upgrades cost 1-5% of wealth").
 * Buying level 1 (from 0) is 1%; level 5 is 5%. Ride and stat don't change the price — only current wealth and the
 * level being bought do. The server function road.upgrade_cost uses the same integer formula (no client-trusted
 * price). At $0 wealth, level 1 is free so a new player can still buy it; otherwise a $1 floor so a rounded-down
 * percent never becomes a free later upgrade.
 */
export function upgradeCostPct(level: number): number {
  return Math.max(0, Math.min(MAX_LEVEL - 1, Math.floor(Number(level) || 0))) + 1;
}
export function upgradeCost(_mode: RideId, _stat: StatId, level: number, wealth: number): number {
  const lvl = Math.max(0, Math.min(MAX_LEVEL - 1, Math.floor(Number(level) || 0)));
  const w = Math.max(0, Math.floor(Number(wealth) || 0));
  if (w === 0) return lvl === 0 ? 0 : 1;
  const raw = Number((BigInt(w) * BigInt(lvl + 1) + 50n) / 100n);
  return Math.max(1, raw);
}
export function niceRound(v: number): number {
  const p = Math.pow(10, Math.max(0, Math.floor(Math.log10(v)) - 1));
  return Math.round(v / p) * p;
}

export type Garage = Partial<Record<RideId, Partial<Record<StatId, number>>>>;
export interface RoadSave {
  /** Road Cash: the fortune earned on Road to Riches runs (a running tally; spending it never touches fortune) */
  cash: number;
  garage: Garage;
  runs: number;
  bestKm: number;
  /** rarity cards earned, lifetime */
  rarity: Partial<Record<RarityId, number>>;
  /** the ride picked in the garage (any unlocked ride); unset = the newest ride reached */
  ride?: RideId;
  /** the newest ride reached last time we looked: moving past it resets every upgrade (autoRide) */
  lastRide?: RideId;
  /** the furthest ride ever reached: it and every ride before it stay unlocked for good, even if wealth drops (8:58 PM) */
  maxRide?: RideId;
}
/** furthest ride reached (old saves: the last ride seen) */
export function reachedRide(r: RoadSave): RideId | undefined { const a = r.maxRide, b = r.lastRide; if (a && b) return RIDE[a].order >= RIDE[b].order ? a : b; return a ?? b; }
export function newRoadSave(): RoadSave { return { cash: 0, garage: {}, runs: 0, bestKm: 0, rarity: {} }; }
export function normalizeRoad(raw: any): RoadSave {
  const b = newRoadSave();
  if (!raw || typeof raw !== 'object') return b;
  const num = (v: any, max = 1e16) => (typeof v === 'number' && isFinite(v) && v >= 0 ? Math.min(max, v) : 0);
  const garage: Garage = {};
  for (const m of RIDES) {
    const g = raw.garage?.[m.id]; if (!g || typeof g !== 'object') continue;
    const o: any = {};
    for (const s of STAT_IDS) { const l = Math.floor(num(g[s], MAX_LEVEL)); if (l) o[s] = l; }
    // old 'style' (paint) and 'rims' (gold) levels are dropped: only the three current upgrades remain
    garage[m.id] = o;
  }
  const rarity: RoadSave['rarity'] = {};
  for (const r of RARITY) { const n = Math.floor(num(raw.rarity?.[r.id], 1e9)); if (n) rarity[r.id] = n; }
  return { cash: Math.round(num(raw.cash)), garage, runs: Math.floor(num(raw.runs, 1e9)), bestKm: num(raw.bestKm, ROAD_KM), rarity, ...(isRide(raw.ride) ? { ride: raw.ride } : {}), ...(isRide(raw.lastRide) ? { lastRide: raw.lastRide } : {}), ...(isRide(raw.maxRide) ? { maxRide: raw.maxRide } : {}) };
}
export function levelOf(r: RoadSave, mode: RideId, stat: StatId): number { return r.garage[mode]?.[stat] ?? 0; }
/**
 * Buy the next level of an upgrade with WEALTH (David, Nov 25 6:38 PM: "Upgrades are bought with WEALTH, not Road Cash").
 * Returns the new road save and the wealth to spend; the caller takes `cost` off the fortune (and, once the road economy
 * migration is live, queues it for the server, which re-prices and debits it: lb_road_buy).
 */
export function buyUpgrade(r: RoadSave, mode: RideId, stat: StatId, wealth: number): { road: RoadSave; ok: boolean; cost: number; reason?: 'max' | 'cash' } {
  const lvl = levelOf(r, mode, stat);
  if (lvl >= MAX_LEVEL) return { road: r, ok: false, cost: 0, reason: 'max' };
  const cost = upgradeCost(mode, stat, lvl, wealth);
  if (!(wealth >= cost)) return { road: r, ok: false, cost, reason: 'cash' };
  const g = { ...(r.garage[mode] ?? {}), [stat]: lvl + 1 };
  return { road: { ...r, garage: { ...r.garage, [mode]: g } }, ok: true, cost };
}
/** Credit a finished answer on the road: Road Cash += the real fortune it earned, rarity tally. */
export function creditRoadAnswer(r: RoadSave, earned: number, pctOff: number | null | undefined): RoadSave {
  const id = rarityFor(pctOff).id;
  return { ...r, cash: r.cash + Math.max(0, Math.round(earned)), rarity: { ...r.rarity, [id]: (r.rarity[id] ?? 0) + 1 } };
}
export function topMph(r: RoadSave, mode: RideId): number { const [lo, hi] = MPH_RANGE[mode]; return Math.round(lo + ((hi - lo) * Math.min(MAX_LEVEL, levelOf(r, mode, 'engine'))) / MAX_LEVEL); }
/** How the ride looks: stock paint (the scene's gold finish code stays, inert). */
export function lookFor(r: RoadSave, mode: RideId): { paint: number; gold: boolean; goldLevel: number } {
  // gold glow is no longer an upgrade (David, Nov 25 6:31 PM): stock paint, no gold
  void r; void mode; return { paint: PAINTS[0], gold: false, goldLevel: 0 };
}

/**
 * The next ride applies automatically when you reach it (David, Nov 25 6:26 PM) and every upgrade resets to 0 on the
 * new ride (6:31 PM). The first look at an old save just records the ride (nothing is wiped).
 */
export function autoRide(r: RoadSave, fortune: number, levelMode?: TravelMode): { road: RoadSave; newRide: RideInfo | null } {
  const latest = latestRide(fortune, levelMode, reachedRide(r));
  const r1: RoadSave = reachedRide(r) === latest || (reachedRide(r) && RIDE[reachedRide(r)!].order > RIDE[latest].order) ? r : { ...r, maxRide: latest };
  if (r1.lastRide === latest) return { road: r1, newRide: null };
  if (!r1.lastRide) return { road: { ...r1, lastRide: latest, maxRide: latest }, newRide: null };
  if (RIDE[latest].order < RIDE[r1.lastRide].order) return { road: { ...r1, lastRide: latest }, newRide: null };
  return { road: { ...r1, lastRide: latest, maxRide: latest, ride: undefined, garage: {} }, newRide: RIDE[latest] };
}
/** The Cash Boost a finished road run pays (once): pct of its earnings as Road Cash; null if none / already paid. */
export function roadRunBoost(run: { road?: boolean; roadBoost?: unknown; roadPerks?: { boostPct?: number } } | null | undefined, runEarned: number): { pct: number; cash: number } | null {
  if (!run?.road || run.roadBoost) return null;
  const pct = Math.max(0, Math.min(BOOST_PCT_PER_LEVEL * MAX_LEVEL, run.roadPerks?.boostPct ?? 0));
  return pct > 0 ? { pct, cash: boostCash(runEarned, pct) } : null;
}
/** The run perks of the ride you drive: Cash Boost % and Time Boost ms. */
export function ridePerks(r: RoadSave, mode: RideId): { boostPct: number; timeMs: number; ride: RideId } { return { boostPct: boostPct(levelOf(r, mode, 'turbo')), timeMs: timeBonusMs(levelOf(r, mode, 'time')), ride: mode }; }
/** Pick the ride to drive (must be unlocked). */
export function pickRide(r: RoadSave, ride: RideId): RoadSave { return { ...r, ride }; }
/** Top speed (mph, unrounded) at a Power level: each level adds a fifth of the ride's range. */
export function mphAt(mode: RideId, engineLevel = 0): number { const [lo, hi] = MPH_RANGE[mode]; return lo + ((hi - lo) * Math.max(0, Math.min(MAX_LEVEL, engineLevel))) / MAX_LEVEL; }
/**
 * Travel speed (m/s) the scene animates for a ride, so feet / wheels match the ground. It follows the ride's mph on a
 * compressed curve (4.6 m/s on foot up to ~40 m/s for the fastest car) so the road stays readable, and it rises
 * strictly with every ride in the ladder and every Power level (David, Nov 25 6:26 PM: each ride faster than the last).
 */
/**
 * Every Power level speeds up how the ride animates, on top of the ride's own base pace (David, Nov 25 10:23 PM:
 * "Every speed upgrade needs to increase the animation speed when riding too"). One shared rate for cadence-type motion:
 * walk / pedal / kick cadence, rotor + prop spin, exhaust flicker. 1 at Power 0; strictly faster each level; tied to
 * the effective mph (mph / stock mph), with a floor of +8% per level so every level shows, and a soft cap (ANIM_MAX)
 * so the top levels never look broken. Ground motion (wheels, road, scenery, rush) follows cruiseMps, which also rises.
 */
export const ANIM_MAX = 1.6;
export function animRate(mode: RideId, engineLevel = 0): number {
  const L = Math.max(0, Math.min(MAX_LEVEL, engineLevel)); const x = Math.max(mphAt(mode, L) / mphAt(mode, 0) - 1, 0.08 * L);
  return 1 + (ANIM_MAX - 1) * Math.tanh(x / (ANIM_MAX - 1));
}
/**
 * David, Nov 28 1:41 PM: the private jet, the spaceplane and the rocket fly at the HELICOPTER's pace (visual speed, drive
 * speed, flight height) and only the zone / scene differs. Their stock-mph gauge and their coin count (so pay) keep their
 * own ladder place; only how fast the world moves, and so how far apart the coins are, follows the helicopter.
 */
/**
 * David, Nov 28 9:00 PM: "Make all non flying vehicles same speed as luxury 4x4." Every ground ride (walk ... limo) streams the world at
 * the Luxury 4x4's pace (same Power level), so the road looks equally fast on any ride. Only the visual / drive speed follows: the
 * speedometer (mph), the ladder order and the coins per drive (10 + ladder index + Power) keep each ride's own values. Aircraft unchanged.
 */
export const GROUND_PACE_RIDE: RideId = 'gwagon';
/** the spaceplane's pace = the helicopter's mph ladder (SPEED_AS) and AIR_STREAM 60 m/s; every aircraft uses it */
export const AIR_PACE_RIDE: RideId = 'spaceplane';
const AIR_PACE_MPH_RIDE: RideId = 'heli';
export const SPEED_AS: Partial<Record<RideId, RideId>> = {
  // David, Nov 29 12:55 AM: every aircraft flies at the spaceplane's pace (which is the helicopter's mph ladder + 60 m/s stream), so coin
  // pop-in and spacing feel the same in the air; each ride keeps its own mph gauge, ladder place and coins per drive (pay).
  heli: AIR_PACE_MPH_RIDE, propplane: AIR_PACE_MPH_RIDE, fighter: AIR_PACE_MPH_RIDE, jet: AIR_PACE_MPH_RIDE, spaceplane: AIR_PACE_MPH_RIDE, rocket: AIR_PACE_MPH_RIDE,
  walk: GROUND_PACE_RIDE, kick: GROUND_PACE_RIDE, skate: GROUND_PACE_RIDE, longboard: GROUND_PACE_RIDE, bike: GROUND_PACE_RIDE, roadbike: GROUND_PACE_RIDE,
  moped: GROUND_PACE_RIDE, sportbike: GROUND_PACE_RIDE, suv: GROUND_PACE_RIDE, muscle: GROUND_PACE_RIDE, egt: GROUND_PACE_RIDE, sports: GROUND_PACE_RIDE, limo: GROUND_PACE_RIDE,
};
export function cruiseMps(mode: RideId, engineLevel = 0): number { return 4.6 * Math.pow(mphAt(SPEED_AS[mode] ?? mode, engineLevel) / 5, 0.55); }
/**
 * How fast the 3D world streams under an aircraft (m/s) at its flight height (m): speed / height (how fast the ground
 * seems to move) rises with every aircraft in the ladder, so the fighter looks faster than the personal plane and the
 * private jet faster still. The spaceplane / rocket fly over the shader Earth: `space` scales how fast it turns.
 */
/** low flight: the default height above the ground (m), ~25 ft (David, Nov 28 7:08 PM) */
export const LOW_FLIGHT_AGL = 5.5; // ~18 ft since Nov 28 11:38 PM (coins.ts AIR_AGL.def)
export const AIR_STREAM: Partial<Record<RideId, { v: number; alt: number }>> = {
  heli: { v: 60, alt: LOW_FLIGHT_AGL }, propplane: { v: 60, alt: LOW_FLIGHT_AGL } /* was 170 */, fighter: { v: 60, alt: LOW_FLIGHT_AGL } /* was 640 */, jet: { v: 60, alt: LOW_FLIGHT_AGL },
  // David, Nov 28 1:41 / 1:46 PM: heli, private jet, spaceplane and rocket fly at the helicopter's pace. Nov 28 7:08 PM: every
  // aircraft now flies LOW — ~25 ft above the ground under it (terrain-following, climb / skim with the controls), not 560 m.
  spaceplane: { v: 60, alt: LOW_FLIGHT_AGL }, rocket: { v: 60, alt: LOW_FLIGHT_AGL },
};
/** The one cruise height (m above the ground) of every aircraft: ~25 ft (coins.ts AIR_AGL.def; was 560 m). */
export const COMMON_FLIGHT_ALT = LOW_FLIGHT_AGL;
export const SPACE_STREAM: Partial<Record<RideId, number>> = { spaceplane: 1, rocket: 1.8 };
/** World stream speed (m/s) for a ride at a Power level: ground rides = cruiseMps; aircraft = AIR_STREAM scaled by Power. */
export function streamMps(mode: RideId, engineLevel = 0): number {
  const a = AIR_STREAM[mode]; if (!a) return cruiseMps(mode, engineLevel);
  return a.v * (cruiseMps(mode, engineLevel) / cruiseMps(mode, 0));
}

// ---------------- the feel of an answer (David, Nov 25 6:26 PM) ----------------
/**
 * After a right answer you cover real ground: the world scrolls faster and for longer, more the rarer the answer
 * (common 1.6x ... legendary 4x the ride's cruise). A miss / timeout gives nothing.
 */
export const RUSH: Record<RarityId, number> = { legendary: 4, epic: 3.3, rare: 2.6, uncommon: 2, common: 1.6, miss: 0 };
/** How long (ms) the reward run lasts after an answer: longer the better the answer. */
export const RUSH_MS: Record<RarityId, number> = { legendary: 3200, epic: 2900, rare: 2600, uncommon: 2300, common: 2100, miss: 1400 };
/** A way-off answer (MISS or timeout) stops you dead until you get one right (David, Nov 25 6:26 PM). */
export function isStalled(run: { guesses: { pctOff?: number | null; timedOut?: boolean; pick?: number | null }[] } | null | undefined): boolean {
  const g = run?.guesses; return !!g && g.length > 0 && isWayOff(g[g.length - 1]);
}

// ---------------- copy that matches how you travel (David, Nov 25 12:03 PM) ----------------
export type TravelStyle = 'foot' | 'ride' | 'drive' | 'fly';
/** On foot = run, boards/bikes = ride, moped + cars = drive, heli/jet/rocket kinds = fly. */
export function travelStyle(mode: RideId): TravelStyle {
  const k = RIDE[mode].kind;
  return k === 'walk' ? 'foot' : k === 'skate' || k === 'bike' ? 'ride' : k === 'heli' || k === 'jet' || k === 'rocket' ? 'fly' : 'drive';
}
export const TRAVEL_COPY: Record<TravelStyle, { begins: string; sub: string; go: string; keep: string; did: string }> = {
  foot: { begins: tx('RUN BEGINS!'), sub: tx('Answer to keep your feet moving'), go: tx('RUN! ▸'), keep: tx('KEEP RUNNING'), did: tx('RAN') },
  ride: { begins: tx('RIDE BEGINS!'), sub: tx('Answer to keep the wheels rolling'), go: tx('RIDE! ▸'), keep: tx('KEEP RIDING'), did: tx('RODE') },
  drive: { begins: tx('DRIVE BEGINS!'), sub: tx('Answer to keep the engine running'), go: tx('DRIVE! ▸'), keep: tx('KEEP DRIVING'), did: tx('DROVE') },
  fly: { begins: tx('FLIGHT BEGINS!'), sub: tx('Answer to keep the engines roaring'), go: tx('FLY! ▸'), keep: tx('KEEP FLYING'), did: tx('FLEW') },
};
/** Typical cruising altitude (ft) shown on the altimeter for flying rides (helicopters low, jets high, rockets in space). */
export const CRUISE_ALT_FT: Partial<Record<RideId, number>> = { heli: 18, propplane: 18, fighter: 18, jet: 18, spaceplane: 18, rocket: 18 }; // low flight: ~25 ft above the ground (the HUD shows the live height)

