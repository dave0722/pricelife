import * as THREE from 'three';

export interface SeatConfig {
  vehicleClass: string;
  /** True when the vehicle has an opaque/sealed hull or cabin too tight to seat the rig without clipping */
  hideDriver: boolean;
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
  supercar:      { hideDriver: false, x: -0.34, y: 0.28, z:  0.14, roofY: 1.14, dashZ: -0.58, floorY: 0.16, recline: 0.24, wheel: [-0.34, 0.72, -0.36] },
  sports:        { hideDriver: false, x: -0.35, y: 0.34, z:  0.12, roofY: 1.24, dashZ: -0.56, floorY: 0.18, recline: 0.20, wheel: [-0.35, 0.78, -0.34] },
  muscle:        { hideDriver: false, x: -0.36, y: 0.38, z:  0.16, roofY: 1.32, dashZ: -0.52, floorY: 0.20, recline: 0.18, wheel: [-0.36, 0.82, -0.30] },
  hatchback:     { hideDriver: false, x: -0.34, y: 0.44, z:  0.04, roofY: 1.44, dashZ: -0.58, floorY: 0.24, recline: 0.12, wheel: [-0.34, 0.88, -0.36] },
  sedan:         { hideDriver: false, x: -0.36, y: 0.42, z:  0.06, roofY: 1.42, dashZ: -0.58, floorY: 0.24, recline: 0.14, wheel: [-0.36, 0.86, -0.36] },
  'luxury-sedan':{ hideDriver: false, x: -0.38, y: 0.42, z:  0.08, roofY: 1.44, dashZ: -0.60, floorY: 0.22, recline: 0.15, wheel: [-0.38, 0.86, -0.38] },
  suv:           { hideDriver: false, x: -0.38, y: 0.62, z:  0.04, roofY: 1.74, dashZ: -0.62, floorY: 0.34, recline: 0.10, wheel: [-0.38, 1.06, -0.40] },
  'luxury-suv':  { hideDriver: false, x: -0.40, y: 0.66, z:  0.04, roofY: 1.84, dashZ: -0.64, floorY: 0.36, recline: 0.10, wheel: [-0.40, 1.12, -0.42] },
  pickup:        { hideDriver: false, x: -0.40, y: 0.68, z: -0.18, roofY: 1.82, dashZ: -0.82, floorY: 0.38, recline: 0.10, wheel: [-0.40, 1.14, -0.60] },
  'police-sedan':{ hideDriver: false, x: -0.36, y: 0.44, z:  0.06, roofY: 1.46, dashZ: -0.58, floorY: 0.24, recline: 0.12, wheel: [-0.36, 0.88, -0.36] },
  'police-suv':  { hideDriver: false, x: -0.40, y: 0.66, z:  0.04, roofY: 1.82, dashZ: -0.64, floorY: 0.36, recline: 0.10, wheel: [-0.40, 1.10, -0.42] },
  van:           { hideDriver: true,  x: -0.42, y: 0.78, z: -0.82, roofY: 2.28, dashZ: -1.45, floorY: 0.42, recline: 0.08, wheel: [-0.42, 1.24, -1.20] },
  'box-truck':   { hideDriver: true,  x: -0.46, y: 0.96, z: -1.65, roofY: 2.20, dashZ: -2.25, floorY: 0.56, recline: 0.06, wheel: [-0.46, 1.42, -2.02] },
  bus:           { hideDriver: true,  x: -0.56, y: 1.04, z: -3.25, roofY: 2.95, dashZ: -3.95, floorY: 0.62, recline: 0.05, wheel: [-0.56, 1.50, -3.72] },
  emergency:     { hideDriver: true,  x: -0.44, y: 0.88, z: -1.28, roofY: 2.15, dashZ: -1.88, floorY: 0.48, recline: 0.08, wheel: [-0.44, 1.34, -1.66] },
  flying:        { hideDriver: true,  x:  0.00, y: 0.60, z: -0.10, roofY: 1.85, dashZ: -0.80, floorY: 0.40, recline: 0.16, wheel: [ 0.00, 1.00, -0.56] },
};

function classifyVehicle(id: string, isFlying = false): string {
  const s = id.toLowerCase();
  if (isFlying || /heli|jet|plane|ufo|fly|hover|drone|rocket|chopper|air|space|shuttle|starship|blimp|saucer/.test(s)) return 'flying';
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

function hasTransparentGlass(obj: THREE.Object3D): boolean {
  let found = false;
  obj.traverse((o) => {
    if (found || !(o as THREE.Mesh).isMesh) return;
    const mats = Array.isArray((o as THREE.Mesh).material)
      ? ((o as THREE.Mesh).material as THREE.Material[])
      : [(o as THREE.Mesh).material as THREE.Material];
    for (const m of mats) {
      if (!m) continue;
      const nm = (m.name || o.name || '').toLowerCase();
      if ((m.transparent && m.opacity < 0.85) || /glass|window|windshield|windscreen/.test(nm)) {
        found = true;
        return;
      }
    }
  });
  return found;
}

const cache = new Map<string, SeatConfig>();
const _box = new THREE.Box3();
const _sz = new THREE.Vector3();

/**
 * Resolve & cache a vehicle-specific seated driver anchor clamped strictly against
 * the vehicle's real cabin bounds (head below roof, shoulders inside width, feet strictly above floor).
 * Sealed/opaque hulls (rockets, jets, helicopters, enclosed trucks) hide the driver inside the cabin
 * so no head, torso, or shoes EVER protrude outside the vehicle.
 */
export function resolveSeatConfig(vehicleId: string, carObj: THREE.Object3D | null, isFlying = false): SeatConfig {
  const key = `${vehicleId}:${isFlying ? 1 : 0}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const cls = classifyVehicle(vehicleId, isFlying);
  const base = CLASS_TABLE[cls] ?? CLASS_TABLE.sedan;
  let { hideDriver, x, y, z, roofY, dashZ, floorY, recline, wheel } = base;

  if (!hideDriver && carObj) {
    carObj.updateMatrixWorld(true);
    _box.setFromObject(carObj);
    _box.getSize(_sz);
    const localMinY = _box.min.y - carObj.position.y;
    const localMaxY = _box.max.y - carObj.position.y;
    if (Number.isFinite(_sz.y) && _sz.y > 0.6 && _sz.y < 6) {
      const actualRoof = Math.min(roofY, localMaxY - 0.14);
      const actualFloor = Math.max(floorY, localMinY + 0.18);
      roofY = actualRoof;
      floorY = actualFloor;
      // Seated rig is ~1.18 m tall from shoes (root.y) to crown; if cabin cannot fit without
      // shoes poking below floorY+0.06 OR head poking above roofY-0.06, keep driver safely inside hull.
      const isOpenTop = /golf|buggy|bike|scooter|moto|board|atv|cart|convertible|roadster/i.test(vehicleId);
      const minRootY = floorY + 0.06;
      const maxRootY = roofY - 1.54;
      if (!isOpenTop || maxRootY < minRootY || !hasTransparentGlass(carObj)) {
        hideDriver = true;
      } else {
        y = THREE.MathUtils.clamp(y - 0.28, minRootY, maxRootY);
        const maxX = Math.max(0.16, _sz.x * 0.20);
        x = THREE.MathUtils.clamp(x, -maxX, maxX);
        const maxZ = _sz.z * 0.30;
        z = THREE.MathUtils.clamp(z, -maxZ, maxZ);
      }
    }
  }

  const resolved: SeatConfig = { vehicleClass: cls, hideDriver, x, y, z, roofY, dashZ, floorY, recline, wheel };
  cache.set(key, resolved);
  return resolved;
}
