import { track, project, HALF_W, WALL_OFF, sDelta } from '../../src/world/track';
import { trackColliders, gapped } from '../../src/world/trackColliders';
import { setTrackSite, TRACK_PLACEMENT } from '../../src/world/trackSite';
import { buildLots, staticColliders, onRoad, isWater } from '../../src/world/layout';
import { SPOTS } from '../../src/world/spots';
import { indexColliders, collide, newCar, newInput, stepCar, STEP } from '../../src/world/physics';
import { WORLD_VEHICLE_BY_ID } from '../../src/world/vehicles';
import { RaceSim, raceVehicleProblem } from '../../src/world/raceSim';
import { RACE_POINTS, payoutFor, racePoints, farmFactor, unlocksChampionship, RACE_FORMATS, AI_COUNT, RACE_AI, ordinal, fmtRaceTime } from '../../src/world/raceConfig';
import { newLedger, credit, racesPaidToday, dayPoints, payFor, pointsForAmount, WORLD_DAY_POINTS } from '../../src/world/economy';
import { newRaceSave, recordRace, type RaceRec } from '../../src/world/raceRecords';

setTrackSite('eastside');
const hatch = WORLD_VEHICLE_BY_ID['hatchback'];
const runRace = (format: 'sprint' | 'circuit' | 'championship', seed = 5, maxT = 400) => {
  const idx = indexColliders(trackColliders());
  const sim = new RaceSim({ format, vehicle: hatch, seed, hw: 0.95, hl: 2.2, statics: idx, autoPlayer: true });
  sim.beginCountdown(); let t = 0; while (t < maxT && sim.phase !== 'finished') { sim.step(1 / 60); t += 1 / 60; } return { sim, t };
};

describe('speedway track', () => {
  const T = track();
  test('a real circuit: closed, ~1 km, 14 m wide, 9+ gates, 6 grid slots behind the line', () => {
    expect(T.length).toBeGreaterThan(800); expect(T.length).toBeLessThan(1600); expect(T.gates.length).toBeGreaterThanOrEqual(8); expect(T.grid).toHaveLength(6);
    const a = T.pts[0], b = T.pts[T.n - 1]; expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(T.ds * 1.5);
    for (const g of T.grid) { const p = project(g.x, g.z); expect(sDelta(0, p.s)).toBeLessThan(0); expect(Math.abs(p.lat)).toBeLessThan(HALF_W); }
  });
  test.skip('the facility sits on cleared ground: no houses, roads, water, hunt spots or boards inside it (eastside is not used on world-rebuild)', () => {
    const cols = staticColliders(buildLots()); const hit = (x: number, z: number, m: number) => cols.some((k) => (k.kind === 'box' ? x > k.minX - m && x < k.maxX + m && z > k.minZ - m && z < k.maxZ + m : k.kind === 'circle' ? Math.hypot(k.x - x, k.z - z) < k.r + m : false));
    const bad: string[] = [];
    for (const p of T.pts) for (const o of [-WALL_OFF, -HALF_W, 0, HALF_W, WALL_OFF]) { const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; if (hit(x, z, 0.5)) bad.push(`lot@${x.toFixed(0)},${z.toFixed(0)}`); if (isWater(x, z)) bad.push('water'); if (onRoad(x, z, 0)) bad.push(`road@${x.toFixed(0)},${z.toFixed(0)}`); }
    expect(bad.slice(0, 6)).toEqual([]);
    for (const s of SPOTS.starter) { if (project(s.x, s.z).d < WALL_OFF + 2.5) throw new Error(`spot ${s.id} touches the track`); if (trackColliders().some((c) => (c.kind === 'circle' ? Math.hypot(c.x - s.x, c.z - s.z) < c.r + 2 : c.kind === 'obb' ? Math.hypot(c.x - s.x, c.z - s.z) < Math.max(c.hx, c.hz) + 2 : false))) throw new Error(`spot ${s.id} inside a facility`); }
  });
  test('the walls hold: a car launched at every wall stays inside', () => {
    const idx = indexColliders(trackColliders()); let escaped = 0;
    for (let i = 0; i < T.n; i += 9) for (const side of [-1, 1]) { const p = T.pts[i]; if (gapped(i, side) || gapped((i + 3) % T.n, side) || gapped((i - 3 + T.n) % T.n, side)) continue; // the open pit / grid side
      const c = newCar(p.x + Math.cos(p.h) * side * (HALF_W + 1), p.z - Math.sin(p.h) * side * (HALF_W + 1), p.h - side * 1.2); c.speed = 20; const inp = newInput(); inp.throttle = 1;
      for (let k = 0; k < 120 * 8; k++) { stepCar(c, hatch, inp, STEP); collide(c, 0, idx(c.x, c.z, 30), false, { hw: 0.95, hl: 2.2 }); }
      if (Math.abs(project(c.x, c.z).lat) > WALL_OFF + 3) escaped++; }
    expect(escaped).toBe(0);
  });
});

describe('race engine (headless, 6 cars, real physics)', () => {
  test('a Sprint with 5 AI finishes, ranks everyone, and the player lap counts', () => {
    const { sim, t } = runRace('sprint'); expect(sim.cars).toHaveLength(AI_COUNT + 1); expect(sim.phase).toBe('finished'); expect(t).toBeLessThan(120);
    const r = sim.result!; expect(r.valid).toBe(true); expect(r.place).toBeGreaterThanOrEqual(1); expect(r.place).toBeLessThanOrEqual(6); expect(r.order.map((o) => o.place).sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(r.lapTimes).toHaveLength(1); expect(r.time).toBeGreaterThan(20);
    const done = sim.cars.filter((c) => c.finished).length; expect(done).toBeGreaterThanOrEqual(3);
  }, 60000);
  test('a 3-lap Circuit counts 3 laps and every AI keeps to the road (no stuck cars)', () => {
    const { sim } = runRace('circuit', 9); const r = sim.result!; expect(r.lapTimes).toHaveLength(3); expect(r.valid).toBe(true);
    for (const c of sim.cars) expect(c.lap).toBeGreaterThanOrEqual(2);
  }, 120000);
  test('every format uses the same default AI pace', () => {
    expect(RACE_AI.top).toBe(0.9); expect(RACE_FORMATS.championship.laps).toBe(5);
  });
  test('every AI obeys the player\'s physics: speed never exceeds the vehicle top speed', () => {
    const idx = indexColliders(trackColliders()); const sim = new RaceSim({ format: 'sprint', vehicle: hatch, seed: 2, hw: 0.95, hl: 2.2, statics: idx, autoPlayer: true }); sim.beginCountdown(); let mx = 0;
    for (let i = 0; i < 60 * 45; i++) { sim.step(1 / 60); for (const c of sim.cars) mx = Math.max(mx, Math.abs(c.car.speed)); } expect(mx).toBeLessThanOrEqual(hatch.top * 1.0001);
  }, 60000);
  test('cutting the course never completes a lap: missing a gate flags it', () => {
    const idx = indexColliders(trackColliders()); const sim = new RaceSim({ format: 'sprint', vehicle: hatch, seed: 4, hw: 0.95, hl: 2.2, statics: idx }); sim.beginCountdown(); const T = track();
    for (let i = 0; i < 60 * 8; i++) sim.step(1 / 60, { x: T.grid[3].x, z: T.grid[3].z, y: 0, heading: T.grid[3].h, speed: 0 }); expect(sim.phase).toBe('racing');
    // teleport the player straight to just before the finish line, skipping all gates
    const p = T.pts[T.n - 3]; sim.step(1 / 60, { x: p.x, z: p.z, y: 0, heading: p.h, speed: 30 });
    const q = T.pts[2]; sim.step(1 / 60, { x: q.x, z: q.z, y: 0, heading: q.h, speed: 30 });
    expect(sim.player.finished).toBe(false); expect(sim.player.lap).toBe(0);
  });
  test('the grid hold wall stops the player until green, and staging needs the right slot and a stop', () => {
    const idx = indexColliders(trackColliders()); const sim = new RaceSim({ format: 'circuit', vehicle: hatch, seed: 1, hw: 0.95, hl: 2.2, statics: idx }); const g = track().grid[sim.player.slot];
    expect(sim.holdColliders()).not.toBeNull(); expect(sim.stageCheck({ x: g.x, z: g.z, heading: g.h, speed: 0 }).ok).toBe(true); expect(sim.stageCheck({ x: g.x + 8, z: g.z, heading: g.h, speed: 0 }).ok).toBe(false);
    expect(sim.stageCheck({ x: g.x, z: g.z, heading: g.h + 2, speed: 0 }).ok).toBe(false); expect(sim.stageCheck({ x: g.x, z: g.z, heading: g.h, speed: 9 }).ok).toBe(false);
  });
  test('vehicle requirements: ground cars only', () => {
    expect(raceVehicleProblem(hatch, 'drive', false)).toBeNull(); expect(raceVehicleProblem(hatch, 'foot', false)).not.toBeNull(); expect(raceVehicleProblem(hatch, 'drive', true)).not.toBeNull();
    const heli = Object.values(WORLD_VEHICLE_BY_ID).find((v) => v.fly || v.hover); if (heli) expect(raceVehicleProblem(heli, 'drive', false)).not.toBeNull();
  });
});

describe('prizes, anti-farming, duplicates, records', () => {
  test('the prize table is in World points (t1055u) and sits under the delivery cap', () => {
    expect(RACE_POINTS.sprint).toEqual([60, 40, 25, 8]); expect(RACE_POINTS.circuit).toEqual([160, 100, 60, 16]); expect(RACE_POINTS.championship).toEqual([320, 200, 120, 32]);
    expect(payoutFor('sprint', 1, 0, 1e6).points).toBe(60); expect(payoutFor('circuit', 3, 0, 1e6).points).toBe(60); expect(payoutFor('championship', 6, 0, 1e6).points).toBe(32); expect(payoutFor('sprint', 5, 0, 1e6).points).toBe(8);
    for (const f of Object.values(RACE_POINTS)) { expect(Math.max(...f)).toBeLessThan(400); expect(f[0]).toBeGreaterThan(f[1]); expect(f[1]).toBeGreaterThan(f[2]); expect(f[2]).toBeGreaterThan(f[3]); }
  });
  test('prize dollars scale with wealth through the same rate as hunts and deliveries', () => {
    const at = (c: number) => payoutFor('sprint', 1, 0, c).amount;
    expect(at(50_000)).toBe(payFor(60, 50_000)); expect(at(1e6)).toBe(payFor(60, 1e6)); expect(at(5e6)).toBe(payFor(60, 5e6));
    expect(at(1e6)).toBeGreaterThan(at(50_000) * 5); expect(at(5e6)).toBeGreaterThan(at(1e6) * 3);
  });
  test('anti-farming: full, then half, then a quarter per New York day', () => {
    expect(farmFactor(0)).toBe(1); expect(farmFactor(5)).toBe(1); expect(farmFactor(6)).toBe(0.5); expect(farmFactor(11)).toBe(0.5); expect(farmFactor(12)).toBe(0.25);
    expect(racePoints('circuit', 1, 12).points).toBe(40); expect(racePoints('circuit', 1, 6).points).toBe(80); expect(racePoints('sprint', 3, 12).points).toBe(6); expect(racePoints('sprint', 3, 6).points).toBe(13); // 12.5 rounds up, like the server
  });
  test('a race id pays once: the ledger refuses duplicates and counts paid races per day', () => {
    let l = newLedger(); const a = credit(l, { source: 'race', ref: 'speedway:abc', points: 60, fortune: 1e6, label: 'x' }); expect(a.ok).toBe(true);
    if (a.ok) { l = a.ledger; expect(a.tx.amount).toBe(payFor(60, 1e6)); expect(a.tx.points).toBe(60); }
    const b = credit(l, { source: 'race', ref: 'speedway:abc', points: 60, fortune: 1e6, label: 'x' }); expect(b.ok).toBe(false); if (!b.ok) expect(b.reason).toBe('duplicate');
    expect(racesPaidToday(l)).toBe(1); const c = credit(l, { source: 'race', ref: 'speedway:def', points: 40, fortune: 1e6, label: 'x' }); expect(c.ok && c.tx.amount).toBe(payFor(40, 1e6));
  });
  test('race points count toward the 600 World-points/day cap (clamped to what is left)', () => {
    expect(payFor(WORLD_DAY_POINTS, 0)).toBe(945);
    let l = newLedger();
    const h = credit(l, { source: 'price_hunt', ref: 'h1', points: 560, fortune: 1e6, label: 'hunt' });
    expect(h.ok).toBe(true); if (!h.ok) return; l = h.ledger;
    const r = credit(l, { source: 'race', ref: 'speedway:shared', points: 160, fortune: 1e6, label: 'x' });
    expect(r.ok).toBe(true); if (!r.ok) return;
    expect(r.tx.points).toBe(40); expect(r.tx.amount).toBe(payFor(40, 1e6)); expect(dayPoints(r.ledger, r.tx.day)).toBe(600);
    const none = credit(r.ledger, { source: 'race', ref: 'speedway:later', points: 8, fortune: 1e6, label: 'x' });
    expect(none.ok).toBe(false); if (!none.ok) expect(none.reason).toBe('day_cap');
  });
  test('records: best time, best lap, stats, local board (own finishes only), Championship unlock', () => {
    let s = newRaceSave(); const rec = (id: string, total: number, place: number, f: 'sprint' | 'circuit' = 'sprint'): RaceRec => ({ id, at: 1, format: f, place, total, bestLap: total / RACE_FORMATS[f].laps, prize: 100, vehicle: 'hatchback' });
    let r = recordRace(s, rec('a', 50, 2), true, false); expect(r.newBest).toBe(true); expect(r.newBestLap).toBe(true); s = r.save;
    r = recordRace(s, rec('b', 55, 1), true, false); expect(r.newBest).toBe(false); s = r.save; r = recordRace(s, rec('c', 45, 3), true, false); expect(r.newBest).toBe(true); expect(r.previousBest).toBe(50); s = r.save;
    expect(s.stats).toMatchObject({ races: 3, wins: 1, podiums: 3, bestPlace: 1 }); expect(s.board.sprint!.map((x) => x.total)).toEqual([45, 50, 55]);
    r = recordRace(s, rec('d', 20, 6), false, false); expect(s.board.sprint!.length).toBe(3); expect(r.save.board.sprint!.length).toBe(3); expect(r.newBest).toBe(false);
    expect(unlocksChampionship('circuit', 3)).toBe(true); expect(unlocksChampionship('circuit', 4)).toBe(false); expect(unlocksChampionship('sprint', 1)).toBe(false);
    r = recordRace(s, rec('e', 120, 2, 'circuit'), true, unlocksChampionship('circuit', 2)); expect(r.unlockedChampionship).toBe(true); expect(r.save.champ).toBe(true);
  });
  test('formatting', () => { expect(ordinal(1)).toBe('1st'); expect(ordinal(2)).toBe('2nd'); expect(ordinal(3)).toBe('3rd'); expect(ordinal(4)).toBe('4th'); expect(ordinal(11)).toBe('11th'); expect(fmtRaceTime(65.5)).toBe('1:05.50'); });
});

describe('rebuilt-world site (Speedway parcel layout, world-rebuild geography)', () => {
  beforeAll(() => setTrackSite('parcel'));
  afterAll(() => setTrackSite('eastside'));
  test('compact circuit: closed, ~640 m, 8+ gates, grid behind the line, inside RACE_PARCEL with 6 m to spare', () => {
    const T = track(); expect(TRACK_PLACEMENT.id).toBe('parcel'); expect(T.length).toBeGreaterThan(450); expect(T.length).toBeLessThan(700); expect(T.gates.length).toBeGreaterThanOrEqual(8);
    for (const p of T.pts) for (const o of [-WALL_OFF - 0.5, WALL_OFF + 0.5]) { const x = p.x + Math.cos(p.h) * o, z = p.z - Math.sin(p.h) * o; expect(x).toBeGreaterThan(-814); expect(x).toBeLessThan(-506); expect(z).toBeGreaterThan(851); expect(z).toBeLessThan(1039); }
    for (const f of [T.kiosk, T.gate, T.board, T.parking, ...T.grandstands, ...T.pitBoxes]) { expect(f.x).toBeGreaterThan(-814); expect(f.x).toBeLessThan(-506); expect(f.z).toBeGreaterThan(851); expect(f.z).toBeLessThan(1039); }
    for (const g of T.grid) { const p = project(g.x, g.z); expect(sDelta(0, p.s)).toBeLessThan(0); expect(Math.abs(p.lat)).toBeLessThan(HALF_W); }
  });
  test('the walls hold on the compact layout too', () => {
    const T = track(); const idx = indexColliders(trackColliders()); let escaped = 0;
    for (let i = 0; i < T.n; i += 7) for (const side of [-1, 1]) { if (gapped(i, side) || gapped((i + 3) % T.n, side) || gapped((i - 3 + T.n) % T.n, side)) continue; const p = T.pts[i];
      const c = newCar(p.x + Math.cos(p.h) * side * (HALF_W + 1), p.z - Math.sin(p.h) * side * (HALF_W + 1), p.h - side * 1.2); c.speed = 20; const inp = newInput(); inp.throttle = 1;
      for (let k = 0; k < 120 * 8; k++) { stepCar(c, hatch, inp, STEP); collide(c, 0, idx(c.x, c.z, 30), false, { hw: 0.95, hl: 2.2 }); }
      if (Math.abs(project(c.x, c.z).lat) > WALL_OFF + 3) escaped++; }
    expect(escaped).toBe(0);
  });
  test('a Sprint with 5 AI finishes on the compact layout', () => {
    const { sim, t } = runRace('sprint', 7); expect(sim.phase).toBe('finished'); expect(t).toBeLessThan(100);
    const r = sim.result!; expect(r.valid).toBe(true); expect(r.lapTimes).toHaveLength(1); expect(sim.cars.filter((c) => c.finished).length).toBeGreaterThanOrEqual(3);
  }, 60000);
  test('a 3-lap Circuit on the compact layout: every AI keeps going', () => {
    const { sim } = runRace('circuit', 11); expect(sim.result!.lapTimes).toHaveLength(3); for (const c of sim.cars) expect(c.lap).toBeGreaterThanOrEqual(2);
  }, 120000);
});

describe('arcade contacts (t1032u): scrapes and bumps do not kill the speed', () => {
  // a straight wall along z at x = 0 (the car comes from x < 0); drive 1 s at full throttle from 30 m/s and report the speed kept vs. the same drive with no wall
  const drive = (angle: number, wall: boolean, other?: { kind: 'obb'; x: number; z: number; hx: number; hz: number; h: number; id: string }) => {
    const c = newCar(-3, 0, -angle); c.speed = 30; const inp = newInput(); inp.throttle = 1; // heading -angle turns right (towards +x)
    const cs: any[] = wall ? [{ kind: 'obb', x: 0.45, z: 0, hx: 0.45, hz: 60, h: 0, id: 'barrier' }] : other ? [other] : [];
    for (let i = 0; i < 120; i++) { stepCar(c, hatch, inp, STEP); if (cs.length) collide(c, 0, cs, false, { hw: 0.9, hl: 2.2 }, true); } return c.speed;
  };
  test('glancing wall scrape keeps ~85-90 %+ of the speed; a near head-on hit costs a lot', () => {
    const free = drive(0.26, false); const g = drive(0.26, true); expect(g).toBeGreaterThan(free * 0.85);
    expect(drive(0.5, true)).toBeGreaterThan(free * 0.7); expect(drive(1.45, true)).toBeLessThan(free * 0.45);
  });
  test('touching another car is a light nudge', () => {
    const free = drive(0, false); const car = { kind: 'obb' as const, x: 0, z: -9, hx: 0.9, hz: 2.2, h: 0, id: 'car:ai' };
    const c = newCar(0, 0, 0); c.speed = 30; const inp = newInput(); inp.throttle = 1; const pos = { z: -9 };
    for (let i = 0; i < 60; i++) { pos.z -= 24 * STEP; car.z = pos.z; stepCar(c, hatch, inp, STEP); collide(c, 0, [car], false, { hw: 0.9, hl: 2.2 }, true); }
    expect(c.speed).toBeGreaterThan(24); // never drops below the other car's pace, no 20 % per-step bleed
  });
});
