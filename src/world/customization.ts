import * as THREE from 'three';

export interface VehicleCustom {
  paint: string | null;       // hex color or null (factory)
  metallic: number;           // 0.25 (matte/satin) .. 0.92 (chrome/metallic)
  rimColor: string | null;    // hex color or null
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
  { id: 'violet', label: 'Midnight Violet', hex: '#8b2cf5', price: 2500 },
  { id: 'obsidian', label: 'Obsidian', hex: '#14171f', price: 2000 },
  { id: 'pearl', label: 'Pearl White', hex: '#f3f6fb', price: 2000 },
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

/**
 * Applies live 3D customization (paint, metallic, rim color, window tint,
 * aftermarket spoiler, and parented chassis underglow) onto a vehicle Object3D.
 */
export function applyVehicleCustomization(carRoot: THREE.Object3D | null, custom: VehicleCustom): void {
  if (!carRoot) return;
  carRoot.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;
    const nm = (mesh.name || '').toLowerCase();
    const mat = mesh.material as THREE.MeshStandardMaterial;
    if (!mat || !mat.isMeshStandardMaterial) return;
    const matName = (mat.name || '').toLowerCase();

    // Paint + Metallic finish on body panels (preserve emissives, glass, tires, trim)
    if ((nm.includes('body') || nm.includes('roof') || matName.includes('body_paint')) && !nm.includes('glass')) {
      if (custom.paint) {
        if (!mesh.userData.customClonedMat) {
          mesh.material = mat.clone();
          mesh.userData.customClonedMat = true;
        }
        const cm = mesh.material as THREE.MeshStandardMaterial;
        cm.color.set(custom.paint);
        cm.metalness = custom.metallic;
        cm.roughness = Math.max(0.12, 0.52 - custom.metallic * 0.36);
        cm.needsUpdate = true;
      }
    }

    // Rim color
    if ((nm.includes('rim') || nm.includes('sp') || matName.includes('alloy_rim')) && custom.rimColor) {
      if (!mesh.userData.customClonedMat) {
        mesh.material = mat.clone();
        mesh.userData.customClonedMat = true;
      }
      const cm = mesh.material as THREE.MeshStandardMaterial;
      cm.color.set(custom.rimColor);
      cm.metalness = 0.88;
      cm.roughness = 0.2;
      cm.needsUpdate = true;
    }

    // Window tint
    if (nm.includes('glass') || matName.includes('cabin_glass')) {
      if (!mesh.userData.customClonedMat) {
        mesh.material = mat.clone();
        mesh.userData.customClonedMat = true;
      }
      const cm = mesh.material as THREE.MeshStandardMaterial;
      cm.opacity = Math.max(0.32, Math.min(0.94, custom.windowTint));
      cm.transparent = true;
      cm.needsUpdate = true;
    }
  });

  // Remove old aftermarket accessories before re-attaching
  const oldAcc = carRoot.getObjectByName('__custom_accessories');
  if (oldAcc) carRoot.remove(oldAcc);

  if (!custom.spoiler && !custom.underglow) return;
  const acc = new THREE.Group();
  acc.name = '__custom_accessories';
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
    const ug = new THREE.Mesh(new THREE.PlaneGeometry(sz.x * 1.15, sz.z * 1.05), ugMat);
    ug.rotation.x = -Math.PI / 2;
    ug.position.set(0, Math.max(0.06, box.min.y + 0.06), (box.min.z + box.max.z) * 0.5);
    ug.userData.attachedFixture = true;
    acc.add(ug);
  }

  carRoot.add(acc);
}
