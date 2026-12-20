/**
 * PRICELIFE — Military Access Card Persistence, All-Altitude 3D Restricted Airspace & Military Missions (t1180u)
 */
import { MILITARY_BASE, MILITARY_AIRSPACE, MILITARY_RUNWAY, inMilitaryAirspace, inMilitaryBase } from './layout';

const STORAGE_KEY = 'pricelife.military_access_card.v1';

export function loadMilitaryCard(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMilitaryCard(owned: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (owned) window.localStorage.setItem(STORAGE_KEY, '1');
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export type AirspaceZone = 'clear' | 'warning' | 'restricted' | 'authorized';

export interface AirspaceCheck {
  zone: AirspaceZone;
  /** Outward unit vector pointing safely away from Fort Price Military Base */
  outX: number;
  outZ: number;
  /** Distance to inner restricted core (0 when inside) */
  distToCore: number;
}

/**
 * Full 3D vertical column check covering Fort Price Military Base from y = -100 to y = +Infinity.
 * Cannot be bypassed by flying high, low, directly over, or clipping corners.
 * Civilian airport airspace (x <= 20, z >= -1070) is completely outside and always unrestricted.
 */
export function checkMilitaryAirspace(x: number, z: number, hasCard: boolean): AirspaceCheck {
  const cx = (MILITARY_AIRSPACE.x0 + MILITARY_AIRSPACE.x1) * 0.5;
  const cz = (MILITARY_AIRSPACE.z0 + MILITARY_AIRSPACE.z1) * 0.5;
  const dxCore = Math.max(MILITARY_AIRSPACE.x0 - x, 0, x - MILITARY_AIRSPACE.x1);
  const dzCore = Math.max(MILITARY_AIRSPACE.z1 - z, 0, z - MILITARY_AIRSPACE.z0);
  const distToCore = Math.hypot(dxCore, dzCore);
  let vx = x - cx;
  let vz = z - cz;
  const len = Math.hypot(vx, vz) || 1;
  vx /= len;
  vz /= len;

  if (inMilitaryAirspace(x, z, 0)) {
    return { zone: hasCard ? 'authorized' : 'restricted', outX: vx, outZ: vz, distToCore: 0 };
  }
  if (inMilitaryAirspace(x, z, MILITARY_AIRSPACE.warnPad)) {
    return { zone: hasCard ? 'authorized' : 'warning', outX: vx, outZ: vz, distToCore };
  }
  return { zone: 'clear', outX: vx, outZ: vz, distToCore };
}

export function isInsideMilitaryGround(x: number, z: number, pad = 0): boolean {
  return inMilitaryBase(x, z, pad);
}

export interface MilitaryMission {
  id: string;
  title: string;
  subtitle: string;
  vehicleId: string;
  reward: number;
  airborne?: boolean;
  waypoints: { x: number; z: number; y?: number; label: string }[];
}

export const MILITARY_MISSIONS: MilitaryMission[] = [
  {
    id: 'mil-patrol',
    title: 'Base Perimeter Patrol',
    subtitle: 'Drive the Humvee through all 4 Fort Price security checkpoints.',
    vehicleId: 'humvee',
    reward: 25_000,
    waypoints: [
      { x: 240, z: -1450, label: 'South Checkpoint' },
      { x: 460, z: -1455, label: 'East Motor Pool' },
      { x: 460, z: -1870, label: 'North Radar Post' },
      { x: 225, z: -1840, label: 'West Bunker Gate' },
    ],
  },
  {
    id: 'mil-tank',
    title: 'Armored Tank Qualification',
    subtitle: 'Pilot the Main Battle Tank through the Fort Price off-road training course.',
    vehicleId: 'battle-tank',
    reward: 45_000,
    waypoints: [
      { x: 240, z: -1690, label: 'Training Entry' },
      { x: 210, z: -1765, label: 'Berm Crossing' },
      { x: 275, z: -1835, label: 'Armor Ridge' },
      { x: 320, z: -1585, label: 'Command Plaza' },
    ],
  },
  {
    id: 'mil-heli',
    title: 'Precision Helipad Extraction',
    subtitle: 'Fly the AH-64 Apache across all 3 Fort Price helipads and touch down cleanly.',
    vehicleId: 'ah64-apache',
    reward: 65_000,
    airborne: true,
    waypoints: [
      { x: 470, z: -1560, label: 'Helipad H1' },
      { x: 470, z: -1670, label: 'Helipad H2' },
      { x: 470, z: -1780, label: 'Helipad H3' },
    ],
  },
  {
    id: 'mil-airlift',
    title: 'Tactical Airlift Run',
    subtitle: 'Launch from Fort Price Runway 09M, fly cargo to PriceLife International, and return.',
    vehicleId: 'military-transport',
    reward: 90_000,
    airborne: true,
    waypoints: [
      { x: MILITARY_RUNWAY.x, z: -1880, label: 'Runway 09M Liftoff' },
      { x: -215, z: -760, label: 'International Airport Overflight' },
      { x: MILITARY_RUNWAY.x, z: -1520, label: 'Fort Price Return' },
    ],
  },
  {
    id: 'mil-scramble',
    title: 'Supersonic Fighter Scramble',
    subtitle: 'Scramble the Fighter Jet on a high-speed coastal intercept loop.',
    vehicleId: 'fighter-jet',
    reward: 120_000,
    airborne: true,
    waypoints: [
      { x: 440, z: -2060, label: 'North Sea Gate' },
      { x: -320, z: -1500, label: 'Island Strait Turn' },
      { x: 610, z: -1680, label: 'Fort Price Runway' },
    ],
  },
];

export const MILITARY_COMMAND_SPOT = { x: 320, z: -1535 };
export const MILITARY_EJECT_SPOT = { x: 240, z: -1365, heading: Math.PI };
void MILITARY_BASE;
