// t947u unit tests: damage model + handling numbers (run: npx tsx qa/world/_dmg.ts)
import { applyImpact, classify, equivalentSpeed, effects, fresh, repairKinds, groupCost, componentLevels, conditionOf, REPAIR_GROUPS, type DamageState } from '../../src/world/damage';
import { stepCar, newInput, type CarState } from '../../src/world/physics';
import { WORLD_VEHICLE_BY_ID } from '../../src/world/vehicles';
const V = WORLD_VEHICLE_BY_ID['kei-van']; const shape = { hw: 0.75, hl: 1.7, h: 1.9, wheelbase: V.wheelbase };
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const hit = (s: DamageState, r: number, f: number, v: number, seed = 1) => applyImpact(s, shape, { sev: classify(v), vEq: v, r, f, seed });
ok(classify(3) === 'none' && classify(equivalentSpeed(3, 900, Infinity)) === 'none', 'tiny bump (3 m/s into a wall) = no damage');
ok(['moderate', 'heavy'].includes(classify(equivalentSpeed(10, 900, 14000))) && classify(equivalentSpeed(10, 14000, 900)) === 'none', 'mass: kei-van vs fire truck at 10 m/s hurts the van, not the truck');
let a = hit(fresh(), 0, 1, 5); ok(a.state.condition > 97 && a.hit === null && a.state.scratches === 1, `minor front: scratch only, cond ${a.state.condition}`);
a = hit(fresh(), 0, 1, 16); ok(!!a.hit && a.hit.zone === 'front' && a.state.lights.FL && a.state.lights.FR && a.state.glass.F === 1 && a.state.engine > 0.1 && a.state.hood === 1, `heavy front: dent ${a.hit?.d.toFixed(2)} m, lamps out, windscreen cracked, hood buckled, engine ${a.state.engine.toFixed(2)}, cond ${a.state.condition}`);
a = hit(fresh(), 0, -1, 16); ok(a.hit?.zone === 'rear' && a.state.tail && a.state.glass.R === 1 && a.state.engine === 0 && a.state.trunk === 1, `heavy rear: tail lamps out, rear glass cracked, engine untouched, cond ${a.state.condition}`);
a = hit(fresh(), 1, 0.15, 10); ok(a.hit?.zone === 'right' && a.state.mirrors.R && !a.state.mirrors.L, `moderate right side: dent + right mirror off, cond ${a.state.condition}`);
a = hit(fresh(), -1, 0.15, 16); ok(a.state.doors.L === 1, 'heavy left side: left door sprung');
a = hit(fresh(), 0.8, 0.8, 16); ok(a.hit?.zone === 'FR' && a.wheel === 1 && a.state.tires[1] > 0.2 && a.state.alignment > 0 && a.state.lights.FR && !a.state.lights.FL, `front-right corner: FR wheel hit (tire ${a.state.tires[1].toFixed(2)}, rim ${a.state.wheels[1].toFixed(2)}), pulls right ${a.state.alignment.toFixed(2)}, only FR lamp`);
a = hit(fresh(), -0.8, -0.8, 22); ok(a.wheel === 2 && a.state.tires[2] >= 0.8, `severe rear-left corner: RL tire flat (${a.state.tires[2].toFixed(2)})`);
let s = fresh(); for (let i = 0; i < 6; i++) s = hit(s, 0, 1, 20, i + 1).state; const e = effects(s); ok(s.engine >= 0.97 && e.dead && s.hood === 2 && s.glass.F === 2, `multiple severe front hits accumulate: engine ${s.engine.toFixed(2)} dead=${e.dead}, hood torn off, windscreen shattered, cond ${s.condition}, ${s.hits.length} dents`);
const cost = groupCost(s, 'full', 0), cc = groupCost(s, 'cosmetic', 0), mc = groupCost(s, 'mechanical', 0); ok(cost > 0 && cost < cc + mc, `repair prices tier 0: cosmetic ${cc}, mechanical ${mc}, full ${cost} (10% off)`);
const s2 = repairKinds(s, REPAIR_GROUPS.cosmetic); ok(s2.hits.length === 0 && s2.engine === s.engine && componentLevels(s2).body === 0, `cosmetic repair: dents gone, engine still ${s2.engine.toFixed(2)}, cond ${s2.condition}`);
const s3 = repairKinds(s2, REPAIR_GROUPS.mechanical); ok(s3.condition === 100 && conditionOf(s3) === 100, 'mechanical after cosmetic: factory fresh');
console.log('tier pricing (full repair of that wreck): ' + [0, 2, 4, 6].map((t) => `tier ${t}: ${groupCost(s, 'full', t)}`).join(', '));
// handling numbers: 0-50 km/h time, top speed reached in 30 s, lateral drift over 200 m with the wheel centred
function drive(st: DamageState | null) { const ef = st ? effects(st) : effects(fresh()); const v = { ...V, accel: V.accel * ef.accel, top: V.top * ef.top, grip: Math.min(1, V.grip * ef.grip), steer: V.steer * ef.steer };
  const c: CarState = { x: 0, z: 0, y: 0, heading: 0, speed: 0, steer: 0, vLat: 0, vy: 0, yawRate: 0, accel: 0 } as any; const inp = newInput(); let t = 0, t50 = -1;
  for (; t < 30; t += 1 / 60) { inp.throttle = ef.dead ? 0 : 1; inp.steer = -ef.pull * Math.min(1, Math.abs(c.speed) / 8); stepCar(c, v as any, inp, 1 / 60); if (t50 < 0 && c.speed * 3.6 >= 50) t50 = t; if (Math.hypot(c.x, c.z) > 100 && (c as any).drift === undefined) (c as any).drift = c.x; }
  return { t50: t50 < 0 ? 'never' : t50.toFixed(1) + ' s', top: Math.round(c.speed * 3.6) + ' km/h', drift100: (c as any).drift !== undefined ? (c as any).drift.toFixed(1) + ' m' : 'n/a', ef: Object.fromEntries(Object.entries(ef).map(([k, x]) => [k, typeof x === 'number' ? +x.toFixed(2) : x])) }; }
console.log('HANDLING kei-van');
console.log(' factory      ', JSON.stringify(drive(null)));
console.log(' heavy front  ', JSON.stringify(drive(hit(fresh(), 0, 1, 16).state)));
console.log(' FR corner    ', JSON.stringify(drive(hit(fresh(), 0.8, 0.8, 16).state)));
console.log(' 2x severe FR ', JSON.stringify(drive(hit(hit(fresh(), 0.8, 0.8, 22).state, 0.8, 0.8, 22, 3).state)));
console.log(' wrecked      ', JSON.stringify(drive(s)));
process.exit(fails ? 1 : 0);
