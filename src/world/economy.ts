/**
 * PRICELIFE WORLD central economy (David t926u). ONE economy: World activities pay into the game's EXISTING fortune
 * (the same $ as the price game and Road to Riches), with the SAME $/point rate (tiers.ts earningsFor) and the same
 * "never skip a ride" cap (capFortuneGain), so World money follows the approved wealth pace instead of a new currency.
 *
 * Audit (t926u step 1), what already exists and is reused:
 *   cash (spendable)  = store.game.fortune locally / leaderboard.wealth.wealth on the server (the board number)
 *   lifetime earnings = leaderboard.wealth.earned (server); never lowered by spending
 *   assets            = Road to Riches garage upgrades at book value (server: -earned of 'road_buy' ledger rows)
 *   net worth         = cash + assets (world.net_worth; districts.ts netWorthOf). Vehicles are unlocked by net worth,
 *                       not bought, so they carry no separate value here: counting them would double-count the cash
 *                       that unlocked them. No property system exists yet.
 *   ledger            = leaderboard.wealth_events (player, kind, ref) primary key = the duplicate-claim guard.
 *
 * Live path (PENDING David's approval): supabase/pending/20261203190000_world_economy.sql adds world_hunt / world_delivery /
 * world_collection ledger kinds and server functions that recompute every reward from the guess / contract (the client
 * never sends an amount). Until it is applied (WORLD_ECONOMY_SERVER = false) and on every preview build, this module keeps
 * a LOCAL ledger: an overlay on top of the fortune (balance = earned - spent), so nothing is written to the live database
 * and the preview never pushes invented wealth into the real leaderboard.
 */
import { earningsFor, capFortuneGain, rateFor } from '../game/tiers';
import { nyDateKey } from '../game/time';
import { UNLOCK_ALL, IS_PREVIEW } from '../config/preview';

/** David t1010u (Dec 4 2026): World money counts on the board. Needs supabase/pending/20261203190000_world_economy.sql +
 * 20261204090000_world_wealth_sync.sql applied live FIRST. Preview builds and ?unlockAll sessions stay on the local ledger
 * (their RPCs are read-only anyway), so a preview never writes invented wealth to the live leaderboard. */
export const WORLD_ECONOMY_SERVER = true;
export const WORLD_MONEY_LIVE = WORLD_ECONOMY_SERVER && !IS_PREVIEW && !UNLOCK_ALL;
export type TxSource = 'price_hunt' | 'hunt_collection' | 'delivery' | 'repair' | 'race';
export const SOURCE_LABEL: Record<TxSource, string> = { price_hunt: 'Price Hunt', hunt_collection: 'Collection bonus', delivery: 'Delivery', repair: 'Repair', race: 'Race prize' };
export interface Tx { id: string; source: TxSource; ref: string; amount: number; points: number; at: number; day: string; label: string; detail?: Record<string, string | number | boolean> }
export interface Ledger { v: 1; tx: Tx[]; claimed: Record<string, number>; lifetime: number; spent: number; balance: number }
/** World activities can add at most this many points per New York day (about 1.5 Road to Riches runs) */
export const WORLD_DAY_POINTS = 600;
/** World $ per point as a share of the price game's (PACE TUNING, t926u): see tests/unit/worldPacing.report.test.ts */
export const WORLD_RATE = 0.25;
export const TX_KEEP = 200;
const KEY = 'pricelife.world.economy.v1';

export const newLedger = (): Ledger => ({ v: 1, tx: [], claimed: {}, lifetime: 0, spent: 0, balance: 0 });
const ls = () => (globalThis as any).localStorage as Storage | undefined;
const LIVE_KEY = 'pricelife.world.economy.live.v1'; // live mode: a display cache of server-confirmed World money (balance stays 0)
const MIGRATED_KEY = 'pricelife.world.economy.migrated.v1';
export function loadLedger(): Ledger {
  if (WORLD_MONEY_LIVE) { try { const v = JSON.parse(ls()?.getItem(LIVE_KEY) ?? 'null'); if (v && v.v === 1 && Array.isArray(v.tx)) return { ...newLedger(), ...v, lifetime: 0, spent: 0, balance: 0 }; } catch {} return newLedger(); }
  return loadLegacyLedger();
}
/** The device-only ledger used before World money reached the server (and still on preview builds). */
export function loadLegacyLedger(): Ledger {
  try { const v = JSON.parse(ls()?.getItem(KEY) ?? 'null'); if (v && v.v === 1 && Array.isArray(v.tx)) return { ...newLedger(), ...v }; } catch {}
  return newLedger();
}
export function saveLedger(l: Ledger) { if (UNLOCK_ALL) return; /* t964u: unlock-all session never saves */ try { ls()?.setItem(WORLD_MONEY_LIVE ? LIVE_KEY : KEY, JSON.stringify(l)); } catch {} }

/** Live mode: rebuild the claimed set from the server (the authority); keep the cached history lines. */
export function ledgerFromServer(l: Ledger, w: { hunts?: string[]; collections?: string[]; deliveries?: string[] }): Ledger {
  const claimed: Record<string, number> = {}; const at = Date.now();
  for (const h of w.hunts ?? []) claimed[claimKey('price_hunt', h)] = at;
  for (const d of w.collections ?? []) claimed[claimKey('hunt_collection', d)] = at;
  for (const r of w.deliveries ?? []) claimed[claimKey('delivery', r)] = at;
  return { ...l, claimed, lifetime: 0, spent: 0, balance: 0 };
}
/** Live mode: record what the server booked (amount < 0 for a spend) so the wallet history can show it. */
export function serverBooked(l: Ledger, a: { source: TxSource; ref: string; amount: number; points?: number; label: string; claim?: boolean; detail?: Tx['detail']; now?: number }): { ledger: Ledger; tx: Tx } {
  const now = a.now ?? Date.now();
  const tx: Tx = { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, source: a.source, ref: a.ref, amount: Math.round(a.amount), points: a.points ?? 0, at: now, day: nyDateKey(now), label: a.label, detail: a.detail };
  return { tx, ledger: { ...l, tx: [tx, ...l.tx].slice(0, TX_KEEP), claimed: a.claim === false ? l.claimed : { ...l.claimed, [claimKey(a.source, a.ref)]: now }, lifetime: 0, spent: 0, balance: 0 } };
}

/**
 * One-time move of device-only World earnings (World was on pricelife.app from Dec 4 2026 2:30 AM ET with a local ledger).
 * No amount is ever sent or trusted: each locally claimed Price Hunt is REPLAYED with the guess the player made, and the
 * server re-scores it under every normal rule (catalog price, district unlock, once per hunt, 600 points a NY day, rate
 * limit). Deliveries (need the server's timer) and repairs are not carried over; the local overlay is retired. The old
 * ledger stays on the device untouched. Returns the replays still to send (empty once done).
 */
export function legacyHuntReplays(): { hunt: string; guess: number }[] {
  if (!WORLD_MONEY_LIVE) return [];
  try { if (ls()?.getItem(MIGRATED_KEY)) return []; } catch { return []; }
  const l = loadLegacyLedger(); const seen = new Set<string>(); const out: { hunt: string; guess: number }[] = [];
  for (const t of [...l.tx].reverse()) { const g = Number(t.detail?.guess); if (t.source === 'price_hunt' && t.amount > 0 && Number.isFinite(g) && g >= 0 && !seen.has(t.ref)) { seen.add(t.ref); out.push({ hunt: t.ref, guess: g }); } }
  return out;
}
export function markLegacyMigrated(left: { hunt: string; guess: number }[] = []) {
  try { if (left.length) ls()?.setItem(MIGRATED_KEY + '.left', JSON.stringify(left)); else { ls()?.setItem(MIGRATED_KEY, String(Date.now())); ls()?.removeItem(MIGRATED_KEY + '.left'); } } catch {}
}
export function legacyLeft(): { hunt: string; guess: number }[] | null {
  try { const v = JSON.parse(ls()?.getItem(MIGRATED_KEY + '.left') ?? 'null'); return Array.isArray(v) ? v : null; } catch { return null; }
}

export const claimKey = (source: TxSource, ref: string) => `${source}:${ref}`;
export const isClaimed = (l: Ledger, source: TxSource, ref: string) => !!l.claimed[claimKey(source, ref)];
export function dayPoints(l: Ledger, day: string): number { let p = 0; for (const t of l.tx) if (t.day === day && t.amount > 0) p += t.points; return p; }

/** $ for `points` at this fortune: the price game's own rate, capped so one reward never skips a ride. */
export function payFor(points: number, fortune: number, rate = WORLD_RATE): number {
  const f = Math.max(0, Math.floor(fortune)); const raw = Math.round(earningsFor(Math.max(0, points), f, false) * rate);
  return Math.max(0, capFortuneGain(f, raw) - f);
}
/** World points a dollar prize consumes at this fortune: the inverse of payFor / world.book
 *  (dollars / (1000 × the price game's $/point × World 25%)). Same formula the server uses (tier_mult × econ_rate). */
export function pointsForAmount(amount: number, fortune: number, rate = WORLD_RATE): number {
  const unit = 1000 * rateFor(Math.max(0, Math.floor(fortune))) * rate;
  if (!(amount > 0) || !(unit > 0)) return 0;
  return Math.max(0, Math.round(amount / unit));
}

export type CreditResult = { ok: true; ledger: Ledger; tx: Tx; capped?: boolean } | { ok: false; reason: 'duplicate' | 'day_cap' | 'bad'; ledger: Ledger };
/** Book a reward once. `fortune` = the player's current cash (fortune + overlay). Never pays twice for the same ref. */
export function credit(l: Ledger, a: { source: TxSource; ref: string; points: number; fortune: number; label: string; detail?: Tx['detail']; now?: number }): CreditResult {
  const now = a.now ?? Date.now(); const k = claimKey(a.source, a.ref);
  if (!a.ref || !(a.points >= 0) || !Number.isFinite(a.points)) return { ok: false, reason: 'bad', ledger: l };
  if (l.claimed[k]) return { ok: false, reason: 'duplicate', ledger: l };
  const day = nyDateKey(now); const room = Math.max(0, WORLD_DAY_POINTS - dayPoints(l, day));
  const pts = Math.min(Math.round(a.points), room);
  if (a.points > 0 && pts <= 0) return { ok: false, reason: 'day_cap', ledger: l };
  const amount = payFor(pts, a.fortune);
  const tx: Tx = { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, source: a.source, ref: a.ref, amount, points: pts, at: now, day, label: a.label, detail: a.detail };
  const ledger: Ledger = { ...l, tx: [tx, ...l.tx].slice(0, TX_KEEP), claimed: { ...l.claimed, [k]: now }, lifetime: l.lifetime + amount, balance: l.balance + amount };
  return { ok: true, ledger, tx };
}
/** t1026u speedway: book a FIXED dollar prize once. The prize counts toward the 600 World-points/day cap using pointsForAmount
 *  (the inverse of payFor). If it would exceed the remaining cap, pay only the dollars for the points left and set `capped`.
 *  Same one-ride-per-gain cap as every other reward; never pays twice for a ref. Anti-farm tiers (farmFactor) stay on the caller. */
export function creditFixed(l: Ledger, a: { source: TxSource; ref: string; amount: number; fortune: number; label: string; detail?: Tx['detail']; now?: number }): CreditResult {
  const now = a.now ?? Date.now(); const k = claimKey(a.source, a.ref);
  if (!a.ref || !(a.amount >= 0) || !Number.isFinite(a.amount)) return { ok: false, reason: 'bad', ledger: l };
  if (l.claimed[k]) return { ok: false, reason: 'duplicate', ledger: l };
  const f = Math.max(0, Math.floor(a.fortune)); const raw = Math.max(0, capFortuneGain(f, Math.round(a.amount)) - f);
  const day = nyDateKey(now); const room = Math.max(0, WORLD_DAY_POINTS - dayPoints(l, day));
  const needed = pointsForAmount(raw, f); const pts = Math.min(needed, room); const capped = needed > room;
  const amount = capped ? payFor(pts, f) : raw;
  const tx: Tx = { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, source: a.source, ref: a.ref, amount, points: pts, at: now, day, label: a.label, detail: capped ? { ...a.detail, capped: true, prize: raw } : a.detail };
  return { ok: true, ledger: { ...l, tx: [tx, ...l.tx].slice(0, TX_KEEP), claimed: { ...l.claimed, [k]: now }, lifetime: l.lifetime + amount, balance: l.balance + amount }, tx, capped };
}
/** paid races already booked today (New York day): drives the anti-farming schedule */
export function racesPaidToday(l: Ledger, now = Date.now()): number { const day = nyDateKey(now); let n = 0; for (const t of l.tx) if (t.source === 'race' && t.day === day && t.amount > 0) n++; return n; }
export type DebitResult = { ok: true; ledger: Ledger; tx: Tx } | { ok: false; reason: 'insufficient' | 'bad'; ledger: Ledger };
/** Spend World cash (repairs). Never lets cash go below $0. */
export function debit(l: Ledger, a: { source: TxSource; ref: string; amount: number; cash: number; label: string; now?: number }): DebitResult {
  const amt = Math.round(a.amount); if (!(amt > 0)) return { ok: false, reason: 'bad', ledger: l };
  if (amt > Math.floor(a.cash)) return { ok: false, reason: 'insufficient', ledger: l };
  const now = a.now ?? Date.now();
  const tx: Tx = { id: `${now.toString(36)}-${Math.random().toString(36).slice(2, 7)}`, source: a.source, ref: a.ref, amount: -amt, points: 0, at: now, day: nyDateKey(now), label: a.label };
  return { ok: true, ledger: { ...l, tx: [tx, ...l.tx].slice(0, TX_KEEP), spent: l.spent + amt, balance: l.balance - amt }, tx };
}

export interface Wallet { cash: number; assets: number; netWorth: number; worldLifetime: number; worldSpent: number; today: number; hunts: number; deliveries: number; collections: number; missions: number }
/** What the HUD / profile show. cash = fortune + World overlay (never negative); assets counted once. */
export function walletOf(l: Ledger, fortune: number, assets = 0, now = Date.now()): Wallet {
  const day = nyDateKey(now); let today = 0, hunts = 0, deliveries = 0, collections = 0, missions = 0;
  for (const t of l.tx) { if (t.amount > 0 && t.day === day) today += t.amount; if (t.source === 'price_hunt') { hunts += t.amount; missions++; } else if (t.source === 'delivery') { deliveries += t.amount; missions++; } else if (t.source === 'hunt_collection') collections += t.amount; }
  const cash = Math.max(0, Math.floor(fortune) + l.balance); const a = Math.max(0, Math.floor(assets));
  return { cash, assets: a, netWorth: cash + a, worldLifetime: l.lifetime, worldSpent: l.spent, today, hunts, deliveries, collections, missions };
}
