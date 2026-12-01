/**
 * Showdown network layer. RPCs are plain fetch() calls to the public.showdown_* functions (PostgREST); Realtime
 * (Broadcast + Presence on the match topic) loads supabase-js lazily, only when a Showdown screen opens.
 * Identity: a random per-device secret kept in local storage; the server keeps only its SHA-256.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUPABASE_URL, SUPABASE_KEY } from './config';
import { betterOffset } from './logic';
import { rpcAllowed } from '../config/preview';

const ID_KEY = 'pricelife.showdown.id.v1';
let secretP: Promise<string> | null = null;

function randomSecret(): string {
  const a = new Uint8Array(24);
  const c: any = (globalThis as any).crypto;
  if (c?.getRandomValues) c.getRandomValues(a); else for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}
/** True when this device already has a stored identity. Does not mint one. */
export async function hasDeviceIdentity(): Promise<boolean> {
  try { const s = await AsyncStorage.getItem(ID_KEY); return !!(s && s.length >= 32); } catch { return false; }
}

export function deviceSecret(): Promise<string> {
  if (!secretP) secretP = (async () => {
    try { const s = await AsyncStorage.getItem(ID_KEY); if (s && s.length >= 32) return s; } catch {}
    const s = randomSecret();
    try { await AsyncStorage.setItem(ID_KEY, s); } catch {}
    return s;
  })();
  return secretP;
}

export class ShowdownError extends Error { constructor(public code: string) { super(code); } }

let clock: { offset: number; rtt: number } | null = null;
/** Server time now (ms), from the best round-trip sample so far. */
export function serverNow(): number { return Date.now() + (clock?.offset ?? 0); }
export function clockSynced() { return clock != null; }

async function rpc<T = any>(fn: string, args: Record<string, unknown>, withSecret = true): Promise<T> {
  if (!rpcAllowed(fn)) throw new ShowdownError('offline'); // private preview: no Showdown rooms / answers on the live lobby
  const body = withSecret ? { p_secret: await deviceSecret(), ...args } : args;
  const sent = Date.now();
  let res: Response;
  try {
    res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new ShowdownError('offline'); }
  const got = Date.now();
  const text = await res.text();
  let data: any = null; try { data = text ? JSON.parse(text) : null; } catch {}
  if (!res.ok) throw new ShowdownError(typeof data?.message === 'string' && /^[a-z_]+$/.test(data.message) ? data.message : res.status >= 500 ? 'server' : 'request');
  const iso = typeof data === 'string' ? data : data?.server_now;
  if (typeof iso === 'string') clock = betterOffset(clock, sent, got, iso);
  return data as T;
}

export interface PlayerView { role: 'host' | 'guest'; name: string; character: string; ready: boolean; score: number; answered: number; correct: number; timeouts?: number; next_allowed_at: string | null; lives_left?: number }
export type SdMode = 'price' | 'hol' | 'ride';
export interface MatchState {
  /** 'ride' = Road to Riches 1v1; 'hol' = Higher or Lower; absent / 'price' = legacy 6-choice price guess */
  mode?: SdMode; lives?: number;
  /** Higher or Lower: ms per guess, and when my current guess's time runs out (server time) */
  guess_ms?: number; deadline?: string | null;
  id: string; code: string; status: 'waiting' | 'ready' | 'live' | 'done' | 'expired' | 'cancelled'; server_now: string;
  created_at: string; expires_at: string; start_at: string | null; ends_at: string | null; duration_s: number; item_count: number;
  me: PlayerView; opp: PlayerView | null; result: 'host' | 'guest' | 'tie' | null; outcome: 'win' | 'loss' | 'tie' | null;
}
export interface Round { idx: number; item_id: string; options?: number[]; /** Revealed after you answer (ride / hol) or when the match is done */ price?: number | null; hint_lo?: number | null; hint_hi?: number | null }
export interface AnswerResult { idx: number; choice: number; correct_index: number; price: number; pct_off: number; points: number; exact: boolean; score: number; answered: number; correct: number; next_allowed_at: string; server_now: string; replay: boolean }
export interface RideAnswerResult {
  idx: number; choice: number; picked: number | null; price: number; pct_off: number; points: number; exact: boolean;
  timed_out?: boolean; deadline?: string | null; item_id: string; score: number; answered: number; correct: number;
  lives_left: number; out: boolean; next_allowed_at: string; server_now: string; replay: boolean;
}
export interface HolAnswerResult { idx: number; dir: 'higher' | 'lower' | 'timeout'; right: boolean; /** the 10 s ran out (a lost life) */ timed_out?: boolean; /** when the NEXT guess's 10 s run out (server time) */ deadline?: string | null; price: number; prev_price: number; item_id: string; score: number; answered: number; correct: number; lives_left: number; out: boolean; next_allowed_at: string; server_now: string; replay: boolean }
export interface Peek { mode?: SdMode; status: string; host_name?: string; host_character?: string; role: 'host' | 'guest' | null; joinable?: boolean; match_id?: string | null; expires_at?: string }
export interface HistoryRow { mode?: SdMode; id: string; code: string; status: string; created_at: string; start_at: string | null; finished_at: string | null; expires_at: string; role: string; score: number; answered: number; correct: number; opp_name: string | null; opp_character: string | null; opp_score: number | null; opp_answered: number | null; opp_correct: number | null; outcome: 'win' | 'loss' | 'tie' | null }

export const api = {
  syncClock: async () => { for (let i = 0; i < 3; i++) await rpc<string>('showdown_server_now', {}, false); return serverNow(); },
  register: (name: string, character: string) => rpc<{ player_id: string; name: string }>('showdown_register', { p_name: name, p_character: character }),
  create: () => rpc<MatchState>('showdown_create', {}),
  createMode: (mode: SdMode) => rpc<MatchState>('showdown_create_mode', { p_mode: mode }),
  holAnswer: (id: string, idx: number, dir: 'higher' | 'lower') => rpc<HolAnswerResult>('showdown_hol_answer', { p_match: id, p_idx: idx, p_dir: dir }),
  /** my 10 s ran out: the server applies the timeout (a lost life) once its own clock agrees */
  holTimeout: (id: string, idx: number) => rpc<HolAnswerResult>('showdown_hol_timeout', { p_match: id, p_idx: idx }),
  rideAnswer: (id: string, idx: number, pick: number) => rpc<RideAnswerResult>('showdown_ride_answer', { p_match: id, p_idx: idx, p_pick: pick }),
  rideTimeout: (id: string, idx: number) => rpc<RideAnswerResult>('showdown_ride_timeout', { p_match: id, p_idx: idx }),
  peek: (code: string) => rpc<Peek>('showdown_peek', { p_code: code }),
  join: (code: string) => rpc<MatchState>('showdown_join', { p_code: code }),
  ready: (id: string, ready = true) => rpc<MatchState>('showdown_ready', { p_match: id, p_ready: ready }),
  leave: (id: string) => rpc<MatchState>('showdown_leave', { p_match: id }),
  state: (id: string) => rpc<MatchState>('showdown_state', { p_match: id }),
  rounds: (id: string) => rpc<Round[]>('showdown_rounds', { p_match: id }),
  answer: (id: string, idx: number, choice: number) => rpc<AnswerResult>('showdown_answer', { p_match: id, p_idx: idx, p_choice: choice }),
  history: (limit = 30) => rpc<HistoryRow[]>('showdown_history', { p_limit: limit }),
};

// ---------- Realtime ----------
let clientP: Promise<any> | null = null;
function client() {
  if (!clientP) clientP = import('@supabase/supabase-js').then(({ createClient }) => createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }));
  return clientP;
}
export interface Live { close(): void; send(event: string, payload: any): void }
/**
 * Subscribe to a match's topic: server broadcasts ('progress', 'match') + presence (who is connected) + player
 * broadcasts (e.g. 'rematch'). Returns a handle; failures are silent (the screens also poll).
 */
export function subscribe(matchId: string, role: string, on: { event: (event: string, payload: any) => void; presence?: (roles: string[]) => void; status?: (s: string) => void }): Live {
  let ch: any = null; let closed = false;
  client().then((sb) => {
    if (closed) return;
    ch = sb.channel('showdown:' + matchId, { config: { broadcast: { self: false }, presence: { key: role } } });
    for (const ev of ['progress', 'match', 'rematch']) ch.on('broadcast', { event: ev }, (m: any) => on.event(ev, m?.payload ?? {}));
    ch.on('presence', { event: 'sync' }, () => { try { on.presence?.(Object.keys(ch.presenceState())); } catch {} });
    ch.subscribe((s: string) => { on.status?.(s); if (s === 'SUBSCRIBED') ch.track({ role, at: Date.now() }).catch(() => {}); });
  }).catch(() => on.status?.('CHANNEL_ERROR'));
  return {
    close() { closed = true; if (ch) { try { ch.unsubscribe(); } catch {} client().then((sb) => sb.removeChannel(ch)).catch(() => {}); } },
    send(event, payload) { try { ch?.send({ type: 'broadcast', event, payload }); } catch {} },
  };
}
