import { WORLD_VEHICLE_BY_ID } from '../../src/world/vehicles';
import { newCar, newInput, stepFoot, STEP } from '../../src/world/physics';
import {
  isLamborfeetiesFpv, applyFeetFpvLookDrag, dampFeetFpvLook, filterFeetFpvStick,
  LOOK_YAW_SENS, LOOK_PITCH_SENS, LOOK_PITCH_MIN, LOOK_PITCH_MAX,
  FPV_FEET_YAW_SENS, FPV_FEET_PITCH_SENS, FPV_FEET_PITCH_MIN, FPV_FEET_PITCH_MAX,
  FPV_FEET_LOOK_DEAD_PX, FPV_FEET_STICK_DEAD, FPV_FEET_TURN_MUL,
} from '../../src/world/fpvFeet';

test('FPV feel applies only to Lamborfeeties (walk) in first person', () => {
  const walk = WORLD_VEHICLE_BY_ID['walk'];
  const kick = WORLD_VEHICLE_BY_ID['kick'];
  const kei = WORLD_VEHICLE_BY_ID['kei-van'];
  expect(walk.foot).toBe(true);
  expect(walk.name).toMatch(/Lamborfeeties/i);
  expect(isLamborfeetiesFpv('first', walk)).toBe(true);
  expect(isLamborfeetiesFpv('regular', walk)).toBe(false);
  expect(isLamborfeetiesFpv('far', walk)).toBe(false);
  expect(isLamborfeetiesFpv('first', kick)).toBe(false);
  expect(isLamborfeetiesFpv('first', kei)).toBe(false);
  expect(isLamborfeetiesFpv('first', null)).toBe(false);
});

test('FPV Lamborfeeties look is half as sensitive, with a dead zone and a tighter pitch clamp', () => {
  expect(FPV_FEET_YAW_SENS).toBeCloseTo(LOOK_YAW_SENS / 2, 10);
  expect(FPV_FEET_PITCH_SENS).toBeCloseTo(LOOK_PITCH_SENS / 2, 10);
  // a 20 px drag turns about half as far as the old third-person look
  const dx = 20, dy = 16;
  const fpv = applyFeetFpvLookDrag(0, 0, dx, dy);
  const oldYaw = 0 - dx * LOOK_YAW_SENS;
  expect(Math.abs(fpv.lookYaw)).toBeLessThan(Math.abs(oldYaw));
  const mag = Math.hypot(dx, dy);
  expect(Math.abs(fpv.lookYaw)).toBeCloseTo(((mag - FPV_FEET_LOOK_DEAD_PX) / mag) * dx * FPV_FEET_YAW_SENS, 10);
  // tiny jitter is ignored
  const dead = applyFeetFpvLookDrag(1, 0.2, 1, 0.5);
  expect(dead.lookYaw).toBe(1);
  expect(dead.lookPitch).toBe(0.2);
  // pitch is clamped to the FPV range (wider look-down than third-person's -0.15, short of flipping over)
  const up = applyFeetFpvLookDrag(0, 0, 0, 4000);
  const down = applyFeetFpvLookDrag(0, 0, 0, -4000);
  expect(up.lookPitch).toBe(FPV_FEET_PITCH_MAX);
  expect(down.lookPitch).toBe(FPV_FEET_PITCH_MIN);
  expect(FPV_FEET_PITCH_MIN).toBeLessThan(LOOK_PITCH_MIN);
  expect(FPV_FEET_PITCH_MAX).toBeLessThan(LOOK_PITCH_MAX);
  expect(FPV_FEET_PITCH_MAX).toBeLessThan(Math.PI / 2);
});

test('look and stick are damped; a small stick deflection is dead-zoned; other modes stay raw', () => {
  const a = dampFeetFpvLook(0, 0, 1, 0.4, 1 / 60);
  expect(a.yaw).toBeGreaterThan(0);
  expect(a.yaw).toBeLessThan(0.3);
  expect(a.pitch).toBeGreaterThan(0);
  expect(a.pitch).toBeLessThan(0.2);
  // raw path (third-person / other vehicles): values pass through
  const raw = filterFeetFpvStick(0.5, -0.8, 0, 0, 1 / 60, false);
  expect(raw.steer).toBe(0.5);
  expect(raw.throttle).toBe(-0.8);
  // inside the FPV dead zone -> 0 immediately
  const z = filterFeetFpvStick(FPV_FEET_STICK_DEAD * 0.5, 0, 0, 0, 1 / 60, true);
  expect(z.steer).toBe(0);
  // a hard deflection eases in, not a snap
  const s = filterFeetFpvStick(1, 0, 0, 0, 1 / 60, true);
  expect(s.steer).toBeGreaterThan(0);
  expect(s.steer).toBeLessThan(0.3);
});

test('FPV Lamborfeeties heading turns at half rate; default stepFoot is unchanged', () => {
  const inp = newInput(); inp.mx = 1; inp.mz = 0; // want heading = -PI/2 from heading 0
  const a = newCar(0, 0, 0); const b = newCar(0, 0, 0);
  stepFoot(a, inp, STEP);
  stepFoot(b, inp, STEP, FPV_FEET_TURN_MUL);
  expect(Math.abs(b.heading)).toBeCloseTo(Math.abs(a.heading) * FPV_FEET_TURN_MUL, 8);
  expect(Math.abs(a.heading)).toBeCloseTo(11 * STEP, 8);
});
