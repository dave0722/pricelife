/**
 * CITY RUN CORE - the Road to Riches runner's round rules (src/runner/engine.ts on rr-runner / rr-gfx), carried over unchanged
 * for City Run: 3 lives, coins, the foot power-ups (magnet, shield, 2x coins, speed, second chance), obstacle hits
 * (a shield absorbs one, Second Chance saves a fatal one), and RR's obstacle colliders. Pure, no three.js.
 */
export const RUN_LIVES = 3;
export type PowerId = 'magnet' | 'shield' | 'mult' | 'speed' | 'second';
export const POWER_S: Record<PowerId, number> = { magnet: 10, shield: 0, mult: 12, speed: 8, second: 0 };
export const FOOT_POWERS: PowerId[] = ['magnet', 'shield', 'mult', 'speed', 'second'];
export const POWER_LABEL: Record<PowerId, string> = { magnet: 'MAGNET', shield: 'SHIELD', mult: '2X COINS', speed: 'SPEED', second: 'SECOND CHANCE' };
export const POWER_COL: Record<PowerId, string> = { magnet: '#FF5A7A', shield: '#31D5FF', mult: '#FFC84A', speed: '#7CFF6B', second: '#FF3F7A' };
/** RR foot obstacles: jump 0..0.78 m (barriers / cone lines), slide 1.08..2.5 m (LOW CLEARANCE gantry), block 0..2.2 m (road closure), car 0..1.45 m (stopped car: change lane) */
export type ObKind = 'jump' | 'slide' | 'block' | 'car';
export const OB_SPAN: Record<ObKind, [number, number]> = { jump: [0, 0.78], slide: [1.08, 2.5], block: [0, 2.2], car: [0, 1.45] };
export const OB_HL: Record<ObKind, number> = { jump: 0.2, slide: 0.2, block: 0.5, car: 2.15 };

export interface Round { active: number; lives: number; coins: number; coinValue: number; hits: number; powers: Partial<Record<PowerId, number>>; state: 'run' | 'over' }
export function newRound(): Round { return { active: 0, lives: RUN_LIVES, coins: 0, coinValue: 0, hits: 0, powers: {}, state: 'run' }; }
export function tickRound(R: Round, dt: number) {
  if (R.state !== 'run') return; R.active += dt;
  for (const k of Object.keys(R.powers) as PowerId[]) { if (POWER_S[k] > 0) { R.powers[k]! -= dt; if (R.powers[k]! <= 0) delete R.powers[k]; } }
}
/** one valid obstacle hit: shield absorbs, Second Chance saves a fatal hit */
export function hitObstacle(R: Round): 'shield' | 'saved' | 'life' | 'over' {
  R.hits++;
  if (R.powers.shield != null) { delete R.powers.shield; return 'shield'; }
  if (R.lives <= 1 && R.powers.second != null) { delete R.powers.second; return 'saved'; }
  R.lives--; if (R.lives <= 0) { R.state = 'over'; return 'over'; } return 'life';
}
export function addCoin(R: Round, value: number) { R.coins++; R.coinValue += value * (R.powers.mult != null ? 2 : 1); }
export function givePower(R: Round, p: PowerId) { R.powers[p] = POWER_S[p] > 0 ? POWER_S[p] : 1; }
/** the lanes still open in a row (RR rule: a row always leaves at least one lane passable) */
export function rowPassable(blocked: number[], nLanes = 3) { return new Set(blocked).size < nLanes; }
