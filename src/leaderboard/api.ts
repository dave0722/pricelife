/**
 * Real-player leaderboard network layer: plain fetch() calls to the public.lb_* Postgres functions (PostgREST).
 * Identity is the same per-device secret as 1v1 Showdown (only its SHA-256 is stored server-side). No accounts.
 */
import { Platform } from 'react-native';
import { deviceSecret } from '../showdown/api';
import { SUPABASE_URL, SUPABASE_KEY } from '../showdown/config';
import { rpcAllowed } from '../config/preview';
import { ROAD_COIN_WEALTH_READY } from '../road/gates';
import { WEALTH_BOARD_LIMIT } from './limits';
export { WEALTH_BOARD_LIMIT } from './limits';

export type Period = 'today' | 'week' | 'all';
export interface BoardRow { rank: number; name: string; tag?: number | null; character: string; outfit?: number; points: number; me: boolean; /** wealth board only */ wealth?: number; tier?: number }
/** name_status: 'ok' | 'custom' (player chose an anonymous Player###### name) | 'taken' (profile name belongs to someone else) | 'rate_limited' | 'fallback_<short|letters|offensive|reserved|name_taken>' */
export interface LbProfile { nickname: string | null; tag: number | null; character: string | null; outfit?: number; hidden: boolean; use_profile?: boolean; name_status?: string; suggestion?: string | null }
export interface BoardMe { points: number | null; rank: number | null; listed: boolean; today_submitted: boolean }
export interface Board { period: Period; day: string; week: string; server_now: string; count: number; top: BoardRow[]; me: BoardMe | null; profile: LbProfile | null }
/** Aggregate only (supabase/migrations/20261123220000_percentile_all_players.sql): pct = share of other All Time board
 * players (every non-hidden player, including $0 wealth) whose all-time wealth is below mine; null with a reason when
 * there are too few players or I have no wealth yet. */
export interface Percentile { pct: number | null; reason: 'few_players' | 'no_score' | null; players: number | null }
export interface SubmitResult { status: 'ok' | 'already'; day: string; points: number; doubled: boolean }

/** Server wealth (supabase/migrations/20261122000000_wealth_ledger.sql): total wealth + wealth earned today / this week / all time. */
export interface ServerWealth { wealth: number; seeded: boolean; today: number; week: number; all: number; pot_left?: number; sd_paid_today?: number; day: string; server_now?: string; status?: string; earned?: number; registered?: boolean }
export interface WorldWallet extends Partial<ServerWealth> { registered: boolean; hunts: string[]; collections: string[]; deliveries: string[]; vehicles: string[]; day_points: number; day_cap: number }
export interface WorldHuntResult { status: 'ok' | 'duplicate' | 'locked' | 'day_cap'; hunt?: string; price?: number; pct?: number; points?: number; earned?: number; collection_earned?: number; found?: number; total?: number }
export interface WealthRow { rank: number; name: string; tag?: number | null; character: string; outfit?: number; value: number; wealth: number; tier: number; me: boolean }
export interface WealthBoard { period: Period; day: string; week: string; count: number; top: WealthRow[]; me: { value: number; rank: number | null; wealth: number; listed: boolean } | null; profile: LbProfile | null }

/** World net worth + permanent district unlocks (server-computed: wealth + garage-upgrade book value). */
export interface WorldStatus { registered: boolean; spendable: number; assets: number; net_worth: number; lifetime_earned: number; unlocked: string[]; districts?: { id: string; ord: number; name: string; required: number }[] }

export class LbError extends Error { constructor(public code: string) { super(code); } }

const E2E = process.env.EXPO_PUBLIC_E2E === '1';
/** E2E builds stay offline unless a test opts in (localStorage pricelife.lb.net=1) and routes / allows the calls. */
function networkAllowed(): boolean {
  if (!E2E) return true;
  try { return Platform.OS === 'web' && (globalThis as any).localStorage?.getItem('pricelife.lb.net') === '1'; } catch { return false; }
}

async function rpc<T>(fn: string, args: Record<string, unknown>, withSecret = true): Promise<T> {
  if (!networkAllowed() || !rpcAllowed(fn)) throw new LbError('offline'); // private preview: reads only
  const body = withSecret ? { p_secret: await deviceSecret(), ...args } : args;
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new LbError('offline'); }
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) throw new LbError(typeof data?.message === 'string' && /^[a-z_]+$/.test(data.message) ? data.message : res.status >= 500 ? 'server' : 'request');
  return data as T;
}

export const lbApi = {
  board: async (period: Period, limit = 50) => rpc<Board>('lb_board', { p_period: period, p_secret: await deviceSecret(), p_limit: limit }, false),
  start: (day: string) => rpc<{ day: string; started_at: string }>('lb_start', { p_day: day }),
  submit: (day: string, points: number[]) => rpc<SubmitResult>('lb_submit', { p_day: day, p_points: points }),
  /** Daily Price Ladder: every submit (steps 1..6 bottom to top: item id or null); the server scores them (leaderboard.ladder_score). */
  ladderSubmit: (day: string, attempts: (string | null)[][]) => rpc<SubmitResult>('lb_ladder_submit', { p_day: day, p_attempts: attempts }),
  double: (day: string) => rpc<SubmitResult>('lb_double', { p_day: day }),
  /** Mint a unique Player###### if this device has no board name yet; registers the device. Existing names are left alone. */
  ensurePlaceholder: () => rpc<LbProfile>('lb_ensure_placeholder', {}),
  /** Sync the in-game profile (name, character, earned outfit); registers this device on first call. */
  profile: (name: string, character: string, outfit: number) => rpc<LbProfile>('lb_profile', { p_name: name, p_character: character, p_outfit: outfit }),
  /** Explicit rename; raises name_taken / offensive / reserved / short / letters / rate_limited and changes nothing then. */
  claimName: (name: string, character: string, outfit: number) => rpc<LbProfile>('lb_claim_name', { p_name: name, p_character: character, p_outfit: outfit }),
  /** Read-only availability check (no row is created). */
  checkName: async (name: string) => rpc<{ available: boolean; reason: string | null; suggestion?: string | null }>('lb_check_name', { p_name: name, p_secret: await deviceSecret() }, false),
  /** false = show a unique "Player######" instead of the profile name; true = back to the profile name (sync again after). */
  useProfile: (use: boolean) => rpc<LbProfile>('lb_use_profile', { p_use: use }),
  setHidden: (hidden: boolean) => rpc<LbProfile>('lb_set_hidden', { p_hidden: hidden }),
  /** Read-only: never registers this device. */
  percentile: () => rpc<Percentile>('lb_percentile', {}),
  deleteMe: () => rpc<{ deleted: boolean }>('lb_delete_me', {}),
  // ---- server wealth ledger ----
  wealth: () => rpc<ServerWealth>('lb_wealth', {}),
  /** PRICELIFE WORLD (supabase/pending/20261203150000_world_districts.sql; gated by src/world/server.ts WORLD_SERVER_READY) */
  worldStatus: () => rpc<WorldStatus>('lb_world_status', {}),
  worldUnlock: (district: string) => rpc<WorldStatus & { status: 'ok' | 'already' | 'short' | 'order'; district: string; remaining?: number }>('lb_world_unlock', { p_district: district }),
  /** World money on the board (supabase/pending/20261203190000_world_economy.sql + 20261204090000_world_wealth_sync.sql; gated by src/world/economy.ts WORLD_MONEY_LIVE) */
  worldWallet: () => rpc<WorldWallet>('lb_world_wallet', {}),
  worldHuntClaim: (hunt: string, guess: number) => rpc<ServerWealth & WorldHuntResult>('lb_world_hunt_claim', { p_hunt: hunt, p_guess: guess }),
  worldDeliveryStart: (contract: string) => rpc<{ status: 'ok' | 'locked' | 'done_today'; contract?: string; day?: string }>('lb_world_delivery_start', { p_contract: contract }),
  worldDeliveryFinish: (contract: string, condition: number, carBonus: number) => rpc<ServerWealth & { status: 'ok' | 'not_started' | 'too_fast' | 'duplicate' | 'day_cap'; points?: number; seconds?: number }>('lb_world_delivery_finish', { p_contract: contract, p_condition: Math.round(condition), p_car_bonus: carBonus }),
  worldSpendRepair: (ref: string, amount: number) => rpc<ServerWealth & { status: 'ok' | 'duplicate' | 'insufficient'; spent: number }>('lb_world_spend_repair', { p_ref: ref, p_amount: Math.round(amount) }),
  /** t1025u/t1026u speedway (supabase/migrations/20261205120000_world_race.sql; gated by src/world/raceConfig.ts WORLD_RACE_SERVER): the server recomputes the prize from format / place, applies the 600 World-points/day cap, checks the race time and the day's paid-race count, and books it once per race id */
  worldRaceClaim: (a: { race: string; format: string; difficulty?: string; place: number; seconds: number; bestLap: number | null; expectPoints?: number }) => rpc<ServerWealth & { status: 'ok' | 'duplicate' | 'too_fast' | 'locked' | 'bad' | 'stale'; base_points?: number; full_points?: number; format?: string; place?: number; prize?: number; factor?: number; earned?: number; points?: number; capped?: boolean }>('lb_world_race_claim', { p_race: a.race, p_format: a.format, p_difficulty: a.difficulty ?? 'easy', p_place: Math.round(a.place), p_seconds: Math.round(a.seconds * 1000) / 1000, p_best_lap: a.bestLap == null ? null : Math.round(a.bestLap * 1000) / 1000, ...(a.expectPoints != null ? { p_expect_points: Math.round(a.expectPoints) } : {}) }),
  worldBuyVehicle: (vehicle: string) => rpc<ServerWealth & { status: 'ok' | 'owned' | 'insufficient' | 'level'; vehicle?: string; price?: number; remaining?: number }>('lb_world_buy_vehicle', { p_vehicle: vehicle }),
  seedWealth: (local: number) => rpc<ServerWealth>('lb_wealth_seed', { p_local: Math.max(0, Math.floor(local)) }),
  runStart: (run: string, mode: 'practice' | 'archive' | 'hol') => rpc<{ run_id: string; started_at: string }>('lb_run_start', { p_run: run, p_mode: mode }),
  runSubmit: (run: string, mode: 'practice' | 'archive' | 'hol', a: { day?: string; items?: string[]; picks?: (number | null)[]; dirs?: (string | null)[]; points?: number[] }) =>
    rpc<ServerWealth>('lb_run_submit', { p_run: run, p_mode: mode, p_day: a.day ?? null, p_items: a.items ?? null, p_picks: a.picks ?? null, p_dirs: a.dirs ?? null, p_points: a.points ?? null }),
  /** Mid-run wealth for Higher or Lower / archive (pending 20261201140000_mode_progress.sql). */
  runProgress: (run: string, mode: 'archive' | 'hol', a: { day?: string; items?: string[]; dirs?: (string | null)[]; points?: number[] }) =>
    rpc<ServerWealth>('lb_run_progress', { p_run: run, p_mode: mode, p_day: a.day ?? null, p_items: a.items ?? null, p_dirs: a.dirs ?? null, p_points: a.points ?? null }),
  /** Mid-game Daily Ladder wealth (same pending migration). The official finish still goes through ladderSubmit. */
  ladderProgress: (day: string, attempts: (string | null)[][]) => rpc<ServerWealth>('lb_ladder_progress', { p_day: day, p_attempts: attempts }),
  /** Road to Riches (migration 20261125080000_road_guesses.sql, gated by src/road/server.ts ROAD_SERVER_READY). */
  roadLog: (run: string, items: string[], picks: (number | null)[]) => rpc<{ status: string; logged: number }>('road_log', { p_run: run, p_items: items, p_picks: picks }),
  /** Road economy (migration 20261125190000_road_economy.sql, gated by src/road/gates.ts ROAD_ECONOMY_READY). */
  roadSubmit: (run: string, items: string[], picks: (number | null)[], ride: string, coins = 0) => rpc<ServerWealth>('lb_road_submit', { p_run: run, p_items: items, p_picks: picks, p_ride: ride, ...(ROAD_COIN_WEALTH_READY && coins > 0 ? { p_coins: Math.max(0, Math.floor(coins)) } : {}) }),
  /** Per-question Road wealth (supabase/pending/20261201120000_road_progress.sql, gated by ROAD_PROGRESS_READY): books the answered prefix. */
  roadProgress: (run: string, items: string[], picks: (number | null)[]) => rpc<ServerWealth>('lb_road_progress', { p_run: run, p_items: items, p_picks: picks }),
  roadBuy: (ref: string, ride: string, stat: string) => rpc<ServerWealth & { level?: number; cost?: number }>('lb_road_buy', { p_ref: ref, p_ride: ride, p_stat: stat }),
  roadRarity: (item: string, pctOff: number) => rpc<{ n: number; closer_pct: number | null }>('road_item_rarity', { p_item: item, p_pct: pctOff }, false),
  matchCredit: (match: string) => rpc<ServerWealth>('lb_match_credit', { p_match: match }),
  claimChallenges: (day: string, ids: string[]) => rpc<ServerWealth>('lb_challenge_claim', { p_day: day, p_ids: ids }),
  wealthBoard: async (period: Period, limit = WEALTH_BOARD_LIMIT) => rpc<WealthBoard>('lb_wealth_board', { p_period: period, p_secret: await deviceSecret(), p_limit: limit }, false),
  /** Read-only: does not register this device. */
  whoami: () => rpc<{ registered: boolean; profile?: LbProfile; wealth?: number }>('lb_whoami', {}),
  /** Mint a new code (invalidates the previous). Returns the plaintext once. */
  issueSaveCode: (snapshot: unknown) => rpc<{ code: string; has_code: boolean; created_at?: string }>('lb_save_code_issue', { p_snapshot: snapshot }),
  publishSave: (snapshot: unknown) => rpc<{ ok: boolean; has_code: boolean }>('lb_save_publish', { p_snapshot: snapshot }),
  restoreSave: (code: string) => rpc<{ status: string; profile: LbProfile; snapshot: unknown; wealth: number; wealth_status?: string }>('lb_save_restore', { p_code: code }),
};


/** Errors that will never succeed on retry (the queue drops these). */
export const PERMANENT = new Set(['bad_run', 'bad_date', 'no_start', 'not_submitted', 'bad_identity', 'request', 'not_registered', 'bad_items', 'stale_run', 'not_found', 'unfinished', 'ladder_day', 'not_ladder_day', 'too_late', 'bad_code', 'too_many', 'bad_snapshot']);
