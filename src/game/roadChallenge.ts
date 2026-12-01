/**
 * Road to Riches friend challenge (Nov 29 2026). Pure URL, no database:
 *   /challenge?r=<seed>&i=<10 item codes>&v=<ride>&p=<power><time>&s=<challenge score>&n=<name>
 * - the 10 items come from the link (the challenger's own run), in order;
 * - every drive's coin layout and boost-coin roll follow from the seed (drive k uses roadDriveRng(seed, k));
 * - the friend drives the challenger's ride at the challenger's Power / Time levels, lent for that run only, so speed,
 *   coin spacing and drive length match; the cash value of a coin still follows each player's own wealth (it only
 *   affects their payout, never the score).
 * SCORE (David, t814u: "base it on how close they were"): out of 1000, wealth / ride / tier free:
 *   700 x average price accuracy over the 10 questions (1 - % off, floored at 0; unanswered or timed out = 0)
 * + 300 x share of the coins reached that were collected.
 */
import { ROAD_POOL_ITEMS } from '../road/items';
import { MPH_RANGE, type RideId } from '../road/road';
import { mulberry32 } from './rng';
import { sanitizeName } from './share';

export interface RoadChallenge { seed: number; items: string[]; ride: RideId; engine: number; time: number; points: number | null; name: string | null }
export const ROAD_SCORE_MAX = 1000;

const RIDES = Object.keys(MPH_RANGE) as RideId[];
const POOL_IDS = ROAD_POOL_ITEMS.map((i) => i.id);

export function roadItemCode(ids: readonly string[]): string | null {
  let out = '';
  for (const id of ids) { const k = POOL_IDS.indexOf(id); if (k < 0) return null; out += k.toString(36).padStart(3, '0'); }
  return out;
}
export function roadItemsFromCode(code: string): string[] | null {
  if (!/^[0-9a-z]+$/.test(code) || code.length % 3 !== 0 || code.length > 60) return null;
  const out: string[] = [];
  for (let i = 0; i < code.length; i += 3) { const id = POOL_IDS[parseInt(code.slice(i, i + 3), 36)]; if (!id || out.includes(id)) return null; out.push(id); }
  return out;
}

export function roadChallengeLink(base: string, c: RoadChallenge): string | null {
  const code = roadItemCode(c.items); if (!code) return null;
  const q = new URLSearchParams({ r: (c.seed >>> 0).toString(36), i: code, v: c.ride, p: `${clampLvl(c.engine)}${clampLvl(c.time)}` });
  if (c.points != null) q.set('s', String(Math.max(0, Math.min(ROAD_SCORE_MAX, Math.round(c.points)))));
  const n = sanitizeName(c.name); if (n && n !== 'You') q.set('n', n);
  return `${base.split('?')[0].split('#')[0]}?${q.toString()}`;
}
const clampLvl = (v: number) => Math.max(0, Math.min(5, Math.floor(Number(v) || 0)));

export type RoadParseResult = { ok: true; challenge: RoadChallenge } | { ok: false; reason: 'none' | 'invalid' };
export function parseRoadChallenge(search: string): RoadParseResult {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const raw = q.get('r'); if (raw == null) return { ok: false, reason: 'none' };
  if (!/^[0-9a-z]{1,7}$/.test(raw)) return { ok: false, reason: 'invalid' };
  const seed = parseInt(raw, 36); if (!(seed >= 0 && seed <= 0xffffffff)) return { ok: false, reason: 'invalid' };
  const items = roadItemsFromCode(q.get('i') ?? ''); if (!items || items.length < 1) return { ok: false, reason: 'invalid' };
  const ride = q.get('v') as RideId; if (!RIDES.includes(ride)) return { ok: false, reason: 'invalid' };
  const p = q.get('p') ?? '00'; if (!/^[0-5]{2}$/.test(p)) return { ok: false, reason: 'invalid' };
  const sRaw = q.get('s'); const points = sRaw != null && /^\d{1,4}$/.test(sRaw) && Number(sRaw) <= ROAD_SCORE_MAX ? Number(sRaw) : null;
  return { ok: true, challenge: { seed, items, ride, engine: Number(p[0]), time: Number(p[1]), points, name: sanitizeName(q.get('n')) } };
}

/** Drive k's RNG (coin layout + boost-coin roll) for road seed `seed`. */
export function roadDriveRng(seed: number, k: number): () => number {
  return mulberry32((Math.imul((seed >>> 0) ^ 0x5bd1e995, 0x27d4eb2f) + Math.imul(k + 7, 0x165667b1)) >>> 0);
}

export interface RoadScore { score: number; accuracy: number; avgOff: number | null; coins: number; passed: number }
/** Skill score from the run's own guesses (pctOff per question) and coins collected / reached. */
export function roadChallengeScore(guesses: readonly { pctOff?: number | null; timedOut?: boolean }[], total: number, coins: number, passed: number): RoadScore {
  const n = Math.max(1, total);
  let acc = 0; let offSum = 0; let offN = 0;
  for (const g of guesses.slice(0, n)) {
    const off = g.timedOut || g.pctOff == null ? 100 : Math.max(0, g.pctOff);
    acc += Math.max(0, 1 - off / 100); offSum += Math.min(off, 999); offN++;
  }
  const accuracy = acc / n;
  const share = passed > 0 ? Math.min(1, Math.max(0, coins) / passed) : 0;
  return { score: Math.round(700 * accuracy + 300 * share), accuracy, avgOff: offN ? offSum / offN : null, coins: Math.max(0, coins), passed: Math.max(0, passed) };
}
export function roadScoreLine(s: RoadScore, fmt: (k: string, v: Record<string, any>) => string): string {
  const off = s.avgOff == null ? null : fmt('Avg {n}% off', { n: Math.round(s.avgOff) });
  const coins = fmt('{a}/{b} coins', { a: s.coins, b: s.passed });
  return off ? `${off} · ${coins}` : coins;
}

/** Challenge links this device has already finished (local storage only, never sent): a replay pays no wealth. */
const DONE_KEY = 'pricelife.challenges.done.v1';
let mem: string[] | null = null;
function load(): string[] {
  if (mem) return mem;
  try { const v = typeof localStorage !== 'undefined' ? localStorage.getItem(DONE_KEY) : null; const a = v ? JSON.parse(v) : []; mem = Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(-300) : []; } catch { mem = []; }
  return mem!;
}
export function challengeDone(key: string): boolean { return load().includes(key); }
export function markChallengeDone(key: string): void {
  const a = load(); if (a.includes(key)) return;
  mem = [...a, key].slice(-300);
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(DONE_KEY, JSON.stringify(mem)); } catch {}
}
export const holDoneKey = (seed: number) => `h:${seed >>> 0}`;
export const roadDoneKey = (seed: number) => `r:${seed >>> 0}`;
