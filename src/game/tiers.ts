import { formatShort } from './format';
import { t as tx } from '../i18n';
/**
 * Career "Road to Riches" ladder (lifetime virtual fortune), as in the reference screens.
 * Fortune earned per answer = points (if positive) x $1,000 x the current tier's Fortune Multiplier x combo
 * (x2 on the official Daily Run; practice pays 0.5x for 3 runs a day then 0.15x; High/Low pays per right answer; see payouts.ts). One gain lifts you
 * at most one travel mode, so everyone rides all 10.
 * Pacing (tests/sim/pacing.ts drives the real game code): hashtag road retuned (David, Nov 23 2026 2:27 PM) so a player
 * who plays 5 minutes every other day (one Daily Ladder, typical ~20% off) reaches #Milly around a week, #Billy in
 * ~2 weeks (~7 sessions) and #Trilly in ~6 weeks (~21 sessions). WEALTH_RATE is raised so earnings compound with wealth;
 * a per-NY-day wealth cap (dayWealthCeil) keeps a heavy daily player faster than that but not at #Trilly in a couple of
 * days. The $21/pt floor, one-ride-per-gain cap, 1,200-pt bonus pot and 5 paid 1v1s/day stay in place.
 */
export interface Tier {
  index: number;
  id: string;
  name: string;
  threshold: number;
  multiplier: number;
  vehicle: string;
  home: string;
  color: string;
}

/** The 7 Road to Riches stops before Nov 22 2026 10:38 PM (old migrations, old saves' highestTierSeen indices). */
export const LEGACY_TIERS: Tier[] = [
  { index: 0, id: 'broke', name: 'Broke', threshold: 0, multiplier: 0.0027, vehicle: 'Sneakers', home: '', color: '#9AA4B2' },
  { index: 1, id: 'starter', name: 'Starter', threshold: 10_000, multiplier: 0.011, vehicle: 'Bicycle', home: 'Cabin', color: '#5BC0EB' },
  { index: 2, id: 'comfortable', name: 'Comfortable', threshold: 100_000, multiplier: 0.040, vehicle: 'Compact car', home: 'Family house', color: '#4CD07D' },
  { index: 3, id: 'rich', name: 'Rich', threshold: 1_000_000, multiplier: 0.20, vehicle: 'Sports car', home: 'Villa', color: '#FF9F1C' },
  { index: 4, id: 'elite', name: 'Elite', threshold: 10_000_000, multiplier: 4.8, vehicle: 'Stretch limo', home: 'Mansion', color: '#E0479E' },
  { index: 5, id: 'billionaire', name: 'Billionaire', threshold: 1_000_000_000, multiplier: 2600, vehicle: 'Private jet', home: 'Grand estate', color: '#FFD23F' },
  { index: 6, id: 'trillionaire', name: 'Trillionaire', threshold: 1_000_000_000_000, multiplier: 2600, vehicle: 'Rocket ship', home: 'Skyline penthouse', color: '#FF3FD0' },
];

/**
 * ONE RIDE PER LEVEL (David, Nov 22 2026 10:38 PM: "Have moped with comfortable, a suv with rich, or think of some to make
 * sense"): 10 levels, each starting on its own ride at the same dollar threshold (TRAVEL_MODES), spaced ~11 days apart for
 * a strong every-other-day player on the 3-month road. `multiplier` is the $/pt rate at the threshold (rateFor), for display.
 * Server copy: leaderboard.tier_index in supabase/migrations/20261123040000_three_month_wealth.sql.
 */
/**
 * HASHTAG ROAD (David, Nov 23 2026 2:27 PM): earnings compound faster with wealth so a 5-min-every-other-day player
 * hits #Billy in ~7 sessions and #Trilly in ~21. Every point pays at least BASE_RATE x $1,000 = $21, or a share of
 * current wealth (WEALTH_RATE, 0.00035 as of Nov 27 2026 11:16 PM so David's actual pace hits $1T in about 30 days). Server copy:
 * supabase/migrations/20261123200000_faster_hashtag_wealth.sql (leaderboard.tier_mult + day_wealth_ceil + gain).
 */
/**
 * PACE KNOB (David, Nov 29 2026 1:33 AM: "Need to make strong player 60 days"). Every earning mode pays through rateFor (Daily, Road answers
 * and coins, Higher or Lower, 1v1, Ladder) or the challenge pot, so scaling these three numbers by one factor scales every payout alike
 * (relative mode rewards, boost and right-answer bonuses unchanged). Server copy: leaderboard.tier_mult / session_wealth_pot
 * (supabase/migrations/20261129070000_pace_60d.sql). 1 = the 30-day pace of Nov 27.
 */
export const PACE_SCALE = 0.3;
/** The $/pt floor before the pace knob (fixed scale factors such as payouts.ts HOL_CASH_SCALE are defined on it). */
export const BASE_RATE_UNPACED = 0.021;
export const BASE_RATE = BASE_RATE_UNPACED * PACE_SCALE;
export const WEALTH_RATE = 0.00035 * PACE_SCALE;
export const WEALTH_RATE_CAP = 1_000_000_000_000;
/**
 * NO DAILY CAP (David, Nov 27 2026 10:07 PM: "Remove it but make sure pace is still kept"). The per-day wealth ceiling is gone;
 * pace now comes from the pay curve itself. Pay per point follows "effective wealth" (WEALTH_RATE x effective wealth / 1000):
 *   up to WEALTH_TAPER_AT ($30M): your wealth (linear, as before)
 *   $30M to WEALTH_TAPER2_AT ($1B): $30M x sqrt(wealth / $30M)
 *   above $1B: the $1B value x (wealth / $1B)^0.75, counted up to $1T
 * so each point's share of your wealth shrinks as you grow (no snowball), and a strong player's day lands at or a bit under what the
 * old 6x cap allowed. Road pays like a practice run (ROAD_PAY_MULT 1). Challenge rewards still use sessionWealthPot but now pay from
 * current wealth. Server copy: leaderboard.eff_wealth / tier_mult (supabase/migrations/20261127230000_no_day_cap_taper_pay.sql);
 * only sqrt is used (no pow) so the client and the server round identically.
 */
export const WEALTH_TAPER_AT = 30_000_000;
export const WEALTH_TAPER2_AT = 1_000_000_000;
const sqrt4 = (x: number) => Math.sqrt(Math.sqrt(x));
export function effectiveWealth(fortune: number): number {
  const w = Math.min(Math.max(0, Number(fortune) || 0), WEALTH_RATE_CAP);
  if (w <= WEALTH_TAPER_AT) return w;
  const e1 = WEALTH_TAPER_AT * Math.sqrt(Math.min(w, WEALTH_TAPER2_AT) / WEALTH_TAPER_AT);
  if (w <= WEALTH_TAPER2_AT) return e1;
  const x = w / WEALTH_TAPER2_AT;
  return e1 * (Math.sqrt(x) * sqrt4(x)); // x^0.75
}
const T = (index: number, id: string, name: string, threshold: number, vehicle: string, home: string, color: string): Tier =>
  ({ index, id, name, threshold, multiplier: Math.max(BASE_RATE, (effectiveWealth(threshold) * WEALTH_RATE) / 1000), vehicle, home, color });
export const TIERS: Tier[] = [
  T(0, 'broke', tx('Broke'), 0, 'Lamborfeeties', '', '#9AA4B2'), // David, Nov 25 11:25 PM: "Change on foot to Lamborfeeties"
  T(1, 'starter', tx('Starter'), 5_000, 'Skateboard', 'Cabin', '#5BC0EB'),
  T(2, 'gettingby', tx('Getting By'), 600_000, 'Bicycle', 'Apartment', '#3FD6C6'),
  T(3, 'comfortable', tx('Comfortable'), 5_000_000, 'Moped scooter', 'Family house', '#4CD07D'),
  T(4, 'rich', tx('Rich'), 40_000_000, 'SUV', 'Villa', '#FF9F1C'),
  T(5, 'wealthy', tx('Wealthy'), 300_000_000, 'Electric GT', 'Beach house', '#FF6B6B'),
  T(6, 'elite', tx('Elite'), 2_500_000_000, 'Stretch limo', 'Mansion', '#E0479E'),
  T(7, 'billionaire', tx('Billionaire'), 20_000_000_000, 'Helicopter', 'Grand estate', '#FFD23F'),
  T(8, 'mogul', tx('Mogul'), 150_000_000_000, 'Fighter jet', 'Private island', '#B98CFF'),
  T(9, 'trillionaire', tx('Trillionaire'), 1_000_000_000_000, 'Spaceplane', 'Skyline penthouse', '#FF3FD0'),
];
/** Bumped when the tier list changes; a save below it has highestTierSeen remapped by tier id (state.ts hydrate). */
export const TIER_REV = 2;
/** An old save's highestTierSeen (LEGACY_TIERS index) -> the same-named level now, so no title is ever lost. */
export function remapLegacyTierIndex(i: number): number {
  const id = LEGACY_TIERS[Math.max(0, Math.min(LEGACY_TIERS.length - 1, Math.floor(Number(i) || 0)))].id;
  return Math.max(0, TIERS.findIndex((t) => t.id === id));
}

export const DAILY_BONUS = 2;
/** Fortune dollars per run point before the tier multiplier (challenge rewards scale by the same factor). */
export const FORTUNE_PER_POINT = 1000; // = DOLLARS_PER_POINT: 1 point = $1,000 base

export function tierFor(fortune: number): Tier {
  let t = TIERS[0];
  for (const x of TIERS) if (fortune >= x.threshold) t = x;
  return t;
}

export function nextTier(fortune: number): Tier | null {
  const t = tierFor(fortune);
  return TIERS[t.index + 1] ?? null;
}

/** 0..1 progress from current tier threshold to the next (log scale feels fairer across magnitudes). */
export function tierProgress(fortune: number): number {
  const t = tierFor(fortune);
  const n = TIERS[t.index + 1];
  if (!n) return 1;
  const lo = Math.max(1, t.threshold);
  const v = Math.max(lo, fortune);
  const p = (Math.log10(v) - Math.log10(lo)) / (Math.log10(n.threshold) - Math.log10(lo));
  return Math.max(0, Math.min(1, p));
}

/** Overall 0..1 position along the whole road (for placing the character on the map). */
export function roadPosition(fortune: number): number {
  const t = tierFor(fortune);
  const seg = 1 / (TIERS.length - 1);
  if (t.index === TIERS.length - 1) return 1;
  return t.index * seg + tierProgress(fortune) * seg;
}

/**
 * FASTER WEALTH (David, Nov 22 2026 8:47 PM: "Need to earn cash way faster, 1 trillion is a lot to earn towards").
 * A point pays the larger of the Broke rate ($2.70) and a share of the wealth you already have (WEALTH_RATE per point,
 * counted up to $1T), so every game grows you by about the same percentage: steady compound growth, no flat tier rates.
 * Tuned (David, Nov 22 9:24 PM) so a STRONG player playing EVERY OTHER DAY reaches Trillionaire in ~8 months (~120
 * sessions); the TIERS multipliers are no longer used for pay (kept for the record and old migrations).
 * Server copy: leaderboard.tier_mult (supabase/migrations/20261123000000_faster_wealth.sql); same float operation order.
 */
/** $ per point before x1000 (the "multiplier" every payout uses): max(BASE_RATE, min(wealth, $1T) x WEALTH_RATE / 1000). */
export function rateFor(fortune: number): number {
  const t = BASE_RATE;
  const w = (effectiveWealth(fortune) * WEALTH_RATE) / 1000;
  return w > t ? w : t;
}
export function earningsFor(points: number, fortune: number, daily: boolean, combo = 1): number {
  return Math.round(points * FORTUNE_PER_POINT * rateFor(fortune) * (daily ? DAILY_BONUS : 1) * combo);
}

/**
 * How your person travels down the road: 10 modes that progress on wealth thresholds (several inside the lower
 * tiers), so every player rides each one as their fortune grows. Each tier starts on a new mode.
 * Ride unlock dollars stay at the Road to Riches stops (and the mid-tier steps between them): skate $3K, bike $10K,
 * moped $40K, car $100K, sports $1M, limo $10M, heli $100M, jet $1B, rocket $1T. To make every ride take ~30% longer
 * (David, Nov 20 5:05 PM), the $/pt fortune rates were cut (Broke $3.50→$2.70, Starter $14→$11, Comfortable $52→$40,
 * Rich $260→$200, Elite $6.3K→$4.8K, Billionaire/Trillionaire $3.47M→$2.6M). Outfit point thresholds are unchanged.
 *
 * RIDES RESPACED (David, Nov 22 2026 9:25 PM): spread evenly along the ~8-month road of a strong every-other-day player
 * (one new ride about every 30 days; the skateboard still comes in the first session). They no longer sit on the tier
 * stops. Saves from before keep every ride they had (SaveState.rideFloor, LEGACY_TRAVEL_THRESHOLDS). Server copy of the
 * thresholds: leaderboard.cap_gain in supabase/migrations/20261123000000_faster_wealth.sql.
 *
 * RIDES RESPACED AGAIN for the 3-month road (David, Nov 22 2026 10:18 PM): one new ride about every 11 days for a strong
 * every-other-day player (skateboard day 1, rocket ~day 89). Saves from the 8-month road keep every ride they had
 * (V2_TRAVEL_THRESHOLDS -> SaveState.rideFloor, applied once via rideRev). Server copy: 20261123040000_three_month_wealth.sql.
 */
export type TravelMode = 'walk' | 'skate' | 'bike' | 'moped' | 'suv' | 'sports' | 'limo' | 'heli' | 'jet' | 'rocket';
export const TRAVEL_MODES: { mode: TravelMode; threshold: number; label: string }[] = [
  { mode: 'walk', threshold: 0, label: tx('Lamborfeeties') },
  { mode: 'skate', threshold: 5_000, label: tx('Skateboard') },
  { mode: 'bike', threshold: 600_000, label: tx('Bicycle') },
  { mode: 'moped', threshold: 5_000_000, label: tx('Moped scooter') },
  { mode: 'suv', threshold: 40_000_000, label: tx('SUV') }, // was the compact car (Nov 22 10:38 PM: "a suv with rich")
  { mode: 'sports', threshold: 300_000_000, label: tx('Electric GT') }, // labels follow the Road main rides (David, Nov 25 1:11 PM); mode ids + thresholds unchanged
  { mode: 'limo', threshold: 2_500_000_000, label: tx('Stretch limo') },
  { mode: 'heli', threshold: 20_000_000_000, label: tx('Chinook') },
  { mode: 'jet', threshold: 150_000_000_000, label: tx('Fighter jet') },
  { mode: 'rocket', threshold: 1_000_000_000_000, label: tx('Spaceplane') },
];
export const TRAVEL_ORDER: TravelMode[] = TRAVEL_MODES.map((m) => m.mode);
export const TRAVEL_LABEL = Object.fromEntries(TRAVEL_MODES.map((m) => [m.mode, m.label])) as Record<TravelMode, string>;
/** The mode each tier starts on (its first unlock). */
export const TRAVEL_BY_TIER: TravelMode[] = TIERS.map((t) => travelModeFor(t.threshold));
export function travelIndexFor(fortune: number): number {
  let i = 0;
  TRAVEL_MODES.forEach((m, j) => { if (fortune >= m.threshold) i = j; });
  return i;
}
/** The ride thresholds before Nov 22 2026 9:25 PM: a save keeps the ride these gave it (SaveState.rideFloor). */
export const LEGACY_TRAVEL_THRESHOLDS = [0, 3_000, 10_000, 40_000, 100_000, 1_000_000, 10_000_000, 100_000_000, 1_000_000_000, 1_000_000_000_000];
/** The 8-month ride thresholds (Nov 22 2026 9:25 PM - 10:18 PM, live briefly): a save keeps the ride these gave it. */
export const V2_TRAVEL_THRESHOLDS = [0, 3_000, 400_000, 3_500_000, 30_000_000, 250_000_000, 2_000_000_000, 15_000_000_000, 125_000_000_000, 1_000_000_000_000];
/** Bumped whenever ride thresholds change; a save below it gets its ride floor raised once (state.ts hydrate). */
export const RIDE_REV = 3;
export function v2TravelIndexFor(fortune: number): number {
  let i = 0; V2_TRAVEL_THRESHOLDS.forEach((t, j) => { if (fortune >= t) i = j; }); return i;
}
export function legacyTravelIndexFor(fortune: number): number {
  let i = 0; LEGACY_TRAVEL_THRESHOLDS.forEach((t, j) => { if (fortune >= t) i = j; }); return i;
}
/** The ride a player shows: from wealth, never below a ride an older save already had. */
export function rideIndexFor(fortune: number, floor = 0): number {
  return Math.max(travelIndexFor(fortune), Math.max(0, Math.min(TRAVEL_MODES.length - 1, Math.floor(Number(floor) || 0))));
}
export function travelModeFor(fortune: number): TravelMode {
  return TRAVEL_MODES[travelIndexFor(fortune)].mode;
}
/** Modes unlocked inside a tier (from its threshold up to the next tier's). */
export function modesInTier(tierIndex: number): TravelMode[] {
  const lo = TIERS[tierIndex].threshold; const hi = TIERS[tierIndex + 1]?.threshold ?? Infinity;
  return TRAVEL_MODES.filter((m) => m.threshold >= lo && m.threshold < hi).map((m) => m.mode);
}
export function nextTravel(fortune: number) { return TRAVEL_MODES[travelIndexFor(fortune) + 1] ?? null; }

/**
 * Never skip a travel mode (so every player rides all 10, and never skips a tier, since each tier starts on a mode):
 * one answer or claim can lift you at most one mode; anything beyond stops just below the following mode's threshold.
 */
export function capFortuneGain(before: number, earned: number): number {
  const i = travelIndexFor(before);
  const after = before + Math.max(0, earned);
  const ceil = TRAVEL_MODES[i + 2];
  return ceil ? Math.min(after, ceil.threshold - 1) : after;
}

/**
 * Per-NY-day wealth ceiling (David, Nov 23 2026 2:27 PM). A 5-min every-other-day player usually hits this cap each
 * session, which is what paces #Billy in ~7 sessions and #Trilly in ~21. Heavy daily play is faster in calendar time
 * (they hit the cap every day instead of every other day) but cannot chain many games into #Trilly in a couple of days.
 * Below $1B the cap is 6x the day's starting wealth (or DAY_WEALTH_FIRST_CAP from $0); from $1B it is ~1.66x, enough
 * to go $1B → $1T in ~14 more sessions. Server copy: leaderboard.day_wealth_ceil.
 */
export const DAY_WEALTH_MULT = 6;
export const DAY_WEALTH_LATE_MULT = 1.66;
export const DAY_WEALTH_LATE_AT = 1_000_000_000;
export const DAY_WEALTH_FIRST_CAP = 250_000;
/** Option (b): trim the day cap so a full session of challenges on top still hits #Billy in ~2 weeks and #Trilly in ~6 weeks for the 5-min every-other-day player. Default (a) leaves the cap alone (challenges are extra, so the road is faster). */
export const DAY_WEALTH_MULT_B = 3.5;
export const DAY_WEALTH_LATE_MULT_B = 1.33;
export const DAY_WEALTH_FIRST_CAP_B = 125_000;
export const CHALLENGE_CURVE_TRIM_DEFAULT = false;
let curveTrim = CHALLENGE_CURVE_TRIM_DEFAULT;
export function challengeCurveTrim(): boolean { return curveTrim; }
/** Test / sim only: flip option (b) on, then set it back. */
export function setChallengeCurveTrim(on: boolean): void { curveTrim = on; }
export function dayWealthCeil(start: number): number {
  const s = Math.max(0, Math.floor(Number(start) || 0));
  const late = curveTrim ? DAY_WEALTH_LATE_MULT_B : DAY_WEALTH_LATE_MULT;
  const first = curveTrim ? DAY_WEALTH_FIRST_CAP_B : DAY_WEALTH_FIRST_CAP;
  const mult = curveTrim ? DAY_WEALTH_MULT_B : DAY_WEALTH_MULT;
  if (s >= DAY_WEALTH_LATE_AT) return Math.floor(s * late);
  if (s <= 0) return first;
  return Math.max(s + 1, Math.floor(s * mult));
}
/** Full day's challenges pay this much. Sized from effective wealth (same taper as run pay) so a set is a bonus, not a 5x jump. */
export const CHALLENGE_POT_RATE = 0.20 * PACE_SCALE;
export function sessionWealthPot(fortune: number): number {
  const s = Math.max(0, Math.floor(Number(fortune) || 0));
  const raw = Math.round(effectiveWealth(s) * CHALLENGE_POT_RATE);
  if (s <= 0) return Math.max(Math.round(DAY_WEALTH_FIRST_CAP * PACE_SCALE), raw);
  return Math.max(0, raw);
}
/** One easy + one medium + one hard = a full day's set (weights 2+3+5). */
export type ChallengePayTier = 'easy' | 'medium' | 'hard';
export const CHALLENGE_TIER_WEIGHT: Record<ChallengePayTier, number> = { easy: 2, medium: 3, hard: 5 };
export const CHALLENGE_DAY_WEIGHT = 10;
/** A full day's challenges pay about one typical 5-min session. */
export const CHALLENGE_SESSION_SHARE = 1;
export function challengePayout(tier: ChallengePayTier, fortune: number): number {
  const pot = Math.round(sessionWealthPot(fortune) * CHALLENGE_SESSION_SHARE);
  if (pot <= 0) return 0;
  const easy = Math.round(pot * CHALLENGE_TIER_WEIGHT.easy / CHALLENGE_DAY_WEIGHT);
  const medium = Math.round(pot * CHALLENGE_TIER_WEIGHT.medium / CHALLENGE_DAY_WEIGHT);
  const hard = pot - easy - medium; // remainder so a full day always equals the pot
  return { easy, medium, hard }[tier] ?? easy;
}
/** Ride cap only (the day ceiling was removed Nov 27 2026). `dayStart` is fortune at the first gain of the NY day.
 *  `challengeEarned` (today's claimed challenge cash) sits on top of the cap so a full set is not eaten after a capped session, and games can still fill the cap if challenges were claimed first. */
export function capDayGain(before: number, earned: number, _dayStart?: number, _challengeEarned?: number): number {
  return capFortuneGain(before, earned); // no daily cap any more; the arguments are kept so old call sites compile
}

/** What one point is worth in this tier (before the daily x2 and combos), e.g. "$2.50/pt", "$6K/pt", "$3.3M/pt". */
export function perPointLabel(t: Tier, fortune: number = t.threshold): string {
  const v = FORTUNE_PER_POINT * rateFor(Math.max(fortune, t.threshold));
  const s = v >= 1000 ? formatShort(v) : v % 1 ? `$${v.toFixed(2)}` : `$${v}`;
  return `${s}/pt`;
}
