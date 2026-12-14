/**
 * PRICELIFE WORLD speedway records (David t1025u): personal bests, best lap, totals and the local track leaderboard.
 * On THIS device only (localStorage, keyed apart from the wallet); nothing here is money (prizes live in the ledger) and
 * nothing is ever invented: the local board holds only the player's own finished races. ?unlockAll sessions never save.
 */
import { UNLOCK_ALL } from '../config/preview';
import type { RaceFormat, Difficulty } from './raceConfig';

const KEY = 'pl.world.race.v1';
export interface RaceRec { id: string; at: number; format: RaceFormat; /** present on older saves; no longer used or shown */ difficulty?: Difficulty; place: number; total: number; bestLap: number | null; prize: number; vehicle: string }
export interface RaceSave {
  v: 1; champ: boolean;
  best: Partial<Record<RaceFormat, { total: number; difficulty?: Difficulty; at: number; vehicle: string }>>;
  bestLap: { time: number; format: RaceFormat; at: number; vehicle: string } | null;
  stats: { races: number; wins: number; podiums: number; earned: number; bestPlace: number | null; seconds: number; champWins?: number };
  /** local leaderboard: your ten fastest valid finishes per format (never other people) */
  board: Partial<Record<RaceFormat, RaceRec[]>>;
  history: RaceRec[];
}
export const newRaceSave = (): RaceSave => ({ v: 1, champ: false, best: {}, bestLap: null, stats: { races: 0, wins: 0, podiums: 0, earned: 0, bestPlace: null, seconds: 0 }, board: {}, history: [] });
const ls = (): Storage | null => { try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; } };
export function loadRaces(): RaceSave {
  try { const v = JSON.parse(ls()?.getItem(KEY) ?? 'null'); if (v && v.v === 1 && v.stats) return { ...newRaceSave(), ...v }; } catch { /* ignore */ } return newRaceSave();
}
export function saveRaces(s: RaceSave) { if (UNLOCK_ALL) return; try { ls()?.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ } }
export const championshipOpen = (s: RaceSave) => s.champ || UNLOCK_ALL;
export interface RecordResult { save: RaceSave; newBest: boolean; previousBest: number | null; newBestLap: boolean; previousBestLap: number | null; unlockedChampionship: boolean }
/** book a finished race (valid or not: stats count every finish, the board and bests only valid ones) */
export function recordRace(s: RaceSave, r: RaceRec, valid: boolean, unlocksChamp: boolean): RecordResult {
  const prev = s.best[r.format]?.total ?? null; const newBest = valid && (prev == null || r.total < prev);
  const pbl = s.bestLap?.time ?? null; const newBestLap = valid && r.bestLap != null && (pbl == null || r.bestLap < pbl);
  const board = [...(s.board[r.format] ?? []), ...(valid ? [r] : [])].sort((a, b) => a.total - b.total).slice(0, 10);
  const next: RaceSave = { ...s, champ: s.champ || (valid && unlocksChamp),
    best: newBest ? { ...s.best, [r.format]: { total: r.total, difficulty: r.difficulty, at: r.at, vehicle: r.vehicle } } : s.best,
    bestLap: newBestLap ? { time: r.bestLap as number, format: r.format, at: r.at, vehicle: r.vehicle } : s.bestLap,
    stats: { races: s.stats.races + 1, wins: s.stats.wins + (r.place === 1 ? 1 : 0), podiums: s.stats.podiums + (r.place <= 3 ? 1 : 0), earned: s.stats.earned + r.prize, bestPlace: s.stats.bestPlace == null ? r.place : Math.min(s.stats.bestPlace, r.place), seconds: s.stats.seconds + r.total, champWins: (s.stats.champWins ?? 0) + (valid && r.place === 1 && r.format === 'championship' ? 1 : 0) },
    board: { ...s.board, [r.format]: board }, history: [r, ...s.history].slice(0, 30) };
  return { save: next, newBest, previousBest: prev, newBestLap, previousBestLap: pbl, unlockedChampionship: !s.champ && next.champ };
}
