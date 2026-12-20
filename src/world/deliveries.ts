/**
 * HIGH-VALUE DELIVERIES (David t926u). One job board per district (near its first dealership) lists 3 contracts. Accept
 * one, drive to the pickup, load the cargo, drive to the destination(s), unload, get paid into the same economy.
 * Cargo and its value come from the existing PriceLife item database (approximate US prices / records, with their basis).
 *
 * Types: standard (relaxed), fragile (every hard knock costs 25% of the cargo's condition; 0% = broken, no pay), valuable
 * (bigger pay), urgent (time limit; on time = +25% bonus, late = half pay), multi-stop (each stop pays more than the last),
 * premium (needs a luxury car). Large cargo needs a van / pickup / SUV class vehicle; sports cars earn +20% on urgent jobs.
 * Contracts repeat once per New York day (ref = contract id + day), so they can never be claimed twice the same day.
 * Points (then the price game's $/point rate) scale with distance, type and district; server copy in supabase/migrations/20261205200000_world_contracts_rebuild.sql.
 */
import type { DistrictId } from './districts';
import { UNLOCK_ALL } from '../config/preview';
import { DISTRICT_BY_ID } from './districts';
import { BOARD_SPOT, ADDRESS_SPOTS, type Spot } from './spots';
import { DISTRICT_ORDER } from './layout';
import frozen from './geo/frozenContracts.json';
import routes from './geo/deliveryRoutes.json';
import { ROUTES_VERSION, ROUTE_RULES } from './deliveryRules';
import { ITEMS_V3 } from '../game/itemsV3';
import exotic from '../game/itemsExotic.json';
import type { WorldVehicle } from './vehicles';

export type JobType = 'standard' | 'fragile' | 'valuable' | 'urgent' | 'multi' | 'premium';
export type VClass = 'foot' | 'bike' | 'compact' | 'cargo' | 'sports' | 'luxury' | 'air';
export const JOB_TYPE: Record<JobType, { label: string; color: string; mult: number; icon: string; how: string }> = {
  standard: { label: 'Standard', color: '#B8C4D6', mult: 1, icon: '📦', how: 'Relaxed: no timer. Drive it over.' },
  fragile: { label: 'Fragile', color: '#22E6FF', mult: 1.3, icon: '🥂', how: 'Drive smoothly: every hard knock costs 25% of the cargo. Break it and the job fails.' },
  valuable: { label: 'Valuable', color: '#FFD23F', mult: 1.5, icon: '💎', how: 'High-value cargo, bigger pay. Bumps cost 10% each.' },
  urgent: { label: 'Urgent', color: '#FF3B7A', mult: 1.4, icon: '⏱', how: 'Beat the clock for a 25% bonus. Late still pays half.' },
  multi: { label: 'Multi-stop', color: '#4CD07D', mult: 1, icon: '🧭', how: 'Several drop-offs: each stop pays more than the one before.' },
  premium: { label: 'Premium', color: '#FF3FD0', mult: 1.8, icon: '👑', how: 'Luxury client: arrive in a luxury car (limo, 4x4, Electric GT, classic coupe, shuttle).' },
};
const LUX = new Set(['limo', 'gwagon', 'egt', 'classic-coupe', 'non-step-city-bus']);
const SPORT = new Set(['muscle', 'dune-buggy', 'egt', 'sports', 'classic-coupe', 'rally-car', 'sportbike', 'hover-car']);
const CARGO_V = new Set(['kei-van', 'delivery-van', 'family-minivan', 'city-bus', 'suv', 'pickup-truck', 'motorhome', 'non-step-city-bus', 'gwagon']);
export function classOf(v: WorldVehicle): VClass[] {
  if (v.foot) return ['foot']; if (v.fly) return ['air']; if (v.rider) return SPORT.has(v.id) ? ['bike', 'sports'] : ['bike'];
  const c: VClass[] = []; if (CARGO_V.has(v.id)) c.push('cargo'); if (SPORT.has(v.id)) c.push('sports'); if (LUX.has(v.id)) c.push('luxury'); if (!c.length || !c.includes('cargo')) c.push('compact'); return c;
}

export interface Contract { id: string; district: DistrictId; destDistrict?: DistrictId; crossDistrict?: boolean; difficultyLabel?: 'HARD' | 'EXPERT'; type: JobType; title: string; cargo: string; cargoValue: number; cargoBasis: string; large: boolean;
  pickup: Spot; stops: Spot[]; distance: number; points: number; stopPoints: number[]; timeLimit: number | null; minSeconds: number; difficulty: 1 | 2 | 3 | 4 | 5 }
const ITEMS = new Map<string, { name: string; price: number; basis: string }>([...ITEMS_V3.map((i) => [i.name, i] as const), ...(exotic as any).items.map((r: any[]) => [r[1], { name: r[1], price: r[3], basis: r[5] }] as const)]);
const C = (name: string) => { const i = ITEMS.get(name); if (!i) throw new Error(`cargo missing from the PriceLife DB: ${name}`); return i; };
export type Def = [type: JobType, title: string, cargo: string, large: boolean, stops: number];
export const CONTRACT_DEFS: Record<DistrictId, Def[]> = {
  starter: [['standard', 'Corner store restock', 'Box of Cereal', false, 1], ['fragile', 'New TV for the Garcias', '65-inch TV', true, 1], ['urgent', 'Forgotten phone', 'Budget Smartphone', false, 1]],
  suburban: [['standard', 'Fridge swap', 'Refrigerator', true, 1], ['multi', 'Sneaker drop run', 'Basketball Shoes', false, 3], ['fragile', 'Piano lesson pickup', 'Digital Piano', true, 1]],
  downtown: [['valuable', 'Jeweller courier', 'Luxury Watch', false, 1], ['urgent', 'Server room rescue', 'Gaming PC', false, 1], ['multi', 'Office laptop rollout', 'Laptop', false, 3]],
  hills: [['premium', 'Gallery client', 'Hermès Basketball', false, 1], ['fragile', 'Collector\u2019s guitar', 'Acoustic Guitar', false, 1], ['valuable', 'Ring for a proposal', 'Diamond Ring (1 ct)', false, 1]],
  island: [['premium', 'Yacht party supplies', 'Record Wine Bottle', false, 1], ['valuable', 'Gold to the vault', 'Gold Bar (1 kg)', false, 1], ['urgent', 'Watch for the auction', 'Platinum Rolex Daytona', false, 1]],
  elite: [['premium', 'Museum loan', 'Shakespeare First Folio', false, 1], ['multi', 'Private hangar run', 'Gold Coin (1 oz)', false, 3], ['valuable', 'Moon dust transfer', 'Apollo 11 Moon Dust Bag', false, 1]],
};
export type CrossDef = [dest: DistrictId, type: JobType, title: string, cargo: string, large: boolean, badge: 'HARD' | 'EXPERT'];
export const CROSS_CONTRACT_DEFS: Record<DistrictId, CrossDef[]> = {
  starter: [
    ['downtown', 'urgent', 'Cross-town tech express', 'Laptop', false, 'HARD'],
    ['hills', 'fragile', 'Hillside estate TV delivery', '65-inch TV', true, 'EXPERT'],
  ],
  suburban: [
    ['downtown', 'valuable', 'Downtown boutique courier', 'Luxury Watch', false, 'HARD'],
    ['island', 'fragile', 'Island villa appliance run', 'Refrigerator', true, 'EXPERT'],
  ],
  downtown: [
    ['island', 'valuable', 'Island vault bullion run', 'Gold Bar (1 kg)', false, 'EXPERT'],
    ['elite', 'urgent', 'Meridian executive rush', 'Gaming PC', false, 'HARD'],
  ],
  hills: [
    ['elite', 'premium', 'Elite airport VIP parcel', 'Diamond Ring (1 ct)', false, 'EXPERT'],
    ['starter', 'fragile', 'Valley charity auction drop', 'Acoustic Guitar', false, 'HARD'],
  ],
  island: [
    ['downtown', 'urgent', 'Cross-bridge auction timepiece', 'Platinum Rolex Daytona', false, 'EXPERT'],
    ['elite', 'premium', 'Private jet charter cargo', 'Record Wine Bottle', false, 'EXPERT'],
  ],
  elite: [
    ['island', 'valuable', 'Diplomatic island handover', 'Apollo 11 Moon Dust Bag', false, 'EXPERT'],
    ['suburban', 'standard', 'Cross-region collector run', 'Shakespeare First Folio', false, 'HARD'],
  ],
};
const dist2 = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) * 1.25; // street detour
/**
 * WORLD REBUILD (t1040u): the rebuilt map is ~2x bigger in each direction, so the routes are re-derived for it
 * (scripts/gen-delivery-routes.ts -> geo/deliveryRoutes.json): pickups and stops spread along real roads of the contract's own
 * district, at least ROUTE_RULES.minLeg apart, with points / stopPoints / timeLimit / minSeconds following the route length at the
 * pay per metre each contract had before (geo/frozenContracts.json). Server copy: supabase/migrations/20261205200000_world_contracts_rebuild.sql.
 * If a spot id in the json ever stops existing (map edit), that contract falls back to the old frozen-economy picker below.
 */
const ROUTES = (routes as { version: number; contracts: Record<string, { pickup: string; stops: string[]; distance: number; points: number; stopPoints: number[]; timeLimit: number | null; minSeconds: number }> }).contracts;
const FROZEN = frozen as Record<string, { points: number; stopPoints: number[]; timeLimit: number | null; minSeconds: number; distance: number }>;
function build(): Contract[] {
  const out: Contract[] = [];
  for (const d of DISTRICT_ORDER) { const addr = ADDRESS_SPOTS(d); const ord = DISTRICT_BY_ID[d].ord; const board = BOARD_SPOT(d);
    CONTRACT_DEFS[d].forEach(([type, title, cargo, large, nStops], k) => {
      const id = `job-${d}-${k}`; const c0 = C(cargo); const rt = ROUTES[id]; const byId = (sid: string) => addr.find((a) => a.id === sid);
      const rp = rt && byId(rt.pickup); const rs = rt && rt.stops.map(byId);
      if (rt && rp && rs && rs.every(Boolean) && rs.length === nStops) {
        out.push({ id, district: d, type, title, cargo: c0.name, cargoValue: c0.price, cargoBasis: c0.basis, large, pickup: rp, stops: rs as Spot[], distance: rt.distance, points: rt.points, stopPoints: rt.stopPoints, timeLimit: rt.timeLimit, minSeconds: rt.minSeconds,
          difficulty: Math.min(5, 1 + (type === 'standard' ? 0 : 1) + (type === 'urgent' || type === 'fragile' ? 1 : 0) + Math.floor(ord / 2)) as Contract['difficulty'] }); return; }
      const fz = FROZEN[id]; const leg = fz.distance / (nStops + 1); const used = new Set<Spot>();
      const pickNear = (from: Spot) => { let best = addr[0], bd = Infinity; for (const a of addr) { if (used.has(a) || a === from) continue; const e = Math.abs(dist2(from, a) - leg); if (e < bd) { bd = e; best = a; } } used.add(best); return best; };
      const pickup = pickNear(board); const stops: Spot[] = []; let prev = pickup; for (let s = 0; s < nStops; s++) { const q = pickNear(prev); stops.push(q); prev = q; }
      let distance = dist2(board, pickup); prev = pickup; for (const s of stops) { distance += dist2(prev, s); prev = s; }
      const c = C(cargo);
      out.push({ id, district: d, type, title, cargo: c.name, cargoValue: c.price, cargoBasis: c.basis, large, pickup, stops, distance: Math.round(distance), points: fz.points, stopPoints: fz.stopPoints,
        timeLimit: fz.timeLimit, minSeconds: fz.minSeconds,
        difficulty: Math.min(5, 1 + (type === 'standard' ? 0 : 1) + (type === 'urgent' || type === 'fragile' ? 1 : 0) + Math.floor(ord / 2)) as Contract['difficulty'] });
    });
    // Cross-district contracts (t1176u): route between origin district and destination district for added difficulty & bonus payouts
    CROSS_CONTRACT_DEFS[d].forEach(([dest, type, title, cargo, large, badge], k) => {
      const destSpots = ADDRESS_SPOTS(dest);
      if (!addr.length || !destSpots.length) return;
      const id = `job-x-${d}-${dest}-${k}`;
      const pickup = addr[(k * 3 + 1) % addr.length];
      const drop = destSpots[(k * 5 + 2) % destSpots.length];
      const distance = Math.round(dist2(board, pickup) + dist2(pickup, drop));
      const c = C(cargo);
      const destOrd = DISTRICT_BY_ID[dest].ord;
      const tierMult = 1 + (ord + destOrd) * 0.12;
      const typeMult = JOB_TYPE[type].mult;
      const rawPts = Math.round((distance / 18) * typeMult * tierMult * 1.35);
      const points = Math.max(90, Math.min(ROUTE_RULES.maxPoints, rawPts));
      const timeLimit = type === 'urgent' || badge === 'EXPERT' ? Math.max(55, Math.round(distance / 13 + 35)) : null;
      const minSeconds = Math.max(ROUTE_RULES.minSecondsFloor, Math.floor(distance / ROUTE_RULES.maxMps));
      out.push({
        id, district: d, destDistrict: dest, crossDistrict: true, difficultyLabel: badge,
        type, title, cargo: c.name, cargoValue: c.price, cargoBasis: c.basis, large,
        pickup, stops: [drop], distance, points, stopPoints: [points],
        timeLimit, minSeconds, difficulty: badge === 'EXPERT' ? 5 : 4,
      });
    }); }
  return out;
}
export const CONTRACTS: Contract[] = build();
export const CONTRACT_BY_ID: Record<string, Contract> = Object.fromEntries(CONTRACTS.map((c) => [c.id, c]));
export const contractsAt = (d: DistrictId) => CONTRACTS.filter((c) => c.district === d);

/** can this vehicle carry this contract? (null = yes, else the reason) */
export function suitability(c: Contract, v: WorldVehicle): { ok: boolean; reason: string | null; bonus: number } {
  const k = classOf(v);
  if (k.includes('foot') && (c.large || c.type !== 'standard')) return { ok: false, reason: 'Too much to carry on foot: take a vehicle.', bonus: 0 };
  if (c.large && !k.includes('cargo')) return { ok: false, reason: 'Large cargo: needs a van, pickup, SUV or bus.', bonus: 0 };
  if (c.type === 'premium' && !k.includes('luxury')) return { ok: false, reason: 'Premium client: arrive in a luxury car.', bonus: 0 };
  if (k.includes('bike') && (c.type === 'fragile' || c.type === 'valuable')) return { ok: false, reason: 'Not on two wheels: take a car.', bonus: 0 };
  return { ok: true, reason: null, bonus: c.type === 'urgent' && k.includes('sports') ? 0.2 : 0 };
}
export function suitableNames(c: Contract, owned: WorldVehicle[]): string[] { return owned.filter((v) => suitability(c, v).ok).map((v) => v.name); }

/** in-progress job (saved locally so a reload keeps it) */
export interface ActiveJob { id: string; day: string; stage: 'pickup' | 'drop'; stop: number; startedAt: number; loadedAt: number | null; condition: number; paidStops: number; bonus: number }
export const JOB_KEY = 'pricelife.world.job.v1';
/** set when loadJob dropped a job saved under older routes (shown once as a note) */
export let jobDroppedByUpdate = false;
export function loadJob(): ActiveJob | null { try { const s = (globalThis as any).localStorage; const v = JSON.parse(s?.getItem(JOB_KEY) ?? 'null');
  if (v && v.rv !== ROUTES_VERSION) { jobDroppedByUpdate = true; try { s.removeItem(JOB_KEY); } catch {} return null; } // old route: cancel it, nothing was paid
  if (v && CONTRACT_BY_ID[v.id]) return v; } catch {} return null; }
export function saveJob(j: ActiveJob | null) { if (UNLOCK_ALL) return; try { const s = (globalThis as any).localStorage; if (!s) return; if (j) s.setItem(JOB_KEY, JSON.stringify({ ...j, rv: ROUTES_VERSION })); else s.removeItem(JOB_KEY); } catch {} }
/** a knock while carrying cargo: returns the new condition 0..100 */
export function knock(c: Contract, condition: number, level: number): number {
  if (level < 2) return condition; const per = c.type === 'fragile' ? 25 : c.type === 'valuable' || c.type === 'premium' ? 10 : 0; return Math.max(0, condition - per * (level >= 3 ? 1.5 : 1));
}
/** final points for a finished job (server recomputes the same from its catalog + times) */
export function jobPoints(c: Contract, j: Pick<ActiveJob, 'condition' | 'bonus'>, seconds: number): { points: number; onTime: boolean | null; note: string } {
  let p = c.points; let onTime: boolean | null = null; const notes: string[] = [];
  if (c.timeLimit) { onTime = seconds <= c.timeLimit; p = onTime ? p * 1.25 : p * 0.5; notes.push(onTime ? 'On time +25%' : 'Late: half pay'); }
  if (c.type === 'fragile' || c.type === 'valuable' || c.type === 'premium') { p = p * (j.condition / 100); if (j.condition < 100) notes.push(`Cargo ${Math.round(j.condition)}%`); }
  if (j.bonus) { p *= 1 + j.bonus; notes.push(`Right car +${Math.round(j.bonus * 100)}%`); }
  return { points: Math.max(0, Math.round(p)), onTime, note: notes.join(' · ') };
}
