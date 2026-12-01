import fs from 'node:fs';
import path from 'node:path';
import { goldPlan, GOLD_TRIM_RE, boostFor, boostSpeedMul, GOLD_MAX } from '../../src/road/upgrades';
import { VEHICLES } from '../../src/road/vehicles';
import { RIDES, STAT_IDS, STAT_NAMES, cruiseMps, topMph, newRoadSave, lookFor, MAX_LEVEL } from '../../src/road/road';

const glb = (file: string) => { const b = fs.readFileSync(path.join(__dirname, '../../public/road/models', file)); const l = b.readUInt32LE(12); return JSON.parse(b.subarray(20, 20 + l).toString('utf8')); };
// procedural rides ('proc:chinook') build their meshes in code (three is ESM-only under jest): read the material names it declares, m('name', ...)
const procMats = (file: string): string[] => { const src = fs.readFileSync(path.join(__dirname, '../../src/road', file.slice(5) + '.ts'), 'utf8'); return [...src.matchAll(/\bm\('([\w]+)'/g)].map((x) => x[1]); };
const mats = (file: string): string[] => (file.startsWith('proc:') ? procMats(file) : (glb(file).materials ?? []).map((m: any) => m.name));

describe('gold finish / gold glow', () => {
  it('level 0 does nothing, every level after is a visible step up', () => {
    for (const trim of [true, false]) {
      const p0 = goldPlan(0, trim); expect(p0.glow).toBe(0); expect(p0.body).toBe(0); expect(p0.trim).toBe(false);
      for (let l = 1; l <= GOLD_MAX; l++) {
        const a = goldPlan(l - 1, trim), b = goldPlan(l, trim);
        expect(b.glow).toBeGreaterThan(a.glow);
        expect(b.body).toBeGreaterThanOrEqual(a.body);
      }
      const p1 = goldPlan(1, trim); expect(p1.glow).toBeGreaterThan(0); expect(p1.trim || p1.body > 0).toBe(true);
      expect(goldPlan(5, trim).solid).toBe(true); expect(goldPlan(5, trim).body).toBe(1);
    }
  });
  it('clamps silly levels', () => { expect(goldPlan(99, true)).toEqual(goldPlan(5, true)); expect(goldPlan(-3, false)).toEqual(goldPlan(0, false)); });
  it('gold is no longer an upgrade: the scene always gets the stock look', () => {
    const r = newRoadSave(); (r.garage as any).suv = { rims: 3 }; expect(lookFor(r, 'suv')).toMatchObject({ gold: false, goldLevel: 0 });
  });
  for (const ride of RIDES) {
    if (ride.id === 'walk') continue;
    it(`${ride.id}: the paint the gold mixes into exists in its model, and level 1 changes something you can see`, () => {
      const d = VEHICLES[ride.id]; const names = mats(d.file);
      expect(d.paint.some((p) => names.includes(p))).toBe(true);
      for (const g of d.goldOnly ?? []) expect(names).toContain(g);
      const trimMats = names.filter((n) => GOLD_TRIM_RE.test(n));
      const plan = goldPlan(1, !d.air && d.wheelR != null && trimMats.length > 0);
      // either gold trim materials exist (and are used), or the body itself tints at level 1
      expect(plan.body > 0 || trimMats.length > 0).toBe(true);
    });
  }
});

describe('the runner (gold glow on foot)', () => {
  it('ships the detailed CC0 character, its hair on the same rig, and the clips the scene plays', () => {
    const dir = path.join(__dirname, '../../public/road/models/runner');
    const body = JSON.parse(fs.readFileSync(path.join(dir, 'body.gltf'), 'utf8')); const hair = JSON.parse(fs.readFileSync(path.join(dir, 'hair.gltf'), 'utf8'));
    const anims = glb('runner/anims.glb'); const clips = anims.animations.map((a: any) => a.name);
    expect(clips).toEqual(expect.arrayContaining(['Idle_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Driving_Loop']));
    expect(body.materials.map((m: any) => m.name)).toEqual(expect.arrayContaining(['MI_Superhero_Male', 'MI_Hair_1', 'MI_Eyes']));
    const tris = body.meshes.reduce((n: number, m: any) => n + m.primitives.reduce((k: number, p: any) => k + body.accessors[p.indices].count / 3, 0), 0);
    expect(tris).toBeGreaterThan(10000);
    for (const im of [...body.images, ...hair.images]) expect(fs.existsSync(path.join(dir, im.uri))).toBe(true);
    const bones = new Set(body.skins[0].joints.map((i: number) => body.nodes[i].name));
    for (const i of hair.skins[0].joints) expect(bones.has(hair.nodes[i].name)).toBe(true);
    for (const n of ['pelvis', 'foot_l', 'Head']) expect(bones.has(n)).toBe(true);
  });
});

describe('power and boost', () => {
  for (const ride of RIDES) {
    it(`${ride.id}: every Power level raises cruise speed and the top mph`, () => {
      const r = newRoadSave();
      let prevV = -1, prevMph = -1;
      for (let l = 0; l <= MAX_LEVEL; l++) {
        r.garage[ride.id] = { engine: l };
        const v = cruiseMps(ride.id, l), mph = topMph(r, ride.id);
        expect(v).toBeGreaterThan(prevV); expect(mph).toBeGreaterThanOrEqual(prevMph); prevV = v; prevMph = mph;
      }
      r.garage[ride.id] = { engine: 0 }; const lo = topMph(r, ride.id); r.garage[ride.id] = { engine: MAX_LEVEL }; expect(topMph(r, ride.id)).toBeGreaterThan(lo);
      expect(STAT_IDS.every((s) => STAT_NAMES[ride.id][s].name.length > 0)).toBe(true);
    });
  }
  it('boost: none at level 0, stronger every level, and it speeds the ride up', () => {
    expect(boostFor(0)).toBe(0);
    for (let l = 1; l <= MAX_LEVEL; l++) expect(boostFor(l)).toBeGreaterThan(boostFor(l - 1));
    expect(boostFor(MAX_LEVEL)).toBeLessThanOrEqual(1);
    expect(boostSpeedMul(0)).toBe(1); expect(boostSpeedMul(boostFor(1))).toBeGreaterThan(1); expect(boostSpeedMul(boostFor(5))).toBeGreaterThan(boostSpeedMul(boostFor(1)));
  });
});
