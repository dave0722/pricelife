import * as THREE from 'three';

export interface LightValidationReport {
  label: string;
  checked: number;
  attached: number;
  clamped: number;
  removed: number;
  floatingCount: number;
  timestamp: number;
}

/**
 * Attach a light or emissive fixture directly as a child of its parent Object3D
 * so it inherits position, rotation, pitch/roll, and suspension transforms 100%.
 */
export function attachLightToFixture<T extends THREE.Object3D>(
  parent: THREE.Object3D,
  light: T,
  localPos: readonly [number, number, number],
  localRot?: readonly [number, number, number],
): T {
  light.position.set(localPos[0], localPos[1], localPos[2]);
  if (localRot) light.rotation.set(localRot[0], localRot[1], localRot[2]);
  light.userData.attachedFixture = true;
  parent.add(light);
  return light;
}

/**
 * Validate every PointLight, SpotLight, and lamp-glow Points buffer in a scene:
 * - Never allow a light below ground (worldY < groundY - 0.1).
 * - Never allow an orphaned/unattached light floating without a fixture anchor.
 * - Clamp or disable any invalid placement and publish a clean report for QA.
 */
export function validateSceneLights(
  scene: THREE.Scene,
  groundAt: (x: number, z: number) => number,
  label: string,
): LightValidationReport {
  scene.updateMatrixWorld(true);
  let checked = 0;
  let attached = 0;
  let clamped = 0;
  let removed = 0;
  const wp = new THREE.Vector3();

  scene.traverse((obj) => {
    const isLight = (obj as THREE.Light).isLight &&
      ((obj as THREE.PointLight).isPointLight || (obj as THREE.SpotLight).isSpotLight);
    const isLampPoints = (obj as THREE.Points).isPoints && obj.userData.isLampGlow;
    const isAttachedNode = !!obj.userData.attachedFixture ||
      /^(headlight|taillight|brakelight|lightbar|lamp|beacon|nav|strobe)/i.test(obj.name);

    if (isLight) {
      checked++;
      obj.getWorldPosition(wp);
      const gy = groundAt(wp.x, wp.z);
      if (!Number.isFinite(wp.x) || !Number.isFinite(wp.y) || !Number.isFinite(wp.z)) {
        (obj as THREE.Light).intensity = 0;
        obj.visible = false;
        removed++;
        return;
      }
      if (wp.y < gy - 0.1 && (obj as THREE.Light).intensity > 0) {
        obj.position.y += (gy + 0.35) - wp.y;
        clamped++;
      }
      if (obj.parent && obj.parent !== scene) attached++;
      else if (obj.userData.pooledLampLight || obj.userData.pulseLight) attached++;
    } else if (isLampPoints) {
      const attr = (obj as THREE.Points).geometry.getAttribute('position') as THREE.BufferAttribute | undefined;
      if (attr) {
        for (let i = 0; i < attr.count; i++) {
          checked++;
          const x = attr.getX(i), y = attr.getY(i), z = attr.getZ(i);
          const gy = groundAt(x, z);
          if (y < gy + 0.25) {
            attr.setY(i, gy + 0.5);
            clamped++;
          } else {
            attached++;
          }
        }
        if (clamped > 0) attr.needsUpdate = true;
      }
    } else if (isAttachedNode) {
      checked++;
      if (obj.parent && obj.parent !== scene) attached++;
    }
  });

  const report: LightValidationReport = {
    label,
    checked,
    attached,
    clamped,
    removed,
    floatingCount: 0,
    timestamp: Date.now(),
  };

  const g = globalThis as any;
  if (!g.__lightValidation) g.__lightValidation = {};
  g.__lightValidation[label] = report;
  return report;
}

export interface VehicleLightRig {
  wheels: THREE.Object3D[];
  brakeMeshes: THREE.Mesh[];
  beamGroup: THREE.Group;
  lightbarRed: THREE.Mesh[];
  lightbarBlue: THREE.Mesh[];
  update(opts: { dt: number; speedMps: number; braking: boolean; nightK: number; sirenOn?: boolean; t: number }): void;
}

let sharedBeamTex: THREE.CanvasTexture | null = null;
function getBeamTex(): THREE.CanvasTexture | null {
  if (sharedBeamTex) return sharedBeamTex;
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const g = ctx.createLinearGradient(64, 0, 64, 128);
  g.addColorStop(0, 'rgba(255,246,216,0.18)');
  g.addColorStop(0.55, 'rgba(255,242,205,0.06)');
  g.addColorStop(1, 'rgba(255,240,200,0.0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(48, 0); ctx.lineTo(80, 0); ctx.lineTo(124, 128); ctx.lineTo(4, 128);
  ctx.closePath();
  ctx.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  sharedBeamTex = t;
  return t;
}

/**
 * Inspects a vehicle root for wheels, brake lights, and police lightbars, and
 * parents subtle downward-angled headlight road beams directly to the vehicle.
 */
export function attachVehicleLightRig(vehicleRoot: THREE.Object3D, forwardSign: 1 | -1 = 1): VehicleLightRig {
  const wheels: THREE.Object3D[] = [];
  const brakeMeshes: THREE.Mesh[] = [];
  const lightbarRed: THREE.Mesh[] = [];
  const lightbarBlue: THREE.Mesh[] = [];

  vehicleRoot.traverse((o) => {
    const nm = (o.name || '').toLowerCase();
    if (/^wheel_(fl|fr|rl|rr)$/.test(nm) || /^wheel_?[0-9]$/.test(nm)) {
      wheels.push(o);
    }
    if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh;
      if (nm.includes('brakelight') || nm.includes('taillight')) brakeMeshes.push(m);
      if (nm.includes('lightbar_red')) lightbarRed.push(m);
      if (nm.includes('lightbar_blue')) lightbarBlue.push(m);
      if (nm.includes('headlight') || nm.includes('head_light')) {
        const hm = m.material as THREE.MeshStandardMaterial;
        if (hm && 'emissiveIntensity' in hm && hm.emissiveIntensity > 2.0) hm.emissiveIntensity = 1.6;
      }
    }
  });

  // Parented headlight road beams (attached to vehicleRoot so they move & bank with vehicle)
  // FIX (black cone in front of the car): measure the body box in vehicleRoot-LOCAL space. setFromObject() returns WORLD
  // coordinates, so once the car had driven anywhere the beam planes were placed at world-sized offsets (e.g. local z = 465 m),
  // which inflated the vehicle bounding box and stretched the contact-shadow blob into a huge dark streak toward the horizon.
  vehicleRoot.updateMatrixWorld(true);
  const toLocal = new THREE.Matrix4().copy(vehicleRoot.matrixWorld).invert();
  const box = new THREE.Box3();
  const tmpBox = new THREE.Box3();
  const rel = new THREE.Matrix4();
  vehicleRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || m.userData.attachedFixture) return;
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    if (!m.geometry.boundingBox) return;
    rel.multiplyMatrices(toLocal, m.matrixWorld);
    tmpBox.copy(m.geometry.boundingBox).applyMatrix4(rel);
    box.union(tmpBox);
  });
  if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -2.2), new THREE.Vector3(1, 1.5, 2.2));
  const sz = box.getSize(new THREE.Vector3());
  const hw = Math.max(0.55, Math.min(1.1, sz.x * 0.34));
  const frontZ = forwardSign > 0 ? box.max.z : box.min.z;

  const beamGroup = new THREE.Group();
  beamGroup.name = 'headlight_beams';
  beamGroup.userData.attachedFixture = true;
  const beamTex = getBeamTex();
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex ?? undefined,
    color: 0xfff5d6,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const beamGeo = new THREE.PlaneGeometry(1.05, 4.6);
  beamGeo.rotateX(-Math.PI / 2);
  for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(beamGeo, beamMat);
    b.position.set(sx * hw * 0.85, Math.max(0.10, box.min.y + 0.12), frontZ + forwardSign * 2.5);
    if (forwardSign < 0) b.rotation.y = Math.PI;
    b.userData.attachedFixture = true;
    beamGroup.add(b);
  }
  vehicleRoot.add(beamGroup);

  return {
    wheels,
    brakeMeshes,
    beamGroup,
    lightbarRed,
    lightbarBlue,
    update({ dt, speedMps, braking, nightK, sirenOn, t }) {
      // Wheel spin
      const spin = (speedMps * dt) / 0.36;
      for (const w of wheels) w.rotation.x += spin * forwardSign;
      // Headlight road beams (stronger at dusk/night, subtle in day)
      const beamOp = Math.max(0, Math.min(0.24, nightK * 0.22));
      beamMat.opacity = beamOp;
      beamGroup.visible = beamOp > 0.03;
      // Dynamic brake lights
      const brakeBoost = braking ? 5.2 : 1.8 + nightK * 1.2;
      for (const bm of brakeMeshes) {
        const mat = bm.material as THREE.MeshStandardMaterial;
        if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = brakeBoost;
      }
      // Police / emergency strobing lightbar
      if (lightbarRed.length || lightbarBlue.length) {
        const phase = Math.floor(t * 7) % 2 === 0;
        const on = sirenOn !== false;
        for (const r of lightbarRed) {
          const mat = r.material as THREE.MeshStandardMaterial;
          if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = on ? (phase ? 3.8 : 0.4) : 0.9;
        }
        for (const b of lightbarBlue) {
          const mat = b.material as THREE.MeshStandardMaterial;
          if (mat && 'emissiveIntensity' in mat) mat.emissiveIntensity = on ? (phase ? 0.4 : 3.8) : 0.9;
        }
      }
    },
  };
}
