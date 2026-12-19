/**
 * RUNNER OBSTACLE MODELS (v5 Cinematic): real CC0 roadside barricade models (public/road/gfx) +
 * 15 Blender-sculpted ground vehicle GLBs (public/road/models/vehicles), each FITTED TO ITS COLLIDER
 * so what you see is what hits you.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

export type ObKind = 'jump' | 'slide' | 'block' | 'air' | 'car';
const FILES = {
  sawhorse: 'blue-wooden-sawhorse-barrier',
  cone: 'traffic-cone',
  jersey: 'concrete-block-barricade',
  suv: 'suv',
  taxi: 'city-taxi',
  police: 'police-car',
  barrel: 'traffic-barrel',
  roadb: 'road-barrier',
  fence: 'temporary-mesh-fence-panel',
  hatch: 'hatchback',
  pickup: 'pickup-truck',
  van: 'family-minivan',
} as const;
type Tpl = keyof typeof FILES;

export const BLENDER_VEHICLE_SLUGS = [
  'compact-hatchback',
  'family-sedan',
  'luxury-sedan',
  'sports-coupe',
  'supercar',
  'muscle-car',
  'modern-suv',
  'luxury-suv',
  'pickup-truck',
  'police-sedan',
  'police-suv',
  'delivery-van',
  'box-truck',
  'city-bus',
  'emergency-vehicle',
] as const;
export type BlenderVehicleSlug = (typeof BLENDER_VEHICLE_SLUGS)[number];

/** scale + place a template so its bounding box is exactly w x h x d, bottom at y0, centred in x / z */
function fit(src: THREE.Object3D, w: number, h: number, d: number, y0: number, rotY = 0): THREE.Object3D {
  const inner = src.clone(true);
  inner.rotation.y = rotY;
  inner.updateMatrixWorld(true);
  const b = new THREE.Box3().setFromObject(inner);
  const sz = b.getSize(new THREE.Vector3());
  const outer = new THREE.Group();
  outer.add(inner);
  outer.scale.set(w / Math.max(1e-3, sz.x), h / Math.max(1e-3, sz.y), d / Math.max(1e-3, sz.z));
  const c = b.getCenter(new THREE.Vector3());
  inner.position.set(-c.x, -b.min.y, -c.z);
  const wrap = new THREE.Group();
  outer.position.y = y0;
  wrap.add(outer);
  return wrap;
}

function chevronTex(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d'); if (!g) return null;
  g.fillStyle = '#f2c200'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#111';
  for (let x = -32; x < 288; x += 32) {
    g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 32); g.lineTo(x + 32, 0); g.lineTo(x + 16, 0); g.closePath(); g.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}

function signTex(): THREE.Texture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const g = c.getContext('2d'); if (!g) return null;
  g.fillStyle = '#f2c200'; g.fillRect(0, 0, 256, 96); g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(5, 5, 246, 86);
  g.fillStyle = '#111'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('LOW', 128, 42); g.fillText('CLEARANCE', 128, 78);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

let shared: { load: (u: string) => Promise<any>; base: string } | null = null;
const waiters: (() => void)[] = [];
export function setObstacleLoader(load: (u: string) => Promise<any>, base: string) {
  shared = { load, base };
  waiters.splice(0).forEach((f) => f());
}
const loaderReady = () => (shared ? Promise.resolve() : new Promise<void>((res) => waiters.push(res)));

export function obstacleWidth(ob: ObKind, laneW: number): number {
  if (ob === 'car') return 1.95;
  const base = ob === 'block' ? 2.1 : 2.4;
  return Math.min(6.6, Math.max(base, laneW * 0.78));
}

export function createObstacleModels(fallbackBase = '/road/') {
  const own = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadGlb = (subPath: string) => (shared ? shared.load(shared.base + subPath) : own.loadAsync(fallbackBase + subPath));
  const tpl: Partial<Record<Tpl, THREE.Object3D>> = {};
  const blenderVeh: Partial<Record<BlenderVehicleSlug, THREE.Object3D>> = {};
  let ready = false;
  let err: string | null = null;
  const owned: { dispose(): void }[] = [];

  const amber = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.3, 0.2), toneMapped: false }); owned.push(amber);
  const lampG = new THREE.SphereGeometry(0.075, 12, 8); owned.push(lampG);
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.85, roughness: 0.38 }); owned.push(steel);
  const darkSteel = new THREE.MeshStandardMaterial({ color: 0x2a2d33, metalness: 0.7, roughness: 0.5 }); owned.push(darkSteel);
  const chev = chevronTex(); const sign = signTex(); if (chev) owned.push(chev); if (sign) owned.push(sign);
  const beamM = new THREE.MeshStandardMaterial({ map: chev, roughness: 0.45, metalness: 0.2 }); owned.push(beamM);
  const signM = new THREE.MeshStandardMaterial({ map: sign, roughness: 0.4, emissive: 0x332600, emissiveMap: sign, emissiveIntensity: 0.6 }); owned.push(signM);
  const crateM = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.82 }); owned.push(crateM);
  const geo = {
    post: new THREE.CylinderGeometry(0.07, 0.07, 2.5, 12),
    plate: new THREE.BoxGeometry(0.34, 0.04, 0.34),
    clamp: new THREE.CylinderGeometry(0.1, 0.1, 0.12, 10),
    beam: new THREE.BoxGeometry(2.5, 0.38, 0.2),
    flange: new THREE.BoxGeometry(2.5, 0.04, 0.26),
    sign: new THREE.BoxGeometry(1.1, 0.42, 0.03),
    wire: new THREE.CylinderGeometry(0.008, 0.008, 0.5, 4),
    crate: new THREE.BoxGeometry(1.4, 0.7, 1.4),
    cable: new THREE.CylinderGeometry(0.012, 0.012, 0.6, 4),
  };
  for (const g of Object.values(geo)) owned.push(g);
  const beamUV = geo.beam.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < beamUV.count; i++) beamUV.setX(i, beamUV.getX(i) * 6);

  const prepMesh = (scene: THREE.Object3D) => {
    scene.traverse((n: any) => {
      if (n.isMesh) {
        n.castShadow = false;
        const m = n.material as THREE.MeshStandardMaterial;
        if (m?.emissive && (m.emissiveMap || m.emissive.getHex())) {
          m.emissiveIntensity = Math.max(1.2, m.emissiveIntensity) * 1.6;
        }
      }
    });
  };

  const loaded = loaderReady()
    .then(() =>
      Promise.all([
        ...(Object.keys(FILES) as Tpl[]).map((k) =>
          loadGlb('gfx/' + FILES[k] + '.glb')
            .then((g) => { prepMesh(g.scene); tpl[k] = g.scene; })
            .catch(() => null),
        ),
        ...BLENDER_VEHICLE_SLUGS.map((slug) =>
          loadGlb('models/vehicles/' + slug + '.glb')
            .then((g) => { prepMesh(g.scene); blenderVeh[slug] = g.scene; })
            .catch((e) => console.warn('blender veh', slug, e)),
        ),
      ]),
    )
    .then(() => { ready = true; })
    .catch((e) => { err = String(e?.message ?? e); console.warn('runner obstacles', e); });

  const lamp = (grp: THREE.Object3D, x: number, y: number, z = 0) => {
    const l = new THREE.Mesh(lampG, amber);
    l.position.set(x, y, z);
    l.userData.attachedFixture = true;
    grp.add(l);
  };

  const api = {
    loaded,
    ready: () => ready,
    error: () => err,
    blenderCount: () => Object.keys(blenderVeh).length,
    build(ob: ObKind, laneW = 3): THREE.Object3D | null {
      if (!ready) return null;
      const r = Math.random();
      const w = obstacleWidth(ob, laneW);
      const hw = w / 2;

      if (ob === 'jump') {
        if (r >= 0.4 && r < 0.62 && tpl.roadb) {
          const g = new THREE.Group();
          const n = Math.max(1, Math.round(w / 2.2)), uw = w / n;
          for (let i = 0; i < n; i++) { const u = fit(tpl.roadb, uw - 0.08, 0.78, 0.45, 0); u.position.x = -hw + uw * (i + 0.5); g.add(u); }
          lamp(g, -hw + 0.12, 0.8); lamp(g, hw - 0.12, 0.8);
          return g;
        }
        if (r < 0.4 && tpl.sawhorse) {
          const g = new THREE.Group();
          const n = Math.max(1, Math.round(w / 2.4)), uw = w / n;
          for (let i = 0; i < n; i++) { const u = fit(tpl.sawhorse, uw - 0.06, 0.7, 0.4, 0); u.position.x = -hw + uw * (i + 0.5); g.add(u); }
          lamp(g, -hw + 0.12, 0.72); lamp(g, hw - 0.12, 0.72);
          return g;
        }
        if (tpl.cone) {
          const g = new THREE.Group();
          const n = Math.max(3, Math.round(w / 0.98) + 1);
          for (let i = 0; i < n; i++) {
            const c = i % 3 === 1 && tpl.barrel ? fit(tpl.barrel, 0.6, 0.78, 0.6, 0) : fit(tpl.cone, 0.44, 0.78, 0.4, 0);
            c.position.x = -hw + 0.22 + (w - 0.44) * (i / (n - 1));
            g.add(c);
          }
          return g;
        }
        return null;
      }

      if (ob === 'slide') {
        const g = new THREE.Group();
        const M = (gg: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0, sx = 1) => {
          const o = new THREE.Mesh(gg, m); o.position.set(x, y, z); o.scale.x = sx; g.add(o); return o;
        };
        const px = hw - 0.08, sx = w / 2.5;
        for (const x of [-px, px]) { M(geo.post, steel, x, 1.25); M(geo.plate, darkSteel, x, 0.02); M(geo.clamp, darkSteel, x, 1.27); lamp(g, x, 2.43); }
        M(geo.beam, beamM, 0, 1.08 + 0.19 + 0.02, 0, sx);
        M(geo.flange, darkSteel, 0, 1.1, 0, sx);
        M(geo.flange, darkSteel, 0, 1.5, 0, sx);
        M(geo.sign, signM, 0, 1.98, 0.02);
        for (const x of [-0.4, 0.4]) M(geo.wire, darkSteel, x, 1.7);
        return g;
      }

      if (ob === 'block' && r >= 0.55 && tpl.fence && tpl.barrel) {
        const g = new THREE.Group();
        const n = Math.max(1, Math.round(w / 2.2)), uw = w / n;
        for (let i = 0; i < n; i++) {
          const f = fit(tpl.fence, uw - 0.02, 2.2, 0.5, 0); f.position.set(-hw + uw * (i + 0.5), 0, -0.2); g.add(f);
          const b = fit(tpl.barrel, 0.6, 0.95, 0.6, 0); b.position.set(-hw + uw * (i + 0.5), 0, 0.2); g.add(b);
        }
        lamp(g, -hw + 0.25, 2.13); lamp(g, hw - 0.25, 2.13);
        return g;
      }
      if (ob === 'block' && tpl.jersey) {
        const g = new THREE.Group();
        const n = Math.max(1, Math.round(w / 2.1)), uw = w / n;
        for (let i = 0; i < n; i++) {
          const x = -hw + uw * (i + 0.5);
          const lo = fit(tpl.jersey, uw - 0.04, 1.1, 1.0, 0);
          const hi = fit(tpl.jersey, uw - 0.04, 1.1, 1.0, 1.1);
          lo.position.x = hi.position.x = x;
          g.add(lo, hi);
        }
        lamp(g, -hw + 0.25, 2.13); lamp(g, hw - 0.25, 2.13);
        return g;
      }

      if (ob === 'car') {
        // Prefer our 15 Blender-sculpted vehicles (varied silhouettes, rotating wheels, parented taillights facing runner)
        const avail = BLENDER_VEHICLE_SLUGS.filter((s) => !!blenderVeh[s]);
        if (avail.length > 0) {
          const slug = avail[Math.floor(r * avail.length) % avail.length];
          const src = blenderVeh[slug]!;
          const isTall = slug === 'delivery-van' || slug === 'box-truck' || slug === 'city-bus' || slug === 'emergency-vehicle';
          const h = isTall ? 1.85 : slug.includes('suv') || slug === 'pickup-truck' ? 1.62 : 1.45;
          return fit(src, 1.95, h, 4.35, 0, Math.PI);
        }
        const t = (r < 0.22 ? tpl.suv : r < 0.42 ? tpl.taxi : r < 0.58 ? tpl.hatch : r < 0.72 ? tpl.pickup : r < 0.88 ? tpl.van : tpl.police) ?? tpl.suv;
        return t ? fit(t, 1.9, 1.45, 4.3, 0, Math.PI) : null;
      }

      return null;
    },
    dispose() {
      for (const o of owned) o.dispose();
      const all = [...Object.values(tpl), ...Object.values(blenderVeh)];
      for (const t of all) {
        t?.traverse((n: any) => {
          if (n.isMesh) {
            n.geometry?.dispose();
            const m = n.material;
            (Array.isArray(m) ? m : [m]).forEach((x: any) => {
              for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) x?.[k]?.dispose?.();
              x?.dispose?.();
            });
          }
        });
      }
    },
  };
  (globalThis as any).__obModels = api;
  return api;
}
export type ObstacleModels = ReturnType<typeof createObstacleModels>;
