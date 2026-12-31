import * as THREE from 'three';

export interface SeatConfig {
  vehicleClass: string;
  /** True when the vehicle has an opaque/sealed hull or cabin too tight to seat the rig without clipping */
  hideDriver: boolean;
  /** Standing (boards, kick scooter) or seated (bikes, open cars, enclosed cars) */
  pose: 'stand' | 'sit';
  /** Local driver/rider anchor in carRoot frame (vehicle drives toward -Z, +X right, -X left, +Y up) */
  x: number;
  y: number;
  z: number;
  /** Yaw rotation relative to vehicle heading (e.g. sideways stance on skateboards) */
  yaw: number;
  /** Cabin roof interior ceiling Y */
  roofY: number;
  /** Dashboard Z boundary (more negative = further forward) */
  dashZ: number;
  /** Cabin footwell floor Y */
  floorY: number;
  /** Natural pitch/recline (radians; + leans back in a car seat, - leans forward on a sportbike) */
  recline: number;
  /** Steering wheel / handlebar local target (wx, wy, wz) */
  wheel: readonly [number, number, number];
}

type BaseCfg = Omit<SeatConfig, 'vehicleClass'>;

const CLASS_TABLE: Record<string, BaseCfg> = {
  // ---- Standing boards & kick scooters: centered laterally (x = 0), feet planted cleanly on top of deck
  skateboard:    { hideDriver: false, pose: 'stand', x:  0.00, y: 0.11, z:  0.00, yaw: -0.78, roofY: 3.00, dashZ: -0.40, floorY: 0.08, recline:  0.00, wheel: [ 0.00, 1.00, -0.25] },
  longboard:     { hideDriver: false, pose: 'stand', x:  0.00, y: 0.11, z:  0.00, yaw: -0.78, roofY: 3.00, dashZ: -0.50, floorY: 0.08, recline:  0.00, wheel: [ 0.00, 1.00, -0.30] },
  'kick-scooter':{ hideDriver: false, pose: 'stand', x:  0.00, y: 0.13, z:  0.10, yaw:  0.00, roofY: 3.00, dashZ: -0.40, floorY: 0.10, recline: -0.04, wheel: [ 0.00, 1.05, -0.38] },

  // ---- Seated two-wheelers: centered laterally (x = 0) on saddle, feet on pedals/pegs/floorboard
  bicycle:       { hideDriver: false, pose: 'sit',   x:  0.00, y: 0.36, z:  0.16, yaw:  0.00, roofY: 3.00, dashZ: -0.55, floorY: 0.18, recline: -0.14, wheel: [ 0.00, 0.98, -0.42] },
  roadbike:      { hideDriver: false, pose: 'sit',   x:  0.00, y: 0.38, z:  0.18, yaw:  0.00, roofY: 3.00, dashZ: -0.55, floorY: 0.18, recline: -0.22, wheel: [ 0.00, 0.90, -0.46] },
  moped:         { hideDriver: false, pose: 'sit',   x:  0.00, y: 0.28, z:  0.18, yaw:  0.00, roofY: 3.00, dashZ: -0.55, floorY: 0.16, recline:  0.02, wheel: [ 0.00, 0.96, -0.42] },
  sportbike:     { hideDriver: false, pose: 'sit',   x:  0.00, y: 0.30, z:  0.22, yaw:  0.00, roofY: 3.00, dashZ: -0.60, floorY: 0.16, recline: -0.20, wheel: [ 0.00, 0.88, -0.44] },

  // ---- Open-top 4-wheelers: driver sits cleanly in left seat inside frame/canopy
  'golf-cart':   { hideDriver: false, pose: 'sit',   x: -0.30, y: 0.30, z:  0.12, yaw:  0.00, roofY: 1.72, dashZ: -0.52, floorY: 0.22, recline:  0.08, wheel: [-0.30, 0.86, -0.34] },
  'dune-buggy':  { hideDriver: false, pose: 'sit',   x: -0.32, y: 0.22, z:  0.16, yaw:  0.00, roofY: 1.56, dashZ: -0.56, floorY: 0.16, recline:  0.18, wheel: [-0.32, 0.78, -0.36] },

  // ---- Enclosed ground vehicles & aircraft (clamped strictly to cabin bounds; sealed/tight cabins hide driver so zero limbs clip)
  supercar:      { hideDriver: true,  pose: 'sit',   x: -0.34, y: 0.28, z:  0.14, yaw:  0.00, roofY: 1.14, dashZ: -0.58, floorY: 0.16, recline:  0.24, wheel: [-0.34, 0.72, -0.36] },
  sports:        { hideDriver: true,  pose: 'sit',   x: -0.35, y: 0.34, z:  0.12, yaw:  0.00, roofY: 1.24, dashZ: -0.56, floorY: 0.18, recline:  0.20, wheel: [-0.35, 0.78, -0.34] },
  muscle:        { hideDriver: true,  pose: 'sit',   x: -0.36, y: 0.38, z:  0.16, yaw:  0.00, roofY: 1.32, dashZ: -0.52, floorY: 0.20, recline:  0.18, wheel: [-0.36, 0.82, -0.30] },
  hatchback:     { hideDriver: true,  pose: 'sit',   x: -0.34, y: 0.44, z:  0.04, yaw:  0.00, roofY: 1.44, dashZ: -0.58, floorY: 0.24, recline:  0.12, wheel: [-0.34, 0.88, -0.36] },
  sedan:         { hideDriver: true,  pose: 'sit',   x: -0.36, y: 0.42, z:  0.06, yaw:  0.00, roofY: 1.42, dashZ: -0.58, floorY: 0.24, recline:  0.14, wheel: [-0.36, 0.86, -0.36] },
  'luxury-sedan':{ hideDriver: true,  pose: 'sit',   x: -0.38, y: 0.42, z:  0.08, yaw:  0.00, roofY: 1.44, dashZ: -0.60, floorY: 0.22, recline:  0.15, wheel: [-0.38, 0.86, -0.38] },
  suv:           { hideDriver: true,  pose: 'sit',   x: -0.38, y: 0.62, z:  0.04, yaw:  0.00, roofY: 1.74, dashZ: -0.62, floorY: 0.34, recline:  0.10, wheel: [-0.38, 1.06, -0.40] },
  'luxury-suv':  { hideDriver: true,  pose: 'sit',   x: -0.40, y: 0.66, z:  0.04, yaw:  0.00, roofY: 1.84, dashZ: -0.64, floorY: 0.36, recline:  0.10, wheel: [-0.40, 1.12, -0.42] },
  pickup:        { hideDriver: true,  pose: 'sit',   x: -0.40, y: 0.68, z: -0.18, yaw:  0.00, roofY: 1.82, dashZ: -0.82, floorY: 0.38, recline:  0.10, wheel: [-0.40, 1.14, -0.60] },
  'police-sedan':{ hideDriver: true,  pose: 'sit',   x: -0.36, y: 0.44, z:  0.06, yaw:  0.00, roofY: 1.46, dashZ: -0.58, floorY: 0.24, recline:  0.12, wheel: [-0.36, 0.88, -0.36] },
  'police-suv':  { hideDriver: true,  pose: 'sit',   x: -0.40, y: 0.66, z:  0.04, yaw:  0.00, roofY: 1.82, dashZ: -0.64, floorY: 0.36, recline:  0.10, wheel: [-0.40, 1.10, -0.42] },
  van:           { hideDriver: true,  pose: 'sit',   x: -0.42, y: 0.78, z: -0.82, yaw:  0.00, roofY: 2.28, dashZ: -1.45, floorY: 0.42, recline:  0.08, wheel: [-0.42, 1.24, -1.20] },
  'box-truck':   { hideDriver: true,  pose: 'sit',   x: -0.46, y: 0.96, z: -1.65, yaw:  0.00, roofY: 2.20, dashZ: -2.25, floorY: 0.56, recline:  0.06, wheel: [-0.46, 1.42, -2.02] },
  bus:           { hideDriver: true,  pose: 'sit',   x: -0.56, y: 1.04, z: -3.25, yaw:  0.00, roofY: 2.95, dashZ: -3.95, floorY: 0.62, recline:  0.05, wheel: [-0.56, 1.50, -3.72] },
  emergency:     { hideDriver: true,  pose: 'sit',   x: -0.44, y: 0.88, z: -1.28, yaw:  0.00, roofY: 2.15, dashZ: -1.88, floorY: 0.48, recline:  0.08, wheel: [-0.44, 1.34, -1.66] },
  flying:        { hideDriver: true,  pose: 'sit',   x:  0.00, y: 0.60, z: -0.10, yaw:  0.00, roofY: 1.85, dashZ: -0.80, floorY: 0.40, recline:  0.16, wheel: [ 0.00, 1.00, -0.56] },
};

const OPEN_SINGLE_TRACK = new Set(['skateboard', 'longboard', 'kick-scooter', 'bicycle', 'roadbike', 'moped', 'sportbike']);
const OPEN_FOUR_WHEEL = new Set(['golf-cart', 'dune-buggy']);

export function classifyVehicle(id: string, isFlying = false): string {
  const s = id.toLowerCase();
  if (isFlying || /heli|jet(?!-?ski)|plane|ufo|fly|hover|drone|rocket|chopper|air|space|shuttle|starship|blimp|saucer|fighter|chinook|apache|blackhawk|c130|hercules/.test(s)) return 'flying';
  if (/boat|yacht|jet-?ski|watercraft|ship/.test(s)) return 'sedan';
  if (/tank|apc|humvee|armored|military/.test(s)) return 'box-truck';
  if (s === 'skate' || /skateboard/.test(s)) return 'skateboard';
  if (s === 'longboard') return 'longboard';
  if (s === 'kick' || /kick-scooter/.test(s)) return 'kick-scooter';
  if (s === 'roadbike' || /road-bic/.test(s)) return 'roadbike';
  if (s === 'bike' || /bicycle/.test(s)) return 'bicycle';
  if (s === 'moped' || /scooter/.test(s)) return 'moped';
  if (s === 'sportbike' || /moto(?!rhome)/.test(s)) return 'sportbike';
  if (/golf/.test(s)) return 'golf-cart';
  if (/buggy/.test(s)) return 'dune-buggy';
  if (/bus|motorhome/.test(s)) return 'bus';
  if (/box-truck|semi|freight|truck/.test(s) && !/pickup/.test(s)) return 'box-truck';
  if (/ambul|fire|emerg/.test(s)) return 'emergency';
  if (/van|minivan|camper/.test(s)) return 'van';
  if (/police.*suv|swat/.test(s)) return 'police-suv';
  if (/police|cop|cruiser/.test(s)) return 'police-sedan';
  if (/pickup/.test(s)) return 'pickup';
  if (/luxury.*suv|escalade|gwagon|g-wagon|range/.test(s)) return 'luxury-suv';
  if (/suv|jeep|offroad|4x4/.test(s)) return 'suv';
  if (/super|hyper|lambo|ferrari|bugatti|f1|exotic/.test(s)) return 'supercar';
  if (/muscle|charger|mustang/.test(s)) return 'muscle';
  if (/sport|coupe|drift|race|rally|egt/.test(s)) return 'sports';
  if (/luxury|rolls|maybach|limo|exec/.test(s)) return 'luxury-sedan';
  if (/hatch|compact|mini|estate/.test(s)) return 'hatchback';
  return 'sedan';
}

/** Compute bounding box of carObj strictly in its parent (carRoot) local frame — immune to world pitch/roll/heading. */
function localBounds(carObj: THREE.Object3D): THREE.Box3 | null {
  const parent = carObj.parent;
  carObj.updateMatrixWorld(true);
  const inv = new THREE.Matrix4();
  if (parent) {
    parent.updateMatrixWorld(true);
    inv.copy(parent.matrixWorld).invert();
  }
  const rel = new THREE.Matrix4();
  const bb = new THREE.Box3();
  const tb = new THREE.Box3();
  carObj.traverse((o: any) => {
    if (!o.isMesh || !o.geometry) return;
    for (let q: any = o; q && q !== carObj; q = q.parent) {
      if (q.userData?.attachedFixture) return;
    }
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (!o.geometry.boundingBox) return;
    rel.multiplyMatrices(inv, o.matrixWorld);
    tb.copy(o.geometry.boundingBox).applyMatrix4(rel);
    bb.union(tb);
  });
  return bb.isEmpty() ? null : bb;
}

const cache = new Map<string, SeatConfig>();
const _sz = new THREE.Vector3();
const _ctr = new THREE.Vector3();

/**
 * Resolve & cache a vehicle-specific rider/driver anchor measured directly against the live vehicle's
 * local-space 3D geometry bounds:
 * - Boards & kick scooter: centered on deck (x = deck center X), feet planted directly on deck top Y.
 * - Bicycles, mopeds & motorcycles: centered on saddle (x = bike center X), pelvis on saddle height.
 * - Open-top 4-wheelers (golf-cart, dune-buggy): left driver seat clamped cleanly inside canopy/floor/width.
 * - Enclosed cars/vans/buses/trucks/aircraft: driver safely hidden inside opaque/tight cabins so zero limbs clip.
 */
export function resolveSeatConfig(vehicleId: string, carObj: THREE.Object3D | null, isFlying = false): SeatConfig {
  const key = `${vehicleId}:${isFlying ? 1 : 0}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const cls = classifyVehicle(vehicleId, isFlying);
  const base = CLASS_TABLE[cls] ?? CLASS_TABLE.sedan;
  let { hideDriver, pose, x, y, z, yaw, roofY, dashZ, floorY, recline, wheel } = base;

  const bb = carObj ? localBounds(carObj) : null;
  if (bb) {
    bb.getSize(_sz);
    bb.getCenter(_ctr);

    if (cls === 'skateboard' || cls === 'longboard') {
      // Plant feet squarely on top of the deck, centered laterally and longitudinally on the board mesh
      hideDriver = false;
      pose = 'stand';
      x = _ctr.x;
      // Deck top is slightly below max.y (kicktails curve up slightly), clamp to realistic deck height
      y = THREE.MathUtils.clamp(bb.max.y - 0.02, bb.min.y + 0.08, bb.min.y + 0.16);
      z = _ctr.z;
      recline = 0;
    } else if (cls === 'kick-scooter') {
      hideDriver = false;
      pose = 'stand';
      x = _ctr.x;
      // Stand on the scooter deck (~13 cm above wheel bottom), behind the front steering stem
      y = bb.min.y + Math.min(0.16, Math.max(0.10, _sz.y * 0.11));
      z = _ctr.z + _sz.z * 0.10;
      recline = -0.04;
    } else if (OPEN_SINGLE_TRACK.has(cls)) {
      // Bicycles, moped, sportbike: centered on centerline (_ctr.x), pelvis on saddle
      hideDriver = false;
      pose = 'sit';
      x = _ctr.x;
      // Seated rig pelvis sits ~0.53 m above runner.root.y; seat height is ~68-82% of bike total height
      const saddleFrac = cls === 'bicycle' || cls === 'roadbike' ? 0.80 : cls === 'moped' ? 0.62 : 0.72;
      const saddleY = bb.min.y + _sz.y * saddleFrac;
      y = THREE.MathUtils.clamp(saddleY - 0.53, bb.min.y + 0.12, bb.max.y - 0.32);
      z = _ctr.z + _sz.z * (cls === 'sportbike' ? 0.11 : 0.08);
    } else if (OPEN_FOUR_WHEEL.has(cls)) {
      hideDriver = false;
      pose = 'sit';
      const maxX = Math.max(0.18, _sz.x * 0.24);
      x = _ctr.x + THREE.MathUtils.clamp(x, -maxX, maxX);
      const localFloor = bb.min.y + Math.max(0.18, _sz.y * 0.14);
      const localRoof = bb.max.y - 0.08;
      // Seated rig crown sits ~1.18 m above root.y; keep crown below canopy and shoes above floor
      const minRootY = localFloor - 0.04;
      const maxRootY = localRoof - 1.18;
      if (maxRootY >= minRootY) {
        y = THREE.MathUtils.clamp(localFloor + 0.08, minRootY, maxRootY);
      } else {
        y = minRootY;
      }
      z = _ctr.z + _sz.z * 0.06;
      roofY = localRoof;
      floorY = localFloor;
    }
  }

  const resolved: SeatConfig = { vehicleClass: cls, hideDriver, pose, x, y, z, yaw, roofY, dashZ, floorY, recline, wheel };
  cache.set(key, resolved);
  return resolved;
}

export function clearSeatConfigCache() {
  cache.clear();
}
