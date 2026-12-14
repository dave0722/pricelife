/**
 * Daily numbering, the spoiler-free share card, "challenge a friend" links, and 1v1 Showdown share text.
 * Pure + client-side only: a challenge link just names a daily set (its New York date) plus the sender's
 * score, so the friend plays the exact same items and options (7 for v1 dailies, 10 from 2026-11-20).
 * Future sets are rejected so links can't be used to peek ahead.
 */
import { dayNumber, addDays } from './time';
import type { LadderRungMark } from './ladderRules';
export type { LadderRungMark };
import { maxPointsFor } from './scoring';
import { dailyLength } from './daily';
import { t } from '../i18n';

/** Public site URL used on every share card (no trailing slash). */
export const SITE_URL = 'https://pricelife.app'; // results-screen share + challenge links (profile-fix)
/** The always-visible Share button on Home (David, Nov 22 2026 9:23 PM): the game's own domain, plain (no tracking tags). */
export const APP_SHARE_URL = 'https://pricelife.app';
export const APP_SHARE_LINE = t('Guess the price before time runs out. Can you beat me?');

/** Day #1 of PriceLife (archive starts here). */
export const LAUNCH_DATE = '2026-11-01';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function dailyNumber(dateKey: string): number {
  return dayNumber(dateKey) - dayNumber(LAUNCH_DATE) + 1;
}
export function dateForNumber(n: number): string {
  return addDays(LAUNCH_DATE, n - 1);
}
export function isValidDateKey(k: unknown): k is string {
  if (typeof k !== 'string' || !DATE_RE.test(k)) return false;
  const [y, m, d] = k.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Past daily sets available in the archive, newest first (today is the live daily, not archive). */
export function archiveDates(todayKey: string): string[] {
  const out: string[] = [];
  for (let n = dailyNumber(todayKey) - 1; n >= 1; n--) out.push(dateForNumber(n));
  return out;
}

export type Mark = 'right' | 'wrong' | 'timeout';
export const MARK_EMOJI: Record<Mark, string> = { right: '🟩', wrong: '🟥', timeout: '⬛' };

export interface ShareInput {
  date: string;
  mode: 'daily' | 'practice' | 'archive';
  marks: Mark[];
  points: number;
  /** kept for callers / on-screen summary; the spoiler-free card no longer includes streak, penalty, or vs */
  streak?: number;
  penalty?: number;
  link?: string | null;
  vs?: { name: string; points: number } | null;
}

function dailyTag(x: ShareInput): string {
  if (x.mode === 'practice') return 'Road to Riches'; // mode id 'practice' = Road to Riches (the Guess Game it replaced, David Nov 25 9:43 AM)
  const n = dailyNumber(x.date);
  return x.mode === 'archive' ? `Daily #${n} (archive)` : `Daily #${n}`;
}

/**
 * Wordle-style result card: title, one emoji row (no item names or prices), score/points, site URL.
 * Example:
 *   PriceLife Daily #19 💸
 *   🟩🟩🟥🟩🟩⬛🟩
 *   480/700
 *   https://pricelife.app
 */
export function shareCard(x: ShareInput): string {
  const squares = x.marks.map((m) => MARK_EMOJI[m]).join('');
  const link = (x.link && x.link.trim()) || SITE_URL;
  return [`PriceLife ${dailyTag(x)} 💸`, squares, `${x.points}/${maxPointsFor(x.marks.length)}`, link].join('\n');
}

/**
 * Daily Price Ladder share marks, one per rung (bottom/cheapest first):
 *  🟩 right spot (locked on its exact step), 🟨 one off (last placed one step away), 🟥 wrong.
 * Never includes item names or prices.
 */
export const LADDER_MARK_EMOJI: Record<LadderRungMark, string> = { right: '🟩', near: '🟨', wrong: '🟥' };
/** @deprecated kept so older tests/imports that mention the 3-try palette still typecheck; new cards use LADDER_MARK_EMOJI. */
export const LADDER_EMOJI = ['🟩', '🟨', '🟥'] as const;

/** Format a ladder time as M:SS (e.g. 0:42, 2:00). */
export function formatLadderTime(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Minimum real finishes today before we show "Better than X% of players today". */
export const LADDER_PERCENTILE_MIN = 20;

/** Percent of today's real ladder field this rank beats, or null when the sample is too small / unranked. */
export function ladderTodayPercentile(rank: number | null | undefined, count: number | null | undefined): number | null {
  if (rank == null || rank < 1 || count == null || count < LADDER_PERCENTILE_MIN) return null;
  const pct = Math.floor(((count - rank) / count) * 100);
  return pct > 0 ? pct : null;
}

export function ladderPercentileLine(pct: number): string {
  return t('Better than {pct}% of players today', { pct });
}

export interface LadderShareInput {
  number: number;
  marks: LadderRungMark[];
  /** Elapsed play time in ms (clock time, or 2:00 on a timeout). */
  timeMs?: number | null;
  streak?: number;
  /** Today's real Daily Ladder rank from lb_board / leaderboard.daily. Omit or null when unranked. */
  rank?: number | null;
  /** Wealth hashtag without the # (e.g. "Milly"). */
  tag?: string | null;
  link?: string | null;
}

export function ladderSquares(marks: readonly LadderRungMark[]): string {
  return marks.map((m) => LADDER_MARK_EMOJI[m]).join('');
}

/**
 * Wordle-style Ladder result text. Example:
 *   PriceLife Ladder #23 🪜 5/6
 *   🟩🟩🟩🟩🟨🟥
 *   ⏱ 0:42 · 🔥4
 *   #3 today · #Milly
 *   https://pricelife.app
 */
export function ladderShareCard(x: LadderShareInput): string {
  const right = x.marks.filter((m) => m === 'right').length;
  const total = x.marks.length || 6;
  const perfect = right === total && total > 0;
  const lines = [`PriceLife Ladder #${x.number} 🪜 ${right}/${total}${perfect ? ' 🏆' : ''}`, ladderSquares(x.marks)];
  const bits: string[] = [];
  if (x.timeMs != null && x.timeMs >= 0) bits.push(`⏱ ${formatLadderTime(x.timeMs)}`);
  if (x.streak && x.streak > 0) bits.push(`🔥${x.streak}`);
  if (bits.length) lines.push(bits.join(' · '));
  const ident: string[] = [];
  if (x.rank != null && x.rank > 0) ident.push(`#${x.rank} today`);
  const tag = (x.tag || '').replace(/^#/, '').trim();
  if (tag) ident.push(`#${tag}`);
  if (ident.length) lines.push(ident.join(' · '));
  lines.push((x.link && x.link.trim()) || SITE_URL);
  return lines.join('\n');
}

export type ShowdownOutcome = 'win' | 'loss' | 'tie';
export interface ShowdownShareInput {
  opponent: string;
  myPoints: number;
  theirPoints: number;
  outcome: ShowdownOutcome;
  link?: string | null;
  /** Higher or Lower 1v1: scores are right answers */
  mode?: 'price' | 'hol' | 'ride';
}

/**
 * 1v1 result text. Uses real names and points. En-dash between scores, like "655–570".
 * Win / lose / draw variants:
 *   PriceLife Showdown: I beat Sam 655–570 🏆
 *   PriceLife Showdown: I lost to Sam 570–655
 *   PriceLife Showdown: I tied Sam 570–570
 */
export function showdownShareCard(x: ShowdownShareInput): string {
  const opp = (x.opponent || t('a friend')).trim() || t('a friend');
  const score = `${x.myPoints}–${x.theirPoints}`;
  const title = x.mode === 'hol' ? 'PriceLife Higher or Lower 1v1' : x.mode === 'ride' ? 'PriceLife Road to Riches 1v1' : 'PriceLife Showdown';
  const head =
    x.outcome === 'win' ? `${title}: ${t('I beat {name}', { name: opp })} ${score} 🏆` :
    x.outcome === 'loss' ? `${title}: ${t('I lost to {name}', { name: opp })} ${score}` :
    `${title}: ${t('I tied {name}', { name: opp })} ${score}`;
  return [head, (x.link && x.link.trim()) || SITE_URL].join('\n');
}

export interface Challenge { date: string; points: number | null; name: string | null }

export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const n = raw.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 16);
  return n || null;
}

/** Build a challenge link for a set; `base` is the page URL without query (e.g. https://host/path/). */
export function challengeLink(base: string, c: Challenge): string {
  const q = new URLSearchParams({ c: c.date });
  if (c.points != null) q.set('s', String(c.points));
  const n = sanitizeName(c.name);
  if (n && n !== 'You') q.set('n', n);
  return `${base.split('?')[0].split('#')[0]}?${q.toString()}`;
}

export type ParseResult = { ok: true; challenge: Challenge } | { ok: false; reason: 'none' | 'invalid' | 'future' | 'too-old' };

/** Parse `?c=YYYY-MM-DD&s=580&n=Name` (or `?c=19` daily number). Never trusts the URL beyond these bounds. */
export function parseChallenge(search: string, todayKey: string): ParseResult {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = q.get('c');
  if (raw == null) return { ok: false, reason: 'none' };
  let date: string | null = null;
  if (/^\d{1,5}$/.test(raw)) date = dateForNumber(Number(raw));
  else if (isValidDateKey(raw)) date = raw;
  if (!date) return { ok: false, reason: 'invalid' };
  if (dayNumber(date) > dayNumber(todayKey)) return { ok: false, reason: 'future' };
  if (dayNumber(date) < dayNumber(LAUNCH_DATE)) return { ok: false, reason: 'too-old' };
  const sRaw = q.get('s');
  let points: number | null = null;
  if (sRaw != null && /^\d{1,4}$/.test(sRaw)) { const v = Number(sRaw); if (v >= 0 && v <= maxPointsFor(dailyLength(date))) points = Math.round(v / 10) * 10; }
  return { ok: true, challenge: { date, points, name: sanitizeName(q.get('n')) } };
}

/** Road to Riches result squares, one per question (best → miss), plus an empty square for questions not reached. */
export const ROAD_TIER_EMOJI: Record<string, string> = { legendary: '🟨', epic: '🟪', rare: '🟦', uncommon: '🟩', common: '⬜', miss: '🟥' };
export interface RoadShareInput { answered: number; total: number; lives: number; maxLives: number; earned: string; tiers: (string | null)[]; best: string | null; link: string }
/**
 * Share text for a finished Road run, in the Higher or Lower / Ladder style: no names, no tracking parameters.
 *   PriceLife · Road to Riches
 *   🛣️ 10/10 · ❤️❤️🖤 · +$64,000
 *   🟨🟪🟦🟦🟩⬜🟨🟦🟩🟥
 *   Best: LEGENDARY
 *   https://pricelife.app
 */
export function roadShareText(x: RoadShareInput): string {
  const hearts = '❤️'.repeat(Math.max(0, x.lives)) + '🖤'.repeat(Math.max(0, x.maxLives - x.lives));
  const squares = Array.from({ length: x.total }, (_, i) => (x.tiers[i] ? ROAD_TIER_EMOJI[x.tiers[i]!] ?? '⬛' : '⬛')).join('');
  return `PriceLife · Road to Riches\n🛣️ ${x.answered}/${x.total} · ${hearts} · +${x.earned}\n${squares}${x.best ? `\nBest: ${x.best}` : ''}\n${x.link}`;
}

/**
 * Higher or Lower friend challenge (Nov 29 2026): `?h=<seed base36>&s=<right answers>&n=<name>`. The seed fixes the whole
 * item chain (holRules.newHolRunSeeded), so the friend gets the exact same pairs. Pure URL: no accounts, no database.
 */
export interface HolChallenge { seed: number; points: number | null; name: string | null }
export const HOL_MAX_LINK_SCORE = 999;

export function holChallengeLink(base: string, c: HolChallenge): string {
  const q = new URLSearchParams({ h: (c.seed >>> 0).toString(36) });
  if (c.points != null) q.set('s', String(Math.max(0, Math.min(HOL_MAX_LINK_SCORE, Math.round(c.points)))));
  const n = sanitizeName(c.name);
  if (n && n !== 'You') q.set('n', n);
  return `${base.split('?')[0].split('#')[0]}?${q.toString()}`;
}

export type HolParseResult = { ok: true; challenge: HolChallenge } | { ok: false; reason: 'none' | 'invalid' };

export function parseHolChallenge(search: string): HolParseResult {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = q.get('h');
  if (raw == null) return { ok: false, reason: 'none' };
  if (!/^[0-9a-z]{1,7}$/.test(raw)) return { ok: false, reason: 'invalid' };
  const seed = parseInt(raw, 36);
  if (!Number.isFinite(seed) || seed < 0 || seed > 0xffffffff) return { ok: false, reason: 'invalid' };
  const sRaw = q.get('s');
  const points = sRaw != null && /^\d{1,3}$/.test(sRaw) ? Number(sRaw) : null;
  return { ok: true, challenge: { seed, points, name: sanitizeName(q.get('n')) } };
}

/** Head-to-head outcome from the player's side. */
export function h2hOutcome(me: number, them: number): ShowdownOutcome {
  return me > them ? 'win' : me < them ? 'loss' : 'tie';
}
