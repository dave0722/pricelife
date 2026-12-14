/**
 * PRICELIFE WORLD speedway: the one place for the race rules and numbers (David t1025u / t1026u): formats, prize table,
 * anti-farming, AI personalities. One AI pace (the former Easy profile) for every format; difficulty is not shown in the UI.
 * Pure data + tiny helpers (no React, no three.js).
 */
import { payFor } from './economy';
export type RaceFormat = 'sprint' | 'circuit' | 'championship';
export type Difficulty = 'easy' | 'normal' | 'hard';
export const RACE_FORMAT_ORDER: RaceFormat[] = ['sprint', 'circuit', 'championship'];
export const DIFFICULTY_ORDER: Difficulty[] = ['easy', 'normal', 'hard'];
export const AI_COUNT = 5;

/** Prod switch. false = the live app does NOT pay race money from the client (shows "rewards coming soon"): the client never
 *  writes wealth. Flip to true ONLY after supabase/migrations/20261205120000_world_race.sql is applied live (then every payout goes
 *  through lb_world_race_claim, exactly like the Price Hunt / Delivery rewards). Preview builds always use the local ledger. */
export const WORLD_RACE_SERVER = true;

export interface FormatDef { id: RaceFormat; name: string; laps: number; blurb: string; /** needs the Circuit podium */ locked?: boolean; /** grid slot (0 = pole) the player starts in */ playerSlot: number }
export const RACE_FORMATS: Record<RaceFormat, FormatDef> = {
  sprint: { id: 'sprint', name: 'Sprint', laps: 1, blurb: 'One flat-out lap against five rivals.', playerSlot: 4 },
  circuit: { id: 'circuit', name: 'Circuit Race', laps: 3, blurb: 'Three laps. Tyres, braking, overtakes.', playerSlot: 5 },
  championship: { id: 'championship', name: 'Championship', laps: 5, blurb: 'Five laps against five rivals.', locked: true, playerSlot: 5 },
};

/** Prize table in WORLD POINTS (t1055u: prizes scale with wealth), per format: [1st, 2nd, 3rd, any other valid finish]. The dollars are
 *  never in this table: points are paid through the same fortune-based rate as Price Hunts and Deliveries (payFor in economy.ts =
 *  1000 x the price game's $/point x World 25%), so a prize grows with the player's wealth and counts against the 600 points/day cap.
 *  Sizing: a delivery pays 99-399 points (median ~270), a hunt 3-300; a Championship win (320) sits just under the biggest delivery,
 *  a Circuit win (160) is about half a typical delivery, a Sprint win (60) about a quarter. Mirrors world.race_formats.pts_* (server). */
export const RACE_POINTS: Record<RaceFormat, [number, number, number, number]> = {
  sprint: [60, 40, 25, 8],
  circuit: [160, 100, 60, 16],
  championship: [320, 200, 120, 32],
};
/** Anti-farming: paid races per New York day; the first FULL_PER_DAY pay in full, the next HALF_PER_DAY at 50%, then 25%. */
export const FULL_PER_DAY = 6, HALF_PER_DAY = 6, HALF_MUL = 0.5, FLOOR_MUL = 0.25;
export function farmFactor(paidToday: number): number { return paidToday < FULL_PER_DAY ? 1 : paidToday < FULL_PER_DAY + HALF_PER_DAY ? HALF_MUL : FLOOR_MUL; }
export const pointsFor = (f: RaceFormat, place: number): number => RACE_POINTS[f][place >= 1 && place <= 3 ? place - 1 : 3];
/** the points a valid finish earns: the table x the day's anti-farm factor, rounded to a whole point (server: round(base * factor)) */
export function racePoints(f: RaceFormat, place: number, paidToday: number): { base: number; factor: number; points: number } {
  const base = pointsFor(f, place); const factor = farmFactor(paidToday); return { base, factor, points: Math.round(base * factor) };
}
/** the dollars a valid finish is worth at this cash (before the day cap): the points through the fortune-based rate */
export function payoutFor(f: RaceFormat, place: number, paidToday: number, cash: number): { basePoints: number; factor: number; points: number; base: number; amount: number } {
  const r = racePoints(f, place, paidToday); return { basePoints: r.base, factor: r.factor, points: r.points, base: payFor(r.base, cash), amount: payFor(r.points, cash) };
}
/** the Championship opens after a podium in a Circuit Race */
export const unlocksChampionship = (f: RaceFormat, place: number) => f === 'circuit' && place <= 3;
/** a finish is only paid if it is physically plausible: not faster than this share of an ideal full-speed run */
export const MIN_TIME_SHARE = 0.55;
export const RESET_PENALTY_S = 3;
/** the vehicle must be a wheeled ground vehicle at least this fast (no bikes, boards, aircraft) */
export const MIN_RACE_TOP = 20;

export interface DiffDef { id: Difficulty; name: string; /** share of the car's top speed the AI aims for */ top: number; /** cornering comfort (m/s^2) */ aLat: number; /** brake effort share */ brake: number; /** mistakes per second */ mistakes: number; /** catch-up strength (+/- speed share when far behind / ahead of the player) */ rubber: number; reaction: [number, number]; blurb: string }
export const DIFFICULTIES: Record<Difficulty, DiffDef> = {
  easy: { id: 'easy', name: 'Easy', top: 0.9, aLat: 34, brake: 0.6, mistakes: 1 / 28, rubber: 0.05, reaction: [0.35, 0.8], blurb: 'Relaxed rivals who make mistakes.' },
  normal: { id: 'normal', name: 'Normal', top: 0.96, aLat: 54, brake: 0.72, mistakes: 1 / 75, rubber: 0.03, reaction: [0.2, 0.55], blurb: 'Clean racing. You must earn it.' },
  hard: { id: 'hard', name: 'Hard', top: 1.0, aLat: 85, brake: 0.85, mistakes: 1 / 240, rubber: 0.012, reaction: [0.1, 0.32], blurb: 'Sharp lines, late braking, few errors.' },
};
/** the one AI pace every format uses (the former Easy profile). Not labelled in the UI. */
export const RACE_AI: DiffDef = DIFFICULTIES.easy;

export interface Personality { id: string; name: string; tag: string; color: string; /** closer passing, holds its line */ aggr: number; /** brake effort factor */ brake: number; /** how much of the track the line uses */ line: number; /** mistake rate factor */ err: number; /** pace factor */ pace: number; /** launch reaction factor */ launch: number }
export const PERSONALITIES: Personality[] = [
  { id: 'vega', name: 'Vega Cross', tag: 'Aggressive', color: '#FF3FD0', aggr: 1, brake: 1.08, line: 1, err: 1.3, pace: 1.0, launch: 0.9 },
  { id: 'rook', name: 'Rook Mason', tag: 'Cautious', color: '#22E6FF', aggr: 0.2, brake: 0.9, line: 0.8, err: 0.5, pace: 0.985, launch: 1.2 },
  { id: 'nova', name: 'Nova Pike', tag: 'Balanced', color: '#B07BFF', aggr: 0.55, brake: 1.0, line: 0.95, err: 0.9, pace: 1.0, launch: 1.0 },
  { id: 'dash', name: 'Dash Kelly', tag: 'Fast starter', color: '#FFD23F', aggr: 0.75, brake: 1.0, line: 0.9, err: 1.1, pace: 0.995, launch: 0.6 },
  { id: 'echo', name: 'Echo Lane', tag: 'Consistent', color: '#4CD07D', aggr: 0.4, brake: 1.02, line: 1, err: 0.35, pace: 1.0, launch: 1.1 },
];
export const fmtRaceTime = (sec: number): string => { if (!Number.isFinite(sec)) return '--'; const m = Math.floor(sec / 60); const s = sec - m * 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; };
export const ordinal = (n: number): string => { const m = n % 100; if (m >= 11 && m <= 13) return `${n}th`; return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`; };
