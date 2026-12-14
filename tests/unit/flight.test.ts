/** t1036u: flying climb/descend/accel and the vertical rate cap are 3×; ground + ceiling clamps still hold. */
import { stepFlight, HELI_TUNE, PLANE_TUNE, MAX_VY, type FlightState } from '../../src/world/flight';

const heli: any = { id: 'utility-helicopter', file: 'utility-helicopter.glb', top: 40, accel: 8, brake: 12, wheelbase: 5, fly: true };
const plane: any = { id: 'vintage-prop-fighter', file: 'vintage-prop-fighter.glb', top: 60, accel: 9, brake: 12, wheelbase: 6, fly: true };
const S = (): FlightState => ({ x: 0, z: 0, y: 0.7, heading: 0, speed: 0, vLat: 0, steer: 0, yawRate: 0, accel: 0, vy: 0 });
const run = (s: FlightState, v: any, inp: any, sec: number, lo = 0.7, ceil = 560, dt = 1 / 120) => {
  for (let t = 0; t < sec; t += dt) stepFlight(s, v, { boosting: false, ...inp }, dt, lo, ceil);
};

test('vertical climb, descend, accel and MAX_VY are 3× the previous rates; yaw is unchanged', () => {
  expect(HELI_TUNE).toEqual({ climb: 21, descend: 15, vAcc: 18, yaw: 1.15 });
  expect(PLANE_TUNE).toEqual({ climb: 36, descend: 30, vAcc: 24, yaw: 0.75 });
  expect(MAX_VY).toBe(42);
});

test('heli reaches the 3× climb cap and does not exceed MAX_VY', () => {
  const h = S();
  h.spool = 1;
  run(h, heli, { throttle: 0, steer: 0, climb: 1 }, 3);
  expect(h.vy).toBeGreaterThan(20.5);
  expect(h.vy).toBeLessThanOrEqual(21.01);
  expect(h.vy).toBeLessThanOrEqual(MAX_VY);
  expect(h.y).toBeGreaterThan(15);
});

test('faster descent and climb stop at the ground and the existing ceiling', () => {
  for (const dt of [1 / 120, 1 / 24]) {
    const ceil = S(); ceil.y = 20; ceil.spool = 1;
    run(ceil, heli, { throttle: 0, steer: 0, climb: 1 }, 8, 0.7, 80, dt);
    expect(ceil.y).toBe(80);
    expect(ceil.vy).toBeLessThanOrEqual(0);

    const land = S(); land.y = 40; land.spool = 1;
    run(land, heli, { throttle: 0, steer: 0, climb: -1 }, 8, 0.7, 80, dt);
    expect(land.y).toBe(0.7);
    expect(land.vy).toBe(0);

    const pceil = S(); pceil.y = 20; pceil.speed = 50;
    run(pceil, plane, { throttle: 1, steer: 0, climb: 1 }, 8, 0.7, 80, dt);
    expect(pceil.y).toBe(80);
    expect(pceil.vy).toBeLessThanOrEqual(0);

    const pdown = S(); pdown.y = 40; pdown.speed = 50;
    run(pdown, plane, { throttle: 0, steer: 0, climb: -1 }, 8, 0.7, 80, dt);
    expect(pdown.y).toBe(0.7);
    expect(pdown.vy).toBe(0);
  }
});
