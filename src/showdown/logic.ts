/**
 * Showdown rules shared by the client UI and mirrored by the server (supabase/migrations/*_showdown_schema.sql).
 * The SERVER is the source of truth for points and the winner; these copies drive the UI and are unit tested against
 * the same table so the two can't drift (tests/unit/showdown.test.ts).
 */
import { closenessPoints, PENALTY_OVER_PCT, WRONG_PENALTY, percentError } from '../game/scoring';
import { t as tx } from '../i18n';

export const MATCH_SECONDS = 120; // 2-minute limit (David, Nov 20 1:31 PM)
export const ITEMS_PER_MATCH = 10; // David, Nov 20 4:52 PM: exactly 10 items, same for both, never repeated
/** Each item left unanswered when time runs out scores like a Daily Run timeout. */
export const TIMEOUT_POINTS = -WRONG_PENALTY;
export const COUNTDOWN_SECONDS = 5; // server sets start_at = both-ready + 5 s
export const INVITE_HOURS = 24; // unaccepted invites expire
/** How long the right answer stays on screen after a pick; the server refuses the next pick until shortly before this ends. */
export const REVEAL_MS = { exact: 750, miss: 1500 } as const;
export const SERVER_PAUSE_MS = { exact: 500, miss: 1250 } as const;
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L
export const CODE_LEN = 6;

/** Band points for a pick, same table as the Daily Run (David, Nov 19 11:18-11:19 PM). */
export function bandPoints(pctOff: number): number {
  if (!isFinite(pctOff)) return -WRONG_PENALTY;
  if (pctOff > PENALTY_OVER_PCT + 1e-9) return -WRONG_PENALTY;
  return closenessPoints(pctOff);
}
/** Points for picking `picked` when the real price is `price`; `exact` = the real-price button. Clipped so the running score never drops below 0. */
export function pickPoints(picked: number, price: number, exact: boolean, scoreBefore: number): number {
  const raw = exact ? 100 : bandPoints(Math.round(percentError(picked, price) * 1e4) / 1e4);
  return Math.max(raw, -scoreBefore) || 0; // (no -0)
}
export function accuracy(correct: number, answered: number): number {
  return answered > 0 ? Math.round((correct / answered) * 100) : 0;
}

export interface Side { correct: number; score: number; answered: number }
/** Winner (David, Nov 20 4:52 PM): highest total points, then more right answers, else a draw. */
export function decideWinner(host: Side, guest: Side): 'host' | 'guest' | 'tie' {
  if (host.score !== guest.score) return host.score > guest.score ? 'host' : 'guest';
  if (host.correct !== guest.correct) return host.correct > guest.correct ? 'host' : 'guest';
  return 'tie';
}
/** Final score once the match ends: every unanswered item is a timeout (-25), never below 0 (mirrors showdown.tick). */
export function finalScore(score: number, answered: number, itemCount: number): number {
  return Math.max(score + TIMEOUT_POINTS * Math.max(itemCount - answered, 0), 0);
}

export function normalizeCode(raw: string | null | undefined): string | null {
  const c = String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (c.length !== CODE_LEN) return null;
  for (const ch of c) if (!CODE_ALPHABET.includes(ch)) return null;
  return c;
}
/** Invite code from a page URL's query string (?vs=CODE). */
export function inviteCodeFromSearch(search: string | null | undefined): string | null {
  if (!search) return null;
  try { return normalizeCode(new URLSearchParams(search).get('vs')); } catch { return null; }
}
export function inviteLink(base: string, code: string): string {
  const b = base.split('?')[0].split('#')[0];
  return `${b.endsWith('/') ? b : b + '/'}?vs=${code}`;
}

export type Phase = 'lobby' | 'countdown' | 'playing' | 'grace' | 'over';
/** Where a match is, from the server timestamps and the (offset-corrected) server clock. */
export function phaseAt(m: { status: string; start_at: string | null; ends_at: string | null }, serverNowMs: number): Phase {
  if (m.status === 'done') return 'over';
  if (m.status !== 'live' || !m.start_at || !m.ends_at) return m.status === 'expired' || m.status === 'cancelled' ? 'over' : 'lobby';
  const s = Date.parse(m.start_at), e = Date.parse(m.ends_at);
  if (serverNowMs < s) return 'countdown';
  if (serverNowMs < e) return 'playing';
  return 'grace'; // window closed, waiting for the server to finalise
}
export function msLeft(m: { start_at: string | null; ends_at: string | null }, serverNowMs: number): number {
  if (!m.ends_at) return MATCH_SECONDS * 1000;
  return Math.max(0, Date.parse(m.ends_at) - Math.max(serverNowMs, m.start_at ? Date.parse(m.start_at) : serverNowMs));
}
export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function expiresIn(expiresAt: string, nowMs: number): string {
  const ms = Date.parse(expiresAt) - nowMs;
  if (!(ms > 0)) return 'expired';
  const h = Math.floor(ms / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000);
  return h > 0 ? `${h}h ${m}m` : `${Math.max(1, m)}m`;
}
/**
 * Clock offset from one round trip: server time minus the local midpoint. Keep the sample with the smallest round trip
 * (most accurate). Returns the new best { offset, rtt }.
 */
export function betterOffset(prev: { offset: number; rtt: number } | null, sentAt: number, receivedAt: number, serverIso: string) {
  const rtt = receivedAt - sentAt;
  const offset = Date.parse(serverIso) - (sentAt + rtt / 2);
  if (!isFinite(offset)) return prev;
  return !prev || rtt <= prev.rtt ? { offset, rtt } : prev;
}

const ERRORS: Record<string, string> = {
  not_found: tx("That Showdown link doesn't exist. Check the code."),
  expired: tx('This invite expired (invites last 24 hours). Ask for a new one!'),
  cancelled: tx('Your friend cancelled this Showdown.'),
  full: tx('This Showdown already has two players.'),
  not_in_match: tx("You're not in this Showdown."),
  too_many_open: tx('You have 5 open invites. Wait for a friend to join or cancel one first.'),
  bad_name: tx('Pick a name in Settings first (letters and numbers).'),
  time_up: tx("Time's up!"),
  offline: tx("You're offline. Reconnect to play Showdown."),
  hol_unavailable: tx('Higher or Lower 1v1 is not switched on yet. Try the price 1v1 for now.'),
  ride_unavailable: tx('Road to Riches 1v1 is not switched on yet. Ask us to turn it on, or try Higher or Lower for now.'),
  out_of_lives: tx('No lives left. Waiting for the other player.'),
};
export function errorText(code: string | null | undefined): string {
  return (code && ERRORS[code]) || tx('Something went wrong. Try again.');
}
/** Server errors come back as Postgres exceptions whose message is a short code (e.g. "full"). */
export function errorCode(e: any): string {
  const msg = String(e?.message ?? e ?? '');
  if (/Failed to fetch|NetworkError|Network request failed|fetch failed|ERR_INTERNET|Load failed/i.test(msg)) return 'offline';
  const m = msg.match(/^[a-z_]+$/); return m ? m[0] : msg;
}

/** Shrink a one-line Showdown picker label that runs longer in other languages (English size unchanged). */
export function pickerLabelSize(label: string, base = 12, min = 8, fits = 15): number {
  return label.length <= fits ? base : Math.max(min, Math.round((base * fits * 10) / label.length) / 10);
}
