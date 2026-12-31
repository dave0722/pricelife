/**
 * PRICELIFE WORLD traffic + pedestrians (David t910u: World gets traffic; Road to Riches stays traffic-free).
 * Cars drive in right-hand lanes on the real road network (geo/roads.ts ROADS + JUNCTIONS, any curve), follow the car ahead (IDM-lite), stop at red
 * lights (22 s signal cycle on every avenue crossing), brake for the player, turn at intersections, U-turn at dead ends and at
 * locked district walls, spawn around the player and despawn far away. Pedestrians walk the sidewalks (pooled, instanced,
 * walk cycle baked into 4 static poses so there is no skinning cost) and step aside when the player approaches.
 * Everything is pooled: no allocation per frame.
 */
import * as THREE from 'three';
import { createContactShadowMat } from './realism';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { assetUrl } from './netProfile';
import { ROADS, JUNCTIONS, CURB, districtAt, rng, roadPoint, DECK_TUNNEL, type Road, type Junction } from './layout';
import type { DistrictId } from './districts';
import type { Collider } from './physics';

export const LANE = 1.7;
const BLENDER_TRAFFIC = new Set([
  'compact-hatchback', 'family-sedan', 'luxury-sedan', 'sports-coupe', 'supercar',
  'muscle-car', 'modern-suv', 'luxury-suv', 'pickup-truck', 'police-sedan',
  'police-suv', 'delivery-van', 'box-truck', 'city-bus', 'emergency-vehicle',
]);
const CAR_MODELS = [
  'compact-hatchback', 'family-sedan', 'luxury-sedan', 'sports-coupe', 'supercar',
  'muscle-car', 'modern-suv', 'luxury-suv', 'pickup-truck', 'police-sedan',
  'police-suv', 'delivery-van', 'box-truck', 'city-bus', 'emergency-vehicle',
];
export const CAR_LEN: Record<string, number> = {
  'compact-hatchback': 3.9, 'family-sedan': 4.65, 'luxury-sedan': 5.15, 'sports-coupe': 4.48, 'supercar': 4.62,
  'muscle-car': 4.82, 'modern-suv': 4.78, 'luxury-suv': 5.22, 'pickup-truck': 5.45, 'police-sedan': 4.92,
  'police-suv': 5.08, 'delivery-van': 5.40, 'box-truck': 6.60, 'city-bus': 9.40, 'emergency-vehicle': 6.10,
  hatchback: 4.1, 'kei-van': 3.4, 'estate-car': 4.7, 'yellow-taxi': 5.05, 'family-minivan': 5.15, 'police-car': 4.6,
};
/** body widths for tight OBB colliders */
export const CAR_W: Record<string, number> = {
  'compact-hatchback': 1.78, 'family-sedan': 1.84, 'luxury-sedan': 1.94, 'sports-coupe': 1.92, 'supercar': 2.04,
  'muscle-car': 1.96, 'modern-suv': 1.96, 'luxury-suv': 2.06, 'pickup-truck': 2.04, 'police-sedan': 1.92,
  'police-suv': 2.02, 'delivery-van': 2.06, 'box-truck': 2.28, 'city-bus': 2.48, 'emergency-vehicle': 2.22,
  hatchback: 1.83, 'kei-van': 1.6, 'estate-car': 1.87, 'yellow-taxi': 1.92, 'family-minivan': 2.02, 'police-car': 2.1,
};
const SKY_CRAFT_SLUGS = ['flying-car', 'hover-compact', 'air-cruiser', 'delivery-drone', 'transport-craft'] as const;
const PED_MODELS = ['casual-walker', 'hiker', 'dog-walker', 'road-worker'];
const PED_FRAMES = 4;
const LIFT = 0.07;
const CYCLE = [8, 2, 1, 8, 2, 1]; const CYCLE_T = CYCLE.reduce((a, b) => a + b, 0);
/** signal state for the north-south and east-west approach: 'g' go, 'y' amber, 'r' stop */
export function signalAt(t: number): { ns: 'g' | 'y' | 'r'; ew: 'g' | 'y' | 'r' } {
  let k = ((t % CYCLE_T) + CYCLE_T) % CYCLE_T; let i = 0; while (k >= CYCLE[i]) { k -= CYCLE[i]; i++; }
  return { ns: i === 0 ? 'g' : i === 1 ? 'y' : 'r', ew: i === 3 ? 'g' : i === 4 ? 'y' : 'r' };
}

interface Car { brk?: number; lastV?: number; on: boolean; s: Road; dir: 1 | -1; a: number; speed: number; v0: number; model: number; x: number; z: number; y: number; heading: number; pitch: number; ox: number; oz: number; wait: number }
interface Ped { on: boolean; s: Road; side: 1 | -1; a: number; dir: 1 | -1; speed: number; kind: number; phase: number; x: number; z: number; y: number; lat: number; aside: number; heading: number }
export interface Traffic {
  update(dt: number, t: number, player: { x: number; z: number; speed: number; heading: number; foot?: boolean } | null): void;
  /** 0..1 night factor: head / tail light emissive quads (no real lights) */
  setNight(k: number): void;
  stats(): { cars: number; peds: number; stopped: number; maxCars: number; maxPeds: number };
  setLevel(cars: number, peds: number): void;
  /** circle colliders of cars close to (x, z), re-used objects */
  colliders(x: number, z: number, r: number): Collider[];
  /** a stopped car whose body is within `r` m of (x, z) (t942u: walk up + ENTER) */
  nearStopped(x: number, z: number, r: number): { i: number; x: number; z: number; y: number; heading: number; model: string } | null;
  /** the player took car i: it leaves traffic (the pool respawns another elsewhere) */
  take(i: number): TakenCar | null;
  /** t956u: the driver of a taken car joins the pedestrians: on the kerb of the car's lane, `back` m behind where the car was,
   * walking calmly away (`variant` = his baked outfit; -1 = a stock walker). Recycles the farthest walker if the pool is full. */
  spawnExPed(t: TakenCar, variant: number, back: number): void;
  /** t956u: walking frames for the driver outfits (same order as setDrivers) */
  setDriverWalkers(variants: { geo: THREE.BufferGeometry; mat: THREE.Material }[][][]): void;
  /** car-frame driver seat of a traffic model (x right, y up, z rear) */
  seatOf(model: string): THREE.Vector3 | null;
  /** t955u: seated drivers (baked outfit variants) shown in every moving traffic car within `lod` m of the player */
  setDrivers(variants: { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; pelvis: THREE.Vector3 }[], lod: number): void;
  driverStats(): { shown: number; meshes: number };
  /** QA: hide / show the drivers (same frozen scene, draw calls with and without) */
  showDrivers(on: boolean): void;
  listPeds(): { x: number; z: number; kind: number; ex: boolean }[];
  list(): { i: number; x: number; z: number; y: number; heading: number; speed: number; model: string }[];
  dispose(): void;
}
export interface TakenCar { i: number; variant: number; s: Road; a: number; dir: 1 | -1; side: 1 | -1; x: number; z: number; y: number; heading: number; model: string; len: number; w: number }
interface Deps { loadModel: (slug: string) => Promise<THREE.Group>; parent: THREE.Object3D; isLocked: (id: DistrictId) => boolean; tick: () => void; cars: number; peds: number }

export async function createTraffic(d: Deps): Promise<Traffic> {
  const group = new THREE.Group(); group.name = 'traffic'; d.parent.add(group);
  let maxCars = d.cars, maxPeds = d.peds;
  const CAP_CARS = 44, CAP_PEDS = 70;
  // ---- instanced car meshes (one InstancedMesh per model part)
  interface Bucket { meshes: THREE.InstancedMesh[]; cap: number }
  const carB: Bucket[] = []; const seats: THREE.Vector3[] = []; const tailSpots: THREE.Vector3[][] = []; const QT = new THREE.Quaternion(), PT = new THREE.Vector3();
  const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), Q = new THREE.Quaternion(), QP = new THREE.Quaternion(), QF = new THREE.Quaternion(), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
  QF.setFromAxisAngle(AY, Math.PI);
  const blenderLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const loadTrafficModel = async (slug: string): Promise<THREE.Group> => {
    // HD street fleet: every traffic slug resolves (scene.ts HD_MODEL_URL) to a real HD GLB with KTX2 textures,
    // police / emergency slugs come back with their livery + roof light bar. Never the blocky palette models.
    void BLENDER_TRAFFIC; void blenderLoader;
    try { return (await d.loadModel(slug)).clone(true); }
    catch { return (await d.loadModel('hatchback')).clone(true); }
  };
  for (const slug of CAR_MODELS) {
    const root = (await loadTrafficModel(slug)); root.updateMatrixWorld(true);
    const parts: { mesh: THREE.Mesh; local: THREE.Matrix4 }[] = []; root.traverse((x: any) => { if (x.isMesh) parts.push({ mesh: x, local: x.matrixWorld.clone() }); });
    const bb = new THREE.Box3().setFromObject(root);
    // Grounding fix: lift model parts so min.y sits cleanly on top of the road (+1.5 cm clearance, zero tire sinking)
    const yLift = -bb.min.y + 0.015;
    if (Math.abs(yLift) > 0.002) { const liftM = new THREE.Matrix4().makeTranslation(0, yLift, 0); for (const p of parts) p.local.premultiply(liftM); bb.min.y += yLift; bb.max.y += yLift; }
    const cap = Math.max(10, Math.ceil(CAP_CARS * (slug === 'city-bus' ? 0.25 : 0.55)));
    const meshes = parts.map((p) => { const im = new THREE.InstancedMesh(p.mesh.geometry, p.mesh.material as THREE.Material, cap); im.userData.local = p.local; im.frustumCulled = false; im.count = 0; im.castShadow = false; group.add(im); return im; });
    // t954u: where THIS model's red tail lamps really are (model space, faces +Z, rear = min z), from its lamp materials
    const TRE = /lamp_red|tail_lamp|lens_red|^red$/i; const pts: THREE.Vector3[] = []; const v = new THREE.Vector3();
    for (const p of parts) { const mt = p.mesh.material as THREE.Material; if (!TRE.test(mt.name ?? '')) continue; const pa = p.mesh.geometry.getAttribute('position') as THREE.BufferAttribute; const st = Math.max(1, Math.floor(pa.count / 300));
      for (let i = 0; i < pa.count; i += st) pts.push(v.fromBufferAttribute(pa, i).applyMatrix4(p.local).clone()); }
    const spots: THREE.Vector3[] = []; if (pts.length > 3) { const minZ = Math.min(...pts.map((q) => q.z)); for (const sg of [-1, 1]) { const ps = pts.filter((q) => Math.sign(q.x) === sg && q.z < minZ + 0.3); if (ps.length) { const c = new THREE.Box3().setFromPoints(ps).getCenter(new THREE.Vector3()); c.z = minZ - 0.04; spots.push(c); } } }
    if (spots.length < 2) { const sz = bb.getSize(new THREE.Vector3()); spots.length = 0; for (const sg of [-1, 1]) spots.push(new THREE.Vector3(sg * sz.x * 0.36, bb.min.y + sz.y * 0.45, bb.min.z - 0.04)); }
    tailSpots.push(spots);
    // t955u: the driver's seat in the CAR frame (x right, y up, z rear; the model faces +Z so car = -model in x and z): left
    // front seat, from the body's own bounds (pelvis height ~36 % of the roof, a little behind the middle; the bus driver sits up front)
    { const sz = bb.getSize(new THREE.Vector3()), bc = bb.getCenter(new THREE.Vector3()); const bus = slug === 'city-bus';
      seats.push(new THREE.Vector3(-bc.x - sz.x * (bus ? 0.3 : 0.2), bb.min.y + Math.min(bus ? 1.35 : 0.95, Math.max(0.5, sz.y * (bus ? 0.42 : 0.36))), -bc.z + (bus ? -sz.z * 0.4 : sz.z * 0.04))); }
    carB.push({ meshes, cap }); d.tick();
  }
  // ---- head / tail / brake light quads for every car (one instanced mesh, additive, emissive only)
  const lc = document.createElement('canvas'); lc.width = lc.height = 32; { const x = lc.getContext('2d')!; const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); }
  const lTex = new THREE.CanvasTexture(lc); const lMat = new THREE.MeshBasicMaterial({ map: lTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, side: THREE.DoubleSide });
  const lGeo = new THREE.PlaneGeometry(0.7, 0.5); const lights = new THREE.InstancedMesh(lGeo, lMat, CAP_CARS * 4); lights.count = 0; lights.frustumCulled = false; group.add(lights); let nightK = 0;
  // t961u: headlight throw on the road: one flat additive beam card ahead of every car at night (fake light, one draw)
  const bc = document.createElement('canvas'); bc.width = 64; bc.height = 128; { const x = bc.getContext('2d')!; const gr = x.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = gr; x.beginPath(); x.moveTo(22, 128); x.lineTo(42, 128); x.lineTo(64, 0); x.lineTo(0, 0); x.closePath(); x.filter = 'blur(6px)'; x.fill(); }
  const bTex = new THREE.CanvasTexture(bc); const bMat = new THREE.MeshBasicMaterial({ map: bTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const beams = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), bMat, CAP_CARS); beams.count = 0; beams.frustumCulled = false; beams.renderOrder = 2; group.add(beams);
  // Phase 1: baked soft contact shadows under traffic cars & pedestrians (all tiers)
  const csGeo = new THREE.PlaneGeometry(1, 1); csGeo.rotateX(-Math.PI / 2);
  const csCarMat = createContactShadowMat(0.62, -5);
  const csPedMat = createContactShadowMat(0.50, -5);
  const carShadows = new THREE.InstancedMesh(csGeo, csCarMat, CAP_CARS); carShadows.count = 0; carShadows.frustumCulled = false; carShadows.renderOrder = 1; group.add(carShadows);
  const pedShadows = new THREE.InstancedMesh(csGeo, csPedMat, CAP_PEDS); pedShadows.count = 0; pedShadows.frustumCulled = false; pedShadows.renderOrder = 1; group.add(pedShadows);
  const BM = new THREE.Matrix4(), BQ = new THREE.Quaternion(), BS = new THREE.Vector3(), BP = new THREE.Vector3(), BC = new THREE.Color();
  const HEAD = new THREE.Color(), TAIL = new THREE.Color(), LC = new THREE.Color(); const S2 = new THREE.Vector3(1, 1, 1);
  // ---- baked pedestrian frames
  const pedB: THREE.InstancedMesh[][] = []; // [kind * FRAMES + frame] -> meshes
  const pedCap = Math.ceil(CAP_PEDS * 0.5);
  for (const slug of PED_MODELS) {
    const g = await d.loadModel(slug); const clip = ((g as any).animations as THREE.AnimationClip[] | undefined)?.find((c) => /walk/i.test(c.name));
    const root = g; const mixer = clip ? new THREE.AnimationMixer(root) : null; if (mixer && clip) mixer.clipAction(clip).play();
    for (let f = 0; f < PED_FRAMES; f++) {
      if (mixer && clip) mixer.setTime((clip.duration * f) / PED_FRAMES); root.updateMatrixWorld(true); const ims: THREE.InstancedMesh[] = [];
      root.traverse((n: any) => {
        if (!n.isMesh) return; const src = n.geometry as THREE.BufferGeometry; const pos = src.attributes.position; const out = new Float32Array(pos.count * 3); const v = new THREE.Vector3();
        for (let i = 0; i < pos.count; i++) { if (n.isSkinnedMesh) n.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i); v.applyMatrix4(n.matrixWorld); out.set([v.x, v.y, v.z], i * 3); }
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(out, 3)); if (src.attributes.uv) geo.setAttribute('uv', src.attributes.uv); if (src.index) geo.setIndex(src.index); geo.computeVertexNormals();
        const im = new THREE.InstancedMesh(geo, n.material as THREE.Material, pedCap); im.frustumCulled = false; im.count = 0; group.add(im); ims.push(im);
      });
      pedB.push(ims);
    }
    d.tick();
  }

  // ---- road graph helpers (WORLD REBUILD: polyline roads, junctions with arc-length positions on each road)
  const DRIVE = ROADS.filter((q) => q.kind !== 'drive'); const WALKS = ROADS.filter((q) => q.walk > 0);
  const crossByRoad = new Map<Road, { a: number; c: Junction; ns: boolean }[]>(); for (const q of ROADS) crossByRoad.set(q, []);
  for (const c of JUNCTIONS) for (const e of c.roads) { const rd = ROADS[e.road]; if (!rd) continue; const p = roadPoint(rd, e.s); crossByRoad.get(rd)!.push({ a: e.s, c, ns: Math.abs(p.tz) >= Math.abs(p.tx) }); }
  for (const arr of crossByRoad.values()) arr.sort((p, q) => p.a - q.a);
  const r = rng(4242);
  const cars: Car[] = Array.from({ length: CAP_CARS }, () => ({ on: false, s: ROADS[0], dir: 1, a: 0, speed: 0, v0: 12, model: 0, x: 0, z: 0, y: 0, heading: 0, pitch: 0, ox: 0, oz: 0, wait: 0 }));
  const peds: Ped[] = Array.from({ length: CAP_PEDS }, () => ({ on: false, s: ROADS[0], side: 1, a: 0, dir: 1, speed: 1.3, kind: 0, phase: 0, x: 0, z: 0, y: 0, lat: 0, aside: 0, heading: 0 }));
  const lockedAt = (x: number, z: number) => d.isLocked(districtAt(z, x));
  const wrap = (q: Road, a: number) => (q.loop ? ((a % q.length) + q.length) % q.length : a);
  const place = (c: Car) => { c.a = wrap(c.s, c.a); const p = roadPoint(c.s, c.a); const fx = p.tx * c.dir, fz = p.tz * c.dir; const rx = -fz, rz = fx; // right of travel
    c.x = p.x + rx * LANE + c.ox; c.z = p.z + rz * LANE + c.oz; c.y = p.y + LIFT;
    const q = roadPoint(c.s, wrap(c.s, c.a + c.dir * 2)), b = roadPoint(c.s, wrap(c.s, c.a - c.dir * 2)); c.pitch = Math.atan2(q.y - b.y, 4);
    const h = Math.atan2(-fx, -fz); let dh = h - c.heading; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI; c.heading += dh * 0.35; };

  const spawnCar = (px: number, pz: number): boolean => {
    const slot = cars.find((c) => !c.on); if (!slot) return false;
    for (let tries = 0; tries < 10; tries++) {
      const s = DRIVE[Math.floor(r() * DRIVE.length)]; if (s.length < 60) continue; const dir: 1 | -1 = r() < 0.5 ? 1 : -1; const a = 20 + r() * (s.length - 40);
      const p = roadPoint(s, a); const dist = Math.hypot(p.x - px, p.z - pz); if (dist < 90 || dist > 250) continue;
      if (lockedAt(p.x, p.z) || p.deck === DECK_TUNNEL) continue;
      if (cars.some((o) => o.on && o.s === s && o.dir === dir && Math.abs(o.a - a) < 16)) continue;
      if (crossByRoad.get(s)!.some((q) => Math.abs(q.a - a) < s.w / 2 + 8)) continue;
      slot.on = true; slot.s = s; slot.dir = dir; slot.a = a; slot.model = Math.floor(r() * CAR_MODELS.length); slot.v0 = (s.kind === 'highway' ? 17 : s.kind === 'avenue' ? 13 : s.kind === 'street' ? 10 : 8) + r() * 3; slot.speed = slot.v0 * 0.6; slot.ox = slot.oz = 0; slot.wait = 0;
      slot.heading = Math.atan2(-p.tx * dir, -p.tz * dir); place(slot); return true;
    }
    return false;
  };
  // Ambient Open World sky traffic: 5 Blender-sculpted flying craft cruising high above the city (pooled, zero per-frame allocs)
  interface SkyCraft { obj: THREE.Object3D; cx: number; cz: number; rx: number; rz: number; alt: number; speed: number; phase: number }
  const skyCraft: SkyCraft[] = [];
  Promise.all(SKY_CRAFT_SLUGS.map((slug, idx) =>
    blenderLoader.loadAsync(assetUrl('/road/models/air/' + slug + '.glb')).then((g) => {
      const obj = (g.scene || g.scenes?.[0]) as THREE.Object3D;
      if (!obj) return;
      obj.scale.setScalar(1.35);
      group.add(obj);
      skyCraft.push({
        obj,
        cx: (idx - 2) * 55,
        cz: (idx % 2 === 0 ? -40 : 60),
        rx: 130 + idx * 35,
        rz: 110 + idx * 28,
        alt: 42 + idx * 6.5,
        speed: 0.14 + idx * 0.025,
        phase: idx * 1.25,
      });
    }).catch(() => null)
  )).catch(() => null);

    const pedPlace = (p: Ped) => { const q = roadPoint(p.s, p.a); const lat = p.lat + p.side * p.aside; p.x = q.x - q.tz * lat; p.z = q.z + q.tx * lat; p.y = q.y + LIFT + CURB; p.heading = Math.atan2(q.tx * p.dir, q.tz * p.dir); };
  const spawnPed = (px: number, pz: number): boolean => {
    const slot = peds.find((p) => !p.on); if (!slot) return false;
    for (let tries = 0; tries < 10; tries++) {
      const s = WALKS[Math.floor(r() * WALKS.length)]; if (s.length < 40) continue; const a = 10 + r() * (s.length - 20); const q = roadPoint(s, a);
      const dist = Math.hypot(q.x - px, q.z - pz); if (dist < 12 || dist > 170) continue;
      if (lockedAt(q.x, q.z) || q.deck !== 0) continue;
      if (crossByRoad.get(s)!.some((c) => Math.abs(c.a - a) < s.w / 2 + s.walk + 6)) continue;
      slot.on = true; slot.s = s; slot.side = r() < 0.5 ? 1 : -1; slot.a = a; slot.dir = r() < 0.5 ? 1 : -1; slot.speed = 1.1 + r() * 0.6; slot.kind = Math.floor(r() * PED_MODELS.length); slot.phase = r(); slot.aside = 0; slot.lat = slot.side * (s.w / 2 + s.walk * (0.3 + r() * 0.4)); pedPlace(slot); return true;
    }
    return false;
  };

  let drv: THREE.InstancedMesh[][] = []; let drvPelvis: THREE.Vector3[] = []; let drvLod = 70, drvShown = 0; let exKind0 = -1, exKinds = 0; let drvOn = true; const drvCap = Math.ceil(CAP_CARS / 2);
  let nStopped = 0; const colOut: Collider[] = []; const colPool: Collider[] = Array.from({ length: 10 }, () => ({ kind: 'obb', x: 0, z: 0, hx: 0.9, hz: 2.2, h: 0, id: 'traffic' } as Collider));
  const ccount = { n: 0 };
  function update(dt: number, t: number, pl: { x: number; z: number; speed: number; heading: number; foot?: boolean } | null) {
    dt = Math.min(dt, 0.05); const px = pl?.x ?? 0, pz = pl?.z ?? 0; const sig = signalAt(t);
    // spawn / despawn
    let nc = 0, np = 0; for (const c of cars) if (c.on) nc++; for (const p of peds) if (p.on) np++;
    if (pl) { if (nc < maxCars) spawnCar(px, pz); if (np < maxPeds) spawnPed(px, pz); }
    // cars
    nStopped = 0;
    for (const c of cars) {
      if (!c.on) continue;
      if (pl && Math.hypot(c.x - px, c.z - pz) > 330) { c.on = false; continue; }
      const s = c.s; const L = CAR_LEN[CAR_MODELS[c.model]] ?? 4.5; const dv = c.dir;
      // leader gap along my lane (+ stop line + the player)
      let gap = 1e9, dvl = 0;
      for (const o of cars) { if (!o.on || o === c || o.s !== s || o.dir !== c.dir) continue; let da = (o.a - c.a) * dv; if (s.loop && da < -s.length / 2) da += s.length; const g = da - (CAR_LEN[CAR_MODELS[o.model]] + L) / 2 - 1.2; if (g > -1 && g < gap) { gap = g; dvl = c.speed - o.speed; } }
      const cr = crossByRoad.get(s)!;
      for (const q of cr) { const dist = (q.a - c.a) * dv; if (dist < s.w / 2 + 1.2 || dist > 60) continue; const st = dist - s.w / 2 - 2.6 - L / 2; // my signal
        if (q.c.signal) { const mine = q.ns ? sig.ns : sig.ew; if (mine === 'r' || (mine === 'y' && st > c.speed * 0.9 + 2)) { if (st < gap) { gap = Math.max(0.1, st); dvl = c.speed; } } } }
      // a locked district ahead: stop short and turn round
      { const ahead = roadPoint(s, wrap(s, c.a + dv * 24)); if (lockedAt(ahead.x, ahead.z)) { const g = 14 - L / 2; if (g < gap) { gap = Math.max(0.1, g); dvl = c.speed; } if (c.speed < 0.5) { c.dir = (c.dir === 1 ? -1 : 1); c.ox = c.oz = 0; } } }
      // t945u: a car stops when you walk up to it (so you can get in)
      if (pl?.foot && Math.hypot(pl.x - c.x, pl.z - c.z) < L / 2 + 6) { gap = 0.1; dvl = c.speed; }
      if (pl) { const rx = pl.x - c.x, rz = pl.z - c.z; const vx = -Math.sin(c.heading), vz = -Math.cos(c.heading); const ahead = rx * vx + rz * vz, lat = Math.abs(rx * vz - rz * vx); if (ahead > 0 && ahead < 30 && lat < 2.8) { const g = ahead - L / 2 - 2.4; if (g < gap) { gap = Math.max(0.1, g); dvl = c.speed - pl.speed * 0.2; } } }
      const v0 = c.v0 * (districtAt(c.z, c.x) === 'downtown' ? 0.8 : 1); const T = 1.2, s0 = 2.0, A = 2.6, B = 3.4;
      const sStar = s0 + Math.max(0, c.speed * T + (c.speed * dvl) / (2 * Math.sqrt(A * B)));
      const acc = A * (1 - Math.pow(c.speed / v0, 4) - (gap < 1e8 ? Math.pow(sStar / Math.max(gap, 0.3), 2) : 0));
      c.speed = Math.max(0, c.speed + Math.max(-9, acc) * dt); if (c.speed < 0.3) { nStopped++; c.wait += dt; if (c.wait > 25 && gap < 1e8) { c.wait = 0; c.dir = (c.dir === 1 ? -1 : 1); } } else c.wait = 0;
      const prevA = c.a; c.a += c.speed * dt * dv;
      // reach a junction centre: maybe turn onto another road there
      for (const q of cr) { if ((q.a - prevA) * (q.a - c.a) <= 0 && prevA !== c.a && Math.abs(q.a - c.a) < 3) { const atEnd = (c.dir > 0 && !s.loop && q.a > s.length - 12) || (c.dir < 0 && !s.loop && q.a < 12); if (atEnd || r() < 0.32) {
          const opts = q.c.roads.filter((e) => ROADS[e.road] && ROADS[e.road] !== s && ROADS[e.road].kind !== 'drive'); if (!opts.length) break; const e = opts[Math.floor(r() * opts.length)]; const other = ROADS[e.road];
          let od: 1 | -1 = r() < 0.5 ? 1 : -1; if (!other.loop) { if (e.s < 15) od = 1; else if (e.s > other.length - 15) od = -1; }
          const tgt = roadPoint(other, wrap(other, e.s + od * (other.w / 2 + 1))); if (lockedAt(tgt.x, tgt.z)) break;
          const ox0 = c.x, oz0 = c.z; c.s = other; c.dir = od; c.a = e.s + od * (other.w / 2 + 1); place(c); c.ox = ox0 - c.x; c.oz = oz0 - c.z; break; } } }
      // ends of a road (dead end / court): U-turn
      if (!c.s.loop && ((c.a < 3 && c.dir < 0) || (c.a > c.s.length - 3 && c.dir > 0))) { c.dir = (c.dir === 1 ? -1 : 1); c.speed *= 0.3; c.a = Math.min(Math.max(c.a, 3), c.s.length - 3); c.ox = c.oz = 0; }
      c.ox *= Math.exp(-dt * 2.2); c.oz *= Math.exp(-dt * 2.2); place(c);
      // t1203u: if this traffic car overlaps the player's vehicle, it backs off / steps aside instead of pinning the player
      if (pl && !pl.foot) {
        const dx = c.x - pl.x, dz = c.z - pl.z; const dist = Math.hypot(dx, dz);
        const need = L / 2 + 2.6;
        if (dist < need && dist > 1e-3) {
          const push = Math.min(need - dist, 6 * dt + 0.02);
          const fxh = -Math.sin(c.heading), fzh = -Math.cos(c.heading);
          const behind = (pl.x - c.x) * fxh + (pl.z - c.z) * fzh > 0; // player is ahead of me
          if (behind) { c.a -= c.dir * push; c.speed = 0; }
          else { c.ox += (dx / dist) * push; c.oz += (dz / dist) * push; c.speed *= 0.5; }
          place(c);
        }
      }
    }
    // pedestrians
    for (const p of peds) {
      if (!p.on) continue;
      if (pl && Math.hypot(p.x - px, p.z - pz) > 200) { p.on = false; continue; }
      const s = p.s;
      // step aside: the player coming near pushes the walker toward the building line and slows it
      let slow = 1; if (pl) { const dx = p.x - pl.x, dz = p.z - pl.z; const dd = Math.hypot(dx, dz); if (dd < 6 && Math.abs(pl.speed) > 1.5) { p.aside += (1.0 - p.aside) * Math.min(1, dt * 4); slow = 0.3; } else p.aside += (0 - p.aside) * Math.min(1, dt * 1.5); }
      p.a += p.speed * slow * dt * p.dir;
      const cr = crossByRoad.get(s)!; let blocked = false;
      for (const q of cr) { const da = (q.a - p.a) * p.dir; if (da > 0 && da < s.w / 2 + s.walk + 4.5) blocked = true; }
      if (!blocked) { const q = roadPoint(s, Math.max(0, Math.min(s.length, p.a + p.dir * 3))); if (q.deck === DECK_TUNNEL || lockedAt(q.x, q.z)) blocked = true; }
      if (blocked || p.a < 4 || p.a > s.length - 4) { p.dir = (p.dir === 1 ? -1 : 1); p.a += p.dir * 0.8; }
      pedPlace(p);
      p.phase += dt * (p.speed * slow / 1.0) * 0.9;
    }
    // write instances
    const cnt = new Int32Array(CAR_MODELS.length); let i0 = 0; void i0;
    for (const c of cars) { if (!c.on) continue; const b = carB[c.model]; const k = cnt[c.model]; if (k >= b.cap) continue; cnt[c.model]++;
      Q.setFromAxisAngle(AY, c.heading); QP.setFromAxisAngle(AX, c.pitch); Q.multiply(QP).multiply(QF); M.compose(P.set(c.x, c.y, c.z), Q, S1);
      for (const im of b.meshes) { M2.multiplyMatrices(M, im.userData.local as THREE.Matrix4); im.setMatrixAt(k, M2); } }
    for (let m = 0; m < CAR_MODELS.length; m++) for (const im of carB[m].meshes) { im.count = cnt[m]; im.instanceMatrix.needsUpdate = true; }
    let ncs = 0;
    for (const c of cars) { if (!c.on || ncs >= CAP_CARS) continue; const slug = CAR_MODELS[c.model]; const cw = (CAR_W[slug] ?? 1.9) * 1.38, cl = (CAR_LEN[slug] ?? 4.6) * 1.18; Q.setFromAxisAngle(AY, c.heading); M.compose(P.set(c.x, c.y + 0.05, c.z), Q, BS.set(cw, 1, cl)); carShadows.setMatrixAt(ncs++, M); }
    carShadows.count = ncs; carShadows.visible = ncs > 0; carShadows.instanceMatrix.needsUpdate = true;
    let nl = 0, nb = 0; lights.visible = true;
    for (const c of cars) { if (!c.on) continue; const dv = (c.lastV ?? c.speed) - c.speed; c.lastV = c.speed; c.brk = Math.max(0, (c.brk ?? 0) * Math.exp(-dt * 3) + (dv > dt * 1.2 ? 1 : 0)); const brake = Math.min(1, c.brk ?? 0) > 0.3 && c.speed > 0.3; // t954u: only while actually slowing (not idling at a stop)
      if (nightK < 0.02 && !brake) continue; const L = CAR_LEN[CAR_MODELS[c.model]] ?? 4.4; const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading), rx = Math.cos(c.heading), rz = -Math.sin(c.heading);
      Q.setFromAxisAngle(AY, c.heading);
      for (const side of [-1, 1]) {
        if (nightK > 0.02 && nl < lights.instanceMatrix.count) { M.compose(P.set(c.x + fx * (L / 2 + 0.05) + rx * side * 0.62, c.y + 0.72, c.z + fz * (L / 2 + 0.05) + rz * side * 0.62), Q, S1); lights.setMatrixAt(nl, M); lights.setColorAt(nl, HEAD.setRGB(1.5, 1.4, 1.15).multiplyScalar(nightK)); nl++; }
        if (nl < lights.instanceMatrix.count) { const tk = Math.max(nightK * 0.4, 0) + (brake ? 1.05 : 0); const bs = brake ? 1.0 : 0.7; /* t961u: brake lamps without the glow balloon */ S2.set(bs, bs, bs); const sp = tailSpots[c.model]?.[side < 0 ? 0 : 1];
          if (sp) { QT.setFromAxisAngle(AY, c.heading).multiply(QF); PT.copy(sp).applyQuaternion(QT); P.set(c.x + PT.x, c.y + PT.y, c.z + PT.z); } else P.set(c.x - fx * (L / 2 + 0.05) + rx * side * 0.62, c.y + 0.82, c.z - fz * (L / 2 + 0.05) + rz * side * 0.62);
          lights.setMatrixAt(nl, M.compose(P, Q, S2)); lights.setColorAt(nl, TAIL.setRGB(2.4, 0.08, 0.05).multiplyScalar(Math.min(2.4, tk))); nl++; }
      }
      if (nightK > 0.02 && nb < CAP_CARS) { BQ.setFromAxisAngle(AY, c.heading); BP.set(c.x + fx * (L / 2 + 6.5), c.y + 0.05, c.z + fz * (L / 2 + 6.5)); BM.compose(BP, BQ, BS.set(5.2, 1, 12)); beams.setMatrixAt(nb, BM); beams.setColorAt(nb, BC.setRGB(1, 0.92, 0.78).multiplyScalar(0.3 * nightK)); nb++; } }
    beams.count = nb; beams.visible = nb > 0; beams.instanceMatrix.needsUpdate = true; if (beams.instanceColor) beams.instanceColor.needsUpdate = true;
    // t955u: drivers (one instanced mesh per baked part per outfit; hidden past the LOD radius and in empty taken cars)
    if (drv.length) { const n = new Int32Array(drv.length); const lod2 = drvLod * drvLod; let ci = -1;
      for (const c of cars) { ci++; if (!c.on || !pl) continue; const dx = c.x - px, dz = c.z - pz; if (dx * dx + dz * dz > lod2) continue; const vi = ci % drv.length; const k = n[vi]; if (k >= drvCap) continue; n[vi]++;
        const sp = seats[c.model]; const pv = drvPelvis[vi]; Q.setFromAxisAngle(AY, c.heading); QP.setFromAxisAngle(AX, c.pitch); Q.multiply(QP);
        PT.set(sp.x - pv.x, sp.y - pv.y, sp.z - pv.z).applyQuaternion(Q); M.compose(P.set(c.x + PT.x, c.y + PT.y, c.z + PT.z), Q, S1); for (const im of drv[vi]) im.setMatrixAt(k, M); }
      drvShown = 0; for (let vi = 0; vi < drv.length; vi++) { drvShown += n[vi]; for (const im of drv[vi]) { im.count = n[vi]; im.visible = drvOn && n[vi] > 0; im.instanceMatrix.needsUpdate = true; } } }
    lights.count = nl; lights.instanceMatrix.needsUpdate = true; if (lights.instanceColor) lights.instanceColor.needsUpdate = true; void LC;
    const pc = new Int32Array(pedB.length);
    for (const p of peds) { if (!p.on) continue; const f = Math.floor((p.phase % 1) * PED_FRAMES) % PED_FRAMES; const idx = p.kind * PED_FRAMES + f; const k = pc[idx]; if (k >= pedB[idx][0].instanceMatrix.count) continue; pc[idx]++;
      Q.setFromAxisAngle(AY, p.heading); M.compose(P.set(p.x, p.y, p.z), Q, S1); for (const im of pedB[idx]) im.setMatrixAt(k, M); }
    for (let k = 0; k < pedB.length; k++) for (const im of pedB[k]) { im.count = pc[k]; im.instanceMatrix.needsUpdate = true; }
    let nps = 0;
    for (const p of peds) { if (!p.on || nps >= CAP_PEDS) continue; Q.setFromAxisAngle(AY, p.heading); M.compose(P.set(p.x, p.y + 0.04, p.z), Q, BS.set(0.95, 1, 0.95)); pedShadows.setMatrixAt(nps++, M); }
    pedShadows.count = nps; pedShadows.visible = nps > 0; pedShadows.instanceMatrix.needsUpdate = true;
    // Tick ambient Blender sky traffic (hidden on ultra-low traffic budget)
    const showSky = maxCars >= 10;
    for (const sc of skyCraft) {
      sc.obj.visible = showSky;
      if (!showSky) continue;
      const a = t * sc.speed + sc.phase;
      const nx = sc.cx + Math.cos(a) * sc.rx;
      const nz = sc.cz + Math.sin(a) * sc.rz;
      const tx = -Math.sin(a) * sc.rx;
      const tz = Math.cos(a) * sc.rz;
      sc.obj.position.set(nx, sc.alt + Math.sin(t * 1.6 + sc.phase) * 1.1, nz);
      sc.obj.rotation.set(0, Math.atan2(tx, tz), -0.08);
    }
  }
  return {
    update,
    setNight(k) { nightK = k; },
    stats() { let c = 0, p = 0; for (const x of cars) if (x.on) c++; for (const x of peds) if (x.on) p++; return { cars: c, peds: p, stopped: nStopped, maxCars, maxPeds }; },
    setLevel(c, p) { maxCars = Math.min(CAP_CARS, c); maxPeds = Math.min(CAP_PEDS, p); let n = 0; for (const x of cars) if (x.on && ++n > maxCars) x.on = false; n = 0; for (const x of peds) if (x.on && ++n > maxPeds) x.on = false; },
    colliders(x, z, rad) { ccount.n = 0; for (const c of cars) { if (!c.on || ccount.n >= colPool.length) continue; const m = CAR_MODELS[c.model]; const hl = (CAR_LEN[m] ?? 4.5) / 2; if (Math.abs(c.x - x) < rad + hl + 1 && Math.abs(c.z - z) < rad + hl + 1) { const q = colPool[ccount.n++] as any; q.x = c.x; q.z = c.z; q.hx = (CAR_W[m] ?? 1.9) / 2 + 0.05; q.hz = hl + 0.05; q.h = c.heading; q.minY = undefined; q.maxY = c.y + 2.6; } } colOut.length = 0; for (let i = 0; i < ccount.n; i++) colOut.push(colPool[i]); return colOut; /* reused scratch, no per-step allocation */ },
    nearStopped(x, z, r) { let best = -1, bd = r; for (let i = 0; i < cars.length; i++) { const c = cars[i]; if (!c.on) continue; /* t1161u: allow entering ANY moving or stopped traffic vehicle GTA-style */ const m = CAR_MODELS[c.model]; const L = (CAR_LEN[m] ?? 4.4) / 2, W = 1.0; const dx = x - c.x, dz = z - c.z; const fx = -Math.sin(c.heading), fz = -Math.cos(c.heading); const lf = dx * fx + dz * fz, ls = dx * -fz + dz * fx; const ex = Math.max(0, Math.abs(lf) - L), ey = Math.max(0, Math.abs(ls) - W); const d = Math.hypot(ex, ey); if (d < bd) { bd = d; best = i; } }
      if (best < 0) return null; const c = cars[best]; return { i: best, x: c.x, z: c.z, y: c.y, heading: c.heading, model: CAR_MODELS[c.model] }; },
    take(i) { const c = cars[i]; if (!c || !c.on) return null; c.on = false; const m = CAR_MODELS[c.model];
      return { i, variant: drv.length ? i % drv.length : -1, s: c.s, a: c.a, dir: c.dir, side: (c.dir > 0 ? -1 : 1) as 1 | -1, x: c.x, z: c.z, y: c.y, heading: c.heading, model: m, len: CAR_LEN[m] ?? 4.5, w: CAR_W[m] ?? 1.9 }; },
    spawnExPed(t, variant, back) {
      let p = peds.find((q) => !q.on); if (!p) { let far = -1; for (const q of peds) { const dd = Math.hypot(q.x - t.x, q.z - t.z); if (dd > far) { far = dd; p = q; } } } if (!p) return;
      const kind = variant >= 0 && exKind0 >= 0 && variant < exKinds ? exKind0 + variant : t.i % PED_MODELS.length;
      p.on = true; p.s = t.s; p.side = t.side; p.a = Math.max(4, Math.min(t.s.length - 4, t.a - t.dir * back)); p.dir = (t.dir === 1 ? -1 : 1); p.speed = 1.25; p.kind = kind; p.phase = 0; p.aside = 0; p.lat = t.side * (t.s.w / 2 + Math.max(t.s.walk, 1.2) * 0.45);
      // t963: place at once (the 200 m cull ran on the stale pooled x/z before the first step and killed the walker)
      pedPlace(p); },
    setDriverWalkers(variants) { if (exKind0 >= 0) return; exKind0 = pedB.length / PED_FRAMES; exKinds = variants.length;
      for (const frames of variants) for (const parts of frames) pedB.push(parts.map((pp) => { const im = new THREE.InstancedMesh(pp.geo, pp.mat, 6); im.frustumCulled = false; im.count = 0; group.add(im); return im; })); },
    seatOf(model) { const k = CAR_MODELS.indexOf(model); return k >= 0 ? seats[k] : null; },
    setDrivers(variants, lod) { for (const ims of drv) for (const im of ims) { group.remove(im); im.dispose(); } drvLod = lod; drvPelvis = variants.map((v) => v.pelvis);
      drv = variants.map((v) => v.parts.map((p) => { const im = new THREE.InstancedMesh(p.geo, p.mat, drvCap); im.frustumCulled = false; im.count = 0; im.visible = false; im.castShadow = false; group.add(im); return im; })); },
    listPeds() { return peds.filter((q) => q.on).map((q) => ({ x: q.x, z: q.z, kind: q.kind, ex: exKind0 >= 0 && q.kind >= exKind0 })); },
    list() { const o: { i: number; x: number; z: number; y: number; heading: number; speed: number; model: string }[] = []; cars.forEach((c, i) => { if (c.on) o.push({ i, x: c.x, z: c.z, y: c.y, heading: c.heading, speed: c.speed, model: CAR_MODELS[c.model] }); }); return o; },
    showDrivers(on) { drvOn = on; for (const ims of drv) for (const im of ims) im.visible = on && im.count > 0; },
    driverStats() { return { shown: drvShown, meshes: drv.reduce((a, b) => a + b.length, 0) }; },
    dispose() { lGeo.dispose(); lMat.dispose(); lTex.dispose(); csGeo.dispose(); csCarMat.dispose(); csPedMat.dispose(); d.parent.remove(group); group.traverse((o: any) => { if (o.isInstancedMesh) o.dispose(); if (o.geometry && PED_MODELS.length) { /* baked ped geometry is ours; car geometry belongs to the model cache */ } }); },
  };
}
