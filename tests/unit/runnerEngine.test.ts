/** RR runner shared core (stage 2) */
import * as E from '../../src/runner/engine';
test('mode detection + per-vehicle footprints', () => {
  expect(E.moverFor(null).mode).toBe('foot');
  expect(E.moverFor({ id: 'kei-van' }).mode).toBe('ground');
  expect(E.moverFor({ id: 'utility-helicopter', fly: true }).mode).toBe('heli');
  expect(E.moverFor({ id: 'jet', file: 'business-jet.glb', fly: true }).mode).toBe('plane');
  const car = E.moverFor({ id: 'a' }, { w: 1.5, l: 3.4, h: 1.8 }), truck = E.moverFor({ id: 'b' }, { w: 2.5, l: 7.5, h: 3.2 });
  expect(truck.hw).toBeGreaterThan(car.hw); expect(truck.hl).toBeGreaterThan(car.hl);
});
test('first question mark after 10-30 s of active time; timer paused while a question is open', () => {
  const R = E.newRound(42); let t = 0; while (!E.questionDue(R) && t < 40) { E.tickRound(R, 0.1, t * 9, 'starter', 'foot'); t += 0.1; }
  expect(R.active).toBeGreaterThanOrEqual(10); expect(R.active).toBeLessThanOrEqual(30.2);
  E.markSpawned(R); E.openQuestion(R); const a = R.active; E.tickRound(R, 5, 999, 'starter', 'foot'); expect(R.active).toBe(a);
});
test('lives: shield absorbs, wrong answers cost nothing, 3 hits = over', () => {
  const R = E.newRound(1); E.openQuestion(R); E.answerQuestion(R, 'x', 10, 20); expect(R.lives).toBe(3);
  E.givePower(R, 'shield'); expect(E.hitObstacle(R)).toBe('shield'); expect(E.hitObstacle(R)).toBe('life'); expect(E.hitObstacle(R)).toBe('life'); expect(E.hitObstacle(R)).toBe('over');
});
test('foot collisions: slide bar misses a sliding runner, jump block misses a runner 1 m up, other lane is clear', () => {
  const me = E.moverFor(null); const ob: any = { kind: 'obstacle', ob: 'slide', x: 0, y: 0, z: 0, s: 100, off: 0, r: 1, hw: 1, hl: 0.5, h0: 1.1, h1: 2.6 };
  expect(E.collides(ob, 100, 0, 0, me, false)).toBe(true); expect(E.collides(ob, 100, 0, 0, me, true)).toBe(false);
  const jb = { ...ob, ob: 'jump', h0: 0, h1: 0.7 }; expect(E.collides(jb, 100, 0, 0, me)).toBe(true); expect(E.collides(jb, 100, 0, 1, me)).toBe(false);
  expect(E.collides({ ...ob, ob: 'lane', h0: 0, h1: 2.4 }, 100, 2.2, 0, me)).toBe(false);
});
