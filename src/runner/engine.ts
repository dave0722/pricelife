/**
 * ROAD TO RICHES RUNNER (t1076u) - Stage 2: the ONE shared runner core (pure, no three.js, unit-testable).
 * Owns the round (questions, lives, coins, distance, districts, modes used, power-ups) and the height-aware spawner.
 * Movement itself stays in the existing World physics (physics.ts stepFoot/stepCar, flight.ts stepFlight); the scene
 * feeds this core the player's real world-space pose every frame and the core answers what spawns / what was hit.
 * Switching foot <-> car <-> aircraft only changes the MoverShape; the round object is never reset.
 */
import type { DistrictId } from '../world/districts';
import { sampleRoute, type RunnerRoute } from './route';

export type MoveMode = 'foot' | 'ground' | 'heli' | 'plane';
export interface MoverShape { mode: MoveMode; hw: number; hl: number; h: number }
/** mode detection from the existing vehicle record (null = on foot); dims come from the vehicle's real footprint */
export function moverFor(v: { fly?: boolean; hover?: boolean; id?: string; file?: string } | null, dims?: { w: number; l: number; h: number }): MoverShape {
  if (!v) return { mode: 'foot', hw: 0.35, hl: 0.35, h: 1.8 };
  const air = !!v.fly || !!v.hover; const vtol = !!v.hover || /heli|dropship|chinook/i.test(String(v.id) + ' ' + String(v.file));
  const d = dims ?? { w: 2, l: 4.4, h: 1.5 };
  return { mode: air ? (vtol ? 'heli' : 'plane') : 'ground', hw: d.w / 2, hl: d.l / 2, h: d.h };
}

export const RUN_QUESTIONS = 10, RUN_LIVES = 3;
export const Q_GAP_MIN_S = 10, Q_GAP_MAX_S = 30;
/** minimum reaction time before a spawned obstacle reaches the player (s) */
export const REACT_S = 1.6;

export type PowerId = 'magnet' | 'shield' | 'mult' | 'speed' | 'second' | 'stab' | 'grip';
export const POWER_S: Record<PowerId, number> = { magnet: 10, shield: 0, mult: 12, speed: 8, second: 0, stab: 12, grip: 12 };

export interface Round {
  seed: number; active: number; distance: number; s: number; lives: number; coins: number; coinValue: number; hits: number;
  collected: number; answered: number; correct: number; streak: number; bestStreak: number; items: string[]; picks: number[];
  districts: DistrictId[]; modes: MoveMode[]; powers: Partial<Record<PowerId, number>>; nextQAt: number; qOut: boolean;
  state: 'run' | 'question' | 'finale' | 'done' | 'over'; finaleLeft: number;
}
export function rngOf(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function newRound(seed: number): Round {
  const r = rngOf(seed);
  return { seed, active: 0, distance: 0, s: 0, lives: RUN_LIVES, coins: 0, coinValue: 0, hits: 0, collected: 0, answered: 0, correct: 0, streak: 0, bestStreak: 0, items: [], picks: [],
    districts: [], modes: [], powers: {}, nextQAt: Q_GAP_MIN_S + r() * (Q_GAP_MAX_S - Q_GAP_MIN_S), qOut: false, state: 'run', finaleLeft: 0 };
}
/** advance ACTIVE gameplay time only (never called while a question is open: the spawn timer is paused there) */
export function tickRound(R: Round, dt: number, s: number, d: DistrictId, mode: MoveMode): void {
  if (R.state !== 'run' && R.state !== 'finale') return;
  R.active += dt; R.distance += Math.max(0, s - R.s); R.s = Math.max(R.s, s);
  if (!R.districts.includes(d)) R.districts.push(d); if (!R.modes.includes(mode)) R.modes.push(mode);
  for (const k of Object.keys(R.powers) as PowerId[]) { if (POWER_S[k] > 0) { R.powers[k]! -= dt; if (R.powers[k]! <= 0) delete R.powers[k]; } }
  if (R.state === 'finale') { R.finaleLeft -= dt; if (R.finaleLeft <= 0) R.state = 'done'; }
}
/** true once per interval: the scene then places ONE question mark ahead (player chooses whether to take it) */
export function questionDue(R: Round): boolean { return R.state === 'run' && !R.qOut && R.answered < RUN_QUESTIONS && R.active >= R.nextQAt; }
export function markSpawned(R: Round) { R.qOut = true; }
/** an ignored mark passed behind / out of reach: re-arm the 10-30 s interval from now */
export function markMissed(R: Round) { R.qOut = false; R.nextQAt = R.active + gap(R); }
function gap(R: Round) { const r = rngOf(R.seed + R.answered * 7919 + Math.floor(R.active * 10)); return Q_GAP_MIN_S + r() * (Q_GAP_MAX_S - Q_GAP_MIN_S); }
export function openQuestion(R: Round) { if (R.state === 'run') { R.state = 'question'; R.collected++; R.qOut = false; } }
/** answer = the USD option picked (sent as the pick to lb_road_submit, which scores it against the real price server-side) */
export function answerQuestion(R: Round, itemId: string, pick: number, price: number): boolean {
  const ok = Math.abs(pick - price) < 0.005; R.items.push(itemId); R.picks.push(pick); R.answered++;
  if (ok) { R.correct++; R.streak++; R.bestStreak = Math.max(R.bestStreak, R.streak); } else R.streak = 0;
  R.state = R.answered >= RUN_QUESTIONS ? 'finale' : 'run'; if (R.state === 'finale') R.finaleLeft = 6; else R.nextQAt = R.active + gap(R);
  return ok;
}
/** a typed-price answer scored by RR's own question system (game/state.ts submitGuess / timeoutQuestion): logs the item + typed pick
 *  for lb_road_submit, counts a right answer the way Classic does (not way off) and, as in Classic, a way-off answer or a timeout costs a life */
export function answerPrice(R: Round, itemId: string, pick: number | null, wayOff: boolean): void {
  R.items.push(itemId); R.picks.push(pick as any); R.answered++;
  if (!wayOff) { R.correct++; R.streak++; R.bestStreak = Math.max(R.bestStreak, R.streak); } else { R.streak = 0; R.lives--; }
  if (R.lives <= 0) { R.state = 'over'; return; }
  R.state = R.answered >= RUN_QUESTIONS ? 'finale' : 'run'; if (R.state === 'finale') R.finaleLeft = 6; else R.nextQAt = R.active + gap(R);
}
/** one valid obstacle hit: shield absorbs, Second Chance saves a fatal hit; wrong answers never cost lives */
export function hitObstacle(R: Round): 'shield' | 'saved' | 'life' | 'over' {
  R.hits++;
  if (R.powers.shield != null) { delete R.powers.shield; return 'shield'; }
  if (R.lives <= 1 && R.powers.second != null) { delete R.powers.second; return 'saved'; }
  R.lives--; if (R.lives <= 0) { R.state = 'over'; return 'over'; } return 'life';
}
export function addCoin(R: Round, value: number) { R.coins++; R.coinValue += value * (R.powers.mult != null ? 2 : 1); }
export function givePower(R: Round, p: PowerId) { R.powers[p] = POWER_S[p] > 0 ? POWER_S[p] : 1; }
/** payable = finished all 10 (incomplete runs are not paid: spec 16/17) */
export const payable = (R: Round) => (R.state === 'done' || R.state === 'finale') && R.answered === RUN_QUESTIONS && R.items.length === RUN_QUESTIONS;

// ------------------------------------------------------------------ height-aware spawning + world-space collision
export type ObKind = 'jump' | 'slide' | 'lane' | 'block' | 'air';
export interface Spawn { kind: 'coin' | 'qmark' | 'power' | 'obstacle'; ob?: ObKind; x: number; y: number; z: number; s: number; off: number; r: number; hw: number; hl: number; h0: number; h1: number }
export interface Corridor { mode: MoveMode; ground: number; alt: number; roadHalf: number; speed: number }
/** foot: lanes -2.2/0/+2.2; jump obstacles 0..0.7 m, slide bars 1.1..2.6 m; coins at 0.9 m or jump height 2.0 m.
 *  ground vehicle: collectibles at 1.0-1.4 m, obstacles full height, lateral gap >= vehicle width + 0.8 m.
 *  air: three altitude bands around the current altitude (low/mid/high), never below ground + 6 m. */
export const LANES = [-2.2, 0, 2.2];
export function placeAhead(route: RunnerRoute, c: Corridor, me: MoverShape, s0: number, rnd: () => number, kind: Spawn['kind']): Spawn | null {
  const lead = Math.max(c.speed * REACT_S, 18) + rnd() * 30; const s = s0 + lead; if (s > route.length - 5) return null;
  const p = sampleRoute(route, s); const nx = -p.tz, nz = p.tx; const ground = p.y;
  let off = 0, y = ground + 1, ob: ObKind | undefined, h0 = 0, h1 = 1.2, hw = 0.6, hl = 0.6, r = 1.1;
  if (c.mode === 'foot') {
    off = LANES[Math.floor(rnd() * 3)];
    if (kind === 'obstacle') { const k = rnd(); ob = k < 0.4 ? 'jump' : k < 0.7 ? 'slide' : 'lane'; hw = 1.0; hl = 0.5;
      if (ob === 'jump') { h0 = 0; h1 = 0.7; } else if (ob === 'slide') { h0 = 1.1; h1 = 2.6; } else { h0 = 0; h1 = 2.4; } y = ground + (h0 + h1) / 2; }
    else { y = ground + (rnd() < 0.3 ? 2.0 : 0.9); }
  } else if (c.mode === 'ground') {
    const half = Math.max(2.5, c.roadHalf - me.hw - 0.4); off = (rnd() * 2 - 1) * half;
    if (kind === 'obstacle') { ob = 'block'; hw = 1.1; hl = 2.2; h0 = 0; h1 = 2.2; y = ground + 1.1;
      // keep a gap wider than this vehicle on at least one side of the obstacle
      const gapL = off - hw - -c.roadHalf, gapR = c.roadHalf - (off + hw); if (Math.max(gapL, gapR) < me.hw * 2 + 0.8) off = 0 > off ? c.roadHalf - hw - me.hw * 2 - 1 : -c.roadHalf + hw + me.hw * 2 + 1; }
    else y = ground + 1.0 + rnd() * 0.4;
  } else {
    const band = Math.floor(rnd() * 3) - 1; const lo = ground + 6; off = (rnd() * 2 - 1) * 14;
    y = Math.max(lo, c.alt + band * (8 + rnd() * 10));
    if (kind === 'obstacle') { ob = 'air'; hw = 3 + rnd() * 4; hl = 1.5; h0 = y - 3; h1 = y + 3; r = 3; }
  }
  if (kind === 'qmark') r = c.mode === 'foot' ? 1.3 : c.mode === 'ground' ? 2.2 : 3.2;
  if (kind === 'power') r = c.mode === 'foot' ? 1.2 : 2.4;
  return { kind, ob, x: p.x + nx * off, z: p.z + nz * off, y, s, off, r, hw, hl, h0: ob ? ground + h0 : y - r, h1: ob ? (c.mode === 'plane' || c.mode === 'heli' ? h1 : ground + h1) : y + r };
}
/** collectible pickup: true 3D distance from the mover's centre (not screen-space) */
export function touches(sp: Spawn, px: number, py: number, pz: number, me: MoverShape, magnet = 0): boolean {
  const reach = sp.r + Math.max(me.hw, me.mode === 'foot' ? 0.4 : me.hw) + magnet;
  return (sp.x - px) ** 2 + (sp.y - py) ** 2 + (sp.z - pz) ** 2 <= reach * reach;
}
/** swept pickup: distance from the collectible to the mover's path this frame (prev -> now), not just the end point */
export function touchesSwept(sp: Spawn, ax: number, ay: number, az: number, bx: number, by: number, bz: number, me: MoverShape, magnet = 0): boolean {
  const dx = bx - ax, dy = by - ay, dz = bz - az; const L2 = dx * dx + dy * dy + dz * dz; let t = L2 > 1e-9 ? ((sp.x - ax) * dx + (sp.y - ay) * dy + (sp.z - az) * dz) / L2 : 0; t = Math.max(0, Math.min(1, t));
  return touches(sp, ax + dx * t, ay + dy * t, az + dz * t, me, magnet);
}
/** obstacle hit: route-frame box overlap (lateral off + along-route s) AND vertical overlap with the mover's real height span */
export function collides(sp: Spawn, s: number, off: number, feetY: number, me: MoverShape, sliding = false, sPrev = s): boolean {
  // swept along the route: a long frame (low FPS) cannot step over an obstacle
  const lo = Math.min(sPrev, s) - (sp.hl + me.hl), hi = Math.max(sPrev, s) + (sp.hl + me.hl); if (sp.s < lo || sp.s > hi) return false; if (Math.abs(sp.off - off) > sp.hw + me.hw) return false;
  const top = feetY + (me.mode === 'foot' && sliding ? 0.8 : me.h); return feetY < sp.h1 && top > sp.h0;
}
/** an avoidance manoeuvre exists for this obstacle given the mover (stage-7 rule; impossible patterns are rejected) */
export function avoidable(sp: Spawn, me: MoverShape, others: Spawn[]): boolean {
  if (me.mode === 'foot') { if (sp.ob === 'jump' || sp.ob === 'slide') return true; // jump/slide always possible
    const near = others.filter((o) => o.kind === 'obstacle' && Math.abs(o.s - sp.s) < 6); const blocked = new Set(near.concat(sp).filter((o) => o.ob === 'lane').map((o) => o.off)); return blocked.size < 3; }
  if (me.mode === 'ground') { const near = others.filter((o) => o.kind === 'obstacle' && Math.abs(o.s - sp.s) < 10); return near.length < 2; }
  return true; // aircraft: above / below / beside always exists within the corridor (obstacles are 6 m tall, bands 8-18 m apart)
}
