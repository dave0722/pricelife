import * as THREE from 'three';

export interface SeatConfig {
  vehicleClass: string;
  /** Local driver-side seat cushion anchor in carRoot frame (car drives toward -Z, +X right, -X left/driver side, +Y up) */
  x: number;
  y: number;
  z: number;
  /** Cabin roof interior ceiling Y */
  roofY: number;
  /** Dashboard Z boundary (more negative = further forward) */
  dashZ: number;
  /** Cabin footwell floor Y */
  floorY: number;
  /** Natural seatback recline (radians) */
  recline: number;
  /** Steering wheel local target (wx, wy, wz) */
  wheel: readonly [number, number, number];
}

const CLASS_TABLE: Record<string, Omit<SeatConfig, 'vehicleClass'>> = {
  supercar:      { x: -0.34, y: 0.28, z:  0.14, roofY: 1.14, dashZ: -0.58, floorY: 0.16, recline: 0.24, wheel: [-0.34, 0.72, -0.36] },
  sports:        { x: -0.35, y: 0.34, z:  0.12, roofY: 1.24, dashZ: -0.56, floorY: 0.18, recline: 0.20, wheel: [-0.35, 0.78, -0.34] },
  muscle:        { x: -0.36, y: 0.38, z:  0.16, roofY: 1.32, dashZ: -0.52, floorY: 0.20, recline: 0.18, wheel: [-0.36, 0.82, -0.30] },
  hatchback:     { x: -0.34, y: 0.44, z:  0.04, roofY: 1.44, dashZ: -0.58, floorY: 0.24, recline: 0.12, wheel: [-0.34, 0.88, -0.36] },
  sedan:         { x: -0.36, y: 0.42, z:  0.06, roofY: 1.42, dashZ: -0.58, floorY: 0.24, recline: 0.14, wheel: [-0.36, 0.86, -0.36] },
  'luxury-sedan':{ x: -0.38, y: 0.42, z:  0.08, roofY: 1.44, dashZ: -0.60, floorY: 0.22, recline: 0.15, wheel: [-0.38, 0.86, -0.38] },
  suv:           { x: -0.38, y: 0.62, z:  0.04, roofY: 1.74, dashZ: -0.62, floorY: 0.34, recline: 0.10, wheel: [-0.38, 1.06, -0.40] },
  'luxury-suv':  { x: -0.40, y: 0.66, z:  0.04, roofY: 1.84, dashZ: -0.64, floorY: 0.36, recline: 0.10, wheel: [-0.40, 1.12, -0.42] },
  pickup:        { x: -0.40, y: 0.68, z: -0.18, roofY: 1.82, dashZ: -0.82, floorY: 0.38, recline: 0.10, wheel: [-0.40, 1.14, -0.60] },
  'police-sedan':{ x: -0.36, y: 0.44, z:  0.06, roofY: 1.46, dashZ: -0.58, floorY: 0.24, recline: 0.12, wheel: [-0.36, 0.88, -0.36] },
  'police-suv':  { x: -0.40, y: 0.66, z:  0.04, roofY: 1.82, dashZ: -0.64, floorY: 0.36, recline: 0.10, wheel: [-0.40, 1.10, -0.42] },
  van:           { x: -0.42, y: 0.78, z: -0.82, roofY: 2.28, dashZ: -1.45, floorY: 0.42, recline: 0.08, wheel: [-0.42, 1.24, -1.20] },
  'box-truck':   { x: -0.46, y: 0.96, z: -1.65, roofY: 2.20, dashZ: -2.25, floorY: 0.56, recline: 0.06, wheel: [-0.46, 1.42, -2.02] },
  bus:           { x: -0.56, y: 1.04, z: -3.25, roofY: 2.95, dashZ: -3.95, floorY: 0.62, recline: 0.05, wheel: [-0.56, 1.50, -3.72] },
  emergency:     { x: -0.44, y: 0.88, z: -1.28, roofY: 2.15, dashZ: -1.88, floorY: 0.48, recline: 0.08, wheel: [-0.44, 1.34, -1.66] },
  flying:        { x:  0.00, y: 0.42, z: -0.10, roofY: 1.45, dashZ: -0.80, floorY: 0.18, recline: 0.16, wheel: [ 0.00, 0.86, -0.56] },
};

function classifyVehicle(id: string): string {
  const s = id.toLowerCase();
  if (/heli|jet|plane|ufo|fly|hover|drone|rocket|chopper|air/.test(s)) return 'flying';
  if (/bus/.test(s)) return 'bus';
  if (/box-truck|semi|freight|truck/.test(s) && !/pickup/.test(s)) return 'box-truck';
  if (/ambul|fire|emerg/.test(s)) return 'emergency';
  if (/van|minivan|camper/.test(s)) return 'van';
  if (/police.*suv|swat/.test(s)) return 'police-suv';
  if (/police|cop|cruiser/.test(s)) return 'police-sedan';
  if (/pickup/.test(s)) return 'pickup';
  if (/luxury.*suv|escalade|g-wagon|range/.test(s)) return 'luxury-suv';
  if (/suv|jeep|offroad|4x4/.test(s)) return 'suv';
  if (/super|hyper|lambo|ferrari|bugatti|f1|gt|exotic/.test(s)) return 'supercar';
  if (/muscle|charger|mustang/.test(s)) return 'muscle';
  if (/sport|coupe|drift|race/.test(s)) return 'sports';
  if (/luxury|rolls|maybach|limo|exec/.test(s)) return 'luxury-sedan';
  if (/hatch|compact|mini|kei|golf/.test(s)) return 'hatchback';
  return 'sedan';
}

const cache = new Map<string, SeatConfig>();
const _box = new THREE.Box3();
const _sz = new THREE.Vector3();

/**
 * Resolve & cache a vehicle-specific seated driver anchor clamped strictly against
 * the vehicle's real cabin bounds (head below roof, shoulders inside width, feet above floor).
 */
export function resolveSeatConfig(vehicleId: string, carObj: THREE.Object3D | null): SeatConfig {
  const cached = cache.get(vehicleId);
  if (cached) return cached;

  const cls = classifyVehicle(vehicleId);
  const base = CLASS_TABLE[cls] ?? CLASS_TABLE.sedan;
  let { x, y, z, roofY, dashZ, floorY, recline, wheel } = base;

  if (carObj) {
    carObj.updateMatrixWorld(true);
    _box.setFromObject(carObj);
    _box.getSize(_sz);
    if (Number.isFinite(_sz.y) && _sz.y > 0.6 && _sz.y < 6) {
      const actualRoof = _sz.y - 0.14;
      roofY = Math.min(roofY, actualRoof);
      // runner.root origin is at feet; seated head-top is ~1.30 m above root.y — clamp strictly below roofY so hair/head NEVER poke through roof!
      const maxRootY = Math.max(0.02, roofY - 1.32);
      y = Math.max(0.02, Math.min(y - 0.34, maxRootY));
      // Keep shoulders strictly inside cabin half-width
      const maxX = Math.max(0.18, _sz.x * 0.22);
      x = THREE.MathUtils.clamp(x, -maxX, maxX);
      // Keep torso inside cabin length
      const maxZ = _sz.z * 0.36;
      z = THREE.MathUtils.clamp(z, -maxZ, maxZ);
    }
  }

  const resolved: SeatConfig = { vehicleClass: cls, x, y, z, roofY, dashZ, floorY, recline, wheel };
  cache.set(vehicleId, resolved);
  return resolved;
}
