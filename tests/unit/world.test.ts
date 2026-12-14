import * as fs from 'fs';
import * as path from 'path';
import { driveMps } from '../../src/road/coins';
import { DISTRICTS, gateInfo, canClaim, nextDistrict, netWorthOf, wealthRank } from '../../src/world/districts';
import { WORLD_VEHICLES, vehiclesFor, vehicleUnlocked, SPORTS_DRIVE_MPS, WORLD_VEHICLE_BY_ID } from '../../src/world/vehicles';
import { newCar, newInput, stepCar, stepFoot, collide, tickWorldBoost, STEP, ENTER_R, WALK_SPEED, SPRINT_SPEED, BOOST_S, BOOST_COOL_S } from '../../src/world/physics';
import { buildLots, staticColliders, onRoad, SPAWN, gateColliders, LANDMARKS, footBox, ROADS, GATES, NODES, EDGES, WORLD_EXTENT, FLY_CLEAR, WORLD_CEILING, districtOf } from '../../src/world/layout';

test('net worth = spendable + assets; gate panel numbers (spec example shape)', () => {
  expect(netWorthOf(60_000, 45_000).netWorth).toBe(105_000);
  expect(netWorthOf(-5, NaN).netWorth).toBe(0);
  const hills = DISTRICTS.find((d) => d.id === 'hills')!;
  const g = gateInfo({ ...hills, required: 10_000_000 }, 3_500_000);
  expect(g).toMatchObject({ required: 10_000_000, current: 3_500_000, remaining: 6_500_000, pct: 35, eligible: false });
  expect(gateInfo(DISTRICTS[1], 1_000_000)).toMatchObject({ pct: 100, remaining: 0, eligible: true });
});
test('districts unlock in order and stay unlocked; thresholds rise', () => {
  for (let i = 1; i < DISTRICTS.length; i++) expect(DISTRICTS[i].required).toBeGreaterThan(DISTRICTS[i - 1].required);
  const none = new Set<string>();
  expect(canClaim(DISTRICTS[1], none, 1_000_000)).toBe(true); expect(DISTRICTS.map((d) => d.required)).toEqual([0, 1e6, 5e8, 5e9, 75e9, 1e12]);
  expect(canClaim(DISTRICTS[2], none, 1e13)).toBe(false); // must open Suburban first
  expect(canClaim(DISTRICTS[1], new Set(['suburban']), 0)).toBe(false); // already yours
  expect(nextDistrict(new Set(['suburban']))!.id).toBe('downtown');
  expect(wealthRank(0).name).toBeTruthy();
});
test('all existing RR vehicles kept at their tiers, exactly 2 added per wealth level, Lamborfeeties still free', () => {
  const { RR_VEHICLES, NEW_VEHICLES, tierTable } = require('../../src/world/vehicles');
  expect(RR_VEHICLES).toHaveLength(20);
  const tt = tierTable();
  expect(tt).toHaveLength(10);
  for (const t of tt) { expect(t.added).toHaveLength(2); expect(t.existing.length).toBeGreaterThanOrEqual(1); }
  expect(NEW_VEHICLES).toHaveLength(20);
  expect(WORLD_VEHICLES).toHaveLength(40);
  const lf = WORLD_VEHICLES.find((v) => v.tier === 0 && v.foot)!;
  expect(lf).toBeTruthy(); expect(vehicleUnlocked(lf, 0)).toBe(true);
  expect(vehicleUnlocked(WORLD_VEHICLE_BY_ID['kei-van'], 0)).toBe(true);
  for (const v of WORLD_VEHICLES.filter((q) => q.file)) {
    expect(v.file.startsWith('proc:') || ['world','road'].some((d) => fs.existsSync(path.join(__dirname, '../../public', d, 'models', v.file)))).toBe(true);
  }
});
test('physics: accelerates toward top speed, brakes to a stop, never reverses on the brake', () => {
  const v = WORLD_VEHICLES[1]; const s = newCar();
  for (let i = 0; i < 120 * 30; i++) stepCar(s, v, { throttle: 1, steer: 0, brake: false });
  expect(s.speed).toBeGreaterThan(v.top * 0.75); expect(s.speed).toBeLessThanOrEqual(v.top);
  expect(s.z).toBeLessThan(-100); // heading 0 drives north (-Z)
  for (let i = 0; i < 120 * 10; i++) stepCar(s, v, { throttle: 0, steer: 0, brake: true });
  expect(s.speed).toBe(0);
});
test('physics: steering left turns left; walls push out and scrub speed', () => {
  const v = WORLD_VEHICLES[1]; const s = newCar(); s.speed = 10;
  for (let i = 0; i < 120; i++) stepCar(s, v, { throttle: 0.3, steer: 1, brake: false });
  expect(s.x).toBeLessThan(0);
  const c = newCar(0, 1.3); c.speed = 10; const hit = collide(c, 1, [{ kind: 'box', minX: -5, maxX: 5, minZ: -0.5, maxZ: 0.5, id: 'w' }]);
  expect(hit).toBe('w'); expect(c.z).toBeCloseTo(1.5); expect(c.speed).toBeLessThan(10);
  expect(STEP).toBeCloseTo(1 / 120);
});
/** a car parked `back` m outside a locked district's gate, nose pointing through it */
const atGate = (district: string, back: number) => { const g = GATES.find((q) => q.district === district && (q.road.kind === 'avenue' || q.road.kind === 'highway')) ?? GATES.find((q) => q.district === district)!;
  let d = { x: Math.sin(g.heading), z: Math.cos(g.heading) }; if (districtOf(g.x + d.x * 20, g.z + d.z * 20) === district) d = { x: -d.x, z: -d.z };
  return { g, d, x: g.x + d.x * back, z: g.z + d.z * back, h: Math.atan2(d.x, d.z) }; };
test('layout: spawn on the road, houses off the road, the closed gate blocks the road into Suburban', () => {
  expect(onRoad(SPAWN.x, SPAWN.z)).toBe(true);
  const lots = buildLots(); expect(lots.length).toBeGreaterThan(400);
  for (const l of lots) { const o = l.obb; const c = Math.cos(o.h), sn = Math.sin(o.h); for (const [a, b] of [[0, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]]) { const x = o.x + a * o.hx * c + b * o.hz * sn, z = o.z - a * o.hx * sn + b * o.hz * c; expect(onRoad(x, z)).toBe(false); } }
  for (const L of LANDMARKS) { const c = footBox(L, 'x') as any; expect(onRoad(c.x ?? (c.minX + c.maxX) / 2, c.z ?? (c.minZ + c.maxZ) / 2, 1)).toBe(false); }
  expect(lots.some((l) => l.district === 'suburban')).toBe(true);
  const p = atGate('suburban', 12); const car = newCar(p.x, p.z, p.h); car.speed = 15; const cs = [...staticColliders(lots), ...gateColliders('suburban')];
  for (let i = 0; i < 240; i++) { stepCar(car, WORLD_VEHICLES[1], { throttle: 1, steer: 0, brake: false }); collide(car, 1.6, cs); }
  expect((car.x - p.g.x) * p.d.x + (car.z - p.g.z) * p.d.z).toBeGreaterThan(0); // still outside
});

test('hover car top speed matches the RR supercar in-drive speed', () => {
  expect(SPORTS_DRIVE_MPS).toBeCloseTo(driveMps('sports', 0), 8);
  expect(WORLD_VEHICLE_BY_ID['hover-car'].top).toBeCloseTo(SPORTS_DRIVE_MPS, 8);
  expect(WORLD_VEHICLE_BY_ID['hover-car'].top).toBeLessThan(72);
});
test('road network: curved roads over the whole world, one connected graph', () => {
  expect(ROADS.length).toBeGreaterThan(150);
  const km = ROADS.reduce((t, r) => t + r.length, 0) / 1000; expect(km).toBeGreaterThan(60);
  expect(WORLD_EXTENT.maxX - WORLD_EXTENT.minX).toBeGreaterThan(3000);
  expect(WORLD_EXTENT.maxZ - WORLD_EXTENT.minZ).toBeGreaterThan(3000);
  expect(WORLD_CEILING).toBeGreaterThan(200);
  expect(onRoad(SPAWN.x, SPAWN.z)).toBe(true);
  // connectivity: BFS over the routing graph reaches every node
  const seen = new Set<number>([0]); const q = [0]; while (q.length) { const n = q.pop()!; for (const e of NODES[n].adj) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); } }
  expect(seen.size).toBe(NODES.length); expect(EDGES.length).toBeGreaterThan(NODES.length - 1);
});
test('flying vehicles skip houses but not the district gate; ceiling is high', () => {
  const house: any = { kind: 'box', minX: -2, maxX: 2, minZ: -2, maxZ: 2, id: 'house' };
  const gate = gateColliders('suburban');
  const flyer = WORLD_VEHICLE_BY_ID['hover-car'];
  const over = newCar(0, 0, 0); over.y = FLY_CLEAR + 5; over.speed = 20;
  expect(collide(over, 1.5, [house], true)).toBeNull();
  const p = atGate('suburban', 0); const ag = newCar(p.x, p.z, p.h); ag.y = 40; ag.speed = 20;
  expect(collide(ag, 1.6, gate, true)).toBe('gate:suburban');
  expect(FLY_CLEAR).toBeLessThan(WORLD_CEILING);
  const inp = newInput(); inp.throttle = 1; inp.climb = 1;
  const s = newCar(); s.y = 1;
  for (let i = 0; i < 120 * 8; i++) stepCar(s, flyer, inp, STEP);
  expect(s.y).toBeGreaterThan(40);
  expect(s.y).toBeLessThanOrEqual(WORLD_CEILING);
});
test('on foot: walk, then stand close enough to re-enter a parked car', () => {
  const s = newCar(0, 0, 0); const inp = newInput(); inp.mx = 0; inp.mz = -1;
  for (let i = 0; i < 120 * 2; i++) stepFoot(s, inp, STEP);
  expect(s.z).toBeLessThan(-4);
  expect(s.speed).toBeGreaterThan(WALK_SPEED * 0.5);
  expect(Math.hypot(s.x, s.z)).toBeGreaterThan(ENTER_R);
  // walk back toward the parked car (origin) — after 1 s we should be closer
  const away = Math.hypot(s.x, s.z); inp.mz = 1;
  for (let i = 0; i < 120; i++) stepFoot(s, inp, STEP);
  expect(Math.hypot(s.x, s.z)).toBeLessThan(away);
  s.x = 0; s.z = 0.5; s.speed = 0;
  expect(Math.hypot(s.x, s.z)).toBeLessThan(ENTER_R);
});

test('t1057u on foot: walk 9.2 and sprint 14.4, no tunnel through a thin wall at sprint', () => {
  expect(WALK_SPEED).toBeCloseTo(9.2);
  expect(SPRINT_SPEED).toBeCloseTo(14.4);
  const s = newCar(); const inp = newInput(); inp.mz = -1;
  for (let i = 0; i < 120; i++) stepFoot(s, inp, STEP);
  expect(s.speed).toBeGreaterThan(WALK_SPEED * 0.95);
  expect(s.speed).toBeLessThanOrEqual(WALK_SPEED);
  const r = newCar(); const run = newInput(); run.mz = -1; run.boosting = true;
  for (let i = 0; i < 120; i++) stepFoot(r, run, STEP);
  expect(r.speed).toBeGreaterThan(SPRINT_SPEED * 0.95);
  expect(r.speed).toBeLessThanOrEqual(SPRINT_SPEED);
  const w = newCar(); const wall = [{ kind: 'box' as const, minX: -5, maxX: 5, minZ: -20.15, maxZ: -20, id: 'thin' }];
  for (let i = 0; i < 120 * 3; i++) { stepFoot(w, run, STEP); collide(w, 0.4, wall); }
  expect(w.z).toBeGreaterThan(-20); // still on the near side
});

test('t1057u on-foot Run is unlimited; vehicle burst and cooldown are unchanged', () => {
  const st = { boostLeft: 0, coolLeft: 0, boostHeld: false };
  let n = 0;
  for (let i = 0; i < 120 * 10; i++) if (tickWorldBoost('foot', true, st, STEP)) n++;
  expect(n).toBe(1200); expect(st.coolLeft).toBe(0); expect(st.boostLeft).toBe(1);
  expect(tickWorldBoost('foot', false, st, STEP)).toBe(false); expect(st.boostLeft).toBe(0); expect(st.coolLeft).toBe(0);
  const v = { boostLeft: 0, coolLeft: 0, boostHeld: false };
  expect(tickWorldBoost('drive', true, v, STEP)).toBe(true); expect(v.boostLeft).toBeCloseTo(BOOST_S - STEP);
  for (let i = 0; i < 120 * 3; i++) tickWorldBoost('drive', true, v, STEP);
  expect(v.boostLeft).toBe(0); expect(v.coolLeft).toBeGreaterThan(BOOST_COOL_S - 0.6);
  expect(tickWorldBoost('drive', true, v, STEP)).toBe(false); // still cooling, a hold does not retrigger
  for (let i = 0; i < 120 * 6; i++) tickWorldBoost('drive', false, v, STEP);
  expect(v.coolLeft).toBe(0);
  expect(tickWorldBoost('drive', true, v, STEP)).toBe(true);
});

test('map data: every district has its polygon, gates, 2 dealers; island reached by the Crown Bridge', () => {
  const { DEALERS, DISTRICT_ORDER, DISTRICT_POLY, CROWN_BRIDGE, ROADS: R } = require('../../src/world/layout');
  for (const id of DISTRICT_ORDER) { expect(DISTRICT_POLY[id].length).toBeGreaterThan(3); expect(DEALERS.filter((d: any) => d.district === id).length).toBe(2); if (id !== 'starter') expect(GATES.some((g) => g.district === id)).toBe(true); }
  const br = R.find((r: any) => r.name === 'Crown Bridge'); expect(br).toBeTruthy(); expect(br.length).toBeGreaterThan(Math.abs(CROWN_BRIDGE.z1 - CROWN_BRIDGE.z0) - 1);
});

describe('t1056u server thresholds are the single source of truth', () => {
  const { applyServerThresholds, DISTRICTS } = require('../../src/world/districts');
  const saved = DISTRICTS.map((d: any) => d.required);
  afterEach(() => DISTRICTS.forEach((d: any, i: number) => { d.required = saved[i]; }));
  const live = [['starter', 0], ['suburban', 100000], ['downtown', 5000000], ['hills', 300000000], ['island', 20000000000], ['elite', 1000000000000]].map(([id, required]) => ({ id, required }));
  it('adopts a complete increasing list', () => { expect(applyServerThresholds(live)).toBe(true); expect(DISTRICTS.map((d: any) => d.required)).toEqual(live.map((l) => l.required)); });
  it('ignores a partial / decreasing / junk list', () => {
    expect(applyServerThresholds(live.slice(0, 3))).toBe(false); expect(applyServerThresholds(undefined)).toBe(false);
    expect(applyServerThresholds([...live.slice(0, 2), { id: 'downtown', required: 5 }, ...live.slice(3)])).toBe(false);
    expect(DISTRICTS.map((d: any) => d.required)).toEqual(saved);
  });
});
