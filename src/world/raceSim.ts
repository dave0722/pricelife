/**
 * PRICELIFE WORLD speedway race engine (David t1025u). Pure TypeScript (no three.js / React): the same code runs in the
 * game and in the headless unit tests. Every AI driver is a real car: it runs the SAME `stepCar` (the player's physics, with
 * the player's current vehicle stats) and the SAME wall / car collisions (`collide`) at the SAME fixed 1/120 s step, and it is
 * driven only through DriveInput (throttle / steer / brake). It sees only what a driver sees: the track ahead and the cars
 * around it. Every format uses the same AI pace (RACE_AI); the physics stay the player's.
 *
 * Race flow: 'grid' (waiting for the player to stage) -> 'countdown' (5 lights, random hold, GREEN) -> 'racing' -> 'finished'.
 * Progress is tracked with `project` onto the centre line; a lap only counts when every checkpoint gate was passed in order.
 */
import { stepCar, collide, contact, newCar, newInput, STEP, type CarState, type DriveInput, type Collider } from './physics';
import type { WorldVehicle } from './vehicles';
import { track, project, sDelta, pointAt, HALF_W, WALL_OFF, type Slot } from './track';
import { RACE_AI, PERSONALITIES, RACE_FORMATS, MIN_RACE_TOP, MIN_TIME_SHARE, RESET_PENALTY_S, AI_COUNT, type Difficulty, type RaceFormat, type Personality } from './raceConfig';

export type Phase = 'grid' | 'countdown' | 'racing' | 'finished';
export type RaceEvent =
  | { e: 'light'; n: number } | { e: 'go' } | { e: 'gate'; id: string; seq: number } | { e: 'lap'; id: string; lap: number; time: number; best: boolean }
  | { e: 'finish'; id: string; t: number } | { e: 'hit'; id: string; impact: number } | { e: 'missed'; id: string } | { e: 'wrongway'; on: boolean } | { e: 'recover'; id: string };

export interface RCar {
  id: string; name: string; color: string; isPlayer: boolean; model: string; tag: string;
  car: CarState; vh: WorldVehicle; inp: DriveInput; hw: number; hl: number; slot: number;
  hint: number; lastS: number; cum: number; gateSeq: number; lap: number; lapStartT: number; lapTimes: number[]; bestLap: number | null;
  finished: boolean; finishT: number | null; penalty: number; lat: number; missed: boolean; wrongT: number; stuckT: number; hits: number;
  obb: Collider & { kind: 'obb' };
  ai: AiState | null;
}
interface AiState { pers: Personality; prof: Float32Array; line: Float32Array; reactT: number; latCmd: number; mistakeT: number; mistakeLat: number; nextMistake: number; decT: number; steerIn: number; thr: number; brake: boolean; statics: Collider[]; staticT: number; rnd: () => number; topF: number; paceBias: number; avoidLat: number; avoidT: number }

export interface RaceSetup {
  format: RaceFormat; /** ignored for AI (always RACE_AI); kept so old callers and records still type-check */ difficulty?: Difficulty; vehicle: WorldVehicle; seed: number; hw: number; hl: number;
  /** names / models of the opponents (AI_COUNT of them) */
  models?: string[];
  /** the physics colliders near a point (the scene's walls, buildings, parked cars); the sim adds the other racers itself */
  statics: (x: number, z: number, r: number) => Collider[];
  /** tests only: drive the player's car with the AI too (skill 0..1) */
  autoPlayer?: boolean;
}
const rngOf = (seed: number) => { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; };
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrapPi = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** is this vehicle allowed in a race? returns a reason or null */
export function raceVehicleProblem(v: WorldVehicle | undefined, mode: string, dead: boolean): string | null {
  if (!v || mode !== 'drive') return 'Get in a car to race';
  if (dead) return 'Your engine is wrecked: tow it first';
  if (v.foot || v.fly || v.hover) return 'Aircraft, hovercraft and on-foot rides cannot race';
  if (v.top < MIN_RACE_TOP) return 'This ride is too slow to race (a car is needed)';
  return null;
}
/** ideal (flat out, no mistakes) time for `laps` laps with this vehicle: sanity floor for the anti-cheat */
export const idealSeconds = (v: WorldVehicle, laps: number) => (track().length * laps) / v.top;

export class RaceSim {
  readonly setup: RaceSetup; readonly laps: number; readonly cars: RCar[] = []; readonly player: RCar; phase: Phase = 'grid'; t = 0; lights = 0;
  readonly gateTotal: number; readonly events: RaceEvent[] = [];
  private acc = 0; private cdT = 0; private goDelay = 1; private finalizeAt = -1; private rnd: () => number; private ngates: number; private statics: RaceSetup['statics'];
  result: { place: number; time: number; penalty: number; total: number; bestLap: number | null; lapTimes: number[]; valid: boolean; order: { id: string; name: string; place: number; time: number | null }[] } | null = null;

  constructor(setup: RaceSetup) {
    this.setup = setup; this.statics = setup.statics; const T = track(); this.ngates = T.gates.length; this.laps = RACE_FORMATS[setup.format].laps; this.gateTotal = this.laps * this.ngates;
    this.rnd = rngOf(setup.seed); const slotP = RACE_FORMATS[setup.format].playerSlot;
    const pers = [...PERSONALITIES]; const free = T.grid.map((_, i) => i).filter((i) => i !== slotP);
    this.player = this.mkCar('player', 'You', '#9BFF3D', true, setup.vehicle.id, slotP, setup.vehicle, null, 'You');
    this.cars.push(this.player);
    for (let k = 0; k < AI_COUNT; k++) { const p = pers[k % pers.length]; const vm = setup.models?.[k] ?? setup.vehicle.id; this.cars.push(this.mkCar(p.id, p.name, p.color, false, vm, free[k], setup.vehicle, p, p.tag)); }
    this.goDelay = 0.7 + this.rnd() * 1.1;
    if (setup.autoPlayer) this.player.ai = this.mkAi(null, this.player, 0.92);
  }
  private mkCar(id: string, name: string, color: string, isPlayer: boolean, model: string, slot: number, vh: WorldVehicle, pers: Personality | null, tag: string): RCar {
    const T = track(); const sl: Slot = T.grid[slot]; const car = newCar(sl.x, sl.z, sl.h); const pr = project(sl.x, sl.z);
    const c: RCar = { id, name, color, isPlayer, model, tag, car, vh, inp: newInput(), hw: this.setup.hw, hl: this.setup.hl, slot, hint: pr.i, lastS: pr.s, cum: sDelta(0, pr.s), gateSeq: 0, lap: 0, lapStartT: 0, lapTimes: [], bestLap: null, finished: false, finishT: null, penalty: 0, lat: pr.lat, missed: false, wrongT: 0, stuckT: 0, hits: 0,
      obb: { kind: 'obb', x: sl.x, z: sl.z, hx: this.setup.hw, hz: this.setup.hl, h: sl.h, id: 'car:' + id }, ai: null };
    if (pers) c.ai = this.mkAi(pers, c, 1);
    return c;
  }
  private mkAi(pers: Personality | null, c: RCar, skillMul: number): AiState {
    const D = RACE_AI; const p = pers ?? PERSONALITIES[2]; const T = track(); const n = T.n; const vh = c.vh; const rnd = rngOf((this.setup.seed * 7919 + (pers ? p.id.charCodeAt(0) * 131 + p.id.charCodeAt(1) : 5)) >>> 0);
    const topF = D.top * p.pace * skillMul * (0.99 + rnd() * 0.02); const topV = vh.top * topF * 0.985;
    // smoothed |curvature| (max over +-10 m so a corner's speed limit starts before the corner)
    const ks = new Float32Array(n); const w = Math.round(10 / T.ds); for (let i = 0; i < n; i++) { let m = 0; for (let j = -w; j <= w; j++) m = Math.max(m, Math.abs(T.pts[(i + j + n) % n].k)); ks[i] = m; }
    const prof = new Float32Array(n); const aLat = D.aLat * skillMul;
    for (let i = 0; i < n; i++) prof[i] = Math.min(topV, Math.sqrt(aLat / Math.max(ks[i], 1e-4)));
    const bdec = vh.brake * D.brake * p.brake; for (let pass = 0; pass < 2; pass++) for (let i = n - 1; i >= 0; i--) { const nx = prof[(i + 1) % n]; const lim = Math.sqrt(nx * nx + 2 * bdec * T.ds); if (lim < prof[i]) prof[i] = lim; }
    // racing line: toward the inside of each corner (smoothed curvature over +-30 m), limited by the car width
    const maxOff = Math.max(0.5, HALF_W - c.hw - 1.5) * p.line; const line = new Float32Array(n); const wl = Math.round(30 / T.ds);
    for (let i = 0; i < n; i++) { let a = 0; for (let j = -wl; j <= wl; j++) a += T.pts[(i + j + n) % n].k; a /= 2 * wl + 1; line[i] = clamp(-a * 22, -1, 1) * maxOff; }
    return { pers: p, prof, line, reactT: D.reaction[0] + (D.reaction[1] - D.reaction[0]) * rnd() * p.launch, latCmd: 0, mistakeT: 0, mistakeLat: 0, nextMistake: this.nextMistakeIn(D.mistakes * p.err, rnd), decT: 0, steerIn: 0, thr: 0, brake: false, statics: [], staticT: 0, rnd, topF, paceBias: 0, avoidLat: 0, avoidT: 0 };
  }
  private nextMistakeIn(rate: number, rnd: () => number) { return -Math.log(1 - rnd()) / Math.max(rate, 1e-4); }

  // ------------------------------------------------------------------ player staging
  /** is the player parked in their grid slot (close, roughly facing the way, nearly stopped)? */
  stageCheck(p: { x: number; z: number; heading: number; speed: number }) {
    const sl = track().grid[this.player.slot]; const d = Math.hypot(p.x - sl.x, p.z - sl.z); const he = Math.abs(wrapPi(p.heading - sl.h)); const ok = d < 3.2 && he < 0.62 && Math.abs(p.speed) < 3.5;
    return { ok, dist: d, headingErr: he, slot: sl };
  }
  beginCountdown() { if (this.phase !== 'grid') return; this.phase = 'countdown'; this.cdT = -0.8; this.lights = 0; }
  /** grid wall in front of the player until GREEN (they are held on the grid, not teleported) */
  holdColliders(): Collider[] | null {
    if (this.phase === 'racing' || this.phase === 'finished') return null; const sl = track().grid[this.player.slot]; const fx = -Math.sin(sl.h), fz = -Math.cos(sl.h);
    return [{ kind: 'obb', x: sl.x + fx * (this.player.hl + 1.0), z: sl.z + fz * (this.player.hl + 1.0), hx: 2.4, hz: 0.3, h: sl.h, id: 'grid' }];
  }
  /** every car except `self` as an oriented box (for the AI's physics and, via the scene, for the player's) */
  carColliders(self: RCar | null, near?: { x: number; z: number; r: number }): Collider[] {
    const out: Collider[] = []; for (const c of this.cars) { if (c === self) continue; if (near && Math.hypot(c.car.x - near.x, c.car.z - near.z) > near.r) continue; out.push(c.obb); } return out;
  }

  // ------------------------------------------------------------------ main step
  /** advance by `dt` real seconds. `pose` = the player's real car (from the scene); ignored with autoPlayer. */
  step(dt: number, pose?: { x: number; z: number; y: number; heading: number; speed: number; vLat?: number; steer?: number }) {
    this.events.length = 0;
    if (pose && !this.setup.autoPlayer) { const c = this.player.car; c.x = pose.x; c.z = pose.z; c.y = pose.y; c.heading = pose.heading; c.speed = pose.speed; this.syncObb(this.player); this.trackProgress(this.player, dt, this.t, this.t); }
    if (this.phase === 'countdown') {
      const prev = this.cdT; this.cdT += dt;
      for (let n = 1; n <= 5; n++) if (prev < n * 0.9 - 0.8 && this.cdT >= n * 0.9 - 0.8) { this.lights = n; this.events.push({ e: 'light', n }); }
      if (this.cdT >= 5 * 0.9 - 0.8 + this.goDelay) { this.phase = 'racing'; this.t = 0; this.lights = 6; this.events.push({ e: 'go' }); for (const c of this.cars) c.lapStartT = 0; }
    }
    this.acc += dt; let guard = 0;
    while (this.acc >= STEP && guard++ < 10) { this.acc -= STEP; this.fixed(STEP); }
    if (this.acc > STEP * 10) this.acc = 0;
    if (this.phase === 'racing') {
      this.t += dt;
      if (this.finalizeAt >= 0 && this.t >= this.finalizeAt) this.finalize();
    }
  }
  private syncObb(c: RCar) { c.obb.x = c.car.x; c.obb.z = c.car.z; c.obb.h = c.car.heading; c.obb.hx = c.hw; c.obb.hz = c.hl; }

  private fixed(dt: number) {
    const racing = this.phase === 'racing'; const tt = this.t;
    for (const c of this.cars) {
      if (!c.ai || (c.isPlayer && !this.setup.autoPlayer)) continue;
      const a = c.ai;
      if (this.phase !== 'racing' && !c.finished) { c.inp.throttle = 0; c.inp.brake = true; c.inp.steer = 0; c.car.speed = 0; c.car.vLat = 0; stepCar(c.car, c.vh, c.inp, dt); this.syncObb(c); continue; }
      a.reactT -= dt; a.decT -= dt;
      if (a.decT <= 0) { a.decT = 1 / 24; this.decide(c, a, 1 / 24); }
      c.inp.throttle = a.reactT > 0 && !c.finished ? 0 : a.thr; c.inp.brake = a.brake; c.inp.steer = a.steerIn; c.inp.boosting = false;
      stepCar(c.car, c.vh, c.inp, dt);
      a.staticT -= dt; if (a.staticT <= 0) { a.staticT = 0.25; a.statics = this.statics(c.car.x, c.car.z, 26); }
      const hit = collide(c.car, 0, a.statics, false, { hw: c.hw, hl: c.hl }, true); if (hit && contact.impact > 3) c.hits++;
      // other cars: the same arcade nudge the player gets (t1032u): pushed apart, a quarter of the closing speed taken off
      const others = this.carColliders(c, { x: c.car.x, z: c.car.z, r: 10 });
      if (others.length) collide(c.car, 0, others, false, { hw: c.hw, hl: c.hl }, true);
      this.syncObb(c); this.trackProgress(c, dt, tt, tt - dt);
      // stuck: nearly stopped while it should be going
      if (racing && !c.finished && c.car.speed < 1.5 && a.reactT <= 0) { c.stuckT += dt; if (c.stuckT > 2.6) this.recover(c); } else c.stuckT = 0;
    }
  }
  private recover(c: RCar) {
    const T = track(); const pr = project(c.car.x, c.car.z, c.hint, 60); const p = T.pts[pr.i]; c.car.x = p.x; c.car.z = p.z; c.car.heading = p.h; c.car.speed = 4; c.car.vLat = 0; c.car.steer = 0; c.stuckT = 0; c.hint = pr.i; if (c.ai) c.ai.latCmd = 0; this.syncObb(c); this.events.push({ e: 'recover', id: c.id });
  }

  // ------------------------------------------------------------------ the AI driver
  private decide(c: RCar, a: AiState, dtd: number) {
    const T = track(); const n = T.n; const s = c.car; const D = RACE_AI; const vh = c.vh;
    const pr = project(s.x, s.z, c.hint, 30); c.hint = pr.i; const v = Math.max(0, s.speed);
    // mistakes: a short spell of a worse line and a lifted foot
    a.nextMistake -= dtd; if (a.mistakeT > 0) a.mistakeT -= dtd;
    if (a.nextMistake <= 0 && !c.finished && this.phase === 'racing' && v > 12) { a.mistakeT = 0.9 + a.rnd() * 0.8; a.mistakeLat = (a.rnd() < 0.5 ? -1 : 1) * (1.4 + a.rnd() * 1.6); a.nextMistake = this.nextMistakeIn(D.mistakes * a.pers.err, a.rnd) + 3; }
    const mist = a.mistakeT > 0;
    const look = clamp(5 + 0.3 * v, 7, 26); const li = (pr.i + Math.round(look / T.ds)) % n;
    // lateral target = racing line (+ finished cars hug the outside) + avoiding the cars ahead
    let want = c.finished ? 4.2 : a.line[li]; if (mist) want += a.mistakeLat;
    const fx = -Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = -Math.sin(s.heading); let block = 1e9; let slowTo = Infinity;
    for (const o of this.cars) { if (o === c) continue; const dx = o.car.x - s.x, dz = o.car.z - s.z; const ahead = dx * fx + dz * fz; if (ahead < -2 || ahead > 9 + 0.45 * v) continue;
      const side = dx * rx + dz * rz; const need = c.hw + o.hw + 0.7 - a.pers.aggr * 0.45; if (Math.abs(side) >= need + 0.2) continue;
      // room each side
      const mine = pr.lat; const roomR = HALF_W - 0.9 - c.hw - mine, roomL = mine + HALF_W - 0.9 - c.hw; const dir = Math.abs(side) < 0.25 ? (roomR > roomL ? 1 : -1) : -Math.sign(side); const room = dir > 0 ? roomR : roomL;
      if (ahead < block) block = ahead; const shift = Math.min(need - Math.abs(side) + 0.35, Math.max(0, room));
      if (shift > 0.3) { a.avoidLat = clamp(mine + dir * (shift + 0.5), -(HALF_W - 1.0 - c.hw), HALF_W - 1.0 - c.hw); a.avoidT = 0.9; }
      else if (ahead < 7 + 0.15 * v) slowTo = Math.min(slowTo, Math.max(o.car.speed * 0.97, 2)); }
    if (a.avoidT > 0) { a.avoidT -= dtd; want = a.avoidLat; }
    a.latCmd += (want - a.latCmd) * (1 - Math.exp(-dtd * 2.8));
    const tp = pointAt(pr.i, look, a.latCmd); const bearing = Math.atan2(-(tp.x - s.x), -(tp.z - s.z)); const alpha = wrapPi(bearing - s.heading);
    const lock = vh.steer / (1 + v / 28); const delta = Math.atan(2 * vh.wheelbase * Math.sin(alpha) / Math.max(look, 1));
    a.steerIn = clamp(delta / Math.max(lock, 0.05), -1, 1);
    // speed: the braking profile ahead, scaled by catch-up and mistakes
    const pi = (pr.i + Math.round((v * 0.18) / T.ds)) % n; let vt = a.prof[pi];
    const pl = this.player; const gap = (pl.cum - c.cum); // + = the player is ahead
    if (!c.finished) vt *= 1 + clamp(gap / 160, -0.6, 1) * D.rubber * (this.setup.autoPlayer ? 0 : 1);
    if (mist) vt *= 0.9; if (c.finished) vt = Math.min(vt, 13); vt = Math.min(vt, slowTo);
    if (this.setup.autoPlayer && c.isPlayer) vt = Math.min(vt, vh.top);
    const err = vt - v; a.brake = err < -1.2; a.thr = a.brake ? 0 : clamp(err * 0.6 + 0.15, 0, 1);
    if (Math.abs(alpha) > 1.2 && v > 6) { a.thr = 0; a.brake = v > 9; } // badly out of line: lift and brake
  }

  // ------------------------------------------------------------------ progress, gates, laps, finish
  private gateS(seq: number): number { const T = track(); const lap = Math.floor(seq / this.ngates); const idx = (seq % this.ngates) + 1; return lap * T.length + (idx === this.ngates ? T.length : T.gates[idx].s); }
  private trackProgress(c: RCar, dt: number, tNow: number, tPrev: number) {
    const T = track(); const pr = project(c.car.x, c.car.z, c.hint, 40); c.hint = pr.i; c.lat = pr.lat;
    let d = sDelta(c.lastS, pr.s); c.lastS = pr.s; if (Math.abs(d) > 60) d = 0; const before = c.cum; c.cum += d;
    if (this.phase === 'racing' && !c.finished) {
      while (c.gateSeq < this.gateTotal) { const gs = this.gateS(c.gateSeq);
        if (c.cum >= gs && before < gs + 1e-9 + 14 && Math.abs(pr.lat) <= WALL_OFF - 0.5 && c.cum <= gs + 14) {
          const frac = c.cum > before ? clamp((gs - before) / (c.cum - before), 0, 1) : 1; const tc = tPrev + (tNow - tPrev) * frac; c.missed = false;
          c.gateSeq++; this.events.push({ e: 'gate', id: c.id, seq: c.gateSeq });
          if (c.gateSeq % this.ngates === 0) { const lapT = tc - c.lapStartT; c.lapStartT = tc; c.lap++; c.lapTimes.push(lapT); const best = c.bestLap == null || lapT < c.bestLap; if (best) c.bestLap = lapT; this.events.push({ e: 'lap', id: c.id, lap: c.lap, time: lapT, best });
            if (c.gateSeq >= this.gateTotal) { c.finished = true; c.finishT = tc; this.events.push({ e: 'finish', id: c.id, t: tc }); if (c.isPlayer) { this.playerFinished(c, tc); } } }
        } else if (c.cum > gs + 14) { if (!c.missed) { c.missed = true; this.events.push({ e: 'missed', id: c.id }); } break; } else break; }
    }
    void dt;
    // wrong way (player): facing against the lap direction at speed
    if (c.isPlayer && this.phase === 'racing' && !c.finished) { const wrong = Math.abs(wrapPi(c.car.heading - T.pts[pr.i].h)) > 2.1 && Math.abs(c.car.speed) > 3; const was = c.wrongT > 1.2; c.wrongT = wrong ? c.wrongT + dt : 0; const now = c.wrongT > 1.2; if (was !== now) this.events.push({ e: 'wrongway', on: now }); }
  }
  private playerFinished(c: RCar, tc: number) { this.finalizeAt = Math.max(this.t, tc) + c.penalty + 0.6; }
  /** add a reset penalty (the player used "return to track") */
  addPenalty(sec = RESET_PENALTY_S) { this.player.penalty += sec; if (this.finalizeAt >= 0) this.finalizeAt += sec; }
  /** where "return to track" puts the player: the last gate passed (centre line), facing the lap direction */
  resetSpot(): { x: number; z: number; heading: number } {
    const T = track(); const c = this.player; if (c.gateSeq === 0) { const q = T.grid[c.slot]; return { x: q.x, z: q.z, heading: q.h }; }
    const idx = ((c.gateSeq - 1) % this.ngates) + 1; const p = T.pts[T.gates[idx === this.ngates ? 0 : idx].i % T.n]; return { x: p.x, z: p.z, heading: p.h };
  }
  /** the player was put back on the track: realign their progress to that spot (same lap, same gate count) */
  realign() { const c = this.player; const L = track().length; const pr = project(c.car.x, c.car.z); const s = sDelta(0, pr.s); const k = Math.round((c.cum - s) / L); c.cum = k * L + s; c.hint = pr.i; c.lastS = pr.s; c.stuckT = 0; c.wrongT = 0; c.missed = false; }
  private finalize() {
    if (this.result) return; const pl = this.player; const T = pl.finishT ?? this.t; const total = T + pl.penalty;
    const order = this.cars.map((c) => ({ c, t: c.finishT == null ? null : c.finishT + (c.isPlayer ? c.penalty : 0) }));
    const finished = order.filter((o) => o.t != null).sort((a, b) => (a.t as number) - (b.t as number)); const rest = order.filter((o) => o.t == null).sort((a, b) => b.c.cum - a.c.cum);
    const list = [...finished, ...rest].map((o, i) => ({ id: o.c.id, name: o.c.name, place: i + 1, time: o.t }));
    const place = list.find((o) => o.id === 'player')!.place; const valid = pl.finished && total >= idealSeconds(this.setup.vehicle, this.laps) * MIN_TIME_SHARE;
    this.result = { place, time: T, penalty: pl.penalty, total, bestLap: pl.bestLap, lapTimes: pl.lapTimes.slice(), valid, order: list }; this.phase = 'finished';
  }
  /** abandon: no result */
  cancel() { this.phase = 'finished'; this.result = null; }

  /** live ranking, 1 = leading */
  standings(): RCar[] { return [...this.cars].sort((a, b) => (a.finished && b.finished ? (a.finishT as number) - (b.finishT as number) : a.finished ? -1 : b.finished ? 1 : b.cum - a.cum)); }
  placeOf(c: RCar) { return this.standings().indexOf(c) + 1; }
}
