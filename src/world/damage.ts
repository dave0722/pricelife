/**
 * PRICELIFE WORLD vehicle damage v2 (David t947u): realistic, localized, persistent.
 *
 * Severity comes from the IMPACT, not from touching: the closing speed along the contact normal (angle-aware: a glancing
 * scrape has little normal speed), scaled by the masses (v_eq = v_n * sqrt(mu / m_self), mu = m1 m2 / (m1 + m2); a wall is
 * infinitely heavy, a city bus barely notices a kei-van). One damage application per collision event (Tracker debounce).
 *   none     v_eq < 4 m/s   (parking taps, curbs at walking pace: NO damage)
 *   minor    < 8            scratch only, condition -0.5
 *   moderate < 13           shallow dent (vertex deformation), scuffs, mirror can snap off on a side hit
 *   heavy    < 19           deep dent, lamps / glass crack on that end, doors sprung, wheel + tire damage near a wheel
 *   severe   >= 19          crumple, shattered glass, detached parts, engine / suspension damage, possible flat
 * The visual side (vertex deformation, parts, glass, lights) is in deform.ts; this file is pure data so it can be unit-tested.
 * Owned vehicles persist on this device (localStorage, v2 key); borrowed vehicles keep transient damage for the session.
 */
export type Severity = 'none' | 'minor' | 'moderate' | 'heavy' | 'severe';
export type Zone = 'front' | 'rear' | 'left' | 'right' | 'FL' | 'FR' | 'RL' | 'RR' | 'roof';
export const SEV_ORDER: Severity[] = ['none', 'minor', 'moderate', 'heavy', 'severe'];
/** configurable thresholds (m/s, mass-equivalent normal impact speed) */
export const THRESH = { minor: 4, moderate: 8, heavy: 13, severe: 19 };
export const COOLDOWN_MS = 650;
export function classify(vEq: number): Severity {
  const v = Math.abs(vEq); return v >= THRESH.severe ? 'severe' : v >= THRESH.heavy ? 'heavy' : v >= THRESH.moderate ? 'moderate' : v >= THRESH.minor ? 'minor' : 'none';
}
/** mass-equivalent impact speed: what the same closing speed means for THIS car (other = Infinity for walls / buildings) */
export function equivalentSpeed(vn: number, mSelf: number, mOther: number): number {
  if (!isFinite(mOther)) return vn; const mu = (mSelf * mOther) / (mSelf + mOther); return vn * Math.sqrt(mu / mSelf) * Math.SQRT2; // sqrt2: a head-on between equals ~ a wall at the same closing speed / sqrt2 each
}
/** legacy helper kept for callers: zone from a world normal (obstacle -> car) and heading */
export function zoneOf(nx: number, nz: number, heading: number): { zone: Zone; lx: number; lz: number } {
  const fx = -Math.sin(heading), fz = -Math.cos(heading), rx = Math.cos(heading), rz = -Math.sin(heading);
  const f = -(nx * fx + nz * fz), r = -(nx * rx + nz * rz); // direction from the car toward the obstacle, car frame
  return { zone: zoneFromDir(r, f), lx: r, lz: f };
}
/** zone from the contact direction in the car frame (r = right, f = forward) */
export function zoneFromDir(r: number, f: number): Zone {
  const a = Math.abs(r), b = Math.abs(f); if (a > 0.45 && b > 0.45) return f > 0 ? (r > 0 ? 'FR' : 'FL') : (r > 0 ? 'RR' : 'RL');
  return b >= a ? (f > 0 ? 'front' : 'rear') : (r > 0 ? 'right' : 'left');
}
/** one recorded dent: point + inward direction in the CAR frame (x right, y up, z toward the rear), radius / depth in m */
export interface Hit { zone: Zone; sev: Severity; x: number; y: number; z: number; dx: number; dy: number; dz: number; r: number; d: number; seed: number }
export type Glass = 0 | 1 | 2; // intact / cracked / shattered
export interface DamageState {
  v: 2; condition: number; hits: Hit[];
  body: Record<'front' | 'rear' | 'left' | 'right' | 'roof', number>; // 0..1 dent amount per region
  engine: number; suspension: number; alignment: number; // engine 0..1, suspension 0..1, alignment -1..1 (signed pull, + = right)
  tires: [number, number, number, number]; wheels: [number, number, number, number]; // FL FR RL RR: tire wear 0..1 (>= 0.8 flat), bent rim 0..1
  lights: { FL: boolean; FR: boolean; RL: boolean; RR: boolean }; // true = smashed
  glass: { F: Glass; R: Glass; L: Glass; Rt: Glass };
  mirrors: { L: boolean; R: boolean }; // true = snapped off
  doors: { L: 0 | 1 | 2; R: 0 | 1 | 2 }; // sprung / detached
  hood: 0 | 1 | 2; trunk: 0 | 1 | 2; // buckled / torn off
  scratches: number;
  /** legacy flags still read by the HUD / brake lights */
  lamp: boolean; tail: boolean;
}
export const fresh = (): DamageState => ({ v: 2, condition: 100, hits: [], body: { front: 0, rear: 0, left: 0, right: 0, roof: 0 }, engine: 0, suspension: 0, alignment: 0, tires: [0, 0, 0, 0], wheels: [0, 0, 0, 0],
  lights: { FL: false, FR: false, RL: false, RR: false }, glass: { F: 0, R: 0, L: 0, Rt: 0 }, mirrors: { L: false, R: false }, doors: { L: 0, R: 0 }, hood: 0, trunk: 0, scratches: 0, lamp: false, tail: false });
export interface Tracker { lastAt: number; touching: boolean }
/** decide whether a contact this step is a NEW damaging event (cooldown + no continuous damage while still touching) */
export function register(t: Tracker, now: number, touching: boolean, sev: Severity): boolean {
  const wasTouching = t.touching; t.touching = touching; if (!touching || sev === 'none') return false;
  if (wasTouching && now - t.lastAt < 1500) return false; // still leaning on the same thing
  if (now - t.lastAt < COOLDOWN_MS) return false; t.lastAt = now; return true;
}
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** car geometry needed to place a hit: half width / length / height and the wheel positions (car frame) */
export interface CarShape { hw: number; hl: number; h: number; wheelbase: number }
export interface ImpactIn { sev: Severity; vEq: number; r: number; f: number; up?: number; seed: number }
/** what changed (for effects: sparks / glass / debris / sound) */
export interface ImpactOut { state: DamageState; hit: Hit | null; glassBroke: boolean; partsLost: string[]; lightsBroke: boolean; wheel: number }
/**
 * Apply one collision. (r, f) = direction from the car centre toward the obstacle in the car frame (unit-ish); the contact
 * point is where that ray leaves the car's footprint box (so corners are corners). Damage scales with how far past the
 * severity threshold the impact was.
 */
export function applyImpact(s0: DamageState, shape: CarShape, inp: ImpactIn): ImpactOut {
  const s: DamageState = JSON.parse(JSON.stringify(s0)); const out: ImpactOut = { state: s, hit: null, glassBroke: false, partsLost: [], lightsBroke: false, wheel: -1 };
  if (inp.sev === 'none') return out;
  const L = Math.hypot(inp.r, inp.f) || 1; const r = inp.r / L, f = inp.f / L; const k = Math.max(Math.abs(r) / shape.hw, Math.abs(f) / shape.hl) || 1;
  const px = r / k, pz = -f / k; // contact point on the footprint (car frame: z toward the rear)
  const zone = inp.up && inp.up > 0.7 ? 'roof' : zoneFromDir(r, f); const lvl = SEV_ORDER.indexOf(inp.sev); // 1..4
  const over = clamp01((inp.vEq - THRESH.minor) / (THRESH.severe * 1.4 - THRESH.minor)); // 0..1 how hard within the range
  s.scratches = Math.min(60, s.scratches + 1);
  if (lvl >= 2) { // a dent: localized vertex deformation recorded for replay
    // side panels sit a hand's width from the occupants: side / corner dents are shallower so a dented door never passes through the driver
    const sideK = zone === 'front' || zone === 'rear' || zone === 'roof' ? 1 : 0.5;
    const depth = [0, 0, 0.05, 0.12, 0.22][lvl] * (0.7 + 0.8 * over) * sideK, rad = [0, 0, 0.5, 0.75, 1.0][lvl] * (0.85 + 0.4 * over);
    const y = zone === 'roof' ? shape.h * 0.95 : shape.h * (0.38 + 0.12 * ((inp.seed % 7) / 7));
    const hit: Hit = { zone, sev: inp.sev, x: px, y, z: pz, dx: zone === 'roof' ? 0 : -r, dy: zone === 'roof' ? -1 : 0, dz: zone === 'roof' ? 0 : f, r: rad, d: depth, seed: inp.seed };
    s.hits = [...s.hits, hit].slice(-40); out.hit = hit; }
  const reg: keyof DamageState['body'] = zone === 'roof' ? 'roof' : zone === 'front' || zone === 'FL' || zone === 'FR' ? 'front' : zone === 'rear' || zone === 'RL' || zone === 'RR' ? 'rear' : zone;
  const add = [0, 0.02, 0.1, 0.22, 0.38][lvl] * (0.7 + 0.6 * over); s.body[reg] = clamp01(s.body[reg] + add);
  if ((zone === 'FL' || zone === 'FR') && lvl >= 2) s.body[zone === 'FL' ? 'left' : 'right'] = clamp01(s.body[zone === 'FL' ? 'left' : 'right'] + add * 0.5);
  if ((zone === 'RL' || zone === 'RR') && lvl >= 2) s.body[zone === 'RL' ? 'left' : 'right'] = clamp01(s.body[zone === 'RL' ? 'left' : 'right'] + add * 0.5);
  const front = reg === 'front', rear = reg === 'rear', left = r < -0.3, right = r > 0.3;
  // engine: front hits (heavier = worse)
  if (front && lvl >= 2) s.engine = clamp01(s.engine + [0, 0, 0.05, 0.18, 0.36][lvl] * (0.7 + 0.6 * over));
  // lights
  if (lvl >= 3) { const smash = (key: keyof DamageState['lights']) => { if (!s.lights[key]) { s.lights[key] = true; out.lightsBroke = true; } };
    if (front) { if (!right || zone === 'front') smash('FL'); if (!left || zone === 'front') smash('FR'); }
    if (rear) { if (!right || zone === 'rear') smash('RL'); if (!left || zone === 'rear') smash('RR'); } }
  // glass: crack on heavy, shatter on severe (or a second heavy on cracked glass)
  const gk: keyof DamageState['glass'] | null = front ? 'F' : rear ? 'R' : reg === 'left' ? 'L' : reg === 'right' ? 'Rt' : reg === 'roof' ? 'F' : null;
  if (gk && lvl >= 3) { const g0 = s.glass[gk]; const g1: Glass = lvl === 4 || g0 >= 1 ? 2 : 1; if (g1 > g0) { s.glass[gk] = g1; out.glassBroke = true; } }
  // mirrors snap off on side / front-corner hits from moderate up; doors spring then tear off on the side hit
  const sideL = reg === 'left' || zone === 'FL', sideR = reg === 'right' || zone === 'FR';
  if (lvl >= 2 && (sideL || sideR) && pz < shape.hl * 0.2) { const mk = sideL ? 'L' : 'R'; if (!s.mirrors[mk]) { s.mirrors[mk] = true; out.partsLost.push('mirror_' + mk); } }
  if (lvl >= 3 && (reg === 'left' || reg === 'right')) { const dk = reg === 'left' ? 'L' : 'R'; const d0 = s.doors[dk]; const d1 = (lvl === 4 && d0 >= 1 ? 2 : Math.max(1, d0)) as 0 | 1 | 2; if (d1 > d0) { s.doors[dk] = d1; if (d1 === 2) out.partsLost.push('door_' + dk); } }
  if (front && lvl >= 3) { const h1 = (lvl === 4 && s.hood >= 1 ? 2 : Math.max(1, s.hood)) as 0 | 1 | 2; if (h1 === 2 && s.hood < 2) out.partsLost.push('hood'); s.hood = h1; }
  if (rear && lvl >= 3) { const t1 = (lvl === 4 && s.trunk >= 1 ? 2 : Math.max(1, s.trunk)) as 0 | 1 | 2; if (t1 === 2 && s.trunk < 2) out.partsLost.push('trunk'); s.trunk = t1; }
  // wheels / suspension: only hard hits that land near a wheel (corners, or the side within a wheel's reach)
  if (lvl >= 3) { const half = shape.wheelbase / 2; const nearF = Math.abs(pz + half) < 0.9, nearR = Math.abs(pz - half) < 0.9;
    let w = -1; if (zone === 'FL' || ((reg === 'left' || front) && nearF && px < 0)) w = 0; else if (zone === 'FR' || ((reg === 'right' || front) && nearF && px > 0)) w = 1;
    else if (zone === 'RL' || ((reg === 'left' || rear) && nearR && px < 0)) w = 2; else if (zone === 'RR' || ((reg === 'right' || rear) && nearR && px > 0)) w = 3;
    if (w >= 0) { out.wheel = w; s.tires[w] = clamp01(s.tires[w] + (lvl === 4 ? 0.85 : 0.45) * (0.7 + 0.5 * over)); s.wheels[w] = clamp01(s.wheels[w] + (lvl === 4 ? 0.55 : 0.3));
      s.suspension = clamp01(s.suspension + (lvl === 4 ? 0.3 : 0.14)); s.alignment = Math.max(-1, Math.min(1, s.alignment + (w % 2 === 0 ? -1 : 1) * (lvl === 4 ? 0.45 : 0.25))); } }
  s.lamp = s.lights.FL || s.lights.FR; s.tail = s.lights.RL || s.lights.RR; s.condition = conditionOf(s); return out;
}
/** overall condition 0..100 from the components (weights add to 100) */
export function conditionOf(s: DamageState): number {
  const b = s.body; const body = (b.front + b.rear + b.left + b.right + b.roof * 0.6) / 3.2; const tires = s.tires.reduce((a, v) => a + v, 0) / 4, rims = s.wheels.reduce((a, v) => a + v, 0) / 4;
  const glass = (s.glass.F + s.glass.R + s.glass.L + s.glass.Rt) / 8; const lights = (Number(s.lights.FL) + Number(s.lights.FR) + Number(s.lights.RL) + Number(s.lights.RR)) / 4;
  const parts = (Number(s.mirrors.L) + Number(s.mirrors.R) + s.doors.L / 2 + s.doors.R / 2 + s.hood / 2 + s.trunk / 2) / 6;
  const loss = 30 * Math.min(1, body * 1.6) + 25 * s.engine + 8 * tires + 8 * rims + 8 * s.suspension + 4 * Math.abs(s.alignment) + 6 * glass + 4 * lights + 5 * parts + 2 * Math.min(1, s.scratches / 30);
  return Math.max(0, Math.round((100 - loss) * 10) / 10);
}
/** gameplay effects (gradual): multipliers for the physics + a steering pull; `dead` = the engine will not drive */
export interface Effects { accel: number; top: number; grip: number; steer: number; pull: number; stability: number; dead: boolean; smoke: number }
export function effects(s: DamageState, on = true): Effects {
  if (!on) return { accel: 1, top: 1, grip: 1, steer: 1, pull: 0, stability: 1, dead: false, smoke: s.engine > 0.6 ? (s.engine - 0.6) / 0.4 : 0 };
  const flats = s.tires.filter((t) => t >= 0.8).length, wear = s.tires.reduce((a, v) => a + v, 0) / 4; const bent = s.wheels.reduce((a, v) => a + v, 0) / 4;
  const dead = s.engine >= 0.97;
  return { accel: dead ? 0 : Math.max(0.3, 1 - 0.65 * s.engine * s.engine - 0.08 * flats), top: Math.max(0.45, 1 - 0.4 * s.engine - 0.1 * flats - 0.08 * bent),
    grip: Math.max(0.5, 1 - 0.35 * wear - 0.1 * flats - 0.15 * s.suspension), steer: Math.max(0.7, 1 - 0.15 * bent - 0.1 * s.suspension),
    pull: s.alignment * 0.045 + (s.tires[1] + s.tires[3] - s.tires[0] - s.tires[2]) * 0.015, stability: Math.max(0.55, 1 - 0.45 * s.suspension - 0.1 * flats), dead, smoke: s.engine > 0.55 ? (s.engine - 0.55) / 0.45 : 0 };
}
/** legacy multipliers kept for callers */
export function handling(s: DamageState, mode: 'cosmetic' | 'performance'): { steer: number; top: number } { const e = effects(s, mode === 'performance'); return { steer: e.steer, top: e.top }; }

// ---------------------------------------------------------------- repairs (coins; ~6-month pace: base scales with the car's tier)
export type RepairKind = 'body' | 'glass' | 'lights' | 'parts' | 'engine' | 'tires' | 'wheels' | 'suspension';
export const REPAIR_GROUPS: Record<'cosmetic' | 'mechanical' | 'full', RepairKind[]> = { cosmetic: ['body', 'glass', 'lights', 'parts'], mechanical: ['engine', 'tires', 'wheels', 'suspension'], full: ['body', 'glass', 'lights', 'parts', 'engine', 'tires', 'wheels', 'suspension'] };
/** how damaged each repairable component is (0..1) */
export function componentLevels(s: DamageState): Record<RepairKind, number> {
  const b = s.body; return { body: Math.min(1, (b.front + b.rear + b.left + b.right + b.roof) / 2.5 + s.scratches / 120), glass: (s.glass.F + s.glass.R + s.glass.L + s.glass.Rt) / 8,
    lights: (Number(s.lights.FL) + Number(s.lights.FR) + Number(s.lights.RL) + Number(s.lights.RR)) / 4, parts: (Number(s.mirrors.L) + Number(s.mirrors.R) + s.doors.L / 2 + s.doors.R / 2 + s.hood / 2 + s.trunk / 2) / 6,
    engine: s.engine, tires: s.tires.reduce((a, v) => a + v, 0) / 4, wheels: Math.min(1, s.wheels.reduce((a, v) => a + v, 0) / 4 + Math.abs(s.alignment) * 0.5), suspension: s.suspension };
}
const PRICE_W: Record<RepairKind, number> = { body: 1400, glass: 450, lights: 300, parts: 500, engine: 1800, tires: 400, wheels: 600, suspension: 900 };
/** minutes in the shop (shown; the preview repairs instantly) */
const TIME_W: Record<RepairKind, number> = { body: 90, glass: 30, lights: 15, parts: 25, engine: 120, tires: 15, wheels: 30, suspension: 60 };
export function componentCost(s: DamageState, kind: RepairKind, tier: number): number { const l = componentLevels(s)[kind]; if (l <= 0.001) return 0; return Math.max(5, Math.round(l * PRICE_W[kind] * 0.25 * Math.pow(2.2, tier))); }
export function componentMinutes(s: DamageState, kind: RepairKind): number { const l = componentLevels(s)[kind]; return l <= 0.001 ? 0 : Math.max(5, Math.round(l * TIME_W[kind])); }
export function groupCost(s: DamageState, g: keyof typeof REPAIR_GROUPS, tier: number): number { const sum = REPAIR_GROUPS[g].reduce((a, k) => a + componentCost(s, k, tier), 0); return g === 'full' ? Math.round(sum * 0.9) : sum; }
/** legacy: full repair price */
export function repairCost(s: DamageState, tier: number): number { return groupCost(s, 'full', tier); }

/**
 * Dynamic wealth-scaled instant repair cost (t1176u).
 * Scales smoothly with player net worth AND missing health % (floor $25),
 * so starter players pay a few dozen dollars while billionaires/trillionaires pay proportional sums.
 */
export function wealthRepairCost(conditionPct: number, netWorth: number, isWrecked = false): number {
  const missing = isWrecked ? 1 : Math.max(0, Math.min(1, (100 - conditionPct) / 100));
  if (missing <= 0.001) return 0;
  const nw = Math.max(0, Number.isFinite(netWorth) ? netWorth : 0);
  const fullBase = Math.max(50, Math.pow(Math.max(1000, nw), 0.78) * 0.25);
  const raw = fullBase * missing * (isWrecked ? 1.25 : 1);
  if (raw <= 25) return 25;
  if (raw < 1000) return Math.max(25, Math.round(raw / 5) * 5);
  if (raw < 100_000) return Math.round(raw / 50) * 50;
  if (raw < 10_000_000) return Math.round(raw / 1000) * 1000;
  return Math.round(raw / 100_000) * 100_000;
}
/** repair some components back to factory */
export function repairKinds(s0: DamageState, kinds: RepairKind[]): DamageState {
  const s: DamageState = JSON.parse(JSON.stringify(s0)); const f = fresh();
  for (const k of kinds) {
    if (k === 'body') { s.body = f.body; s.hits = []; s.scratches = 0; }
    if (k === 'glass') s.glass = f.glass; if (k === 'lights') s.lights = f.lights;
    if (k === 'parts') { s.mirrors = f.mirrors; s.doors = f.doors; s.hood = 0; s.trunk = 0; }
    if (k === 'engine') s.engine = 0; if (k === 'tires') s.tires = [0, 0, 0, 0]; if (k === 'wheels') { s.wheels = [0, 0, 0, 0]; s.alignment = 0; } if (k === 'suspension') s.suspension = 0;
  }
  s.lamp = s.lights.FL || s.lights.FR; s.tail = s.lights.RL || s.lights.RR; s.condition = conditionOf(s); return s;
}
const KEY = 'pricelife.world.damage.v2';
export function loadDamage(): Record<string, DamageState> { try { const o = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '{}') ?? {}; for (const k of Object.keys(o)) if (o[k]?.v !== 2) delete o[k]; return o; } catch { return {}; } }
export function saveDamage(all: Record<string, DamageState>): void { try { const own: Record<string, DamageState> = {}; for (const k of Object.keys(all)) if (!k.startsWith('~')) own[k] = all[k]; globalThis.localStorage?.setItem(KEY, JSON.stringify(own)); } catch { /* ignore */ } }
