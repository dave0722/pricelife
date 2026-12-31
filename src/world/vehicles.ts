/**
 * PRICELIFE WORLD vehicles (David t905u / t913u): every EXISTING Road to Riches ride keeps its place on the EXISTING wealth
 * ladder (tiers.ts TIERS: Broke ... Trillionaire, 10 levels, each with the 2 rides road.ts LEVEL_RIDES already gives it:
 * Broke = Lamborfeeties + E-kick scooter, and so on), and the World ADDS 2 new CC0 cars/aircraft to each of the 10 levels:
 * 20 new vehicles. Same garage everywhere: nothing is renamed, moved or removed, and the level thresholds are the game's own.
 *
 * A ride is yours once your net worth reaches its level (RR rides keep their own per-ride threshold, road.ts RIDES; the
 * added vehicles unlock with their level). Flying vehicles are all capped at the RR Sports car (supercar.glb, Lamborghini
 * class) drive speed.
 *
 * Handling is arcade, in SI units (physics.ts integrates it at a fixed 120 Hz):
 *   top     top speed (m/s)            accel   0 -> top pull (m/s^2 at low speed)    brake  (m/s^2)
 *   steer   max front-wheel angle (rad) grip   0..1 lateral grip (lower = slides / drifts more)
 *   mass    kg                         wheelbase (m)
 */
import { driveMps } from '../road/coins';
import { RIDES, RIDE, type RideId } from '../road/road';
import { VEHICLES as RR_DEFS } from '../road/vehicles';
import { TIERS } from '../game/tiers';

/** RR Sports car (supercar.glb, Lamborghini-class) in-drive top: driveMps('sports', 0). */
export const SPORTS_DRIVE_MPS = driveMps('sports', 0);

export interface WorldVehicle {
  id: string; name: string;
  /** emergency vehicle: LIGHTS / SIREN button while you drive it (borrow-only): light colours + siren voice */
  emergency?: 'police' | 'fire' | 'ambulance';
  /** existing wealth level 0..9 (tiers.ts TIERS index) */
  tier: number;
  /** 'rr' = an existing Road to Riches ride, 'new' = added by the World */
  source: 'rr' | 'new';
  /** model file: under /world/models/ ('new') or /road/models/ ('rr'); 'proc:chinook' = the RR procedural helicopter; '' = on foot */
  file: string;
  top: number; accel: number; brake: number; steer: number; grip: number; mass: number; wheelbase: number;
  /** hovers instead of rolling (no wheels to spin) */
  hover?: boolean;
  /** flies in open airspace */
  fly?: boolean;
  /** watercraft (boats & jet skis with real buoyancy water physics) */
  water?: boolean;
  /** Lamborfeeties: you are the vehicle (on foot) */
  foot?: boolean;
  /** a rider is shown on the vehicle: standing (boards, scooter) or seated (bikes) */
  rider?: 'stand' | 'sit';
  /** model scale / rotation / saddle height, taken from the RR ride definition */
  scale?: number; rot?: [number, number, number]; stretch?: number; seat?: { y: number; z: number; yaw?: number }; saddle?: number;
  /** spinning parts (name, axis, rate) */
  spin?: { name: string; axis: 'x' | 'y' | 'z'; rate: number }[];
  /** one line for the garage card */
  blurb: string;
  /** net worth needed */
  threshold: number;
}

const tierMin = (t: number) => TIERS[t].threshold;
const N = (id: string, name: string, tier: number, h: Pick<WorldVehicle, 'top' | 'accel' | 'brake' | 'steer' | 'grip' | 'mass' | 'wheelbase'> & Partial<WorldVehicle>, blurb: string): WorldVehicle =>
  ({ id, name, tier, source: 'new', file: `${id}.glb`, blurb, threshold: tierMin(tier), ...h });

/** the 20 vehicles the World adds, 2 per existing wealth level */
export const NEW_VEHICLES: WorldVehicle[] = [
  // 0 Broke
  N('kei-van', 'Kei Van', 0, { top: 26, accel: 4.0, brake: 9, steer: 0.62, grip: 0.92, mass: 900, wheelbase: 2.35 }, 'Tiny, tall, turns on a dime.'),
  N('golf-cart', 'Estate Golf Cart', 0, { top: 18, accel: 3.4, brake: 8, steer: 0.66, grip: 0.95, mass: 500, wheelbase: 1.65 }, 'Whisper quiet, zero status.'),
  // 1 Starter
  N('hatchback', 'Hatchback', 1, { top: 34, accel: 5.4, brake: 10, steer: 0.56, grip: 0.9, mass: 1150, wheelbase: 2.55 }, 'A first car that is actually fun.'),
  N('delivery-van', 'Delivery Van', 1, { top: 31, accel: 4.6, brake: 9, steer: 0.5, grip: 0.86, mass: 2200, wheelbase: 3.2 }, 'The side-hustle workhorse.'),
  // 2 Getting By
  N('estate-car', 'Estate Wagon', 2, { top: 40, accel: 6.0, brake: 10.5, steer: 0.5, grip: 0.9, mass: 1500, wheelbase: 2.85 }, 'Room for the dog and the groceries.'),
  N('family-minivan', 'Family Minivan', 2, { top: 37, accel: 5.2, brake: 9.5, steer: 0.48, grip: 0.86, mass: 1950, wheelbase: 3.0 }, 'Sliding doors, school-run hero.'),
  // 3 Comfortable
  N('yellow-taxi', 'Yellow Cab', 3, { top: 44, accel: 6.6, brake: 11, steer: 0.52, grip: 0.88, mass: 1750, wheelbase: 2.95 }, 'Own the medallion, own the avenue.'),
  N('city-bus', 'City Bus', 3, { top: 28, accel: 3.2, brake: 7, steer: 0.4, grip: 0.82, mass: 12000, wheelbase: 5.8 }, 'Twelve metres of "mind the gap".'),
  // 4 Rich
  N('pickup-truck', 'Crew-Cab Pickup', 4, { top: 44, accel: 6.8, brake: 9.5, steer: 0.46, grip: 0.82, mass: 2300, wheelbase: 3.4 }, 'Big torque, big presence.'),
  N('dune-buggy', 'Beach Buggy', 4, { top: 48, accel: 8.6, brake: 10, steer: 0.6, grip: 0.74, mass: 900, wheelbase: 2.4 }, 'Sand, surf, full throttle.'),
  // 5 Wealthy
  N('classic-coupe', 'Classic Coupe', 5, { top: 50, accel: 7.6, brake: 11, steer: 0.5, grip: 0.8, mass: 1300, wheelbase: 2.6 }, 'A concours collector car. Loves to slide.'),
  N('rally-car', 'Rally Car', 5, { top: 52, accel: 9.0, brake: 13, steer: 0.58, grip: 0.84, mass: 1250, wheelbase: 2.5 }, 'Built for switchbacks and gravel.'),
  // 6 Elite
  N('motorhome', 'Grand Touring Motorhome', 6, { top: 34, accel: 3.8, brake: 7.5, steer: 0.4, grip: 0.85, mass: 11000, wheelbase: 6.2 }, 'A five-star suite on wheels.'),
  N('non-step-city-bus', 'Executive Shuttle', 6, { top: 32, accel: 3.6, brake: 7.5, steer: 0.4, grip: 0.84, mass: 11000, wheelbase: 5.6 }, 'Chauffeur-driven, low floor, high class.'),
  // 7 Billionaire (aircraft: capped at the Sports car's speed)
  N('utility-helicopter', 'Utility Helicopter', 7, { top: SPORTS_DRIVE_MPS * 0.8, accel: 8, brake: 12, steer: 0.5, grip: 0.7, mass: 2500, wheelbase: 5, fly: true, spin: [{ name: 'main_rotor', axis: 'y', rate: 22 }, { name: 'tail_rotor', axis: 'x', rate: 30 }] }, 'Skip the traffic entirely.'),
  N('hover-car', 'Hover Car', 7, { top: SPORTS_DRIVE_MPS, accel: 11, brake: 14, steer: 0.55, grip: 0.7, mass: 1400, wheelbase: 2.8, hover: true, fly: true }, 'Floats on four thrusters. Pure prestige.'),
  // 8 Mogul
  N('vintage-prop-fighter', 'Vintage Warbird', 8, { top: SPORTS_DRIVE_MPS * 0.9, accel: 9, brake: 12, steer: 0.5, grip: 0.7, mass: 3000, wheelbase: 6, fly: true, spin: [{ name: 'propeller', axis: 'z', rate: 40 }] }, 'A restored legend with a roaring prop.'),
  N('delta-fighter', 'Delta Fighter', 8, { top: SPORTS_DRIVE_MPS, accel: 12, brake: 14, steer: 0.5, grip: 0.7, mass: 9000, wheelbase: 8, fly: true }, 'Sharp, fast, and very much for sale.'),
  // 9 Trillionaire
  N('scifi-shuttle', 'Orbital Shuttle', 9, { top: SPORTS_DRIVE_MPS, accel: 10, brake: 13, steer: 0.5, grip: 0.7, mass: 12000, wheelbase: 8, fly: true }, 'Weekend trips to somewhere without gravity.'),
  N('scifi-dropship', 'Landing Dropship', 9, { top: SPORTS_DRIVE_MPS * 0.85, accel: 9, brake: 13, steer: 0.45, grip: 0.7, mass: 15000, wheelbase: 9, fly: true }, 'Arrive like a headline.'),
];

// ---- the existing RR rides, as World vehicles on their existing levels
const RR_HANDLING: Record<string, Pick<WorldVehicle, 'top' | 'accel' | 'brake' | 'steer' | 'grip' | 'mass' | 'wheelbase'>> = {
  kick: { top: 9, accel: 3, brake: 8, steer: 0.7, grip: 0.95, mass: 120, wheelbase: 0.9 }, skate: { top: 8, accel: 3, brake: 8, steer: 0.7, grip: 0.9, mass: 100, wheelbase: 0.8 },
  longboard: { top: 10, accel: 3.2, brake: 8, steer: 0.7, grip: 0.92, mass: 110, wheelbase: 1.0 }, bike: { top: 11, accel: 3.4, brake: 8, steer: 0.66, grip: 0.9, mass: 120, wheelbase: 1.1 },
  roadbike: { top: 15, accel: 4, brake: 9, steer: 0.62, grip: 0.9, mass: 110, wheelbase: 1.0 }, moped: { top: 20, accel: 5, brake: 9, steer: 0.62, grip: 0.9, mass: 250, wheelbase: 1.3 },
  sportbike: { top: 36, accel: 9, brake: 12, steer: 0.55, grip: 0.86, mass: 280, wheelbase: 1.45 }, suv: { top: 40, accel: 6.4, brake: 10.5, steer: 0.5, grip: 0.86, mass: 2200, wheelbase: 2.9 },
  muscle: { top: 46, accel: 8.4, brake: 11.5, steer: 0.5, grip: 0.8, mass: 1700, wheelbase: 2.8 }, egt: { top: 50, accel: 9.4, brake: 12.5, steer: 0.52, grip: 0.9, mass: 1900, wheelbase: 2.8 },
  sports: { top: SPORTS_DRIVE_MPS, accel: 10, brake: 13.5, steer: 0.52, grip: 0.88, mass: 1500, wheelbase: 2.7 }, limo: { top: 38, accel: 5, brake: 9, steer: 0.4, grip: 0.84, mass: 2800, wheelbase: 4.6 },
  gwagon: { top: 38, accel: 6, brake: 10, steer: 0.48, grip: 0.84, mass: 2500, wheelbase: 2.9 },
  heli: { top: SPORTS_DRIVE_MPS * 0.75, accel: 7, brake: 12, steer: 0.45, grip: 0.7, mass: 12000, wheelbase: 8 }, propplane: { top: SPORTS_DRIVE_MPS * 0.8, accel: 8, brake: 11, steer: 0.5, grip: 0.7, mass: 1200, wheelbase: 5 },
  fighter: { top: SPORTS_DRIVE_MPS, accel: 12, brake: 14, steer: 0.5, grip: 0.7, mass: 12000, wheelbase: 9 }, jet: { top: SPORTS_DRIVE_MPS, accel: 10, brake: 13, steer: 0.5, grip: 0.7, mass: 9000, wheelbase: 9 },
  spaceplane: { top: SPORTS_DRIVE_MPS, accel: 10, brake: 13, steer: 0.5, grip: 0.7, mass: 12000, wheelbase: 6 }, rocket: { top: SPORTS_DRIVE_MPS, accel: 11, brake: 14, steer: 0.5, grip: 0.7, mass: 20000, wheelbase: 10 },
};
const AIR = new Set<string>(['heli', 'propplane', 'fighter', 'jet', 'spaceplane', 'rocket']);
const SEAT: Record<string, { y: number; z: number; yaw?: number }> = { skate: { y: 0.12, z: 0, yaw: -0.77 }, longboard: { y: 0.11, z: 0, yaw: -0.77 }, kick: { y: 0.13, z: -0.08 }, bike: { y: 0.18, z: -0.15 }, roadbike: { y: 0.2, z: -0.2 }, moped: { y: 0.18, z: -0.25 }, sportbike: { y: 0.22, z: -0.4 } };
const SADDLE: Record<string, number> = { bike: 1.0, roadbike: 1.02, moped: 0.78, sportbike: 0.86 };
const BLURB: Record<string, string> = { walk: 'Your own two Lamborfeeties. Free, forever.', kick: 'Electric kick scooter.', skate: 'Skateboard.', longboard: 'Pintail longboard.', bike: 'City bicycle.', roadbike: 'Carbon road bike.', moped: 'Moped scooter.', sportbike: 'Sport motorcycle.', suv: 'The family SUV.', muscle: 'American muscle.', egt: 'Electric grand tourer.', sports: 'Lamborghini-class supercar.', limo: 'Stretch limousine.', gwagon: 'Luxury 4x4.', heli: 'CH-47 Chinook.', propplane: 'Personal propeller plane.', fighter: 'Stealth fighter jet.', jet: 'Private jet.', spaceplane: 'Spaceplane.', rocket: 'Rocket ship.' };
const rrToWorld = (r: (typeof RIDES)[number]): WorldVehicle => {
  const d = RR_DEFS[r.id]; const id = r.id as string; const air = AIR.has(id);
  const h = RR_HANDLING[id] ?? { top: 4.6, accel: 4, brake: 8, steer: 0.5, grip: 0.9, mass: 80, wheelbase: 0.5 };
  return { id, name: r.label, tier: r.tier, source: 'rr', file: id === 'walk' ? '' : d.file, ...h, fly: air || undefined, foot: id === 'walk' || undefined,
    rider: d.rider === 'stand' || d.rider === 'sit' ? d.rider : undefined, scale: d.scale, rot: d.rot as any, stretch: d.stretch, seat: SEAT[id], saddle: SADDLE[id],
    spin: d.spin as any, blurb: BLURB[id] ?? '', threshold: id === 'walk' ? 0 : r.threshold };
};
export const RR_VEHICLES: WorldVehicle[] = RIDES.map(rrToWorld);

/** Everything the World garage offers: all 20 existing rides + the 20 new vehicles (4 per level... 2 + 2). */
export const WORLD_VEHICLES: WorldVehicle[] = [...RR_VEHICLES, ...NEW_VEHICLES].sort((a, b) => a.tier - b.tier || (a.source === b.source ? 0 : a.source === 'rr' ? -1 : 1) || a.threshold - b.threshold);
/** t945u: vehicles you can only BORROW (enter from the street / traffic): never in the garage, never owned */
export const BORROW_ONLY: WorldVehicle[] = [N('police-car', 'Police Cruiser', 0, { top: 46, accel: 8, brake: 12, steer: 0.52, grip: 0.9, mass: 1800, wheelbase: 2.8, emergency: 'police' }, 'Borrowed from the motor pool. Lights and siren on the button.'),
  N('ambulance', 'Ambulance', 0, { top: 40, accel: 6, brake: 10, steer: 0.46, grip: 0.86, mass: 3500, wheelbase: 3.4, emergency: 'ambulance' }, 'City Hospital rig. Red/white lights, wail siren.'),
  N('fire-truck', 'Fire Engine', 0, { top: 32, accel: 4.2, brake: 8, steer: 0.4, grip: 0.84, mass: 14000, wheelbase: 4.2, emergency: 'fire' }, 'Station 1 pumper. Heavy, slow, air-horn siren.')];
/** 5 distinct functional watercraft (Phase B / AYE-135) */
export const BOAT_VEHICLES: WorldVehicle[] = [
  { ...N('jet-ski', 'Jet Ski', 2, { top: 31, accel: 14, brake: 10, steer: 0.72, grip: 0.85, mass: 360, wheelbase: 2.1, rider: 'sit' }, 'Hyper-agile personal watercraft. Carves tight wakes with heavy spray.'), water: true, file: 'proc:jet-ski' },
  { ...N('fishing-boat', 'Harbor Fishing Boat', 3, { top: 18, accel: 6.5, brake: 6, steer: 0.48, grip: 0.9, mass: 2600, wheelbase: 4.5 }, 'Steady deep-V coastal trawler with cabin wheelhouse and rod rack.'), water: true, file: 'proc:fishing-boat' },
  { ...N('speedboat', 'Offshore Speedboat', 5, { top: 36, accel: 13.5, brake: 9, steer: 0.58, grip: 0.88, mass: 1900, wheelbase: 5.0 }, 'Stepped-hull twin-outboard runabout. Explosive bow rise and clean V-wake.'), water: true, file: 'proc:speedboat' },
  { ...N('police-boat', 'Marine Patrol Police Boat', 0, { top: 34, accel: 13, brake: 9, steer: 0.56, grip: 0.88, mass: 3200, wheelbase: 5.5, emergency: 'police' }, 'High-speed harbor pursuit cruiser with flashing red/blue lightbar and siren.'), water: true, file: 'proc:police-boat' },
  { ...N('luxury-yacht', 'Billionaire Superyacht', 9, { top: 22, accel: 5.5, brake: 5, steer: 0.36, grip: 0.92, mass: 18000, wheelbase: 10.5 }, 'Tri-deck teak superyacht. Heavy momentum, wide graceful turning radius.'), water: true, file: 'proc:luxury-yacht' },
];
/** t1180u: International Airport & Military Base flyable aircraft fleet (procedural HD PBR) */
export const AIRPORT_AIRCRAFT: WorldVehicle[] = [
  { ...N('passenger-airliner', 'Passenger Airliner', 7, { top: 82, accel: 11, brake: 10, steer: 0.34, grip: 0.9, mass: 68000, wheelbase: 9.5, fly: true, spin: [{ name: 'fan_L', axis: 'z', rate: 16 }, { name: 'fan_R', axis: 'z', rate: 16 }] }, 'Widebody commercial twin-jet. Smooth long-haul climb and steady cruise.'), file: 'proc:passenger-airliner' },
  { ...N('cargo-aircraft', 'Cargo Aircraft', 6, { top: 68, accel: 10, brake: 11, steer: 0.38, grip: 0.9, mass: 52000, wheelbase: 8.5, fly: true, spin: [{ name: 'fan_L', axis: 'z', rate: 16 }, { name: 'fan_R', axis: 'z', rate: 16 }] }, 'Heavy freighter jet with widebody cargo livery and twin high-bypass turbofans.'), file: 'proc:cargo-aircraft' },
  { ...N('private-jet', 'Private Jet', 8, { top: 92, accel: 15, brake: 13, steer: 0.44, grip: 0.92, mass: 14000, wheelbase: 6.2, fly: true, spin: [{ name: 'fan_L', axis: 'z', rate: 18 }, { name: 'fan_R', axis: 'z', rate: 18 }] }, 'Sleek long-range executive business jet with crisp roll and rapid climb.'), file: 'proc:private-jet' },
  { ...N('military-transport', 'Military Transport Aircraft', 7, { top: 72, accel: 11.5, brake: 12, steer: 0.4, grip: 0.9, mass: 56000, wheelbase: 8.5, fly: true, spin: [{ name: 'fan_L', axis: 'z', rate: 16 }, { name: 'fan_R', axis: 'z', rate: 16 }] }, 'Tactical heavy airlifter built for Fort Price operations.'), file: 'proc:military-transport' },
  { ...N('c130-hercules', 'C-130J Super Hercules', 8, { top: 64, accel: 9.5, brake: 11, steer: 0.36, grip: 0.9, mass: 70000, wheelbase: 9.8, fly: true, spin: [{ name: 'prop_0', axis: 'z', rate: 22 }, { name: 'prop_1', axis: 'z', rate: -22 }, { name: 'prop_2', axis: 'z', rate: 22 }, { name: 'prop_3', axis: 'z', rate: -22 }] }, 'To-scale Fort Price tactical four-engine turboprop airlifter with working rear cargo ramp.'), file: 'proc:c130-hercules' },
  { ...N('fighter-jet', 'Fighter Jet', 9, { top: 118, accel: 26, brake: 18, steer: 0.54, grip: 0.95, mass: 16500, wheelbase: 5.4, fly: true }, 'Supersonic stealth fighter with glowing afterburners and razor-sharp agility.'), file: 'proc:fighter-jet' },
  { ...N('ch47-chinook', 'CH-47 Chinook', 7, { top: 62, accel: 12, brake: 12, steer: 0.5, grip: 0.92, mass: 22000, wheelbase: 6.0, fly: true, hover: true, spin: [{ name: 'front_rotor', axis: 'y', rate: 12 }, { name: 'rear_rotor', axis: 'y', rate: -12 }] }, 'Heavy-lift tandem-rotor military transport helicopter.'), file: 'proc:ch47-chinook' },
  { ...N('ah64-apache', 'AH-64 Apache', 8, { top: 74, accel: 16, brake: 15, steer: 0.62, grip: 0.95, mass: 8200, wheelbase: 4.2, fly: true, hover: true, spin: [{ name: 'main_rotor', axis: 'y', rate: 18 }, { name: 'tail_rotor', axis: 'x', rate: 36 }] }, 'Agile Longbow attack gunship with Hellfire racks and high-speed responsiveness.'), file: 'proc:ah64-apache' },
  { ...N('uh60-blackhawk', 'UH-60 Black Hawk', 7, { top: 68, accel: 14, brake: 14, steer: 0.56, grip: 0.94, mass: 9900, wheelbase: 4.8, fly: true, hover: true, spin: [{ name: 'main_rotor', axis: 'y', rate: 16 }, { name: 'tail_rotor', axis: 'x', rate: 34 }] }, 'Tactical utility helicopter engineered for precision landings.'), file: 'proc:uh60-blackhawk' },
];

/** t1180u: Fort Price Military Base ground fleet (procedural HD PBR) */
export const MILITARY_VEHICLES: WorldVehicle[] = [
  { ...N('humvee', 'Humvee', 3, { top: 38, accel: 8.5, brake: 11, steer: 0.54, grip: 0.92, mass: 3400, wheelbase: 3.1 }, 'Rugged tactical 4x4 with high clearance and off-road torque.'), file: 'proc:humvee' },
  { ...N('military-truck', 'Military Transport Truck', 4, { top: 32, accel: 6.2, brake: 9.5, steer: 0.44, grip: 0.88, mass: 9800, wheelbase: 4.6 }, 'Heavy 6x6 canvas troop and supply carrier.'), file: 'proc:military-truck' },
  { ...N('military-apc', 'Armored Personnel Carrier', 6, { top: 36, accel: 7.4, brake: 10.5, steer: 0.46, grip: 0.92, mass: 16500, wheelbase: 4.4 }, 'Sloped-armor 8x8 tactical carrier with roof turret.'), file: 'proc:military-apc' },
  { ...N('battle-tank', 'Main Battle Tank', 8, { top: 26, accel: 5.8, brake: 12, steer: 0.5, grip: 0.96, mass: 58000, wheelbase: 4.8 }, 'Tracked heavy armor with 120mm cannon and rotating turret.'), file: 'proc:battle-tank' },
  { ...N('military-utility', 'Military Utility Vehicle', 2, { top: 42, accel: 10.5, brake: 12, steer: 0.62, grip: 0.9, mass: 1450, wheelbase: 2.6 }, 'Lightweight open-rollcage recon buggy.'), file: 'proc:military-utility' },
  { ...N('fuel-truck', 'Military Fuel Truck', 3, { top: 28, accel: 5.2, brake: 8.5, steer: 0.42, grip: 0.86, mass: 12400, wheelbase: 4.8 }, 'Pressurized Jet-A1 aviation fuel tanker for airport and base aprons.'), file: 'proc:fuel-truck' },
  { ...N('military-bus', 'Military Bus', 3, { top: 30, accel: 5.6, brake: 9, steer: 0.42, grip: 0.88, mass: 11200, wheelbase: 5.8 }, 'Long-wheelbase personnel shuttle for Fort Price.'), file: 'proc:military-bus' },
];

export const WORLD_VEHICLE_BY_ID = Object.fromEntries([...WORLD_VEHICLES, ...BOAT_VEHICLES, ...AIRPORT_AIRCRAFT, ...MILITARY_VEHICLES, ...BORROW_ONLY].map((v) => [v.id, v])) as Record<string, WorldVehicle>;
export const DEFAULT_WORLD_VEHICLE = 'kei-van';
/** the final tier -> vehicles table (existing wealth levels, existing rides + the 2 added per level) */
export function tierTable(): { tier: number; name: string; threshold: number; existing: string[]; added: string[] }[] {
  return TIERS.map((t) => ({ tier: t.index, name: t.name, threshold: t.threshold, existing: RR_VEHICLES.filter((v) => v.tier === t.index).map((v) => v.name), added: NEW_VEHICLES.filter((v) => v.tier === t.index).map((v) => v.name) }));
}
export function vehiclesFor(tier: number): WorldVehicle[] { return WORLD_VEHICLES.filter((v) => v.tier === tier); }
/** a vehicle is yours once your net worth reaches its level (RR rides: their own threshold, never lost once reached via `maxNetWorth`) */
export function vehicleUnlocked(v: WorldVehicle, netWorth: number, ownedExtras?: ReadonlySet<string>): boolean {
  if (v.foot) return true; if (netWorth < v.threshold) return false;
  return v.source !== 'new' || !!ownedExtras?.has(v.id); // t974u: the ✦ extras are bought at a dealership (vehicleExtras.ts)
}
/** 0..10 bars for the garage card */
export function statBars(v: WorldVehicle): { speed: number; accel: number; handling: number; braking: number } {
  const c = (x: number) => Math.max(1, Math.min(10, Math.round(x)));
  return { speed: c(v.top / (SPORTS_DRIVE_MPS / 10)), accel: c(v.accel / 1.1), handling: c(((v.steer / 0.7) * 0.5 + v.grip * 0.5) * 10), braking: c(v.brake / 1.4) };
}
export const rideThreshold = (id: RideId) => RIDE[id].threshold;
