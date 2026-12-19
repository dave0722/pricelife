/**
 * PRICELIFE WORLD (David, Dec 3 2026 t905u): wealth-gated districts. Pure config + math (unit-tested; the server copy of
 * the thresholds lives in supabase/pending/20261203150000_world_districts.sql `world.districts`, which is authoritative).
 *
 * NET WORTH (one clear formula, no double counting):
 *   net worth = spendable wealth (leaderboard.wealth.wealth, the number on the board)
 *             + owned asset value (what was paid for Road to Riches garage upgrades: the 'road_buy' ledger rows)
 * Spending wealth on an upgrade moves it from "spendable" to "assets", so net worth does not drop. Lifetime earnings
 * (leaderboard.wealth.earned) are tracked separately and are NOT used for unlocks. Unlocks are permanent once granted.
 *
 * THRESHOLDS are configurable here and in world.districts. They are balanced on the real pace60 economy, not David's
 * example numbers (100K / 1M / 10M / 100M / 1B), because PriceLife wealth runs to $1T: the example 1B "endgame" would be
 * reached by a strong player on ~day 10. See docs-world/PLAN.md "District thresholds" for the sim days per player type.
 */
import { tierFor, TIERS } from '../game/tiers';

export type DistrictId = 'starter' | 'suburban' | 'downtown' | 'hills' | 'island' | 'elite';
export interface District {
  id: DistrictId;
  /** order on the progression road (0 = start) */
  ord: number;
  name: string;
  /** net worth needed to unlock (USD, game dollars) */
  required: number;
  /** David's example value from the spec, for comparison only */
  example: number;
  color: string;
  /** how the district's entrance is built in the world */
  gate: string;
  /** one-line unlock preview shown at the gate */
  preview: string;
}

export const DISTRICTS: District[] = [
  { id: 'starter', ord: 0, name: 'Starter Neighborhood', required: 0, example: 0, color: '#5BC0EB', gate: 'none', preview: 'Your first street, starter garage and corner shop.' },
  { id: 'suburban', ord: 1, name: 'Suburban Heights', required: 0, example: 100_000, color: '#4CD07D', gate: 'Security gate', preview: 'Bigger homes, a shopping strip, harder races, a larger garage.' },
  { id: 'downtown', ord: 2, name: 'Downtown City', required: 0, example: 1_000_000, color: '#22E6FF', gate: 'Bridge checkpoint', preview: 'Skyscrapers, rooftop parking, luxury dealerships.' },
  { id: 'hills', ord: 3, name: 'Luxury Hills', required: 0, example: 10_000_000, color: '#FF9F1C', gate: 'Private estate gate', preview: 'Mansions, scenic hill roads, exotic dealerships.' },
  { id: 'island', ord: 4, name: 'Billionaire Island', required: 0, example: 100_000_000, color: '#FFD23F', gate: 'Causeway toll', preview: 'Waterfront mansions, marina, private aircraft.' },
  { id: 'elite', ord: 5, name: 'Elite International District', required: 0, example: 1_000_000_000, color: '#FF3FD0', gate: 'Private airport', preview: 'Luxury resorts, a private airport, rare collectibles.' },
];
export const DISTRICT_BY_ID = Object.fromEntries(DISTRICTS.map((d) => [d.id, d])) as Record<DistrictId, District>;

/**
 * ONE source of truth for the thresholds (t1056u): the server's world.districts is what validates (and now auto-grants) unlocks,
 * so once it answers, the client displays and gates with ITS numbers. The constants above are only the offline fallback.
 * Applied only when the list is complete, finite and increasing; never changes ids, order or anything but `required`.
 */
export function applyServerThresholds(list: { id: string; required: number }[] | undefined | null): boolean {
  if (!Array.isArray(list)) return false;
  const req: Record<string, number> = {};
  for (const r of list) { const v = Number(r?.required); if (r && typeof r.id === 'string' && Number.isFinite(v) && v >= 0) req[r.id] = Math.floor(v); }
  let prev = -1;
  for (const d of DISTRICTS) { const v = req[d.id]; if (v == null || v < prev || (d.ord === 0 && v !== 0)) return false; prev = v; }
  for (const d of DISTRICTS) d.required = 0; // t1159u: Open World districts unlocked for all wealths (vehicles remain wealth-locked)
  return true;
}

export interface NetWorth { spendable: number; assets: number; netWorth: number; lifetimeEarned: number | null; source: 'server' | 'local' }
const n0 = (v: unknown) => { const x = Math.floor(Number(v)); return Number.isFinite(x) && x > 0 ? x : 0; };
/** The one net-worth formula (the server's world.net_worth is the same). */
export function netWorthOf(spendable: number, assets: number, lifetimeEarned: number | null = null, source: NetWorth['source'] = 'local'): NetWorth {
  const s = n0(spendable), a = n0(assets);
  return { spendable: s, assets: a, netWorth: s + a, lifetimeEarned: lifetimeEarned == null ? null : n0(lifetimeEarned), source };
}

export interface GateInfo { district: District; required: number; current: number; remaining: number; /** 0..100, whole % */ pct: number; eligible: boolean }
/** What the gate panel shows: linear % of the requirement (the spec's "70% unlocked progress"). */
export function gateInfo(d: District, netWorth: number): GateInfo {
  const cur = n0(netWorth);
  const remaining = Math.max(0, d.required - cur);
  const pct = d.required <= 0 ? 100 : Math.min(100, Math.floor((cur / d.required) * 100));
  return { district: d, required: d.required, current: cur, remaining, pct, eligible: cur >= d.required };
}

/** Districts are unlocked in order: you can claim one only if the one before it is yours. */
export function canClaim(d: District, unlocked: ReadonlySet<string>, netWorth: number): boolean {
  if (d.ord === 0 || unlocked.has(d.id)) return false;
  const prev = DISTRICTS[d.ord - 1];
  return (prev.ord === 0 || unlocked.has(prev.id)) && n0(netWorth) >= d.required;
}
/** The next district to work toward (the first not yet unlocked), or null when all are open. */
export function nextDistrict(unlocked: ReadonlySet<string>): District | null {
  return DISTRICTS.find((d) => d.ord > 0 && !unlocked.has(d.id)) ?? null;
}
/** Wealth rank = the game's existing level names (Broke ... Trillionaire), from net worth, so there is one rank system. */
export function wealthRank(netWorth: number): { name: string; color: string; index: number; of: number } {
  const t = tierFor(n0(netWorth));
  return { name: t.name, color: t.color, index: t.index, of: TIERS.length };
}
