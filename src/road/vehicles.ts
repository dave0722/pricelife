/**
 * Road to Riches 3D vehicles: one free CC0 model per PriceLife ride (tiers.ts TRAVEL_MODES), all from tevy.dev
 * (CC0 1.0, no attribution required; see public/road/LICENSES.md). Models face +Z in their files; the chase camera looks
 * down -Z, so the scene turns them around. `w`/`h` are the model's real width/height in meters (tevy metadata).
 */
import type { RideId } from './road';

export interface VehicleDef {
  mode: RideId;
  file: string;
  /** real width / height / length (m) */
  w: number; h: number; len: number;
  /** flying rides hover this high over the road (m) */
  air?: number;
  /** materials recoloured by the Paint upgrade */
  paint: string[];
  /** materials that keep their own colour but still turn gold with the Gold upgrade (e.g. the rocket's white skin) */
  goldOnly?: string[];
  /** wheel / rotor nodes to spin */
  spin?: { name: string; axis: 'x' | 'y' | 'z'; rate: number }[];
  /** the casual walker rides on top (skateboard) or walks (on foot) */
  rider?: 'walk' | 'stand' | 'sit';
  /** limo: stretch the sedan body along its length */
  stretch?: number;
  /** extra model rotation (rocket flies nose first) */
  rot?: [number, number, number];
  scale?: number;
  /** drive / chase camera only: stand this much further back (the Chinook's tall boxy tail read bigger than the other aircraft from behind) */
  chaseFit?: number;
  /** tail-light / exhaust anchor in model space (+Z is the front in the file) */
  tail?: [number, number, number][];
  /** wheel radius (m): wheels spin at exactly speed / radius so they roll without skidding */
  wheelR?: number;
  /** two-wheelers lean into the sway */
  lean?: boolean;
  /** nodes hidden in flight (landing gear retracted) */
  hide?: RegExp;
  /** aircraft flight attitude: nose-down pitch (heli) and bank amplitude (radians) */
  pitch?: number; bank?: number;
  /** jet engine nozzles (model space) for heat shimmer / contrails */
  contrail?: [number, number, number][];
}

const WHEELS4 = ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].map((name) => ({ name, axis: 'x' as const, rate: 1 }));
const GEAR = /^gear_/;

export const VEHICLES: Record<RideId, VehicleDef> = {
  walk: { mode: 'walk', file: 'casual-walker.glb', w: 0.7, h: 1.79, len: 0.38, paint: [], rider: 'walk' },
  skate: { mode: 'skate', file: 'street-skateboard.glb', w: 0.5, h: 1.9, len: 0.81, paint: ['skateboard_set_body1'], rider: 'stand', wheelR: 0.027,
    spin: ['skateboard_wheel_FL', 'skateboard_wheel_FR', 'skateboard_wheel_RL', 'skateboard_wheel_RR'].map((name) => ({ name, axis: 'x' as const, rate: 6 })) },
  bike: { mode: 'bike', file: 'city-bicycle.glb', w: 0.63, h: 1.15, len: 1.87, paint: ['city-bicycle_body1'], rider: 'sit', wheelR: 0.34, lean: true,
    spin: [{ name: 'wheel_F', axis: 'x', rate: 2.2 }, { name: 'wheel_R', axis: 'x', rate: 2.2 }, { name: 'cranks', axis: 'x', rate: 0.8 }] },
  moped: { mode: 'moped', file: 'motor-scooter.glb', w: 0.71, h: 1.3, len: 1.85, paint: ['motor-scooter_body1'], rider: 'sit', wheelR: 0.2, lean: true,
    spin: [{ name: 'wheel_F', axis: 'x', rate: 2.8 }, { name: 'wheel_R', axis: 'x', rate: 2.8 }], tail: [[0, 0.62, -0.9]] },
  suv: { mode: 'suv', file: 'suv.glb', w: 2.14, h: 1.7, len: 4.65, paint: ['paint', 'paint_body'], spin: WHEELS4, wheelR: 0.37, tail: [[-0.72, 0.98, -2.3], [0.72, 0.98, -2.3]] },
  sports: { mode: 'sports', file: 'supercar.glb', w: 2.32, h: 1.16, len: 4.6, paint: ['paint'], spin: WHEELS4, wheelR: 0.35, tail: [[-0.7, 0.78, -2.25], [0.7, 0.78, -2.25]] },
  limo: { mode: 'limo', file: 'family-sedan.glb', w: 2.1, h: 1.45, len: 7.4, paint: ['paint', 'paint_body'], spin: WHEELS4, wheelR: 0.33, stretch: 1.55, tail: [[-0.68, 0.86, -3.7], [0.68, 0.86, -3.7]] },
  // CH-47 Chinook (David, Nov 28 11:40 PM): procedural (chinook.ts), tandem rotors turning opposite ways; same ride id / stats
  heli: { mode: 'heli', file: 'tandem-rotor-helicopter.glb', w: 6.9, h: 3.5, len: 13.2, air: 26, paint: ['paint_slate'], chaseFit: 1.35, pitch: 0.06, bank: 0.06, scale: 0.6, /* t1102u: real CC0 tandem-rotor GLB (tevy.dev, lod1) replaces the procedural chinook; same ride id / stats / collider dims */
    spin: [{ name: 'front_rotor', axis: 'y', rate: 8 }, { name: 'rear_rotor', axis: 'y', rate: -8 }] },
  jet: { mode: 'jet', file: 'business-jet.glb', w: 18.43, h: 5.59, len: 20.67, air: 60, paint: ['paint_white', 'paint_white_2s'], hide: GEAR, bank: 0.1, contrail: [[-2.1, 2.4, -6], [2.1, 2.4, -6]],
    spin: [{ name: 'fan_L', axis: 'z', rate: 14 }, { name: 'fan_R', axis: 'z', rate: 14 }], tail: [[-2.1, 2.4, -6], [2.1, 2.4, -6]] },
  rocket: { mode: 'rocket', file: 'launch-rocket.glb', w: 8.96, h: 4.6, len: 59.9, air: 70, paint: ['white_paint'], goldOnly: ['skin', 'fairing_inner'], scale: 0.2, rot: [Math.PI / 2, 0, 0] /* nose forward like a missile (the file stands it on end) */, bank: 0.08, tail: [[0, 0, -4.9]] },
  // ---- one extra ride per wealth level (David, Nov 25 9:47 AM); all CC0 tevy.dev models, see public/road/LICENSES.md
  kick: { mode: 'kick', file: 'electric-kick-scooter.glb', w: 0.45, h: 1.17, len: 1.11, paint: ['electric-kick-scooter_body1'], rider: 'stand', wheelR: 0.1, lean: true,
    spin: [{ name: 'wheel_F', axis: 'x', rate: 1 }, { name: 'wheel_R', axis: 'x', rate: 1 }], tail: [[0, 0.25, -0.5]] },
  longboard: { mode: 'longboard', file: 'pintail-longboard.glb', w: 0.28, h: 1.9, len: 1.0, paint: ['longboard_set_body1'], rider: 'stand', wheelR: 0.035,
    spin: ['longboard_wheel_FL', 'longboard_wheel_FR', 'longboard_wheel_RL', 'longboard_wheel_RR'].map((name) => ({ name, axis: 'x' as const, rate: 1 })) },
  roadbike: { mode: 'roadbike', file: 'road-bicycle.glb', w: 0.46, h: 0.98, len: 1.67, paint: ['road-bicycle_body1'], rider: 'sit', wheelR: 0.34, lean: true,
    spin: [{ name: 'wheel_F', axis: 'x', rate: 1 }, { name: 'wheel_R', axis: 'x', rate: 1 }, { name: 'cranks', axis: 'x', rate: 0.36 }] },
  sportbike: { mode: 'sportbike', file: 'sport-motorcycle.glb', w: 0.7, h: 1.09, len: 2.05, paint: ['sport-motorcycle_body1'], rider: 'sit', wheelR: 0.3, lean: true,
    spin: [{ name: 'wheel_F', axis: 'x', rate: 1 }, { name: 'wheel_R', axis: 'x', rate: 1 }], tail: [[0, 0.78, -0.98]] },
  muscle: { mode: 'muscle', file: 'muscle-car.glb', w: 2.16, h: 1.31, len: 4.9, paint: ['paint', 'paint_body'], spin: WHEELS4, wheelR: 0.36, tail: [[-0.68, 0.78, -2.42], [0.68, 0.78, -2.42]] },
  egt: { mode: 'egt', file: 'electric-gt.glb', w: 2.14, h: 1.29, len: 4.68, paint: ['paint', 'paint_body'], spin: WHEELS4, wheelR: 0.36, tail: [[-0.7, 0.86, -2.3], [0.7, 0.86, -2.3]] },
  gwagon: { mode: 'gwagon', file: 'offroad-4x4.glb', w: 2.16, h: 2.52, len: 4.57, paint: ['offroad-4x4_body1'], spin: WHEELS4, wheelR: 0.4, tail: [[-0.78, 1.05, -2.2], [0.78, 1.05, -2.2]] },
  // personal plane: cruises lower than the jets (fixed gear, like the real thing)
  propplane: { mode: 'propplane', file: 'light-aircraft.glb', w: 11.28, h: 3.01, len: 8.29, air: 40, paint: ['paint_maroon', 'paint_maroon_2s'], bank: 0.1, pitch: -0.03,
    spin: [{ name: 'propeller', axis: 'z', rate: 40 }] },
  fighter: { mode: 'fighter', file: 'stealth-fighter.glb', w: 11.7, h: 3.95, len: 17.72, air: 66, paint: ['skin', 'skin_plain'], hide: GEAR, bank: 0.14, contrail: [[-0.75, 1.86, -8.4], [0.75, 1.86, -8.4]], tail: [[-0.75, 1.86, -8.4], [0.75, 1.86, -8.4]] },
  spaceplane: { mode: 'spaceplane', file: 'spaceplane.glb', w: 6.88, h: 3.44, len: 9.76, air: 75, paint: ['skin'], hide: GEAR, bank: 0.12, tail: [[0, 1.4, -4.9]] },
};

/**
 * Visible half-span (m) of an aircraft after its model scale: the wingtip, or the Chinook's rotor tip.
 * Ground rides return 0. Used so air pickup reaches what you see, not a one-size radius.
 */
export function airHalfSpan(ride: RideId): number {
  const d = VEHICLES[ride];
  if (!d.air) return 0;
  const s = d.scale ?? 1;
  // Chinook: the rotor disc is the visible reach (chinook.ts ROTOR_R 4.3 + cyan tip box at ROTOR_R+0.08, length 0.35), not fuselage `w`.
  if (ride === 'heli') return (4.3 + 0.08 + 0.35 / 2) * s;
  return (d.w * s) / 2;
}

/** Rides drawn with the detailed character at the controls (scene.ts CREW: a driver / pilot; keep the two lists in step). */
export const CREW_RIDES: ReadonlySet<RideId> = new Set<RideId>(['suv', 'sports', 'limo', 'muscle', 'egt', 'gwagon', 'propplane', 'jet', 'fighter']);
/** The character's files (public/road/models/runner/): the walker itself and every rider, driver and pilot. */
export const RUNNER_FILES = ['body.gltf', 'body.bin', 'body-color.webp', 'body-normal.webp', 'body-orm.webp', 'eye-color.webp', 'eye-normal.webp', 'hair.gltf', 'hair.bin', 'hair-color.webp', 'hair-normal.webp', 'anims.glb'].map((f) => 'runner/' + f);
/** Every file under models/ a ride needs before it can be shown (load order: the character first, then the ride). */
export function rideModelFiles(ride: RideId): string[] {
  const d = VEHICLES[ride] ?? VEHICLES.walk;
  const runner = ride === 'walk' || !!d.rider || CREW_RIDES.has(ride);
  const own = ride === 'walk' || d.file.startsWith('proc:') ? [] : [d.file];
  return [...(runner ? RUNNER_FILES : []), ...own];
}
