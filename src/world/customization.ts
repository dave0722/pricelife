import * as THREE from 'three';

export interface VehicleCustom {
  paint: string | null;       // hex color or null (factory)
  metallic: number;           // 0.15 (matte) .. 0.94 (chrome)
  rimColor: string | null;    // hex color or null (factory)
  windowTint: number;         // 0.35 (light) .. 0.92 (limo)
  spoiler: boolean;           // aftermarket GT wing
  underglow: string | null;   // hex color or null (off)
}

export const DEFAULT_CUSTOM: VehicleCustom = {
  paint: null,
  metallic: 0.65,
  rimColor: null,
  windowTint: 0.62,
  spoiler: false,
  underglow: null,
};

export const PAINT_SWATCHES = [
  { id: 'factory', label: 'Factory', hex: null, price: 0 },
  { id: 'crimson', label: 'Crimson', hex: '#e01e2b', price: 1500 },
  { id: 'cobalt', label: 'Cobalt', hex: '#1d6bff', price: 1500 },
  { id: 'emerald', label: 'Emerald', hex: '#14b86a', price: 1800 },
  { id: 'solar', label: 'Solar Gold', hex: '#f59e0b', price: 2200 },
  { id: 'sunset', label: 'Sunset Orange', hex: '#ff5e1a', price: 2000 },
  { id: 'violet', label: 'Midnight Violet', hex: '#8b2cf5', price: 2500 },
  { id: 'pink', label: 'Cyber Pink', hex: '#ff2f92', price: 2400 },
  { id: 'obsidian', label: 'Obsidian', hex: '#14171f', price: 2000 },
  { id: 'pearl', label: 'Pearl White', hex: '#f3f6fb', price: 2000 },
] as const;

export const FINISH_SWATCHES = [
  { id: 'matte', label: 'Matte', metallic: 0.15 },
  { id: 'gloss', label: 'Gloss', metallic: 0.45 },
  { id: 'metallic', label: 'Metallic', metallic: 0.72 },
  { id: 'chrome', label: 'Chrome', metallic: 0.94 },
] as const;

export const RIM_SWATCHES = [
  { id: 'alloy', label: 'Silver', hex: '#c8d0dc', price: 0 },
  { id: 'gunmetal', label: 'Gunmetal', hex: '#2e3440', price: 1200 },
  { id: 'gold', label: 'Bronze Gold', hex: '#d4a13e', price: 1800 },
  { id: 'cyan', label: 'Neon Cyan', hex: '#22e6ff', price: 2400 },
] as const;

export const UNDERGLOW_SWATCHES = [
  { id: 'off', label: 'Off', hex: null, price: 0 },
  { id: 'cyan', label: 'Cyan', hex: '#22e6ff', price: 2500 },
  { id: 'purple', label: 'Purple', hex: '#b44cff', price: 2500 },
  { id: 'gold', label: 'Gold', hex: '#ffd147', price: 2800 },
  { id: 'red', label: 'Crimson', hex: '#ff2b55', price: 2800 },
] as const;

const STORE_KEY = 'pricelife_vehicle_custom_v1';

export function loadVehicleCustom(vehicleId: string): VehicleCustom {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORE_KEY) : null;
    if (!raw) return { ...DEFAULT_CUSTOM };
    const map = JSON.parse(raw) as Record<string, Partial<VehicleCustom>>;
    return { ...DEFAULT_CUSTOM, ...(map[vehicleId] || {}) };
  } catch {
    return { ...DEFAULT_CUSTOM };
  }
}

export function saveVehicleCustom(vehicleId: string, custom: VehicleCustom): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const raw = localStorage.getItem(STORE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, VehicleCustom>) : {};
    map[vehicleId] = custom;
    localStorage.setItem(STORE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota
  }
}

interface OrigMatSnap {
  color: THREE.Color;
  metalness?: number;
  roughness?: number;
  opacity: number;
  transparent: boolean;
  map: THREE.Texture | null;
  clearcoat?: number;
}

const RE_GLASS = /glass|window|windshield|windscreen|canopy|visor|cabin_glass/i;
const RE_TIRE = /tire|tyre|rubber|tread/i;
const RE_RIM = /rim|spoke|hub|alloy_rim|caliper/i;
const RE_LIGHT = /light|lamp|headlight|taillight|brake_light|beacon|nav_|glow|emissive|lens|signal/i;
const RE_INTERIOR = /interior|seat|dash|steering|cockpit|chair|cushion/i;
const RE_ROTOR = /blade|rotor|propeller|prop_|fan/i;
const RE_TRIM = /exhaust|muffler|grille|grill|license|plate|badge|logo|mirror_glass|chrome_trim|skid|strut|gear/i;
const RE_BODY = /body|roof|hood|bonnet|trunk|boot|door|fender|bumper|chassis|hull|fuselage|wing|tail|fin|fairing|tank|frame|deck|board|nose|cowling|cabin|shell|paint|car|boat|heli|jet|plane|rocket|truck|van|bus|cart|scooter|bike/i;

function isFixture(obj: THREE.Object3D, root: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = obj; p && p !== root; p = p.parent) {
    if (p.userData?.attachedFixture || p.name === '__custom_accessories' || p.name === '__lightRig') return true;
  }
  return false;
}

function ensureCloned(mesh: THREE.Mesh): THREE.Material[] {
  if (!mesh.userData.customClonedMat) {
    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map((m) => (m ? m.clone() : m));
    } else if (mesh.material) {
      mesh.material = mesh.material.clone();
    }
    mesh.userData.customClonedMat = true;
  }
  const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  if (!mesh.userData.customOrig) {
    mesh.userData.customOrig = arr.map((m: any): OrigMatSnap | null => {
      if (!m || !m.color) return null;
      return {
        color: m.color.clone(),
        metalness: typeof m.metalness === 'number' ? m.metalness : undefined,
        roughness: typeof m.roughness === 'number' ? m.roughness : undefined,
        opacity: typeof m.opacity === 'number' ? m.opacity : 1,
        transparent: !!m.transparent,
        map: m.map ?? null,
        clearcoat: typeof m.clearcoat === 'number' ? m.clearcoat : undefined,
      };
    });
  }
  return arr;
}

/**
 * Applies live 3D customization (paint, finish, rim color, window tint,
 * aftermarket spoiler, and parented chassis underglow) onto ANY vehicle Object3D
 * (cars, bikes, skateboards, golf carts, boats, helicopters, planes, jets, rockets).
 */
export function applyVehicleCustomization(carRoot: THREE.Object3D | null, custom: VehicleCustom): void {
  if (!carRoot) return;

  let hasExplicitBody = false;
  carRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh || isFixture(obj, carRoot)) return;
    const mesh = obj as THREE.Mesh;
    const fullName = (mesh.name || '') + ' ' + (mesh.parent?.name || '');
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const m of mats) {
      if (!m) continue;
      const key = fullName + ' ' + (m.name || '');
      if (RE_BODY.test(key) && !RE_GLASS.test(key) && !RE_TIRE.test(key) && !RE_LIGHT.test(key)) {
        hasExplicitBody = true;
      }
    }
  });

  let paintedCount = 0;
  let sampleHex: string | null = null;
  carRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh || isFixture(obj, carRoot)) return;
    const mesh = obj as THREE.Mesh;
    const fullName = (mesh.name || '') + ' ' + (mesh.parent?.name || '');
    const mats = ensureCloned(mesh);
    const origs = mesh.userData.customOrig as (OrigMatSnap | null)[];

    mats.forEach((rawMat, idx) => {
      const mat = rawMat as any;
      const orig = origs[idx];
      if (!mat || !orig || !mat.color) return;
      const key = fullName + ' ' + (mat.name || '');

      // 1) Window / canopy glass tint
      const isGlass = RE_GLASS.test(key) || (orig.transparent && orig.opacity < 0.85 && !RE_LIGHT.test(key));
      if (isGlass) {
        mat.opacity = Math.max(0.32, Math.min(0.94, custom.windowTint));
        mat.transparent = true;
        if (custom.windowTint > 0.75) {
          mat.color.copy(orig.color).lerp(new THREE.Color('#0b1018'), 0.55);
        } else {
          mat.color.copy(orig.color);
        }
        mat.needsUpdate = true;
        return;
      }

      // 2) Rim / wheel accent color (not rubber tires)
      const isTire = RE_TIRE.test(key);
      const isRim = !isTire && (RE_RIM.test(key) || (/wheel/i.test(key) && !RE_BODY.test(key)));
      if (isRim) {
        if (custom.rimColor) {
          mat.color.set(custom.rimColor);
          if (typeof mat.metalness === 'number') mat.metalness = 0.88;
          if (typeof mat.roughness === 'number') mat.roughness = 0.2;
        } else {
          mat.color.copy(orig.color);
          if (orig.metalness !== undefined) mat.metalness = orig.metalness;
          if (orig.roughness !== undefined) mat.roughness = orig.roughness;
        }
        mat.needsUpdate = true;
        return;
      }

      // 3) Exclude tires, emissive lights, interior, rotor blades, and small hardware trim
      const isBrightEmissive = mat.emissive && mat.emissiveIntensity > 0.6 && (mat.emissive.r + mat.emissive.g + mat.emissive.b) > 0.5;
      if (isTire || RE_LIGHT.test(key) || isBrightEmissive || RE_INTERIOR.test(key) || RE_ROTOR.test(key) || RE_TRIM.test(key)) {
        return;
      }

      // 4) Body / hull / fuselage / frame / deck paint + finish
      const isBody = RE_BODY.test(key) || !hasExplicitBody || !/black|dark_trim|shadow|underbody/i.test(key);
      if (!isBody) return;

      if (custom.paint) {
        mat.color.set(custom.paint);
        if ('map' in mat) mat.map = null;
        if (typeof mat.metalness === 'number') mat.metalness = custom.metallic;
        if (typeof mat.roughness === 'number') mat.roughness = Math.max(0.08, 0.56 - custom.metallic * 0.44);
        if (typeof mat.clearcoat === 'number') mat.clearcoat = custom.metallic > 0.35 ? 0.85 : 0.12;
        mat.needsUpdate = true;
        paintedCount++;
        if (!sampleHex) sampleHex = '#' + mat.color.getHexString();
      } else {
        mat.color.copy(orig.color);
        if ('map' in mat) mat.map = orig.map;
        if (orig.metalness !== undefined) mat.metalness = orig.metalness;
        if (orig.roughness !== undefined) mat.roughness = orig.roughness;
        if (orig.clearcoat !== undefined) mat.clearcoat = orig.clearcoat;
        mat.needsUpdate = true;
      }
    });
  });

  carRoot.userData._customPaintedCount = paintedCount;
  carRoot.userData._customSampleHex = sampleHex;

  // Remove old aftermarket accessories before re-attaching
  const oldAcc = carRoot.getObjectByName('__custom_accessories');
  if (oldAcc) carRoot.remove(oldAcc);

  if (!custom.spoiler && !custom.underglow) return;
  const acc = new THREE.Group();
  acc.name = '__custom_accessories';
  acc.userData.attachedFixture = true;
  const box = new THREE.Box3().setFromObject(carRoot);
  const sz = box.getSize(new THREE.Vector3());

  if (custom.spoiler) {
    const spMat = new THREE.MeshStandardMaterial({ color: custom.paint || '#181c24', metalness: 0.72, roughness: 0.22 });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(Math.max(1.2, sz.x * 0.86), 0.06, 0.24), spMat);
    wing.position.set(0, box.max.y * 0.86 + 0.16, box.min.z + 0.22);
    wing.rotation.x = 0.1;
    acc.add(wing);
    for (const sx of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.14), spMat);
      strut.position.set(sx * sz.x * 0.28, box.max.y * 0.86 + 0.06, box.min.z + 0.22);
      acc.add(strut);
    }
  }

  if (custom.underglow) {
    const ugMat = new THREE.MeshBasicMaterial({
      color: custom.underglow,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(8, sz.x * 1.15), Math.min(10, sz.z * 1.05)), ugMat);
    ug.rotation.x = -Math.PI / 2;
    ug.position.set(0, Math.max(0.06, box.min.y + 0.06), (box.min.z + box.max.z) * 0.5);
    ug.userData.attachedFixture = true;
    acc.add(ug);
  }

  carRoot.add(acc);
}
