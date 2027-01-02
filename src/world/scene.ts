/**
 * PRICELIFE WORLD 3D scene: ONE continuous connected city (see layout.ts / cityScene.ts) with terrain hills, bridge, tunnel,
 * elevated freeway, six wealth districts behind three gate lines, traffic + pedestrians (traffic.ts), dealerships, a
 * day / sunset / night cycle, ambient sound. One renderer, ONE requestAnimationFrame loop, fixed 120 Hz physics with
 * interpolated drawing, chunked + instanced CC0 glTF props with distance culling, PBR (ACES, sRGB, HDRI IBL), bloom (Medium+),
 * shadow (High+). Low / Medium / High / Ultra quality tiers.
 */
import * as THREE from 'three';
import { chaseCameraOffsets, chaseBaseFov } from '../gfx/chaseCamera';
import { trackPad } from './track';
import { applyDetail, createDustPool } from '../gfx/procSurface';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createFetcher, detectProfile, assetUrl, type Fetcher, type NetProfile, type NetStats, PROFILES } from './netProfile';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { createConfiguredLoaders } from '../gfx/assetLoaders';
import { createWorldPost } from './post';
import { buildStaticContactShadows, createContactShadowMat, createHdriSkyDome, createPlanarWaterMirror } from './realism';
import { buildChinook } from '../road/chinook';
import { STEP, newCar, copyCar, stepCar, stepFoot, collide, collideAir, holdAirSlide, AIR_PROP_CLEAR, indexColliders, newInput, flies, setGround, tickWorldBoost, ENTER_R, type CarState, type DriveInput, type Collider } from './physics';
import { startExit, type ExitActor } from './npcExit';
import { brakeStep, newBrakeState } from './brakeLogic';
import { stepFlight } from './flight';
import { loadRig, createCharacter, bakeSeated, bakeWalk, createAnimatedNpc, PEDESTRIAN_OUTFITS, NPC_ROLE_OUTFITS, type NpcRole, type AnimatedNpc, type RigAssets, type Outfit, type WorldCharacter, type CharState } from './character';
import { WORLD_VEHICLE_BY_ID, DEFAULT_WORLD_VEHICLE, type WorldVehicle } from './vehicles';
import { inAirport, inMilitaryBase, AIRPORT_GATE_ON, MILITARY_GATE, MILITARY_CARD_SPOT, landmarkPieces, ROADS, JUNCTIONS, DECK_NONE, roadPoint, WALK, CURB, SPAWN, GARAGE_APRON, buildLots, staticColliders, LANDMARKS, rng, onRoad, surfaceY, sidewalkLift, terrainY, districtAt, nearestGate, DEALERS, PARK, MARINA, MARINA_SLIPS, SUMMIT, WATER_Y, isWater, GATE_PANEL_R, inTunnel, onDeck, AREAS, areaAt, GEO_VERSION, WORLD_EXTENT, type Place } from './layout';
import { obbContains } from './geo/math';
import { JGEO, inJunctionFan } from './geo/junctionGeo';
import { createCockpitRig } from './cockpit';
import { buildNeonCity } from './neonCity';
import { createWeatherSystem, type WeatherId } from './weather';
import { buildStreetDetail } from './streetDetail';
import { validateSceneLights, attachVehicleLightRig, type VehicleLightRig } from './lightValidation';
import { loadVehicleCustom, applyVehicleCustomization, type VehicleCustom } from './customization';
import { clearWaterPools, registerLotPools, getWaterPools, getMarinaDocks, dockDeckAt, sampleWaterAt, waveHeightAt, getBeachAccessPoint, type BoatTypeId, type DockSlipBoat } from './waterSystem';
import { createWaterFx, buildMarinaMeshes, buildTreasureMeshes, buildPoolWaterMeshes } from './waterFx';
import { createBoatWakeSystem, createAiBoatFleet } from './boatWake';
import type { WaterBoatContact, WaterController } from './waterShader';
import { BOAT_SPECS, BOAT_IDS, isBoatId, stepBoat, createBoatMesh, type BoatVisualRig } from './boats';
import { createSwimState, stepSwim, wadingSpeedMul, triggerClimbOut, type WaterPosture } from './swimPhysics';
import { resolveSeatConfig } from './seatConfig';
import { buildCity } from './cityScene';
import { buildMountainScene } from './mountainScene';
import { surfaceTypeAt, type SurfaceType } from './mountainData';
import { onGroundRoad } from './geo/world';
import { setSurfaceAt } from './physics';
import { buildStations } from './stations';
import { buildMechanicShop } from './mechanicShop';
import { createPolicePursuitController, type PoliceMission, type PolicePursuitHud } from './policeSystem';
import { buildExoticDealership, type ShowroomCar } from './exoticDealership';
import { loadGraphicsSettings, saveGraphicsSettings, presetToWorldQuality, GFX_PROFILE_SPECS, probeGpuTier, resolveGfxTier, type GraphicsSettings, type GfxProfileSpec, type ResolvedGfxTier, type GpuProbeResult } from './graphicsSettings';
import { createTraffic, signalAt, CAR_LEN, CAR_W, type Traffic } from './traffic';
import { createWorldAudio } from './audio';
import { DISTRICTS, type DistrictId } from './districts';
import { NEW_VEHICLES } from './vehicles';
import { lightingAt, advanceHour, readClock, saveClock, clockLabel, phaseOf, TOD_HOUR, DAY_MINUTES_DEFAULT, type Phase } from './sky';
import { PROC } from './archSpec';
import type { Deck } from './layout';
import { createProcLib } from './archGen';
import { buildFittedWindows, fitWindows, buildSkyNight, buildLightPools, CULL_U, distCull, setCullMul, type WindowTpl } from './nightLights';
import { classify, register as regHit, zoneOf, applyImpact, equivalentSpeed, effects as dmgEffects, fresh as freshDamage, loadDamage, saveDamage, repairKinds, SEV_ORDER, type DamageState, type Severity, type Tracker, type RepairKind, type Effects } from './damage';
import { createDamageVisual, type DamageVisual } from './deform';
import { createCrashFx } from './fx';
import { buildAirport, type ProcVehicleSpawn } from './airport';
import { buildMilitaryBase } from './militaryBase';
import { createProcFleetMesh, loadProcFleetMesh, isProcFleetId, groundLocal, type FleetGlbLoader } from './militaryVehicles';
import { loadMilitaryCard, saveMilitaryCard, checkMilitaryAirspace, isInsideMilitaryGround, MILITARY_COMMAND_SPOT, MILITARY_EJECT_SPOT, type AirspaceZone } from './militaryAccess';
import { buildFountain } from './fountain';
import { fountainColliders, fountainDecks } from './fountainSpec';
import { contact, groundAt, setSoftContacts } from './physics';
import { IS_PREVIEW, UNLOCK_ALL } from '../config/preview';
import { canvasDpr, isMobileGpu, MOBILE_DPR_CAP } from '../ui/iosWeb';
import { isLamborfeetiesFpv, applyFeetFpvLookDrag, dampFeetFpvLook, filterFeetFpvStick, FPV_FEET_TURN_MUL, FPV_FEET_CAM_SMOOTH } from './fpvFeet';

export type WorldQuality = 'optimized-high' | 'high' | 'ultra';
export function normalizeWorldQuality(raw?: string | null): WorldQuality {
  if (raw === 'ultra' || raw === 'high' || raw === 'optimized-high') return raw;
  return 'optimized-high';
}
const fountainQ = (q: WorldQuality): 'high' | 'ultra' => (q === 'ultra' ? 'ultra' : 'high');
export type TimeOfDay = 'day' | 'sunset' | 'night';
export type CamMode = 'regular' | 'far' | 'first';
export const CAM_ORDER: CamMode[] = ['regular', 'far', 'first'];
/** WORLD REBUILD: mergeGeometries that never refuses: mixed indexed / non-indexed inputs are de-indexed, missing attributes are
 *  zero-filled (same itemSize), attributes are float32 + non-normalised, groups are dropped (callers merge per material). */
export function mergeSafe(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!geos.length) return null; if (geos.length === 1) return geos[0];
  const mixed = geos.some((g) => g.index) && geos.some((g) => !g.index);
  const ready = geos.map((g) => (mixed && g.index ? g.toNonIndexed() : g));
  const size = new Map<string, number>(); for (const g of ready) for (const k of Object.keys(g.attributes)) if (!size.has(k)) size.set(k, (g.attributes[k] as THREE.BufferAttribute).itemSize);
  for (const k of [...size.keys()]) if (ready.some((g) => g.attributes[k] && (g.attributes[k] as THREE.BufferAttribute).itemSize !== size.get(k))) size.delete(k);
  for (const k of [...size.keys()]) if (k !== 'uv' && k !== 'color' && ready.some((g) => !g.attributes[k])) size.delete(k); // tangents / normals are never invented
  if (!size.has('position')) return null;
  const norm = ready.map((g) => { const o = new THREE.BufferGeometry(); const n = (g.attributes.position as THREE.BufferAttribute).count;
    for (const [k, is] of size) { const a = g.attributes[k] as THREE.BufferAttribute | undefined; const f = new Float32Array(n * is); if (a) for (let i = 0; i < n; i++) for (let c = 0; c < is; c++) f[i * is + c] = a.getComponent(i, c); else if (k === 'color') f.fill(1); o.setAttribute(k, new THREE.BufferAttribute(f, is)); }
    if (g.index) o.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.index.array as ArrayLike<number>), 1)); return o; });
  let m: THREE.BufferGeometry | null = null; try { m = mergeGeometries(norm, false); } catch { m = null; }
  norm.forEach((g) => g.dispose()); ready.forEach((g, i) => { if (g !== geos[i]) g.dispose(); }); if (m && !m.attributes.normal) m.computeVertexNormals(); return m;
}
const QUAL: Record<WorldQuality, { dpr: number; shadow: number; shadowExtent: number; shadowSkip: number; post: boolean; fps: number; far: number; cull: number; cars: number; peds: number }> = {
  // Adaptive HD profiles: EVERY tier preserves full PBR, textures, reflections, lighting, shadows & visual identity.
  'optimized-high': { dpr: 1.5, shadow: 1024, shadowExtent: 48, shadowSkip: 2, post: true, fps: 30, far: 2600, cull: 580, cars: 16, peds: 24 },
  high:             { dpr: 2.0, shadow: 2048, shadowExtent: 68, shadowSkip: 1, post: true, fps: 60, far: 3100, cull: 820, cars: 24, peds: 38 },
  ultra:            { dpr: 2.5, shadow: 4096, shadowExtent: 85, shadowSkip: 1, post: true, fps: 60, far: 3800, cull: 1400, cars: 38, peds: 60 },
};
const TOD: Record<TimeOfDay, { elev: number; az: number; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; fog: string; env: number; exp: number; turb: number; ray: number; glow: number }> = {
  day: { elev: 46, az: -115, sun: '#fff1d6', sunI: 3.4, hemiSky: '#bcd4ff', hemiGround: '#6b5a3c', hemiI: 0.8, fog: '#cfe0ee', env: 0.85, exp: 0.9, turb: 3, ray: 1.2, glow: 0 },
  sunset: { elev: 9, az: -115, sun: '#ffc38a', sunI: 2.6, hemiSky: '#9fb4ff', hemiGround: '#5a4630', hemiI: 0.55, fog: '#d9b7b8', env: 0.55, exp: 0.95, turb: 6, ray: 2.2, glow: 0.35 },
  night: { elev: -6, az: -115, sun: '#6f8fe8', sunI: 0.45, hemiSky: '#2a3c78', hemiGround: '#0e0e1c', hemiI: 0.55, fog: '#0c1330', env: 0.14, exp: 1.15, turb: 2, ray: 0.3, glow: 1 },
};
export interface WorldHud {
  /** t945u: driving a police car → show LIGHTS / SIREN; siren 0 off, 1 lights + siren, 2 lights only (muted) */
  police?: boolean; siren?: number; emergency?: 'police' | 'fire' | 'ambulance';
  /** Mount Price Ridge elevation (m) and driving surface */ elevM?: number; surface?: SurfaceType;
  speedKmh: number; x: number; z: number; heading: number; mode: 'drive' | 'foot'; nearCar: boolean; flying: boolean; alt: number; boostLeft: number; coolLeft: number;
  /** locked district whose gate is within reach (panel), or null */
  gate: { district: DistrictId; dist: number } | null;
  district: DistrictId;
  dealer: { id: string; name: string; district: DistrictId; tiers: number[] } | null;
  /** parked vehicle position (when on foot) */
  car: { x: number; z: number; heading: number } | null;
  tod: TimeOfDay;
  /** world clock */
  clock: string; hour: number; phase: Phase; weather: WeatherId;
  /** nearest interactable (ENTER car, garage, dealership, repair) */
  interact: { kind: InteractKind; label: string; id?: string } | null;
  charState: CharState; msg: string | null;
  /** current vehicle id + its condition 0..100 (t918u #5) */
  vehicle: string; condition: number;
  /** t947u: engine wrecked (car will not drive: tow) */
  dead?: boolean;
  /** driving (or last in) a borrowed street car: not yours, never counted */
  borrowed?: boolean;
  /** Phase B universal water / swimming / boat HUD state */
  waterPosture?: WaterPosture;
  swimming?: boolean;
  underwater?: boolean;
  canDive?: boolean;
  canClimbOut?: boolean;
  oxygen?: number;
  waterDepth?: number;
  inBoat?: boolean;
  /** t1180u: Fort Price Military Access Card & all-altitude 3D restricted airspace HUD */
  hasMilitaryCard?: boolean;
  airspace?: { zone: AirspaceZone; stage: 0 | 1 | 2 | 3; countdown: number; title: string; detail: string } | null;
  nearMilitaryCommand?: boolean;
  nearC130Ramp?: boolean;
  c130RampOpen?: boolean;
  nearC130Cockpit?: boolean;
  nearPoliceBoard?: boolean;
  policePursuit?: PolicePursuitHud | null;
  nearShowroomCar?: ShowroomCar | null;
  airborne?: boolean;
}
export interface Racer { group: THREE.Group; hw: number; hl: number; setPose(x: number, y: number, z: number, heading: number, steer: number, speed: number, pitch?: number, roll?: number): void; dispose(): void }
export type InteractKind = 'car' | 'garage' | 'dealer' | 'repair' | 'hunt' | 'board' | 'pickup' | 'drop' | 'race' | 'kiosk';
/** a World activity point (Price Hunt, job board, cargo pickup / drop-off): a light beam in the city + an interaction */
export interface WorldPoi { id: string; kind: 'hunt' | 'board' | 'pickup' | 'drop' | 'race' | 'kiosk'; x: number; z: number; y?: number; color: string; label: string; r?: number; beam?: number }
export interface WorldStats { build?: Record<string, number>; terrain?: { chunks: number; lod: [number, number, number]; built: number; ms: number }; drivers?: { shown: number; meshes: number }; fps: number; frameMsAvg: number; p95: number; calls: number; tris: number; loadMs: number | null; firstFrameMs: number | null; playableMs: number | null; nearMs: number | null; net: NetStats; failedAssets: string[]; geometries: number; textures: number; heapMB: number | null; dpr: number; quality: WorldQuality; resolvedTier: ResolvedGfxTier; preset: GraphicsSettings['preset']; gpuProbe?: GpuProbeResult; cars: number; peds: number; stopped: number }
export interface WorldSceneOpts {
  canvas: HTMLCanvasElement; base?: string; roadBase?: string; quality: WorldQuality; vehicle: string; unlocked: ReadonlySet<string>;
  onHud?: (h: WorldHud) => void; onLoad?: (p: number, label: string, stage?: 'boot' | 'playable' | 'ready') => void; /** unrecoverable (context lost, blank output): the screen shows an explanation + Retry */ onFatal?: (reason: string) => void; net?: NetProfile; onBump?: () => void;
  onPoliceComplete?: (m: PoliceMission) => void; soundOn?: () => boolean;
  camera?: CamMode; onCamera?: (m: CamMode) => void;
  /** real minutes per in-game day (default 30) */
  dayMinutes?: number;
  onInteract?: (kind: string, id?: string) => void;
  /** a damaging knock (1 minor .. 4 severe), for fragile cargo */
  onImpact?: (level: number) => void;
  /** called every 3rd rendered frame from the scene's own loop (HUD minimap: no second loop) */
  onFrame?: () => void;
  /** Phase B: awarded when player collects a sunken underwater treasure chest */
  onTreasure?: (reward: number, name: string) => void;
}
export interface WorldScene {
  input: DriveInput;
  setVehicle(id: string): Promise<void>;
  /** police car: cycle OFF → LIGHTS + SIREN → LIGHTS only → OFF; returns the new state */
  toggleSiren(): number;
  toggleC130Ramp(): boolean;
  flyC130(): Promise<boolean>;
  setQuality(q: WorldQuality): void;
  setGraphics(cfg: GraphicsSettings): void;
  getGraphics(): GraphicsSettings;
  getResolvedTier(): ResolvedGfxTier;
  getGpuProbe(): GpuProbeResult;
  /** opens (animated) or shuts a district's gates */
  setDistrictOpen(id: DistrictId, open: boolean, animate: boolean): void;
  setMountainCheckpoint?(cp: { x: number; z: number; r: number; color: string } | null): void;
  setMountainCollected?(ids: ReadonlySet<string>): void;
  celebrate(id: DistrictId): void;
  setTimeOfDay(t: TimeOfDay): void;
  /** jump the world clock (0..24) */
  setHour(h: number): void;
  setTimeScale(k: number): void;
  setCamera(m: CamMode): void;
  cycleCamera(): CamMode;
  setWeather(id: WeatherId, instant?: boolean): void;
  cycleWeather(): WeatherId;
  applyCustom(c: VehicleCustom): void;
  qaCustom?(): { id: string; paintedCount: number; sampleHex: string | null } | null;
  stats(): WorldStats;
  pose(): { x: number; z: number; y: number; heading: number; speed: number; mode: 'drive' | 'foot' };
  advance(sec: number): void;
  teleport(x: number, z: number, heading: number): void;
  exitVehicle(): boolean;
  enterVehicle(): boolean;
  /** the contextual INTERACT action (E / big button) */
  interact(): void;
  /** Phase B: climb out of a pool or onto a marina dock ladder */
  climbOut(): boolean;
  /** Phase B QA helper: inspect water, pools, marinas, boats, and swim state */
  qaWater?(): unknown;
  setPois(p: WorldPoi[]): void;
  /** t1024u Street Race: more city points drawn / interactable alongside the activity ones (set separately, so neither list overwrites the other) */
  setExtraPois(p: WorldPoi[]): void;
  /** t1024u: run `fn(dt)` once per rendered frame before the physics step (paused = not called); returns the remover */
  addTicker(fn: (dt: number) => void): () => void;
  /** t1024u: a group in the world for extra 3D (race rings, the speedway) */
  overlay: THREE.Group;
  /** t1025u speedway: static colliders (barriers, buildings) added / removed at run time; returns the remover */
  addStaticColliders(cols: Collider[]): () => void;
  /** t1025u: colliders of moving things (race cars) for the driver's physics: called with the driver's position each physics step */
  setDynamicColliders(fn: ((x: number, z: number) => Collider[] | null) | null): void;
  /** t1076u RR runner: on = street traffic does not shove the runner (traffic is a runner obstacle instead); crouch 0..1 = slide pose */
  setRunner(on: boolean, crouch?: number): void;
  /** t1076u RR runner: borrow a vehicle for a runner leg (never owned, never saved to the garage): the runner hops straight in where it stands; air = start airborne */
  runnerBoard(id: string, o?: { air?: boolean }): Promise<boolean>;
  /** t1076u RR runner: leave the borrowed ride (lands on the surface below) and restore the player's own vehicle and where it was parked */
  runnerUnboard(): Promise<void>;
  /** t1076u RR runner power-ups: grip (>1 = Grip: more lateral grip, no drift) and stab (0..1 = Stabilizer: damps roll / side slip in the air) */
  runnerAssist(o: { grip?: number; stab?: number }): void;
  /** static colliders near a point (the race AI uses the same walls as the player) */
  collidersNear(x: number, z: number, r: number): readonly Collider[];
  /** the driver's vehicle footprint (half width, half length) and the active WorldVehicle */
  dims(): { hw: number; hl: number; vehicle: WorldVehicle };
  /** a drivable vehicle MODEL for a race opponent (same model, scale, wheels as the player's): the caller moves it with setPose */
  createRacer(vehicleId: string): Promise<Racer>;
  setCargo(on: boolean): void;
  vehicleId(): string;
  damage(): DamageState;
  /** repair some components (or everything) back to factory */
  repair(kinds?: RepairKind[]): void;
  /** t1026u: while a Speedway race is on (sign-up through results), collisions do not change vehicle damage or condition */
  setRaceSafe(on: boolean): void;
  /** t947u: tow the current car to your garage (wrecked engine) */
  tow(): void;
  /** QA: simulate one impact from a direction in the car frame (r right, f forward), at an equivalent speed */
  qaImpact(r: number, f: number, vEq: number): unknown;
  qaDamage(): unknown;
  setDamageMode(m: 'cosmetic' | 'performance'): void;
  /** t946u: open / close the private airport's security gate */
  setAirportOpen(open: boolean, animate: boolean): void;
  hasMilitaryCard(): boolean;
  setMilitaryCard(owned: boolean): void;
  collectMilitaryCard(): void;
  startPoliceMission(m: PoliceMission): void;
  stopPoliceMission(): void;
  driveOutShowroom(vehicleId: string): void;
  /** preview QA only */
  qaDraw(): Record<string, number | string>;
  qaCamera?(): Record<string, any> | null;
  /** QA: what the screen centre ray hits (name chain, material, instanced slug) */
  qaPick(nx?: number, ny?: number): unknown;
  /** QA: rasterise the drawn road / pavement tops around every junction and report stacked slabs, road-on-pavement overlaps and narrow gaps */
  qaSurface(at?: { x: number; z: number }): unknown;
  qaRoadTris(): Record<string, number>;
  qaNight(o?: { dy?: number; k?: number; pl?: number; depth?: boolean }): unknown;
  /** QA: show / hide the Meridian Fountain (undefined = leave) and return its cost stats */
  qaFountain(visible?: boolean): unknown;
  qaNet(p: 'fast' | 'moderate' | 'slow' | 'unstable'): void;
  qaSpeed(v: number): void;
  qaTeleport(x: number, z: number, heading?: number, y?: number): void;
  qaInteract(): WorldHud['interact'];
  /** preview QA: sit straight into your parked car */
  qaEnter(): boolean;
  qaParked(): { x: number; z: number; model: string }[];
  qaFreeze(on: boolean): void;
  qaDrivers(on: boolean): void;
  qaParkedSupercars?(): { x: number; z: number; y: number; model: string }[];
  qaSeatAudit?(): Record<string, any>;
  qaExit(): { phase: string; x: number; z: number; y: number } | null;
  qaPeds(): { x: number; z: number; kind: number; ex: boolean }[];
  qaTraffic(): { i: number; x: number; z: number; y: number; heading: number; speed: number; model: string }[];
  /** pause menu: freezes the sim + rendering and saves where your car is */
  setPaused(b: boolean): void;
  savePose(): void;
  qaState(): { tr: boolean; drivingOwn: boolean; ghosts: { id: string; own: boolean; x: number; z: number }[]; veh: string; mode: string };
  /** QA: character animation weights */
  charDebug(): Record<string, number | string> | null;
  /** QA: the camera hovers at a fixed pose (screenshots) or null to return to the chase camera */
  freeCam(pos: [number, number, number] | null, look?: [number, number, number]): void;
  dispose(): void;
}

const TMP_M = new THREE.Matrix4(), TMP_M2 = new THREE.Matrix4(), TMP_Q = new THREE.Quaternion(), TMP_S = new THREE.Vector3(), TMP_P = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const LIFT = 0.07; const WQ1 = new THREE.Quaternion(), WQ2 = new THREE.Quaternion();

export async function createWorldScene(o: WorldSceneOpts): Promise<WorldScene> {
  const base = o.base ?? '/world/', roadBase = o.roadBase ?? '/road/';
  const t0 = performance.now(); let loadMs: number | null = null, firstFrameMs: number | null = null, playableMs: number | null = null, nearMs: number | null = null;
  const fetcher: Fetcher = createFetcher(o.net ?? detectProfile()); const failedModels: string[] = []; let stage: 'boot' | 'playable' | 'ready' = 'boot'; let noPost = false;
  let gfx: GraphicsSettings = loadGraphicsSettings();
  const renderer = new THREE.WebGLRenderer({ canvas: o.canvas, antialias: true, powerPreference: 'high-performance', alpha: false });
  o.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!disposed) o.onFatal?.('The phone paused the 3D graphics (WebGL context lost, usually low memory).'); });
  let gpuProbe: GpuProbeResult = probeGpuTier(renderer);
  let resolvedTier: ResolvedGfxTier = resolveGfxTier(gfx.preset, gpuProbe.tier);
  let spec: GfxProfileSpec = GFX_PROFILE_SPECS[resolvedTier];
  let qName: WorldQuality = normalizeWorldQuality(presetToWorldQuality(gfx.preset, gpuProbe.tier)); let q = QUAL[qName];
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95; renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = spec.shadowMapSize > 0 && gfx.shadows; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // older phones: cap DPR on mobile GPUs unless the user explicitly picked Ultra
  const mobileGpu = isMobileGpu();
  const mobCap = (v: number) => (mobileGpu && resolvedTier !== 'ultra' ? Math.min(v, MOBILE_DPR_CAP) : v);
  const texCapFor = () => (gfx.textureQuality === 'low' ? 1.0 : gfx.textureQuality === 'medium' ? 1.45 : spec.dprCap);
  let dpr = mobCap(canvasDpr(Math.min(spec.dprCap, texCapFor()))); renderer.setPixelRatio(dpr);
  let dprCeil = dpr; // highest DPR this session may restore to (quality / graphics setting decides it)
  renderer.info.autoReset = false; let lastCalls = 0, lastTris = 0;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.15, Math.max(3600, spec.drawDistance * 2.2));
  scene.add(camera);
  const cockpit = createCockpitRig();
  camera.add(cockpit.group);
  const weather = createWeatherSystem(false);
  scene.add(weather.group);
  scene.fog = new THREE.Fog(new THREE.Color('#d9b7b8'), 160, Math.max(1800, spec.drawDistance * 1.45));

  // ---- progress (real: every awaited asset bumps it)
  let doneN = 0, totalN = 6; let label = 'Starting engines';
  const tick = (l?: string) => { doneN++; if (l) label = l; o.onLoad?.(stage === 'ready' ? 1 : Math.min(0.99, doneN / (nearReady ? totalN : goalN)), label, stage); }; let goalN = 46; // t983u: the loader's bar measures the spawn-area set it waits for

  // ---- sky + sun + hemisphere + IBL (time of day)
  const sky = new Sky(); sky.scale.setScalar(9000); sky.frustumCulled = false; scene.add(sky);
  const su = (sky.material as THREE.ShaderMaterial).uniforms; su.mieCoefficient.value = 0.0025; su.mieDirectionalG.value = 0.74;
  const sunDir = new THREE.Vector3();
  const hemi = new THREE.HemisphereLight(0x9fb4ff, 0x5a4630, 0.55); scene.add(hemi);
  // gfx upgrade: distant atmospheric mountain silhouettes ringing the horizon (two hazy ranges, tinted by the fog colour), one draw call
  const farRidge = (() => {
    const pos: number[] = [], at: number[] = [], idx: number[] = []; const N = 192;
    [[3500, 420, 0], [4300, 680, 1]].forEach(([R, H, L]) => {
      const b = pos.length / 3;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2; let h = 0;
        for (let o = 1; o <= 6; o++) h += Math.pow(Math.abs(Math.sin(a * (1.5 + o * 2.1 + L * 0.7) + o * 1.3 + L * 2.7)), 1.5) / o;
        h = H * (0.22 + 0.42 * h * (0.6 + 0.4 * Math.sin(a * 2.0 + L)));
        pos.push(Math.cos(a) * R, -80, Math.sin(a) * R, Math.cos(a) * R, h, Math.sin(a) * R); at.push(0, L, 1, L);
        if (i) { const v = b + (i - 1) * 2; idx.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(at, 2)); g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthWrite: false, fog: false,
      uniforms: { uFog: { value: new THREE.Color('#86a9cf') }, uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } },
      vertexShader: 'attribute vec2 aT; varying vec2 vT; varying vec3 vP; void main(){ vT = aT; vec3 p = position; p.xz += cameraPosition.xz; vP = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }',
      fragmentShader: 'uniform vec3 uFog; uniform float uNight; uniform vec3 uSunDir; varying vec2 vT; varying vec3 vP; void main(){ vec3 dir = normalize(vec3(vP.x - cameraPosition.x, 0.0, vP.z - cameraPosition.z)); float sunSide = max(0.0, dot(dir, normalize(vec3(uSunDir.x, 0.0, uSunDir.z))));' +
        ' vec3 base = mix(uFog * 0.62, uFog * 0.84, vT.y); base = mix(base, uFog * 0.35 + vec3(0.01, 0.015, 0.03), uNight * 0.8);' +
        ' base += vec3(1.0, 0.72, 0.45) * sunSide * 0.08 * (1.0 - uNight);' +
        ' float top = smoothstep(0.0, 0.25, vT.x); gl_FragColor = vec4(mix(uFog, base, 0.35 + 0.65 * top), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -2; mesh.name = 'far-ridges'; scene.add(mesh);
    return m;
  })();
  const sun = new THREE.DirectionalLight(0xffc38a, 2.6); scene.add(sun); scene.add(sun.target);
  let tod: TimeOfDay = 'day'; let glowK = 0; let nightK = 0; let hour = readClock(Date.now(), 10); let timeScale = 1; const dayMin = o.dayMinutes ?? DAY_MINUTES_DEFAULT;
  const moonCol = new THREE.Color('#8ea8e6');
  // SHUTO seamless gradient night/twilight sky dome — matches exact fog horizon color with zero black-to-blue seam
  const nightDomeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    transparent: true,
    uniforms: {
      uHorizon: { value: new THREE.Color('#0c1730') },
      uMid: { value: new THREE.Color('#07122b') },
      uZenith: { value: new THREE.Color('#020612') },
      uOpacity: { value: 0 },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 vDir;
      uniform vec3 uHorizon;
      uniform vec3 uMid;
      uniform vec3 uZenith;
      uniform float uOpacity;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      void main() {
        float h = clamp(vDir.y, 0.0, 1.0);
        vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
        col = mix(col, uZenith, smoothstep(0.18, 0.72, h));
        // Subtle Shuto urban cyan-violet horizon glow
        float cityGlow = pow(1.0 - smoothstep(0.0, 0.16, h), 2.2) * 0.22;
        col += vec3(0.10, 0.18, 0.34) * cityGlow;
        // Crisp stars in upper sky
        vec2 suv = floor(vDir.xz / max(0.22, vDir.y + 0.12) * 95.0);
        float st = step(0.9965, hash(suv)) * smoothstep(0.14, 0.42, h);
        col += vec3(0.85, 0.92, 1.0) * st * 0.85;
        gl_FragColor = vec4(col, uOpacity);
      }
    `,
  });
  const nightDome = new THREE.Mesh(new THREE.SphereGeometry(8400, 24, 16), nightDomeMat);
  nightDome.frustumCulled = false;
  // Phase 1: Poly Haven CC0 HDRI sky dome (day + dusk, seamlessly blended into fog & nightDome)
  const hdriSky = createHdriSkyDome();
  scene.add(hdriSky.mesh);
  // flight blackout fix: sky shells ride with the camera so they can never be left behind or clipped at altitude
  const followSky = (c: THREE.Vector3) => { sky.position.set(c.x, 0, c.z); nightDome.position.set(c.x, 0, c.z); hdriSky.mesh.position.set(c.x, 0, c.z); };
  nightDome.renderOrder = -1;
  scene.add(nightDome);
  const applyHour = (h: number) => { hour = h; const L = lightingAt(h); nightK = L.night; glowK = L.night; tod = L.night > 0.6 ? 'night' : L.elev < 12 ? 'sunset' : 'day';
    const sunUp = L.elev > -1.5; const el = sunUp ? Math.max(L.elev, 1.5) : 35; const az = sunUp ? L.az : L.az + 180;
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - L.elev), THREE.MathUtils.degToRad(L.az)); su.sunPosition.value.copy(sunDir); su.turbidity.value = L.turbidity; su.rayleigh.value = L.rayleigh; su.mieCoefficient.value = L.mie;
    lightDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - el), THREE.MathUtils.degToRad(az));
    if (sunUp) { sun.color.setRGB(L.sun[0], L.sun[1], L.sun[2]); sun.intensity = L.sunI; } else { sun.color.copy(moonCol); sun.intensity = L.moonI; }
    const aoMul = gfx.ambientOcclusion ? 1.0 : 0.78;
    hemi.color.setRGB(L.hemiSky[0], L.hemiSky[1], L.hemiSky[2]); hemi.groundColor.setRGB(L.hemiGround[0] * aoMul, L.hemiGround[1] * aoMul, L.hemiGround[2] * aoMul); hemi.intensity = L.hemiI;
    const fogCol = (scene.fog as THREE.Fog).color; fogCol.setRGB(L.fog[0], L.fog[1], L.fog[2]); (scene.fog as THREE.Fog).near = L.fogNear;
    nightDomeMat.uniforms.uHorizon.value.copy(fogCol); farRidge.uniforms.uFog.value.copy(fogCol); farRidge.uniforms.uNight.value = L.night; farRidge.uniforms.uSunDir.value.copy(sunDir);
    const domeOp = THREE.MathUtils.smoothstep(L.night, 0.25, 0.68);
    nightDomeMat.uniforms.uOpacity.value = domeOp;
    nightDome.visible = domeOp > 0.01;
    sky.visible = domeOp < 0.99 && !hdriSky.mesh.visible;
    scene.background = null;
    scene.environmentIntensity = (spec.reflectionQuality !== 'off' && gfx.reflections) ? L.env : 0.15;
    renderer.toneMappingExposure = L.exposure; skyBloom = L.bloom * 0.65;
    duskK = THREE.MathUtils.clamp(1.0 - Math.abs(L.elev - 8) / 18, 0, 1) * (1 - L.night * 0.75);
    hdriSky.update({ duskMix: duskK, night: L.night, fogColor: fogCol, weatherDim: lastWeatherDim, exposure: L.exposure }); };
  const lightDir = new THREE.Vector3(); let skyBloom = 0.3; let duskK = 0; let lastWeatherDim = 0;
  const applyTod = (t: TimeOfDay) => applyHour(TOD_HOUR[t]);
  let govShadow512 = false; let govShadowSkip = 0; let govCull = 1; let dustRate = 1; let paceCap30 = false;
  const shadowSkipNow = () => Math.max(spec.shadowSkip, mobileGpu ? 2 : 1, govShadowSkip);
  const setShadow = () => {
    const shOn = spec.shadowMapSize > 0 && gfx.shadows;
    sun.castShadow = shOn; renderer.shadowMap.enabled = shOn;
    renderer.shadowMap.autoUpdate = shadowSkipNow() <= 1;
    if (shOn) {
      const s = sun.shadow, ex = spec.shadowDistance;
      const ms = mobileGpu && resolvedTier !== 'ultra' ? Math.min(spec.shadowMapSize, govShadow512 ? 512 : 1024) : spec.shadowMapSize;
      s.mapSize.set(ms, ms);
      s.camera.left = -ex; s.camera.right = ex; s.camera.top = ex; s.camera.bottom = -ex;
      s.camera.near = 1; s.camera.far = Math.max(420, ex * 4.5); s.bias = -0.00035; s.normalBias = 0.035;
      s.map?.dispose(); (s as any).map = null; s.camera.updateProjectionMatrix();
      renderer.shadowMap.needsUpdate = true;
    }
  };
  applyHour(hour); setShadow();
  const pmrem = new THREE.PMREMGenerator(renderer);
  let dayEnvRT: THREE.WebGLRenderTarget | null = null;
  let duskEnvRT: THREE.WebGLRenderTarget | null = null;
  let nightEnvRT: THREE.WebGLRenderTarget | null = null;
  let dayEnv: THREE.Texture | null = null;
  let duskEnv: THREE.Texture | null = null;
  let nightEnv: THREE.Texture | null = null;
  let activeEnvKind: 'day' | 'dusk' | 'night' | '' = '';
  const loadHdrTex = (file: string) =>
    fetcher.get(assetUrl(`${base}${file}`), 30)
      .then((buf) => { const u = URL.createObjectURL(new Blob([buf])); return new HDRLoader().loadAsync(u).finally(() => URL.revokeObjectURL(u)); });
  const loadDayEnv = () =>
    loadHdrTex('sky-day.hdr').then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      dayEnvRT = pmrem.fromEquirectangular(t);
      dayEnv = dayEnvRT.texture;
      hdriSky.setDayTexture(t);
      nightEnvTick();
    }).catch((e) => console.warn('world day env', e));
  const loadEnv = () =>
    loadHdrTex('sky-dusk.hdr').then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      duskEnvRT = pmrem.fromEquirectangular(t);
      duskEnv = duskEnvRT.texture;
      hdriSky.setDuskTexture(t);
      if (!scene.environment) scene.environment = duskEnv;
      nightEnvTick();
    }).catch((e) => console.warn('world dusk env', e)).then(() => tick('Lighting the skyline'));
  const loadNightEnv = () =>
    loadHdrTex('env-night-city.hdr').then((t) => {
      t.mapping = THREE.EquirectangularReflectionMapping;
      nightEnvRT = pmrem.fromEquirectangular(t);
      t.dispose();
      nightEnv = nightEnvRT.texture;
      nightEnvTick();
    }).catch((e) => console.warn('world night env', e));
  const nightEnvTick = () => {
    const want: 'day' | 'dusk' | 'night' = nightK > 0.55 ? 'night' : duskK > 0.45 ? 'dusk' : 'day';
    const picked = want === 'night' ? (nightEnv ?? duskEnv ?? dayEnv) : want === 'dusk' ? (duskEnv ?? dayEnv ?? nightEnv) : (dayEnv ?? duskEnv ?? nightEnv);
    if (!picked) return;
    if (want !== activeEnvKind || scene.environment !== picked) {
      activeEnvKind = want;
      scene.environment = picked;
    }
  };

  // ---- loaders (local KTX2/Basis + Draco + Meshopt, zero CDN)
  const loaders = createConfiguredLoaders(renderer, {
    basisPath: assetUrl('/libs/basis/'),
    dracoPath: assetUrl('/libs/draco/'),
  });
  const ktx2 = loaders.ktx2;
  const gltf = loaders.gltf;
  const cache = new Map<string, Promise<THREE.Group>>(); const disposables: { dispose(): void }[] = [loaders];
  // every GLB / glTF goes through the retrying, prioritised fetcher; a .gltf's external buffers + images are fetched the same way
  async function fetchGltf(url: string, prio: number) {
    const buf = await fetcher.get(assetUrl(url), prio); const dir = url.slice(0, url.lastIndexOf('/') + 1);
    if (!url.endsWith('.gltf')) return gltf.parseAsync(buf, dir);
    const j = JSON.parse(new TextDecoder().decode(buf)); const blobs: string[] = [];
    for (const arr of [j.buffers ?? [], j.images ?? []]) for (const b of arr) if (b.uri && !b.uri.startsWith('data:')) { const bb = await fetcher.get(assetUrl(dir + b.uri), prio); const u = URL.createObjectURL(new Blob([bb])); blobs.push(u); b.uri = u; }
    try { return await gltf.parseAsync(JSON.stringify(j), dir); } finally { setTimeout(() => blobs.forEach((u) => URL.revokeObjectURL(u)), 5000); }
  }
  function loadAt(url: string, key: string, prio = 5): Promise<THREE.Group> {
    let p = cache.get(key);
    if (!p) { p = fetchGltf(url, prio).then((g) => { const root = g.scene as THREE.Group; (root as any).animations = g.animations;
      root.traverse((x: any) => { if (!x.isMesh) return; const mats = Array.isArray(x.material) ? x.material : [x.material];
        for (const m of mats) { if (m.transmission) { m.transmission = 0; m.thickness = 0; m.transparent = true; m.depthWrite = false; m.opacity = Math.min(m.opacity ?? 1, 0.42); m.roughness = Math.min(m.roughness ?? 0.1, 0.08); m.metalness = 0.1; }
          if (m.map) m.map.anisotropy = 4; disposables.push(m);
          // PBR sanity: no plastic-mirror surfaces on opaque props (washed-out highlights), keep glass / metal as authored
          if (!m.transparent && m.roughness !== undefined && m.metalness < 0.5 && m.roughness < 0.32) m.roughness = 0.42;
          if (m.emissive && (m.emissive.r + m.emissive.g + m.emissive.b) > 0.05 && !seenEm.has(m)) { seenEm.add(m); emissives.push({ m, base: m.emissiveIntensity ?? 1 }); } }
        disposables.push(x.geometry); });
      return root; }); cache.set(key, p); }
    return p;
  }
  const procLib = createProcLib({ lite: false }); // Full HD procedural architecture on every profile
  // HD street fleet: every street / parked / traffic / police / emergency slug resolves to a real HD GLB already in the repo.
  // The 5 slugs that had no /world/models file (muscle-car, luxury-sedan, luxury-suv, electric-gt, sports-coupe) map to HD files, so no 404s.
  const HD_MODEL_URL: Record<string, string> = {
    'muscle-car': `${roadBase}models/muscle-car.glb`, 'electric-gt': `${roadBase}models/electric-gt.glb`, 'sports-coupe': `${roadBase}models/electric-gt.glb`,
    'luxury-sedan': `${roadBase}models/family-sedan.glb`, 'family-sedan': `${roadBase}models/family-sedan.glb`,
    'luxury-suv': `${roadBase}models/suv.glb`, 'modern-suv': `${roadBase}models/suv.glb`,
    supercar: `${roadBase}models/supercar.glb`, 'compact-hatchback': `${base}models/hatchback.glb`,
    'police-car': `${roadBase}models/family-sedan.glb`, 'police-sedan': `${roadBase}models/family-sedan.glb`, 'police-suv': `${roadBase}models/suv.glb`,
    'delivery-van': `${base}models/family-minivan.glb`, 'box-truck': `${base}models/motorhome.glb`,
    ambulance: `${base}models/family-minivan.glb`, 'emergency-vehicle': `${base}models/family-minivan.glb`,
  };
  /** livery: police = black / white cruiser, ambulance = white van with a red stripe; both get a roof light bar */
  const HD_LIVERY: Record<string, 'police' | 'police-suv' | 'ambulance'> = { 'police-car': 'police', 'police-sedan': 'police', 'police-suv': 'police-suv', ambulance: 'ambulance', 'emergency-vehicle': 'ambulance' };
  const liveryDone = new WeakSet<THREE.Object3D>();
  function applyHdLivery(root: THREE.Group, kind: 'police' | 'police-suv' | 'ambulance') {
    if (liveryDone.has(root)) return; liveryDone.add(root);
    const body = kind === 'ambulance' ? 0xf4f5f7 : kind === 'police-suv' ? 0x141a2c : 0xf1f2f4;
    const seen = new Map<THREE.Material, THREE.Material>();
    root.traverse((m: any) => { if (!m.isMesh) return; const swap = (mt: any) => { if (!mt) return mt; if (!/paint/i.test(mt.name || '')) return mt; if (seen.has(mt)) return seen.get(mt)!; const c = mt.clone(); c.color = new THREE.Color(body); if (c.map && kind !== 'ambulance') c.map = null; seen.set(mt, c); return c; };
      m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material); });
    root.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(root); const c = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3());
    const g = new THREE.Group(); g.name = 'hd_livery';
    if (kind === 'ambulance') { const stripe = new THREE.Mesh(new THREE.BoxGeometry(sz.x + 0.02, 0.22, sz.z * 0.92), new THREE.MeshStandardMaterial({ color: 0xd21f2b, roughness: 0.4 })); stripe.position.set(c.x, bb.min.y + sz.y * 0.42, c.z); g.add(stripe); }
    else if (kind === 'police') { for (const sx of [-1, 1]) { const door = new THREE.Mesh(new THREE.BoxGeometry(0.02, sz.y * 0.2, sz.z * 0.3), new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.45 })); door.position.set(c.x + sx * (sz.x / 2 + 0.005), bb.min.y + sz.y * 0.42, c.z - sz.z * 0.02); g.add(door); } }
    const barBase = new THREE.Mesh(new THREE.BoxGeometry(sz.x * 0.62, 0.05, 0.3), new THREE.MeshStandardMaterial({ color: 0x15171b, roughness: 0.5 }));
    const roofY = bb.max.y + 0.02; const barZ = c.z + (kind === 'ambulance' ? sz.z * 0.22 : -sz.z * 0.02);
    barBase.position.set(c.x, roofY, barZ); g.add(barBase);
    const lamp = (col: number, sx: number) => { const l = new THREE.Mesh(new THREE.BoxGeometry(sz.x * 0.26, 0.1, 0.26), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, roughness: 0.25 })); l.position.set(c.x + sx * sz.x * 0.15, roofY + 0.07, barZ); g.add(l); };
    lamp(0xff2030, -1); lamp(kind === 'ambulance' ? 0xfff4f4 : 0x2050ff, 1);
    root.add(g);
  }
  const model = (slug: string, prio = 5) => {
    if (slug.startsWith('proc-')) return cache.get(slug) ?? (cache.set(slug, Promise.resolve(procLib.build(slug))), cache.get(slug)!);
    const url = HD_MODEL_URL[slug] ?? `${base}models/${slug}.glb`;
    const p = loadAt(url, slug, prio);
    const liv = HD_LIVERY[slug]; if (!liv) return p;
    const key = slug + '#livery'; let q2 = cache.get(key);
    if (!q2) { q2 = p.then((root) => { const c = root.clone(true); applyHdLivery(c, liv); return c; }); cache.set(key, q2); }
    return q2;
  };
  const statics = new THREE.Group(); scene.add(statics); let staticMerge = { before: 0, after: 0 };
  const nightSky = buildSkyNight(); scene.add(nightSky.group); let windows: ReturnType<typeof buildFittedWindows> | null = null; const winTpl = new Map<string, WindowTpl[]>(); let dmgLamp = false;
  const emissives: { m: THREE.MeshStandardMaterial; base: number }[] = []; const seenEm = new Set<THREE.Material>();

  // ---- the city: lots, props, colliders, terrain, roads, landmarks, gates
  const openIds = new Set(o.unlocked); const isLocked = (id: DistrictId) => id !== 'starter' && !city.isOpen(id);
  const TB: Record<string, number> = {}; let tb0 = performance.now(); const mark = (k: string) => { const t = performance.now(); TB[k] = Math.round(t - tb0); tb0 = t; }; (globalThis as any).__worldBuildMs = TB;
  /** WORLD REBUILD: street furniture / vegetation density by quality (decor only; gameplay props and colliders follow what is placed) */
  const DENS = qName === 'optimized-high' ? 0.85 : 1;
  const lots = buildLots(); const colliders: Collider[] = staticColliders(lots); colliders.push(...fountainColliders()); /* t1042u Meridian Fountain */ mark('lots');
  const stationSet = buildStations(); scene.add(stationSet.group); colliders.push(...stationSet.colliders); for (const m of stationSet.signs) emissives.push({ m, base: m.emissiveIntensity });
  const mechanicShop = buildMechanicShop(); scene.add(mechanicShop.group); colliders.push(...mechanicShop.colliders); for (const m of mechanicShop.emissiveMats) emissives.push({ m, base: m.emissiveIntensity });
  // t946u: airport security perimeter ($20B gate) + parked aircraft on the apron
  const airport = buildAirport(); scene.add(airport.group); colliders.push(...airport.colliders); for (const m of airport.signs) emissives.push({ m, base: m.emissiveIntensity }); let airportOpen = true; airport.setOpen(true, false);
  // t1180u: Fort Price Military Base + hidden Military Access Card site + AI Interceptor Jet
  const fleetGlbLoader: FleetGlbLoader = (source, file) => source === 'road' ? loadAt(`${roadBase}models/${file}`, `rr:${file}`, 0) : model(file.replace(/\.glb$/i, ''), 0);
  const militaryBase = buildMilitaryBase(fleetGlbLoader); scene.add(militaryBase.group); colliders.push(...militaryBase.colliders); for (const m of militaryBase.signs) emissives.push({ m, base: m.emissiveIntensity });
  const exoticDealership = buildExoticDealership(); scene.add(exoticDealership.group); colliders.push(...exoticDealership.colliders); for (const m of exoticDealership.emissiveMats) emissives.push({ m, base: m.emissiveIntensity }); disposables.push(exoticDealership);
  const policePursuit = createPolicePursuitController(scene); disposables.push(policePursuit);
  let policePursuitHud: PolicePursuitHud | null = null;
  let nearPoliceBoard = false;
  let nearShowroomCar: ShowroomCar | null = null;
  let hasMilitaryCard = UNLOCK_ALL || loadMilitaryCard(); // t1199u: ?unlockAll=1 preview treats the Military Access Card as owned
  militaryBase.setAuthorized(hasMilitaryCard);
  militaryBase.setCardCollected(hasMilitaryCard);
  let milAirspaceHud: WorldHud['airspace'] = null;
  let milIntrusionSec = 0;
  let milWarnMsgT = 0;
  let milClearToastShown = false;
  const places = new Map<string, Place[]>();
  // t963: trees / benches never stand on a road, a curve, or anywhere on a river-bridge deck (incl. its pavements)
  const VEG = new Set(['plane-tree', 'olive-tree', 'scots-pine', 'park-bench']);
  const vegBlocked = (x: number, z: number) => onRoad(x, z, 0.4) || isWater(x, z) || onDeck(x, z, 6) || inTunnel(x, z) || inAirport(x, z, 8) || inMilitaryBase(x, z, 12);
  const put = (p: Place) => { if (VEG.has(p.model) && vegBlocked(p.x, p.z)) return; if (p.y === undefined) p.y = surfaceY(p.x, p.z); const a = places.get(p.model) ?? []; a.push(p); places.set(p.model, a); };
  const city = buildCity({ scene, statics, base, put, disposables, loadModel: model, quality: () => q, colliders, lite: false }, openIds); city.setTerrainDetail(0);
  const mountain = buildMountainScene(scene); for (const mc of mountain.colliders) colliders.push(mc); disposables.push(mountain); mark('city');
  // draw-call cut: every static city mesh (road spans, curbs, walks, bridge parts, ...) that shares a material + shadow flags becomes ONE mesh
  { statics.updateMatrixWorld(true); const groups = new Map<string, { mat: THREE.Material; cast: boolean; recv: boolean; items: THREE.Mesh[] }>();
    statics.traverse((o: any) => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.material.transparent || !o.visible || o.userData.keep) return; const k = `${o.material.uuid}|${o.castShadow}|${o.receiveShadow}|${o.renderOrder}`; const g = groups.get(k) ?? { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, items: [] as THREE.Mesh[] }; g.items.push(o); groups.set(k, g); });
    let before = 0, after = 0;
    for (const g of groups.values()) { before += g.items.length; if (g.items.length < 2) { after += g.items.length; continue; }
      const geos = g.items.map((m) => bakeGeo(m)); for (const x of geos) { x.clearGroups(); for (const k of Object.keys(x.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) x.deleteAttribute(k); }
      const m = mergeSafe(geos); geos.forEach((x) => { if (x !== m) x.dispose(); });
      if (!m) { after += g.items.length; continue; } for (const it of g.items) it.parent?.remove(it); const mesh = new THREE.Mesh(m, g.mat); mesh.castShadow = g.cast; mesh.receiveShadow = g.recv; statics.add(mesh); disposables.push(m); after++; }
    staticMerge = { before, after }; mark('staticMerge'); }
  // t976u: ground = terrain / roads, raised by walkable decks (lot plazas, podiums, flat roofs) when you are at or above them
  // (step-up 0.6 m), so feet stay on the plaza, aircraft can land on a roof and you walk it, and you fall off its edge with gravity
  const DECK_CELL = 32; const deckGrid = new Map<string, Deck[]>(); /* t1041u: roofs of every building: lots, landmarks (shops, hangars, tower, ...) and the stations (hospital, fire, police) */ const allDecks: Deck[] = [...lots.flatMap((l) => l.decks ?? []), ...landmarkPieces().decks, ...stationSet.decks, ...mechanicShop.decks, ...fountainDecks(), ...airport.decks, ...militaryBase.decks, ...exoticDealership.decks]; (globalThis as any).__allDecks = allDecks; for (const d of allDecks) for (let gx = Math.floor(d.minX / DECK_CELL); gx <= Math.floor(d.maxX / DECK_CELL); gx++) for (let gz = Math.floor(d.minZ / DECK_CELL); gz <= Math.floor(d.maxZ / DECK_CELL); gz++) { const k = gx + ':' + gz; const a = deckGrid.get(k); if (a) a.push(d); else deckGrid.set(k, [d]); }
  const deckAt = (x: number, z: number, y: number | undefined, base: number) => { const a = deckGrid.get(Math.floor(x / DECK_CELL) + ':' + Math.floor(z / DECK_CELL)); if (!a) return base; let best = base;
    for (const d of a) if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && (!d.obb || obbContains(d.obb, x, z))) { const top = d.topAt ? d.topAt(x, z) : d.top; if (top > best && (y === undefined ? top - base < 1.0 : y >= top - 0.75)) best = top; } return best; };
  setGround((x, z, y) => {
    const sy = surfaceY(x, z, y);
    const walkY = sy + sidewalkLift(x, z);
    const base = deckAt(x, z, y === undefined ? undefined : y - LIFT, walkY) + LIFT;
    const dk = dockDeckAt(x, z);
    if (dk && (y === undefined || y >= dk.deckY - 0.65)) return Math.max(base, dk.deckY + LIFT);
    return base;
  }); (globalThis as any).__deckAt = (x: number, z: number, y?: number) => deckAt(x, z, y, surfaceY(x, z, y));
  /** t976u: reusable vehicle placement validator (all districts): the whole footprint (hw x hl, yaw) must be clear of every collider
   * (buildings, fountains, pools, podium walls), not in water, on near-level ground (<= 0.5 m across the corners); else the nearest
   * valid spot within 8 m on a spiral, or null (then nothing is placed) */
  const inCol = (x: number, z: number, y: number | undefined) => colliders.some((c) => (c.maxY === undefined || y === undefined || y <= c.maxY) && (c.minY === undefined || y === undefined || y >= c.minY) && (c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r + 0.2 : c.kind === 'box' ? x > c.minX - 0.2 && x < c.maxX + 0.2 && z > c.minZ - 0.2 && z < c.maxZ + 0.2 : c.kind === 'obb' ? obbContains(c, x, z, 0.2) : false));
  const validSpot = (x0: number, z0: number, yaw: number, hw: number, hl: number, yHint?: number): { x: number; z: number } | null => {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = -fz, rz = fx;
    for (let ring = 0; ring <= 8; ring += 1) for (let k = 0; k < (ring ? 8 : 1); k++) { const a = (k / 8) * Math.PI * 2; const x = x0 + Math.cos(a) * ring, z = z0 + Math.sin(a) * ring;
      const pts = [[0, 0], [hw, hl], [-hw, hl], [hw, -hl], [-hw, -hl], [0, hl], [0, -hl]].map(([u, v]) => [x + rx * u + fx * v, z + rz * u + fz * v]);
      const gy = pts.map(([px, pz]) => groundAt(px, pz, yHint === undefined ? undefined : yHint + 0.5)); const y0 = gy[0];
      if (Math.max(...gy) - Math.min(...gy) > 0.5 || pts.some(([px, pz]) => isWater(px, pz) || inCol(px, pz, y0 + 0.5))) continue; return { x, z }; }
    return null; };
  (globalThis as any).__validSpot = validSpot; (globalThis as any).__worldVehicleIds = () => Object.values(WORLD_VEHICLE_BY_ID).filter((v) => !v.fly && !v.rider).map((v) => v.id);
  const r = rng(2026);
  const driveways: { x: number; y: number; z: number; rotY: number; w: number; d: number; inLot: number; walk: number; roadY: number; lotY: number; estate: boolean; podium: boolean }[] = [];
  const stoneM = new THREE.MeshStandardMaterial({ color: '#9c9388', roughness: 0.9 }); disposables.push(stoneM);
  const foundG: THREE.BufferGeometry[] = [];
  clearWaterPools();
  for (const l of lots) {
    put(l.house);
    registerLotPools(l.house.model, l.house.x, l.found ? l.found.y1 : (l.house.y ?? terrainY(l.house.x, l.house.z)), l.house.z, l.house.rotY ?? 0, l.house.scale ?? 1);
    if (l.found) { const f = l.found; const g = new THREE.BoxGeometry(f.w + 0.8, f.y1 - f.y0, f.d + 0.8); g.rotateY(f.rotY); g.translate(f.x, (f.y0 + f.y1) / 2, f.z); foundG.push(g); }
    const d = l.driveway; const h = l.house; const fx = Math.sin(h.rotY), fz = Math.cos(h.rotY); const sx = fz, sz = -fx;
    if (d) { const sp = PROC[h.model]; const inLot = sp && sp.body ? Math.max(1.2, Math.min(7, (sp.lot[1] / 2 - (sp.body[2] + sp.body[1] / 2) - 2.0) * h.scale)) : 1.0;
      const estate = d.district === 'island' || d.district === 'hills';
      driveways.push({ ...d, y: terrainY(d.x, d.z) + 0.06, inLot, estate, podium: !!l.found || estate });
      const curbX = d.x + fx * (d.d / 2 - 0.6), curbZ = d.z + fz * (d.d / 2 - 0.6);
      if (r() < 0.7 * DENS) put({ model: 'mailbox', x: curbX + sx * (d.w / 2 + 0.95), z: curbZ + sz * (d.w / 2 + 0.95), rotY: h.rotY, scale: 1 });
      const hx = curbX - sx * (d.w / 2 + 1.45) - fx * 1.2, hz = curbZ - sz * (d.w / 2 + 1.45) - fz * 1.2;
      if (r() < 0.45 * DENS && !onRoad(hx, hz, 2.6)) put({ model: 'clipped-hedge-straight', x: hx, z: hz, rotY: h.rotY, scale: 1 }); }
    const isProc = h.model.startsWith('proc-'); const loc = (lx: number, lz: number) => ({ x: h.x + lx * Math.cos(h.rotY) * h.scale + lz * fx * h.scale, z: h.z - lx * Math.sin(h.rotY) * h.scale + lz * fz * h.scale });
    // t973u lot life: old cars + dumpsters in Starter, supercars in the Luxury Hills drives
    if (isProc && h.model.startsWith('proc-st-')) { if (d && r() < 0.12 * DENS) { const wsP: Place = { model: 'wrecked-sedan', x: d.x, z: d.z, rotY: h.rotY + (r() - 0.5) * 0.3, scale: 0.92, y: terrainY(d.x, d.z) + 0.06 }; const wsC: Collider = { kind: 'circle', x: d.x, z: d.z, r: 1.4, id: 'car' }; (wsP as any).col = wsC; put(wsP); colliders.push(wsC); } /* WORLD POLISH: fewer junked cars (lived-in, not abandoned) */
      if ((h.model === 'proc-st-walkup' && r() < 0.4 + 0.6 * DENS) || r() < 0.08 * DENS) { const p = loc(5.5 + r(), 6.2); if (!onRoad(p.x, p.z, 1.5)) { put({ model: 'dumpster', x: p.x, z: p.z, rotY: h.rotY, scale: 1, y: terrainY(p.x, p.z) }); colliders.push({ kind: 'circle', x: p.x, z: p.z, r: 0.8, id: 'bin' }); } } }
    if (isProc && (h.model.startsWith('proc-lx-') || h.model.startsWith('proc-is-')) && PROC[h.model]?.park && r() < 0.65) { const [px0, pz0, yaw] = PROC[h.model].park!; const p0 = loc(px0, pz0);
      // Park squarely on the estate's paved travertine driveway (never nudged onto lawn)
      const py = Math.max(h.y ?? terrainY(p0.x, p0.z), groundAt(p0.x, p0.z, (h.y ?? 0) + 0.5)) + 0.06;
      // t1186u: Diversify Billionaire Island & Luxury Hills driveways across rare exotic models + authentic Ferrari/Lambo/Bugatti/McLaren finishes
      const EXOTIC_MODELS = ['supercar', 'electric-gt', 'sports-coupe', 'classic-coupe', 'muscle-car', 'rally-car', 'luxury-suv', 'luxury-sedan'] as const;
      const EXOTIC_TINTS = [0xdc1428, 0xf5c400, 0xff6a1a, 0x1b6ef3, 0x0f8a5f, 0x222730, 0xf4f6fa, 0xd9b86c, 0x7b3fe4] as const;
      const exModel = EXOTIC_MODELS[Math.floor(r() * EXOTIC_MODELS.length)];
      const exTint = EXOTIC_TINTS[Math.floor(r() * EXOTIC_TINTS.length)];
      const exPlace: Place = { model: exModel, x: p0.x, z: p0.z, rotY: h.rotY + Math.PI + yaw, scale: 1, y: py };
      (exPlace as any).tint = exTint;
      const exCol: Collider = { kind: 'circle', x: p0.x, z: p0.z, r: 1.3, id: 'car' }; (exPlace as any).col = exCol; put(exPlace); colliders.push(exCol); }
    if (!isProc && r() < 0.7 * DENS) { const tx = h.x + fx * (6 + 2) - sx * (5 + r() * 3) * (r() < 0.5 ? 1 : -1), tz = h.z + fz * 8 - sz * (5 + r() * 3);
      if (!onRoad(tx, tz, 4) && !isWater(tx, tz) && !lots.some((o2) => Math.abs(o2.house.x - tx) < 22 && Math.abs(o2.house.z - tz) < 22) && Math.max(Math.abs(terrainY(tx + 1.5, tz) - terrainY(tx - 1.5, tz)), Math.abs(terrainY(tx, tz + 1.5) - terrainY(tx, tz - 1.5))) / 3 <= 0.55) { // t1198u: off mansion yards/driveways & cliff walls
      if (l.district === 'hills' || l.district === 'elite') put({ model: 'scots-pine', x: tx, z: tz, rotY: r() * 6.28, scale: 0.5 + r() * 0.2 }); else if (r() < 0.6) put({ model: 'plane-tree', x: tx, z: tz, rotY: r() * 6.28, scale: 0.42 + r() * 0.12 }); else put({ model: 'olive-tree', x: tx, z: tz, rotY: r() * 6.28, scale: 0.9 + r() * 0.3 }); colliders.push({ kind: 'circle', x: tx, z: tz, r: 0.6, id: 'tree' }); } }
  }
  if (foundG.length) { const merged = new THREE.BufferGeometry(); const parts = foundG; let nv = 0, ni = 0; for (const g of parts) { nv += g.attributes.position.count; ni += g.index!.count; }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni); let vo = 0, io = 0; for (const g of parts) { pos.set(g.attributes.position.array as Float32Array, vo * 3); nor.set(g.attributes.normal.array as Float32Array, vo * 3); for (let i = 0; i < g.index!.count; i++) idx[io + i] = g.index!.array[i] + vo; vo += g.attributes.position.count; io += g.index!.count; g.dispose(); }
    merged.setAttribute('position', new THREE.BufferAttribute(pos, 3)); merged.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); merged.setIndex(new THREE.BufferAttribute(idx, 1)); const m = new THREE.Mesh(merged, stoneM); m.castShadow = m.receiveShadow = true; statics.add(m); disposables.push(merged); }
  // Realistic paved driveways with flared curb-cut aprons connecting lot courtyards across the sidewalk into the road carriageway (2 batched draws: brushed concrete + estate travertine pavers)
  if (driveways.length) {
    const buildDriveBatch = (list: typeof driveways, color: string, name: string, uvDiv: number) => {
      if (!list.length) return;
      const pos: number[] = [], uv: number[] = [], idx: number[] = []; const NA = 2, ND = 6;
      for (const d of list) {
        const fx = Math.sin(d.rotY), fz = Math.cos(d.rotY), sx = fz, sz = -fx;
        const z0 = -d.d / 2 - d.inLot;
        const zCurbOut = d.d / 2;
        const z1 = zCurbOut + d.walk + 0.45; // extends across sidewalk & curb lip cleanly into the road asphalt
        const base = pos.length / 3;
        const yRoad = d.roadY + LIFT + 0.025;
        const yLot = d.lotY + 0.065;
        for (let b = 0; b <= ND; b++) {
          const tb = b / ND;
          const lz = z0 + (z1 - z0) * tb;
          // Flared curb-cut apron widens smoothly as it approaches the road kerb
          const flareT = lz > zCurbOut - 0.8 ? Math.min(1, (lz - (zCurbOut - 0.8)) / (z1 - (zCurbOut - 0.8))) : 0;
          const wNow = d.w + flareT * flareT * (d.estate ? 2.4 : 1.7);
          // Smooth vertical ramp between road carriageway and lot/podium height
          const rampT = Math.max(0, Math.min(1, (lz - (-d.d / 2)) / Math.max(1, z1 - (-d.d / 2))));
          const smoothRamp = rampT * rampT * (3 - 2 * rampT);
          for (let a = 0; a <= NA; a++) {
            const lx = (a / NA - 0.5) * wNow;
            const x = d.x + sx * lx + fx * lz, z = d.z + sz * lx + fz * lz;
            const ty = terrainY(x, z) + 0.055;
            const yBlend = yLot * (1 - smoothRamp) + yRoad * smoothRamp;
            const y = lz >= zCurbOut ? Math.max(yRoad, yBlend) : (d.podium ? Math.max(ty, yBlend) : Math.max(ty, yBlend - 0.08));
            pos.push(x, y, z); uv.push(x / uvDiv, z / uvDiv);
          }
        }
        for (let b = 0; b < ND; b++) for (let a = 0; a < NA; a++) {
          const i0 = base + b * (NA + 1) + a;
          idx.push(i0, i0 + NA + 1, i0 + 1, i0 + 1, i0 + NA + 1, i0 + NA + 2);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const dwM = new THREE.MeshStandardMaterial({ color, roughness: 0.86, map: city.walkMaps.map, normalMap: city.walkMaps.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
      disposables.push(g, dwM);
      const me = new THREE.Mesh(g, dwM); me.receiveShadow = true; me.name = name; statics.add(me);
    };
    buildDriveBatch(driveways.filter((d) => !d.estate), '#d4cfc7', 'driveways', 3.0);
    buildDriveBatch(driveways.filter((d) => d.estate), '#e2d8c5', 'driveways-estate', 2.4);
  }
  // t1200u: every driveway is a real sloped walkable/drivable deck so players on foot and cars glide from the kerb up onto the estate pad
  for (const d of driveways) {
    const fx = Math.sin(d.rotY), fz = Math.cos(d.rotY);
    const z0 = -d.d / 2 - d.inLot, z1 = d.d / 2 + d.walk + 0.45;
    const yRoad = d.roadY + 0.025, yLot = d.lotY + 0.065;
    const hw = (d.w + (d.estate ? 2.4 : 1.7)) / 2 + 0.2, hl = (z1 - z0) / 2;
    const cz = (z0 + z1) / 2; const cx = d.x + fx * cz, ccz = d.z + fz * cz;
    const ex = Math.abs(Math.cos(d.rotY)) * hw + Math.abs(fx) * hl, ez = Math.abs(Math.sin(d.rotY)) * hw + Math.abs(fz) * hl;
    const dk: Deck = { minX: cx - ex, maxX: cx + ex, minZ: ccz - ez, maxZ: ccz + ez, top: Math.max(yLot, yRoad), obb: { x: cx, z: ccz, hx: hw, hz: hl, h: d.rotY },
      topAt: (x: number, z: number) => { const lz = (x - d.x) * fx + (z - d.z) * fz; const t = Math.max(0, Math.min(1, (lz - (-d.d / 2)) / Math.max(1, z1 - (-d.d / 2)))); const sm2 = t * t * (3 - 2 * t); return yLot * (1 - sm2) + yRoad * sm2; } };
    allDecks.push(dk);
    for (let gx = Math.floor(dk.minX / DECK_CELL); gx <= Math.floor(dk.maxX / DECK_CELL); gx++) for (let gz = Math.floor(dk.minZ / DECK_CELL); gz <= Math.floor(dk.maxZ / DECK_CELL); gz++) { const k = gx + ':' + gz; const a = deckGrid.get(k); if (a) a.push(dk); else deckGrid.set(k, [dk]); }
  }
  mark('lotProps'); for (const L of LANDMARKS) put(L);
  const dispPlaces: Place[] = [];
  // dealership display vehicles (both ground & flying) on the apron — all enterable/driveable (borrowed, never owned)
  for (const dl of DEALERS) { const pad = city.dealerDisplay.find((p) => p.id === dl.id)!; const cars = NEW_VEHICLES.filter((v) => dl.tiers.includes(v.tier)).slice(0, 2); const lx = Math.cos(dl.rotY), lz = -Math.sin(dl.rotY);
    cars.forEach((v, i) => { const s = i === 0 ? -1 : 1; const sc = v.fly ? 0.38 : 1; dispPlaces.push({ model: v.id, x: pad.x + lx * s * 8.4, z: pad.z + lz * s * 8.4, rotY: dl.rotY + (s > 0 ? 0.5 : -0.5) + Math.PI, scale: sc, y: pad.y + 0.12 }); }); }
  // street furniture: lamps (also night glow), trees, benches, hydrants, parked cars, signals
  /* WORLD POLISH: pool sits above the new road (+0.07) and pavement (+0.22) tops, which hid it */ const lampPts: number[] = []; const poolPts: number[] = []; const lampHead = (x: number, y: number, z: number, rotY: number) => { const hx = x + Math.sin(rotY) * 1.81, hz = z + Math.cos(rotY) * 1.81; lampPts.push(hx, y + 7.91, hz); poolPts.push(hx + Math.sin(rotY) * 0.5, surfaceY(hx + Math.sin(rotY) * 0.5, hz + Math.cos(rotY) * 0.5) + 0.26, hz + Math.cos(rotY) * 0.5); }; /* t969u: glow at the lamp HOUSING (model 'light' node 0,7.91,+1.81 local), pool under it */ const parkedCars: Place[] = []; parkedCars.push(...dispPlaces, ...stationSet.vehicles, ...(AIRPORT_GATE_ON ? airport.vehicles : [])); // + the emergency fleet on the station aprons (t949u) // dealership display cars are enterable too
  const PARK_POOL = ['hatchback', 'kei-van', 'estate-car', 'yellow-taxi', 'pickup-truck', 'family-minivan', 'police-car'];
  // junction radius lookup (furniture stays clear of every intersection disc)
  const JG = new Map<string, { x: number; z: number; r: number }[]>(); for (const jg of JGEO) { const c = jg.j; let R = 0; for (const e of c.roads) { const rd = ROADS[e.road]; if (rd) R = Math.max(R, rd.w / 2 + rd.walk); } const it = { x: c.x, z: c.z, r: jg.ok ? Math.min(jg.reach, R * 1.2 + 14) : R * 1.2 + 1 }; /* WORLD POLISH: the real junction surface (+ crosswalks) */ const k = Math.floor(c.x / 64) + ':' + Math.floor(c.z / 64); const a = JG.get(k) ?? []; a.push(it); JG.set(k, a); }
  const nearJunction = (x: number, z: number, pad: number) => { const gx = Math.floor(x / 64), gz = Math.floor(z / 64); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of JG.get((gx + i) + ':' + (gz + j)) ?? []) if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return true; return false; };
  const CITY_D = new Set(['starter', 'suburban', 'downtown']);
  const TRACK_PAD = trackPad(); // WORLD POLISH: street trees keep off the Speedway parcel
  for (const rd of ROADS) { if (rd.kind === 'drive') continue; let side = 1; const dist = rd.district; const hw = rd.kind === 'highway';
    const lampStep = (hw ? 84 : dist === 'downtown' ? 30 : rd.kind === 'avenue' ? 34 : rd.kind === 'street' ? 38 : 54) / Math.sqrt(DENS);
    for (let t = 12; t < rd.length - 4; t += lampStep) { side = -side; const p = roadPoint(rd, t); if (p.deck === 3) continue; const nx = -p.tz, nz = p.tx;
      const off = side * (rd.w / 2 + (rd.walk > 0 ? 0.55 : 1.2)); const x = p.x + nx * off, z = p.z + nz * off; if (nearJunction(x, z, 3) || isWater(x, z) && p.deck === DECK_NONE) continue;
      const y = p.y + LIFT + (rd.walk > 0 ? CURB : 0); const lr = Math.atan2(-nx * side, -nz * side);
      put({ model: 'street-lamp', x, z, rotY: lr, scale: 1, y }); colliders.push({ kind: 'circle', x, z, r: 0.3, id: 'lamp', minY: y - 3, maxY: y + 3 }); lampHead(x, y, z, lr);
      if (hw || p.deck !== DECK_NONE) continue;
      const flatPropY = (px: number, pz: number, rad: number): number | null => {
        if (onRoad(px, pz, 0.35) || isWater(px, pz) || nearJunction(px, pz, 3.5)) return null;
        const cy = surfaceY(px, pz);
        const maxD = Math.max(Math.abs(surfaceY(px + rad, pz) - cy), Math.abs(surfaceY(px - rad, pz) - cy), Math.abs(surfaceY(px, pz + rad) - cy), Math.abs(surfaceY(px, pz - rad) - cy));
        return maxD <= 0.42 ? cy : null;
      };
      if (r() < 0.35 * DENS && rd.walk > 0) { const hx = x + p.tx * 2.8, hz = z + p.tz * 2.8; const hy = flatPropY(hx, hz, 0.35); if (hy !== null) put({ model: 'fire-hydrant', x: hx, z: hz, rotY: 0, scale: 1, y: hy }); }
      if (r() < 0.30 * DENS && rd.walk > 0 && CITY_D.has(dist)) { const bx = x + nx * side * 0.65 + p.tx * 4.8, bz = z + nz * side * 0.65 + p.tz * 4.8; const by = flatPropY(bx, bz, 0.9); if (by !== null) put({ model: 'park-bench', x: bx, z: bz, rotY: lr, scale: 1, y: by }); }
      if (r() < 0.10 * DENS && rd.walk > 0 && CITY_D.has(dist) && !nearJunction(x + p.tx * 8, z + p.tz * 8, 8)) { const sx = x + nx * side * 0.95 + p.tx * 7.2, sz = z + nz * side * 0.95 + p.tz * 7.2; const sy = flatPropY(sx, sz, 1.3); if (sy !== null) put({ model: 'bus-stop', x: sx, z: sz, rotY: lr, scale: 1, y: sy }); }
      if (r() < 0.85 * DENS && CITY_D.has(dist) && rd.walk > 0) { const o2 = -side * (rd.w / 2 + rd.walk + 1.1 + r() * 1.0); const along = 5 + r() * 9; const tx = p.x + nx * o2 + p.tx * along, tz = p.z + nz * o2 + p.tz * along;
        if (!nearJunction(tx, tz, 3) && !onRoad(tx, tz, rd.walk + 0.8) && !(TRACK_PAD && Math.abs(tx - TRACK_PAD.x) < TRACK_PAD.hx + 2 && Math.abs(tz - TRACK_PAD.z) < TRACK_PAD.hz + 2)) { const pl = r() < 0.7; put({ model: pl ? 'plane-tree' : 'olive-tree', x: tx, z: tz, rotY: r() * 6.28, scale: pl ? 0.32 + r() * 0.16 : 0.9 + r() * 0.35 }); colliders.push({ kind: 'circle', x: tx, z: tz, r: 0.5, id: 'tree' }); } } }
    if (CITY_D.has(dist) && (rd.kind === 'street' || rd.kind === 'lane')) for (let t = 40; t < rd.length - 30; t += 58) { if (r() < 1 - 0.45 * Math.sqrt(DENS)) continue; const p = roadPoint(rd, t); if (p.deck !== DECK_NONE) continue; const dir = r() < 0.5 ? 1 : -1; const lat = dir * (rd.w / 2 - 1.15);
      const x = p.x - p.tz * lat, z = p.z + p.tx * lat; if (nearJunction(x, z, 6)) continue;
      const pm = PARK_POOL[Math.floor(r() * PARK_POOL.length)]; if (Math.abs(terrainY(x, z) - p.y) > 0.12) continue; /* WORLD POLISH: never park where the ground does not meet the road (road crossing another road / ramp) */
      const pyMax = Math.max(p.y, surfaceY(x, z), surfaceY(x + p.tx * 1.6, z + p.tz * 1.6), surfaceY(x - p.tx * 1.6, z - p.tz * 1.6)); parkedCars.push({ model: pm, x, z, rotY: dir > 0 ? Math.atan2(p.tx, p.tz) : Math.atan2(-p.tx, -p.tz), scale: 1, y: pyMax + LIFT + 0.015 }); }
  }
  for (const p of parkedCars) { put(p); const p_y = p.y ?? 0; const along = false; (p as any).inst = []; const hl = (CAR_LEN[p.model] ?? 4.5) / 2 + 0.05, hw = (CAR_W[p.model] ?? 1.9) / 2 + 0.05; // t948u: the model's real footprint + 5 cm
    (p as any).col = { kind: 'obb', x: p.x, z: p.z, hx: hw, hz: hl, h: p.rotY, id: 'parked', minY: p_y - 2, maxY: p_y + 3 }; colliders.push((p as any).col); void along; }
  // stop signs at unsignalled junctions (alternate ones), on each approach's kerb
  // WORLD POLISH: on the incoming traffic's right-hand pavement right at the stop bar (from the real junction geometry), facing the driver
  for (const jg of JGEO) { const c = jg.j; if (!jg.ok || c.signal || jg.prim.length < 3 || ((Math.round(c.x / 120) + Math.round(c.z / 120)) & 1) !== 0) continue;
    for (const a of jg.prim) { const rd = ROADS[a.road]; if (!rd || rd.kind === 'highway' || rd.kind === 'drive' || rd.kind === 'avenue') continue; const sE = a.s + a.dir * (a.cut + 1.2); if (sE < 0 || sE > rd.length) continue; const p = roadPoint(rd, sE);
      const inSide = a.dir > 0 ? -1 : 1; const off = inSide * (rd.w / 2 + (rd.walk > 0 ? Math.min(0.7, rd.walk - 0.3) : 0.9)); const x = p.x - p.tz * off, z = p.z + p.tx * off; put({ model: 'stop-sign', x, z, rotY: Math.atan2(p.tx * a.dir, p.tz * a.dir), scale: 1, y: p.y + LIFT + (rd.walk > 0 ? CURB : 0) }); colliders.push({ kind: 'circle', x, z, r: 0.15, id: 'sign' }); } }
  { const p = roadPoint(ROADS.find((q) => q.district === 'starter' && q.kind === 'avenue') ?? ROADS[0], 60); const off = 7; put({ model: 'bus-stop', x: p.x - p.tz * off, z: p.z + p.tx * off, rotY: Math.atan2(p.tz, -p.tx), scale: 1 }); }
  // Offshore strait & harbour traffic vessels (walkable road-connected marinas & moored boats are built by buildMarinaMeshes)
  { const seaAt = (x0: number, z0: number) => { for (let k = 0; k < 40; k++) { const x = x0 + (k % 7) * 23, z = z0 + Math.floor(k / 7) * 19; if (terrainY(x, z) < WATER_Y - 3 && !onDeck(x, z, 30)) return { x, z }; } return null; };
    const b1 = seaAt(-620, -1210), b2 = seaAt(-900, -1240), b3 = seaAt(200, -1300); if (b1) put({ model: 'car-ferry', x: b1.x, z: b1.z, rotY: Math.PI / 2, scale: 1, y: WATER_Y - 1.2 }); if (b2) put({ model: 'tugboat', x: b2.x, z: b2.z, rotY: Math.PI / 2 + 0.3, scale: 1, y: WATER_Y - 1.0 }); if (b3) put({ model: 'sailing-yacht', x: b3.x, z: b3.z, rotY: 0.6, scale: 1, y: WATER_Y - 0.6 }); }
  // parks (trees + benches), forests (pines), then scattered trees over the whole land (pines on the hills / island / elite)
  { const pr = rng(77); const inArea = (x: number, z: number, kinds: string[]) => { const a = areaAt(x, z); return !!a && kinds.includes(a.kind); };
    for (const a of AREAS) { if (a.kind !== 'park' && a.kind !== 'forest' && a.kind !== 'golf') continue; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const q of a.poly) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
      let cx = 0, cz = 0; for (const q of a.poly) { cx += q.x; cz += q.z; } cx /= a.poly.length; cz /= a.poly.length;
      const n = Math.round(DENS * Math.min(a.kind === 'forest' ? 200 : 70, Math.round(((x1 - x0) * (z1 - z0)) / (a.kind === 'forest' ? 500 : a.kind === 'golf' ? 2600 : 900))));
      for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) { const x = x0 + pr() * (x1 - x0), z = z0 + pr() * (z1 - z0); if (areaAt(x, z)?.id !== a.id || onRoad(x, z, 6) || isWater(x, z)) continue; if (a.kind === 'park' && Math.hypot(x - cx, z - cz) < 26) continue; i++;
        if (Math.max(Math.abs(terrainY(x + 1.5, z) - terrainY(x - 1.5, z)), Math.abs(terrainY(x, z + 1.5) - terrainY(x, z - 1.5))) / 3 > 0.55) continue; // t1198u: no trees on steep cliff walls
        const pine = a.kind === 'forest' || terrainY(x, z) > 30; colliders.push({ kind: 'circle', x, z, r: 0.6, id: 'tree' });
        put(pine ? { model: 'scots-pine', x, z, rotY: pr() * 6.28, scale: 0.45 + pr() * 0.35 } : { model: pr() < 0.6 ? 'plane-tree' : 'olive-tree', x, z, rotY: pr() * 6.28, scale: 0.4 + pr() * 0.12 }); }
      if (a.kind === 'park') for (let k = 0; k < 4; k++) { const ang = (k / 4) * Math.PI * 2 + 0.4; put({ model: 'park-bench', x: cx + Math.cos(ang) * 25, z: cz + Math.sin(ang) * 25, rotY: Math.atan2(-Math.cos(ang), -Math.sin(ang)), scale: 1 }); } }
    const E = WORLD_EXTENT; let nt = 0, tries = 0; while (nt < 450 * DENS && tries < 30000) { tries++; const x = E.minX + pr() * (E.maxX - E.minX), z = E.minZ + pr() * (E.maxZ - E.minZ); if (onRoad(x, z, 8) || isWater(x, z) || terrainY(x, z) < 1.2) continue; const ds = districtAt(z, x); if (ds === 'starter' && pr() < 0.6) continue;
      if (inArea(x, z, ['park', 'forest', 'golf', 'plaza', 'port', 'industrial', 'marina', 'reserved'])) continue;
      if (lots.some((l) => Math.abs(l.house.x - x) < 24 && Math.abs(l.house.z - z) < 24) || LANDMARKS.some((l) => Math.hypot(l.x - x, l.z - z) < 30)) continue;
      if (Math.max(Math.abs(terrainY(x + 1.5, z) - terrainY(x - 1.5, z)), Math.abs(terrainY(x, z + 1.5) - terrainY(x, z - 1.5))) / 3 > 0.55) continue; // t1198u: no trees on steep cliff walls
      if (inAirport(x, z, 10)) continue; if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 22) continue; nt++;
      const pine = ds === 'hills' || ds === 'elite' || ds === 'island' || terrainY(x, z) > 30; colliders.push({ kind: 'circle', x, z, r: 0.6, id: 'tree' });
      put(pine ? { model: 'scots-pine', x, z, rotY: pr() * 6.28, scale: 0.45 + pr() * 0.35 } : { model: pr() < 0.5 ? 'plane-tree' : 'olive-tree', x, z, rotY: pr() * 6.28, scale: 0.42 + pr() * 0.15 }); } }
  { let w = 0; for (const c of colliders) if (!((c as any).id === 'tree' && vegBlocked((c as any).x, (c as any).z))) colliders[w++] = c; colliders.length = w; } // no invisible tree colliders where trees were dropped
  function R2() { return Math.PI / 2; }
  for (const p of lots) void p;

  // signal poles + heads (own geometry) with lamps recoloured on each phase
  (globalThis as any).__worldPlaces = () => [...places].map(([k, v]) => [k, v.length] as [string, number]).sort((a, b) => b[1] - a[1]);
  mark('furniture'); const sigCrossings = JUNCTIONS.filter((c) => c.signal);
  // WORLD POLISH: mast-arm signals. Each approach gets a galvanised pole on the incoming traffic's right-hand corner pavement (from the real
  // junction geometry), an arm out over its lanes and the signal head hung from the arm facing the stop bar (no more poles out on the asphalt)
  const poleG = new THREE.CylinderGeometry(0.11, 0.14, 6.2, 8), headG = new THREE.BoxGeometry(0.36, 1.0, 0.32), lampG = new THREE.SphereGeometry(0.11, 8, 6), armG = new THREE.CylinderGeometry(0.06, 0.08, 1, 6); armG.rotateX(Math.PI / 2); armG.translate(0, 0, 0.5); disposables.push(poleG, headG, lampG, armG);
  const darkM = new THREE.MeshStandardMaterial({ color: '#202228', roughness: 0.6, metalness: 0.4 }); disposables.push(darkM);
  const lampMs = { r: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.2), toneMapped: false }), y: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2, 0.2), toneMapped: false }), g: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 3, 0.7), toneMapped: false }) }; disposables.push(lampMs.r, lampMs.y, lampMs.g);
  const poles: { x: number; y: number; z: number; ax: 'ns' | 'ew'; fx: number; fz: number; hx: number; hz: number; arm: number; ay: number }[] = [];
  const canPlacePole = (x: number, z: number) => {
    if (onRoad(x, z, 0.25) || inJunctionFan(x, z)) return false;
    let cluster = 0;
    for (const q of poles) {
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < 7.5) return false;
      if (d < 22) cluster++;
    }
    return cluster < 4;
  };
  for (const jg of JGEO) { if (!jg.j.signal) continue; const c = jg.j;
    if (!jg.ok) { for (const e of c.roads) { const rd = ROADS[e.road]; if (!rd || rd.kind === 'drive') continue; const p0 = roadPoint(rd, e.s); const ns = Math.abs(p0.tz) >= Math.abs(p0.tx); let R = 0; for (const q of c.roads) { const r2 = ROADS[q.road]; if (r2) R = Math.max(R, r2.w / 2 + r2.walk); }
      for (const sg of [-1, 1]) { const s1 = e.s - sg * (R * 1.2 + 2.2); if (s1 < 0 || s1 > rd.length) continue; const p = roadPoint(rd, s1); const tx = p.tx * sg, tz = p.tz * sg; const off = rd.w / 2 + 1.1; const x = p.x - tz * off, z = p.z + tx * off;
        if (!canPlacePole(x, z)) continue;
        poles.push({ x, y: surfaceY(x, z) + LIFT + CURB, z, ax: ns ? 'ns' : 'ew', fx: -tx, fz: -tz, hx: x, hz: z, arm: 0, ay: Math.atan2(-tx, -tz) }); } } continue; }
    for (const a of jg.prim) { const rd = ROADS[a.road]; if (!rd || rd.kind === 'drive') continue;
      const inSide = a.dir > 0 ? -1 : 1;
      let placed = false;
      // Try pulling back along the arm & slightly outward onto sidewalk corner if initial corner hits asphalt/junction fan
      for (const backExtra of [1.2, 2.8, 4.4]) {
        const sE = a.s + a.dir * (a.cut + backExtra); if (sE < 0.5 || sE > rd.length - 0.5) continue;
        const p = roadPoint(rd, sE);
        const ns = Math.abs(p.tz) >= Math.abs(p.tx);
        const nx = -p.tz * inSide, nz = p.tx * inSide;
        const baseOff = rd.w / 2 + (rd.walk > 0 ? Math.max(0.75, Math.min(1.35, rd.walk * 0.55)) : 1.15);
        for (const outExtra of [0, 0.7, 1.4]) {
          const off = baseOff + outExtra;
          const x = p.x + nx * off, z = p.z + nz * off;
          if (!canPlacePole(x, z)) continue;
          const arm = Math.min(rd.w / 2 + off - 1.2, Math.max(2.6, rd.w * 0.42));
          const hx = x - nx * arm, hz = z - nz * arm; const fx = p.tx * a.dir, fz = p.tz * a.dir;
          poles.push({ x, y: surfaceY(x, z) + LIFT + (rd.walk > 0 ? CURB : 0), z, ax: ns ? 'ns' : 'ew', fx, fz, hx, hz, arm, ay: Math.atan2(-nx, -nz) });
          placed = true; break;
        }
        if (placed) break;
      } } }
  const poleIM = new THREE.InstancedMesh(poleG, darkM, poles.length), headIM = new THREE.InstancedMesh(headG, darkM, poles.length), armIM = new THREE.InstancedMesh(armG, darkM, poles.length);
  const lampIM = { r: new THREE.InstancedMesh(lampG, lampMs.r, poles.length), y: new THREE.InstancedMesh(lampG, lampMs.y, poles.length), g: new THREE.InstancedMesh(lampG, lampMs.g, poles.length) };
  const HEAD_Y = 5.35; poles.forEach((p, i) => { TMP_M.makeTranslation(p.x, p.y + 3.1, p.z); poleIM.setMatrixAt(i, TMP_M);
    TMP_M.compose(TMP_P.set(p.x, p.y + 5.95, p.z), TMP_Q.setFromAxisAngle(UP, p.ay), TMP_S.set(1, 1, Math.max(0.01, p.arm + 0.2))); armIM.setMatrixAt(i, TMP_M);
    TMP_M.compose(TMP_P.set(p.hx + p.fx * 0.1, p.y + (p.arm ? HEAD_Y : 4.1), p.hz + p.fz * 0.1), TMP_Q.setFromAxisAngle(UP, Math.atan2(p.fx, p.fz)), TMP_S.set(1, 1, 1)); headIM.setMatrixAt(i, TMP_M); });
  armIM.count = poles.filter((p) => p.arm > 0).length ? poles.length : 0; poleIM.castShadow = armIM.castShadow = headIM.castShadow = true;
  statics.add(armIM);
  statics.add(poleIM, headIM, lampIM.r, lampIM.y, lampIM.g); let lastPhase = '';
  const setLamps = (t: number) => { const s = signalAt(t); const key = s.ns + s.ew; if (key === lastPhase) return; lastPhase = key; const n = { r: 0, y: 0, g: 0 };
    poles.forEach((p) => { const st = p.ax === 'ns' ? s.ns : s.ew; const k = st === 'r' ? 'r' : st === 'y' ? 'y' : 'g'; const dy = k === 'r' ? 0.3 : k === 'y' ? 0 : -0.3; TMP_M.makeTranslation(p.hx + p.fx * 0.17, p.y + (p.arm ? HEAD_Y : 4.1) + dy, p.hz + p.fz * 0.17); lampIM[k].setMatrixAt(n[k]++, TMP_M); });
    for (const k of ['r', 'y', 'g'] as const) { lampIM[k].count = n[k]; lampIM[k].instanceMatrix.needsUpdate = true; } };
  // night glow: soft additive lamp halos (Points) over every street lamp
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(lampPts, 3)); const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,225,160,1)'); gr.addColorStop(0.3, 'rgba(255,200,110,0.45)'); gr.addColorStop(1, 'rgba(255,190,90,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); const m = new THREE.PointsMaterial({ map: t, size: 1.15, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, fog: true }); setCullMul(g, new Float32Array(lampPts.length / 3).fill(0.75), false); distCull(m, false); const pts = new THREE.Points(g, m); pts.frustumCulled = false; pts.userData.isLampGlow = true; scene.add(pts); disposables.push(g, t, m); (city as any).lampGlow = pts; }
  // t961u: light pools on the ground under every lamp (fake, one instanced draw) + 4 real warm point lights that follow the
  // lamps nearest the camera (High/Ultra only; fixed count so shaders never recompile), so nearby facades and cars catch lamp light
  let roadMat: THREE.MeshStandardMaterial | null = null;
  const pools = buildLightPools(poolPts, () => (globalThis as any).__poolK); scene.add(pools.mesh); disposables.push(pools);
  validateSceneLights(scene, surfaceY, 'open-world');
  const lampPL: THREE.PointLight[] = q.post ? [0, 1, 2, 3].map(() => { const l = new THREE.PointLight(0xffd29a, 0, 26, 2); l.userData.pooledLampLight = true; scene.add(l); return l; }) : []; let plT = 0;
  const tickLampLights = (dt: number) => { pools.setNight(nightK); if (!lampPL.length) return; plT -= dt; if (plT > 0) { for (const l of lampPL) l.intensity = ((globalThis as any).__plK ?? 6) * nightK * (l.userData.on ? 1 : 0); return; } plT = 0.35;
    const cx = camera.position.x, cz = camera.position.z; const best: { d: number; i: number }[] = [];
    for (let i = 0; i < lampPts.length; i += 3) { const d = (lampPts[i] - cx) ** 2 + (lampPts[i + 2] - cz) ** 2; if (best.length < 4 || d < best[3].d) { best.push({ d, i }); best.sort((a, b) => a.d - b.d); if (best.length > 4) best.pop(); } }
    lampPL.forEach((l, k) => { const b = best[k]; l.userData.on = !!b && b.d < 90 * 90; if (b) l.position.set(lampPts[b.i], lampPts[b.i + 1] - 0.18, lampPts[b.i + 2]); l.intensity = 16 * nightK * (l.userData.on ? 1 : 0); }); };

  // ---- instancing, chunked into 140 m cells, culled by distance (small props sooner than towers)
  const cullMulBySlug = new Map<string, number>(); const CELL = 360; /* WORLD REBUILD: 3.7 km world -> bigger instancing cells (fewer instanced draws) */ interface Cell { slug?: string; lowMul?: number; mesh: THREE.InstancedMesh; fullCount: number; isVeg: boolean; tall: boolean; small: boolean; caster: boolean; heavy: boolean }
  const cells: Cell[] = [];
  const applyFoliageDensity = (density: number) => {
    const d = Math.max(0.2, Math.min(1, density));
    for (const c of cells) {
      if (c.isVeg) c.mesh.count = Math.max(1, Math.round(c.fullCount * d));
    }
  };
  totalN = 6 + places.size + 2 + 6;
  /** a mesh's geometry as float attributes in world space (meshopt-quantised attributes are de-normalised first) */
  function bakeGeo(x: THREE.Mesh) { const g = new THREE.BufferGeometry(); const src = x.geometry as THREE.BufferGeometry;
    for (const k of ['position', 'normal', 'uv', 'tangent', 'color']) { const a = src.getAttribute(k) as THREE.BufferAttribute | undefined; if (!a) continue; const f = new Float32Array(a.count * a.itemSize); for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) f[i * a.itemSize + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(f, a.itemSize)); }
    if (src.index) g.setIndex(Array.from(src.index.array as ArrayLike<number>)); for (const gr of src.groups) g.addGroup(gr.start, gr.count, gr.materialIndex); g.applyMatrix4(x.matrixWorld); return g; }
  /** draw-call cut (t940u): a model's meshes that share a material are baked into ONE geometry (float attributes, node transforms applied),
   *  so each model costs one instanced draw per material per cell instead of one per glTF node */
  const mergeByMaterial = (root: THREE.Object3D) => { const by = new Map<THREE.Material, { geos: THREE.BufferGeometry[]; mesh: THREE.Mesh }>(); const out: { mesh: THREE.Mesh; local: THREE.Matrix4 }[] = [];
    root.traverse((x: any) => { if (!x.isMesh || Array.isArray(x.material) || x.isSkinnedMesh) { if (x.isMesh) out.push({ mesh: x, local: x.matrixWorld.clone() }); return; }
      const g = bakeGeo(x);
      const e = by.get(x.material) ?? { geos: [] as THREE.BufferGeometry[], mesh: x as THREE.Mesh }; e.geos.push(g); by.set(x.material, e); });
    for (const [, e] of by) { for (const g of e.geos) g.clearGroups(); const m = mergeSafe(e.geos);
      if (!m) { for (const g of e.geos) { const mm = new THREE.Mesh(g, e.mesh.material); out.push({ mesh: mm, local: new THREE.Matrix4() }); disposables.push(g); } continue; }
      if (m !== e.geos[0]) e.geos.forEach((g) => g.dispose()); disposables.push(m); out.push({ mesh: new THREE.Mesh(m, e.mesh.material), local: new THREE.Matrix4() }); }
    return out; };
  const shadowR = () => (q.shadow >= 4096 ? 320 : q.shadow >= 2048 ? 200 : 110);
  const distOf = (ps: Place[]) => { const ox = cur.x, oz = cur.z; /* only called after the player is placed */ return ps.reduce((m, p) => Math.min(m, Math.hypot(p.x - ox, p.z - oz)), 1e9); }; // t982u: near = around where you resume
  const makeRealisticPine = (): THREE.Group => {
    const g = new THREE.Group();
    const barkM = new THREE.MeshStandardMaterial({ color: 0x4b3523, roughness: 0.94, metalness: 0.02 });
    const leafDark = new THREE.MeshStandardMaterial({ color: 0x1b4226, roughness: 0.86, metalness: 0.02 });
    const leafMid = new THREE.MeshStandardMaterial({ color: 0x245830, roughness: 0.84, metalness: 0.02 });
    const leafTop = new THREE.MeshStandardMaterial({ color: 0x2e6b3a, roughness: 0.82, metalness: 0.02 });
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.44, 4.4, 7), barkM);
    trunk.position.y = 2.2; g.add(trunk);
    // 4 overlapping multi-tiered flared evergreen tiers for natural conifer silhouette
    const t1 = new THREE.Mesh(new THREE.ConeGeometry(2.65, 3.6, 8), leafDark); t1.position.y = 4.5; g.add(t1);
    const t2 = new THREE.Mesh(new THREE.ConeGeometry(2.15, 3.3, 8), leafMid); t2.position.y = 6.7; t2.rotation.y = 0.38; g.add(t2);
    const t3 = new THREE.Mesh(new THREE.ConeGeometry(1.55, 2.9, 8), leafMid); t3.position.y = 8.7; t3.rotation.y = 0.82; g.add(t3);
    const t4 = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.4, 7), leafTop); t4.position.y = 10.5; t4.rotation.y = 1.25; g.add(t4);
    for (const lm of [leafDark, leafMid, leafTop]) applyDetail(lm, 'foliage', 0.7, 1);
    disposables.push(barkM, leafDark, leafMid, leafTop);
    return g;
  };
  const instanceOne = async (slug: string, ps: Place[], prio: number) => {
    const root = slug === 'scots-pine' ? makeRealisticPine() : await model(slug, prio); root.updateMatrixWorld(true);
    if (/tree|pine|palm|bush|hedge|shrub/.test(slug) && slug !== 'scots-pine') { const seen = new Set<THREE.Material>(); root.traverse((x: any) => { if (!x.isMesh) return; for (const mm of (Array.isArray(x.material) ? x.material : [x.material]) as THREE.MeshStandardMaterial[]) { if (!mm || seen.has(mm) || !(mm as any).isMeshStandardMaterial) continue; seen.add(mm); if (/leaf|leaves|foliage|canopy|frond|needle|bush|tree/i.test(mm.name || '') || /tree|pine|palm/.test(slug) && !/bark|trunk|wood|stem/i.test(mm.name || '')) applyDetail(mm, 'foliage', 0.8, 0.9); } }); } // gfx upgrade: layered foliage shading try { const wt = fitWindows(slug, root); if (wt.length) winTpl.set(slug, wt); } catch (e) { console.warn('world windows fit', slug, e); }
    const parts = mergeByMaterial(root);
    const rootBox = new THREE.Box3().setFromObject(root);
    const sizeV = rootBox.getSize(new THREE.Vector3());
    const isVehModel = /car|van|taxi|bus|truck|minivan|hatchback|coupe|buggy|cart|motorhome|shuttle|bike|scooter|heli|jet|plane|ambulance|police|fire/i.test(slug);
    const vehLift = isVehModel && rootBox.min.y < 0.01 ? -rootBox.min.y + 0.015 : 0;
    if (vehLift !== 0) { const lm = new THREE.Matrix4().makeTranslation(0, vehLift, 0); for (const pt of parts) pt.local.premultiply(lm); } const small = Math.max(sizeV.x, sizeV.y, sizeV.z) * (ps[0]?.scale ?? 1) < 3.2; const triN = parts.reduce((n, pt) => n + (pt.mesh.geometry.index ? pt.mesh.geometry.index.count : pt.mesh.geometry.getAttribute('position').count) / 3, 0); const heavy = triN > 2500;
    const cl = new Map<string, Place[]>(); for (const p of ps) { const k = `${Math.floor(p.x / CELL)}:${Math.floor(p.z / CELL)}`; const a = cl.get(k) ?? []; a.push(p); cl.set(k, a); }
    const bigCaster = /proc-|house|cottage|lodge|tower|block|diner|garage|shed|building|church|hangar|tank/.test(slug); const tall = /proc-dt-|proc-el-|proc-is-resort|tower|block|skyscraper|lighthouse|hangar|ferry|building|billboard|church|water-tower|jet|ship/.test(slug);
    for (const cp of cl.values()) for (const part of parts) {
      const im = new THREE.InstancedMesh(part.mesh.geometry, part.mesh.material as THREE.Material, cp.length);
      const partMat = part.mesh.material as THREE.MeshStandardMaterial;
      const matName = (partMat?.name || '').toLowerCase();
      const canTint = isVehModel && !partMat?.transparent && !/tire|tyre|rubber|wheel|glass|window|lamp|light|chrome|interior|seat|dash/i.test(matName) && cp.some((p) => (p as any).tint !== undefined);
      const tintCol = new THREE.Color();
      cp.forEach((p, i) => { if ((p as any).inst) (p as any).inst.push([im, i]); TMP_M.compose(TMP_P.set(p.x, p.y ?? 0, p.z), TMP_Q.setFromAxisAngle(UP, p.rotY), TMP_S.setScalar(p.scale)); TMP_M2.multiplyMatrices(TMP_M, part.local); im.setMatrixAt(i, TMP_M2); if (canTint) { tintCol.setHex((p as any).tint ?? 0xffffff); im.setColorAt(i, tintCol); } });
      if (canTint && im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere(); const caster = bigCaster || slug === 'street-lamp'; im.castShadow = caster; im.receiveShadow = true; statics.add(im); const isVeg = /tree|pine|palm|bush|hedge|shrub/.test(slug);
      const fullCount = im.count;
      if (isVeg && spec.foliageDensity < 0.999) im.count = Math.max(1, Math.round(fullCount * spec.foliageDensity));
      cells.push({ slug, mesh: im, fullCount, isVeg, tall, small, caster, heavy, lowMul: /tree|pine|hedge/.test(slug) ? 0.6 : /sedan|dumpster|van|taxi|truck|minivan|hatchback|estate-car|police-car|supercar/.test(slug) ? 0.6 : 1 });
    }
    const mul = tall ? 2.2 : small ? 0.45 : heavy ? 0.65 : 1; cullMulBySlug.set(slug, mul); if (slug === 'street-lamp') { pools.setCullMul(mul); const ga = ((city as any).lampGlow as THREE.Points | undefined)?.geometry.getAttribute('aCullMul') as THREE.BufferAttribute | undefined; if (ga) { (ga.array as Float32Array).fill(mul); ga.needsUpdate = true; } } // t969u: lights cull with their host
  };
  /** stage 3 + 4: props closest to the spawn first (the fetcher is a priority queue: prio = 2 + distance/100 m, far ones 10+), a failed model is skipped, never fatal */
  const neonCity = buildNeonCity(places, DENS, false); scene.add(neonCity.group);
  const streetDetail = buildStreetDetail(places, DENS, nearJunction); scene.add(streetDetail.group);
  disposables.push(neonCity, streetDetail, weather, cockpit);
  // t1173u: Map any static/parked/display/driveway/airport/traffic model slug to a driveable WorldVehicle ID
  const STATIC_VEH_ALIAS: Record<string, string> = {
    supercar: 'sports', 'business-jet': 'jet', 'light-aircraft': 'propplane', 'stealth-fighter': 'fighter',
    'muscle-car': 'muscle', 'electric-gt': 'egt', 'offroad-4x4': 'gwagon', 'family-sedan': 'estate-car',
    'wrecked-sedan': 'hatchback', 'compact-hatchback': 'hatchback', 'luxury-sedan': 'classic-coupe',
    'sports-coupe': 'classic-coupe', 'modern-suv': 'suv', 'luxury-suv': 'gwagon', 'police-sedan': 'police-car',
    'police-suv': 'police-car', 'box-truck': 'delivery-van', 'emergency-vehicle': 'ambulance',
  };
  const parkedVehicleId = (slug: string): string | null => {
    if (WORLD_VEHICLE_BY_ID[slug] && !WORLD_VEHICLE_BY_ID[slug].foot) return slug;
    const mapped = STATIC_VEH_ALIAS[slug];
    return mapped && WORLD_VEHICLE_BY_ID[mapped] ? mapped : null;
  };
  // Register EVERY static vehicle placed anywhere in places (Billionaire Island / Luxury Hills driveway supercars, airport jets, Starter sedans, etc.) as enterable!
  {
    const seenParked = new Set<Place>(parkedCars);
    for (const [slug, arr] of places.entries()) {
      if (!parkedVehicleId(slug)) continue;
      for (const p of arr) {
        if (seenParked.has(p)) continue;
        seenParked.add(p);
        if (!(p as any).inst) (p as any).inst = [];
        parkedCars.push(p);
      }
    }
  }
  const instanceAll = () => { const ent = [...places.entries()].map(([slug, ps]) => ({ slug, ps, d: distOf(ps) })).sort((a, b) => a.d - b.d); const nearR = fetcher.profile().nearRadius;
    const run = (e: { slug: string; ps: Place[]; d: number }) => instanceOne(e.slug, e.ps, e.d <= nearR ? 2 + Math.floor(e.d / 100) : 10 + Math.min(15, Math.floor(e.d / 200))).catch((err) => { console.warn('world model skipped', e.slug, err); failedModels.push(e.slug); }).then(() => tick());
    goalN = doneN + ent.filter((e) => e.d <= nearR).length + 3; const near = Promise.all(ent.filter((e) => e.d <= nearR).map(run)).then(() => { nearMs = performance.now() - t0; });
    const far = Promise.all(ent.filter((e) => e.d > nearR).map(run));
    return { near, far }; };

  // ---- the player's vehicle (+ rider / on-foot runner) + a soft contact shadow
  const carRoot = new THREE.Group(); scene.add(carRoot);
  const blobC = document.createElement('canvas'); blobC.width = blobC.height = 64; { const x = blobC.getContext('2d')!; const g = x.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  const blobT = new THREE.CanvasTexture(blobC); const blobM = new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }); const blobG = new THREE.PlaneGeometry(1, 1); blobG.rotateX(-Math.PI / 2);
  const blob = new THREE.Mesh(blobG, blobM); blob.renderOrder = 2; scene.add(blob); disposables.push(blobT, blobM, blobG);
  const runnerBlobM = createContactShadowMat(0.56, -6);
  const runnerBlob = new THREE.Mesh(blobG, runnerBlobM); runnerBlob.scale.set(1.05, 1, 1.05); runnerBlob.renderOrder = 2; runnerBlob.visible = false; scene.add(runnerBlob); disposables.push(runnerBlobM);
  const head = new THREE.SpotLight(0xfff0d0, 0, 55, 0.44, 0.85, 1.6); head.position.set(0, 0.72, -2.05); head.target.position.set(0, -0.9, -18); carRoot.add(head, head.target);
  let car: THREE.Object3D | null = null; let veh: WorldVehicle = WORLD_VEHICLE_BY_ID[o.vehicle] ?? WORLD_VEHICLE_BY_ID[DEFAULT_WORLD_VEHICLE];
  let wheels: { o: THREE.Object3D; front: boolean; r: number; axle: THREE.Vector3; up: THREE.Vector3; fwd: THREE.Vector3; idx: number }[] = []; let spins: { o: THREE.Object3D; axis: 'x' | 'y' | 'z'; rate: number }[] = []; let carR = 1.6; let carHalfW = 0.9, carLen = 4.2, carW = 1.8, carD = 4.2; let wheelSpin = 0; let thrusters: THREE.Object3D[] = [];
  let vehToken = 0;
  /** driver hip point in the car frame (x right, y up from the wheels' ground, z toward the rear): per-vehicle where measured, else from the body's box (left-hand drive) */
  const DRIVER: Record<string, { x: number; y: number; z: number }> = { 'golf-cart': { x: -0.3, y: 0.72, z: 0.25 }, 'kei-van': { x: -0.38, y: 0.78, z: -0.55 }, 'pickup-truck': { x: -0.42, y: 0.95, z: -0.1 }, 'city-bus': { x: -0.8, y: 1.3, z: -4.2 } };
  let driverRig: RigAssets | null = null; let drvBaked: ReturnType<typeof bakeSeated>[] = []; let exitActor: ExitActor | null = null;
  const DRIVER_OUTFITS: Outfit[] = [{ jacket: '#2f4a7a', pants: '#2c3038', shoe: '#1d1d1f', hair: '#3a2a1e', skin: '#d2a27f' }, { jacket: '#8a3b2d', pants: '#4a4a52', shoe: '#3a2a20', hair: '#141414', skin: '#8d5a3b' }];
  let qaFrozen = false; // QA only: hold traffic + the hop-out actor still while a slow software-GL screenshot is taken
  let pelvisNode: THREE.Object3D | null = null; const sitOff = new THREE.Vector3(0, 0, 0);
  let nearReady = false; let badSteps = 0, failsafeN = 0; let lastGood: { x: number; y: number; z: number } | null = null;
  let headMeasured = false; const TMP_O = new THREE.Vector3(), TMP_E = new THREE.Euler();
  let seatCache: { id: string; s: { x: number; y: number; z: number; z0: number; rec: number; sc: number; roof: number | null; done: boolean; warm: number; iter: number; gap: number | null } } | null = null;
  /** t979u: the seated driver is fitted to the car's real cabin: probe the roof (ray down through the body at the head's spot) and lower the
   * pelvis toward the floor, then recline (<= 0.45 rad, like a supercar seat), then scale (>= 0.8) until the head clears the roof lining */
  const SEAT_RAY = new THREE.Raycaster(); SEAT_RAY.camera = camera; // sprites (lamp glows) need a camera to raycast
  let headH = 0.86; // seated head-top above the pelvis (measured from the rig when known)
  const roofAt = (x: number, z: number, above: number, highest = false): number | null => { if (!car) return null; carRoot.updateMatrixWorld(true); const top = carH0 + 1.5;
    const o = carRoot.localToWorld(new THREE.Vector3(x, top, z)), d = carRoot.localToWorld(new THREE.Vector3(x, top - 1, z)).sub(o).normalize(); SEAT_RAY.set(o, d); SEAT_RAY.far = top + 0.5;
    const hits = SEAT_RAY.intersectObject(car, true).filter((h) => (h.object as THREE.Mesh).isMesh && h.object.visible && !/wheel|tire|rim|glow|lamp|decal/i.test(h.object.name + (h.object.parent?.name ?? '')));
    let best: number | null = null; for (const h of hits) { const ly = carRoot.worldToLocal(h.point.clone()).y; if (ly > above && (best === null || (highest ? ly > best : ly < best))) best = ly; } return best; };
  /** t979u (robust): measure the REAL posed head/hair (skinned vertices of the top of the rig) against the car's real roof surface over the head
   * (5 rays down through the body) and require >= 9 cm of clear gap: lower the pelvis, then recline, then scale down, re-measured each frame */
  const fitIdx = new Map<THREE.SkinnedMesh, Uint32Array>(); const FV = new THREE.Vector3(), FC = new THREE.Vector3();
  const fitDriver = () => { const s = seatCache?.s; if (!s || !car) return; s.warm++; if (s.warm === 150 && s.done) { s.done = false; s.iter = Math.min(s.iter, 18); } if (s.done || s.warm < 24) return;
    runner!.root.updateMatrixWorld(true); carRoot.updateMatrixWorld(true); let top = -1e9; const tops: THREE.Vector3[] = [];
    runner!.root.traverse((n) => { const m = n as THREE.SkinnedMesh; if (!m.isSkinnedMesh || !m.geometry?.attributes?.position || !m.visible) return; let idx = fitIdx.get(m);
      if (!idx) { const pa = m.geometry.attributes.position; let lo = 1e9, hi = -1e9; for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); if (y < lo) lo = y; if (y > hi) hi = y; } const th = lo + (hi - lo) * 0.62; const a: number[] = []; for (let i = 0; i < pa.count; i++) if (pa.getY(i) >= th) a.push(i); idx = Uint32Array.from(a); fitIdx.set(m, idx); }
      for (let k = 0; k < idx.length; k++) { m.getVertexPosition(idx[k], FV); FV.applyMatrix4(m.matrixWorld); if (FV.y > top) top = FV.y; if (FV.y > top - 0.9) tops.push(FV.clone()); } });
    if (top < -1e8) return; const near = tops.filter((p) => p.y > top - 0.28); FC.set(0, 0, 0); for (const p of near) FC.add(p); FC.divideScalar(Math.max(1, near.length));
    const lc = carRoot.worldToLocal(FC.clone()); const ltop = carRoot.worldToLocal(new THREE.Vector3(FC.x, top, FC.z)).y;
    const rs = [[0, 0], [0.14, 0], [-0.14, 0], [0, 0.14], [0, -0.14]].map(([dx, dz]) => roofAt(lc.x + dx, lc.z + dz, ltop - 0.3, true)).filter((v): v is number => v !== null); // OUTER roof surface (the highest hit): seats / dash below the head are not a roof
    if (!rs.length) { s.done = true; s.gap = null; (globalThis as any).__driverFit = { id: veh.id, open: true, y: s.y, rec: s.rec, sc: s.sc }; return; }
    const gap = Math.min(...rs) - 0.05 - ltop; s.gap = gap; (globalThis as any).__driverFit = { id: veh.id, gap, roof: Math.min(...rs), headTop: ltop, y: s.y, rec: s.rec, sc: s.sc, iter: s.iter };
    const want = 0.09; if (gap >= want - 0.004) { s.done = true; return; } if (++s.iter > 40) { s.done = true; return; }
    let need = want - gap; const dy = Math.min(need, Math.max(0, s.y - 0.16)); s.y -= dy; need -= dy;
    if (need > 0.004) { if (s.rec < 0.62) { s.rec = Math.min(0.62, s.rec + 0.07); s.z = s.z0 + s.rec * 0.25; } else { const h = Math.max(0.4, ltop - (s.y - 0.0)); s.sc = Math.max(0.7, s.sc * (1 - need / h)); } } };
  const driverSeat = () => { if (seatCache?.id === veh.id) return seatCache.s; try { return driverSeatFit(); } catch (e) { console.warn('driver seat', e); const f = { x: -carHalfW * 0.42, y: Math.min(0.95, Math.max(0.45, carH0 * 0.36)), z: carLen * 0.05, z0: carLen * 0.05, rec: 0, sc: 1, roof: null, done: true, warm: 0, iter: 0, gap: null }; seatCache = { id: veh.id, s: f }; return f; } };
  const driverSeatFit = () => { const s0 = DRIVER[veh.id] ?? { x: -carHalfW * 0.42, y: Math.min(0.95, Math.max(0.45, carH0 * 0.36)), z: carLen * 0.05 };
    let y = s0.y, rec = 0, sc = 1; const roofs = [-0.25, -0.05, 0.15].map((dz) => roofAt(s0.x, s0.z + dz, s0.y + 0.6)).filter((v): v is number => v !== null);
    if (roofs.length) { const lining = Math.min(...roofs) - 0.1; const minY = Math.max(0.22, s0.y - 0.35);
      if (y + headH > lining) y = Math.max(minY, lining - headH);
      if (y + headH > lining) rec = Math.min(0.45, Math.acos(Math.max(0, Math.min(1, (lining - y) / headH))));
      if (y + headH * Math.cos(rec) > lining) sc = Math.max(0.8, (lining - y) / (headH * Math.cos(rec))); }
    const s = { x: s0.x, y, z: s0.z + rec * 0.25, z0: s0.z, rec, sc, roof: roofs.length ? Math.min(...roofs) : null, done: false, warm: 0, iter: 0, gap: null as number | null }; seatCache = { id: veh.id, s }; (globalThis as any).__driverFit = { id: veh.id, ...s, headH }; return s; };
  // a never-empty fallback so a failed car download can't leave the player with no vehicle (a plain, honest placeholder)
  const placeholderCar = () => { const g = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.7, 4.2), new THREE.MeshStandardMaterial({ color: '#8d99ae', roughness: 0.6 })); body.position.y = 0.65;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 2), new THREE.MeshStandardMaterial({ color: '#2b2d42', roughness: 0.3 })); cab.position.set(0, 1.25, 0.1); g.add(body, cab); disposables.push(body.geometry, cab.geometry, body.material as any, cab.material as any); return g; };
  // t945u police light bar: two emissive lamps (red / blue) + additive glow cards that flash in a wig-wag pattern
  let siren = 0; let lightBar: { red: THREE.MeshStandardMaterial; blue: THREE.MeshStandardMaterial; gr: THREE.MeshBasicMaterial; gb: THREE.MeshBasicMaterial } | null = null;
  function buildLightBar(holder: THREE.Object3D, kind: 'police' | 'fire' | 'ambulance') {
    holder.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(holder).applyMatrix4(holder.matrixWorld.clone().invert()); const c = bb.getCenter(new THREE.Vector3()); const sz = bb.getSize(new THREE.Vector3()); // holder-local box
    const g = new THREE.Group(); g.position.set(c.x, bb.max.y - 0.2, c.z); g.userData.keep = true; // lamps overlay the model's own roof bar
    // t949 fix: the fire truck's highest point is its ladder, so a bar at the bbox top sat inside / behind the ladder and could not be
    // seen: put it ON the cab roof (top of the front 28% of the body, measured from the vertices) plus a second bar at the rear top
    let rearBar: THREE.Group | null = null;
    if (kind === 'fire') { const inv = holder.matrixWorld.clone().invert(); const M = new THREE.Matrix4(), V = new THREE.Vector3(); let cabTop = -1e9, rearTop = -1e9; const zf = bb.max.z - sz.z * 0.28, zr = bb.min.z + sz.z * 0.12;
      holder.traverse((m: any) => { if (!m.isMesh || !m.geometry) return; M.multiplyMatrices(inv, m.matrixWorld); const pa = m.geometry.getAttribute('position'); for (let i = 0; i < pa.count; i += 2) { V.fromBufferAttribute(pa, i).applyMatrix4(M); if (V.z > zf) cabTop = Math.max(cabTop, V.y); else if (V.z < zr) rearTop = Math.max(rearTop, V.y); } });
      if (cabTop > -1e8) g.position.set(c.x, cabTop + 0.01, bb.max.z - sz.z * 0.17); if (rearTop > -1e8) { rearBar = new THREE.Group(); rearBar.position.set(c.x, rearTop + 0.01, bb.min.z + sz.z * 0.05); rearBar.userData.keep = true; } }
    const mk = (col: number) => new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.2, roughness: 0.3, transparent: true, opacity: 0.92 });
    const red = mk(0xff2030), blue = mk(kind === 'police' ? 0x2050ff : 0xf4f6ff); /* fire / ambulance: red + white */ const w = sz.x * 0.27;
    const glowTex = sharedGlow(); void (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(cv); })();
    const gm = (col: number) => new THREE.MeshBasicMaterial({ color: col, map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const gr = gm(0xff2a3a), gb = gm(kind === 'police' ? 0x3a66ff : 0xffffff);
    for (const [mat, glow, sx] of [[red, gr, 1], [blue, gb, -1]] as const) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(w, 0.13, 0.26), mat); lamp.position.set(sx * w * 0.55, 0.14, 0); g.add(lamp);
      const card = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: (glow as any).color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 })); card.scale.setScalar(kind === 'fire' ? 3.2 : 2.4); card.position.copy(lamp.position); card.position.y += 0.05; g.add(card); (glow as any).__sprite = card.material;
      if (rearBar) { const l2 = lamp.clone(); rearBar.add(l2); const c2 = new THREE.Sprite(card.material); c2.scale.copy(card.scale); c2.position.copy(card.position); rearBar.add(c2); }
    }
    if (rearBar) holder.add(rearBar);
    holder.add(g); return { red, blue, gr, gb };
  }
  // t953u BRAKE LIGHTS: two additive glow cards at the rear corners (every model) + the model's own red lamp materials (if named), bright
  // while you are not driving forward (joystick released / pulled back / holding at a stop), dim tail-lights at night, dark when smashed
  const TAIL_RE = /lamp_red|tail_lamp|lens_red|_red$|^red$|^tail$/i;
  /** t966u: per-model tail-lamp fit for models without a red-lamp material (fractions of the holder bbox: x = +-half-width
   * share, y = height share from the bottom; w/h in m). Boards / bikes / kick scooters have no tail lamps at all. */
  const TAIL_FIT: Record<string, { x: number; y: number; w: number; h: number } | null> = {
    'golf-cart': { x: 0.34, y: 0.3, w: 0.1, h: 0.06 }, 'electric-gt': { x: 0.36, y: 0.52, w: 0.16, h: 0.05 }, 'ambulance': { x: 0.4, y: 0.3, w: 0.1, h: 0.1 },
    'police-car': { x: 0.36, y: 0.42, w: 0.14, h: 0.06 }, 'fire-truck': { x: 0.4, y: 0.25, w: 0.12, h: 0.1 },
    'street-skateboard': null, 'pintail-longboard': null, 'road-bicycle': null, 'city-bicycle': null, 'electric-kick-scooter': null, 'casual-walker': null };
  /** the model's real tail-lamp positions: vertices of its red-lamp materials, split left / right, rear-facing part only (holder-local) */
  function tailLampSpots(holder: THREE.Object3D, inv: THREE.Matrix4, bb: THREE.Box3) { const pts: THREE.Vector3[] = []; const M = new THREE.Matrix4(), v = new THREE.Vector3();
    holder.traverse((m: any) => { if (!m.isMesh || m.isInstancedMesh) return; const mt = Array.isArray(m.material) ? m.material[0] : m.material; if (!mt || !TAIL_RE.test(mt.name ?? '')) return; M.multiplyMatrices(inv, m.matrixWorld); const pa = m.geometry.getAttribute('position'); const step = Math.max(1, Math.floor(pa.count / 400));
      for (let i = 0; i < pa.count; i += step) { v.fromBufferAttribute(pa, i).applyMatrix4(M); pts.push(v.clone()); } });
    if (pts.length < 4) return []; const minZ = Math.min(...pts.map((p) => p.z)); if (minZ > bb.min.z + (bb.max.z - bb.min.z) * 0.25) return [];
    const out: { x: number; y: number; z: number; w: number; h: number }[] = []; for (const sgn of [-1, 1]) { const ps = pts.filter((p) => Math.sign(p.x) === sgn && p.z < minZ + 0.3); if (ps.length < 2) continue; const b = new THREE.Box3().setFromPoints(ps); const c = b.getCenter(new THREE.Vector3()); const s2 = b.getSize(new THREE.Vector3()); out.push({ x: c.x, y: c.y, z: b.min.z, w: Math.min(0.6, Math.max(0.12, s2.x)), h: Math.min(0.5, Math.max(0.08, s2.y)) }); }
    return out; }
  let glowT: THREE.Texture | null = null; function sharedGlow() { if (glowT) return glowT; const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x = cv.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); glowT = new THREE.CanvasTexture(cv); return glowT; }
  let brakeL: { glow: THREE.MeshBasicMaterial; core: THREE.MeshBasicMaterial; rev: THREE.MeshBasicMaterial; mats: THREE.MeshStandardMaterial[] } | null = null; let brakeK = 0; let dmgTail = false;
  function buildBrakeLights(holder: THREE.Object3D, modelId = '') {
    holder.updateMatrixWorld(true); const inv = holder.matrixWorld.clone().invert(); const bb = new THREE.Box3().setFromObject(holder).applyMatrix4(inv); const sz = bb.getSize(new THREE.Vector3());
    const lamps = tailLampSpots(holder, inv, bb); // holder-local (model faces +Z: rear = min z)
    const g = new THREE.Group(); g.name = 'brake-lights'; g.userData.keep = true;
    const glow = new THREE.MeshBasicMaterial({ color: 0xff1a10, map: sharedGlow(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const core = new THREE.MeshBasicMaterial({ color: 0xff2010, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
    // t966u: models without lamp materials get a small per-model lens (no glow sprite at all); boards / bikes get nothing
    const fit = modelId in TAIL_FIT ? TAIL_FIT[modelId] : { x: 0.36, y: 0.42, w: 0.12, h: 0.06 };
    const raw = lamps.length ? lamps : fit ? [-1, 1].map((sx) => ({ x: sx * sz.x * fit.x, y: bb.min.y + sz.y * fit.y, z: bb.min.z, w: fit.w, h: fit.h })) : [];
    // t975u: every lamp sits FLUSH on the real rear body panel: a ray from behind (holder-local +Z) finds the panel at the lamp's x/y, the lens
    // takes that surface's orientation; left/right are mirrored (same height / spacing / depth); no lamp ever floats at the bbox rear plane
    const meshes: THREE.Mesh[] = []; holder.traverse((m: any) => { if (m.isMesh && !m.isInstancedMesh && !m.userData?.keep && m.visible !== false) meshes.push(m); });
    const ray = new THREE.Raycaster(); const hq = holder.getWorldQuaternion(new THREE.Quaternion()); const hqi = hq.clone().invert(); const len = sz.z;
    const panel = (x: number, y: number): { z: number; n: THREE.Vector3 } | null => {
      for (const [dx, dy] of [[0, 0], [0, 0.04], [0, -0.04], [0, 0.09], [0, -0.09], [-Math.sign(x) * 0.05, 0], [-Math.sign(x) * 0.1, 0], [0, 0.15]] as const) {
        const o = holder.localToWorld(new THREE.Vector3(x + dx, y + dy, bb.min.z - 2)); const d = new THREE.Vector3(0, 0, 1).applyQuaternion(hq); ray.set(o, d); ray.far = len * 0.45 + 2;
        const h = ray.intersectObjects(meshes, false).find((q) => q.face); if (!h || !h.face) continue; const n = h.face.normal.clone().transformDirection(h.object.matrixWorld).applyQuaternion(hqi).normalize();
        if (n.z > -0.35) continue; return { z: holder.worldToLocal(h.point.clone()).z, n }; }
      return null; };
    let spots: { x: number; y: number; z: number; w: number; h: number; n: THREE.Vector3 }[] = [];
    if (raw.length) { const ax = raw.reduce((a, l) => a + Math.abs(l.x), 0) / raw.length, ay = raw.reduce((a, l) => a + l.y, 0) / raw.length; const w = Math.max(...raw.map((l) => l.w)), h = Math.max(...raw.map((l) => l.h));
      const sides = [-1, 1].map((sx) => panel(sx * ax, ay)); const zs = sides.filter(Boolean).map((p) => p!.z); const zAvg = zs.length ? zs.reduce((a, b) => a + b, 0) / zs.length : bb.min.z;
      spots = [-1, 1].map((sx, k) => { const p = sides[k] ?? sides[1 - k]; const n = p ? new THREE.Vector3(p.n.x * (sides[k] ? 1 : -1), p.n.y, p.n.z) : new THREE.Vector3(0, 0, -1); return { x: sx * ax, y: ay, z: p ? (sides[k] ? p.z : zAvg) : zAvg, w, h, n }; }); }
    const face = (m: THREE.Object3D, l: { x: number; y: number; z: number; n: THREE.Vector3 }, out: number) => { m.position.set(l.x + l.n.x * out, l.y + l.n.y * out, l.z + l.n.z * out); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), l.n); };
    for (const l of spots) { if (lamps.length) { const card = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(0.55, Math.max(0.26, l.w * 1.5)), Math.min(0.4, Math.max(0.18, l.h * 1.5))), glow); face(card, l, 0.03); g.add(card); }
      else { const lens = new THREE.Mesh(new THREE.PlaneGeometry(l.w, l.h), core); face(lens, l, 0.012); g.add(lens); } }
    // t961u: reversing lamps (small white cards inboard of the tail lamps), lit only while backing up; t975u: flush on the panel too
    const rev = new THREE.MeshBasicMaterial({ color: 0xfff4e6, map: sharedGlow(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    for (const l of spots) { const p = panel(l.x * 0.62, l.y - 0.05); const rl = { x: l.x * 0.62, y: l.y - 0.05, z: p ? p.z : l.z, n: p ? p.n : l.n }; const card = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.16), rev); face(card, rl, 0.02); g.add(card); }
    (globalThis as any).__tailSpots = spots.map((l) => ({ x: +l.x.toFixed(3), y: +l.y.toFixed(3), z: +l.z.toFixed(3), n: [+l.n.x.toFixed(2), +l.n.y.toFixed(2), +l.n.z.toFixed(2)], minZ: +bb.min.z.toFixed(3) }));
    holder.add(g); const mats: THREE.MeshStandardMaterial[] = [];
    holder.traverse((m: any) => { if (!m.isMesh) return; const list = Array.isArray(m.material) ? m.material : [m.material]; list.forEach((mt: any, i: number) => { if (mt?.isMeshStandardMaterial && TAIL_RE.test(mt.name)) { const c = mt.clone(); c.emissive = new THREE.Color(0xff1408); c.emissiveIntensity = 0.05; mats.push(c); if (Array.isArray(m.material)) m.material[i] = c; else m.material = c; } }); });
    return { glow, core, rev, mats };
  }
  const bst = newBrakeState();
  function tickBrakeLights(dt: number, driving: boolean) {
    if (!brakeL) return; const thr = input.throttle, v = cur.speed;
    // t954u: lit only while ACTUALLY slowing on purpose: pulling back against the motion, or a real deceleration (> 1.6 m/s2, e.g. a hit);
    // coasting at speed (rolling drag ~1 m/s2), idling at a stop and accelerating keep them off
    // t966u: a real pull-back (past a 0.35 deadzone, held 0.12 s) against the motion, or a hard deceleration (> 3.2 m/s2, e.g. a hit)
    // with no throttle; joystick wobble, coasting and slopes (gravity < ~2.5 m/s2 on our steepest roads) never light them
    const braking = brakeStep(bst, thr, v, dt, driving);
    brakeK += ((braking ? 1 : 0) - brakeK) * Math.min(1, dt * (braking ? 20 : 8)); const qb = (globalThis as any).__qaBrakeHold; const k = dmgTail ? 0 : IS_PREVIEW && typeof qb === 'number' ? qb : brakeK; (globalThis as any).__brakeLogic = { braking, brakeK, thr, v, ...bst };
    // running lights at night: a very dim, small red (lens / lamp material only), no halo; the halo is brake-only
    const run = driving && !dmgTail ? nightK : 0;
    brakeL.rev.opacity = driving && v < -0.3 && !dmgTail ? 0.85 : 0; brakeL.glow.opacity = k * 0.7; brakeL.core.opacity = Math.min(1, 0.16 * run + k); for (const m of brakeL.mats) m.emissiveIntensity = dmgTail ? 0 : 0.05 + 0.3 * run + 3.2 * k;
  }
  function tickLightBar(now: number) {
    if (!lightBar) return; const on = siren > 0; const ph = Math.floor(now / 95) % 10; // wig-wag: red 0..4 (double strobe), blue 5..9
    const rOn = on && (ph === 0 || ph === 2 || ph === 3), bOn = on && (ph === 5 || ph === 7 || ph === 8);
    lightBar.red.emissiveIntensity = rOn ? 6 : 0.15; lightBar.blue.emissiveIntensity = bOn ? 6 : 0.15;
    const gk = 0.35 + 0.65 * nightK; ((lightBar.gr as any).__sprite as THREE.SpriteMaterial).opacity = rOn ? gk : 0; ((lightBar.gb as any).__sprite as THREE.SpriteMaterial).opacity = bOn ? gk : 0;
  }
  /** enter-vehicle look: the street / parked / traffic model slug (+ paint tint) the player walked up to; the driven car must show exactly that */
  type DriveLook = { slug: string; tint?: number };
  let driveLook: DriveLook | null = null; let nextLook: DriveLook | null | undefined = undefined;
  async function setVehicle(id: string) {
    const v = WORLD_VEHICLE_BY_ID[id]; if (!v) return; const tok = ++vehToken;
    const look: DriveLook | null = nextLook === undefined ? null : nextLook; nextLook = undefined; driveLook = look; cur.spool = 0; cur.roll = 0; cur.pitch = 0; input.climb = 0; parkedAir = false; // t967u
    if (v.foot) { if (car) { carRoot.remove(car); car = null; } veh = v; wheels = []; spins = []; thrusters = []; carRoot.visible = false; blob.visible = false; footOnly = true; if (mode === 'drive') { mode = 'foot'; copyCar(parked, cur); } hasParked = false; return; }
    let inner: THREE.Object3D;
    activeBoatRig = null;
    if (isBoatId(v.id)) { activeBoatRig = createBoatMesh(v.id); inner = activeBoatRig.root; }
    else if (v.file === 'proc:chinook') inner = buildChinook();
    else if (isProcFleetId(v.id)) inner = await loadProcFleetMesh(v.id, fleetGlbLoader); else { try { inner = (look ? await model(look.slug, 0) : await (v.source === 'rr' ? loadAt(`${roadBase}models/${v.file}`, `rr:${v.file}`, 0) : model(v.id, 0))).clone(true); } catch (e) { console.warn('world vehicle', v.id, e); failedModels.push(v.id); say('Car model could not load: using a placeholder'); inner = placeholderCar(); } }
    if (tok !== vehToken) return;
    const holder = new THREE.Group(); const b = inner;
    if (v.stretch) { b.traverse((n: any) => { if (n.isMesh && !/wheel|caliper|brake|tire|rim/i.test(n.name) && !/wheel_/i.test(n.parent?.name || '')) { n.scale.z *= v.stretch!; n.position.z *= v.stretch!; } }); ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].forEach((nm) => { const x = b.getObjectByName(nm); if (x) x.position.z *= v.stretch!; }); }
    if (v.rot) b.rotation.set(v.rot[0], v.rot[1], v.rot[2]); if (v.scale) b.scale.multiplyScalar(v.scale);
    b.traverse((m: any) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; if (v.fly && /^gear_|gear_/.test(m.name + (m.parent?.name ?? ''))) m.visible = false;
      const mats = Array.isArray(m.material) ? m.material : [m.material];
      const meshLabel = (m.name || '') + ' ' + (m.parent?.name || '');
      const isWheel = /wheel|tire|tyre|rubber|interior|seat|dash/i.test(meshLabel);
      const isGlass = /glass|window|windshield/i.test(meshLabel);
      if (isGlass) {
        for (let mi = 0; mi < mats.length; mi++) {
          const mt = mats[mi];
          if (mt && mt.isMeshStandardMaterial) {
            const gm = new THREE.MeshPhysicalMaterial({ color: mt.color?.clone() ?? new THREE.Color(0x0b1524), roughness: 0.04, metalness: 0.12, clearcoat: 1.0, clearcoatRoughness: 0.03, envMapIntensity: 2.1, transparent: true, opacity: Math.min(mt.opacity ?? 0.65, 0.72) });
            if (Array.isArray(m.material)) m.material[mi] = gm; else m.material = gm;
          }
        }
      } else if (!isWheel) {
        for (let mi = 0; mi < mats.length; mi++) {
          const mt = mats[mi];
          if (mt && !mt.transparent && !mt.userData?.preserveFinish && mt.roughness !== undefined && !/tire|rubber|glass|lamp|light/i.test(mt.name || '')) {
            if (mt.isMeshStandardMaterial && !mt.isMeshPhysicalMaterial) {
              const pm = new THREE.MeshPhysicalMaterial({
                color: mt.color?.clone() ?? new THREE.Color(0xffffff),
                map: mt.map ?? null,
                normalMap: mt.normalMap ?? null,
                roughnessMap: mt.roughnessMap ?? null,
                metalnessMap: mt.metalnessMap ?? null,
                roughness: Math.min(mt.roughness, 0.20),
                metalness: Math.max(mt.metalness ?? 0, 0.58),
                clearcoat: 1.0,
                clearcoatRoughness: 0.06,
                envMapIntensity: Math.max(mt.envMapIntensity ?? 1, 1.75),
              });
              pm.name = mt.name;
              if (Array.isArray(m.material)) m.material[mi] = pm; else m.material = pm;
            } else {
              mt.roughness = Math.min(mt.roughness, 0.20);
              mt.metalness = Math.max(mt.metalness ?? 0, 0.58);
              mt.envMapIntensity = Math.max(mt.envMapIntensity ?? 1, 1.75);
              if ('clearcoat' in mt) { mt.clearcoat = 1.0; mt.clearcoatRoughness = 0.06; }
            }
          }
        }
      } } });
    b.traverse((n: any) => { if (v.fly && /^gear_/.test(n.name)) n.visible = false; });
    holder.add(b); if (!isBoatId(v.id)) holder.rotation.y = Math.PI; // GLB models face +Z; procedural boats already face -Z
    // Grounding fix: shift vehicle model vertically so tire bottoms (min.y) sit cleanly on top of road/ground with zero sinking
    holder.updateMatrixWorld(true);
    const groundBB = new THREE.Box3().setFromObject(b);
    if (!isBoatId(v.id) && Number.isFinite(groundBB.min.y)) { b.position.y -= groundBB.min.y - 0.015; }
    lightBar = null; siren = 0; try { audio.siren(null); } catch { /* audio not created yet */ }
    if (car) await renderer.compileAsync(holder, camera, scene).catch(() => undefined);
    if (tok !== vehToken) return;
    if (car) carRoot.remove(car); veh = v; car = holder; carRoot.add(holder);
    // borrowed street cars keep their own factory look (never the player's saved paint / spoiler for the aliased vehicle id)
    if (!look) { try { const cst = loadVehicleCustom(v.id); applyVehicleCustomization(holder, v.fly || isBoatId(v.id) ? { ...cst, spoiler: false, underglow: v.fly ? null : cst.underglow } : cst); } catch {} } // t1202u: no GT spoiler wing on helicopters / aircraft / boats
    if (!v.fly && !v.foot && !v.rider) { try { holder.userData._lightRig = attachVehicleLightRig(holder, 1); } catch {} } carRoot.visible = true; blob.visible = true; footOnly = false; hasParked = true;
    { holder.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(holder); const tmp = new THREE.Vector3(); bb.getSize(tmp); carH0 = Math.max(0.6, tmp.y); }
    wheels = []; thrusters = []; spins = [];
    // t944u: each wheel turns on a PIVOT at its own centre (no orbiting / detaching when the node's origin is off-centre) whose axes are the CAR's:
    // steer = yaw about the car's up, spin = roll about the car's axle; the node's own rest rotation is kept untouched underneath
    holder.updateMatrixWorld(true); const hq = holder.getWorldQuaternion(new THREE.Quaternion()).invert();
    for (const n of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) { const w = holder.getObjectByName(n); if (!w || !w.parent) continue; const bb = new THREE.Box3().setFromObject(w); const ctr = bb.getCenter(new THREE.Vector3());
      const piv = new THREE.Group(); piv.name = n + '_pivot'; w.parent.add(piv); piv.position.copy(w.parent.worldToLocal(ctr.clone())); piv.updateMatrixWorld(true); piv.attach(w);
      const pq = hq.clone().multiply(w.parent === piv ? piv.parent!.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()); const inv = pq.clone().invert();
      const axle = new THREE.Vector3(1, 0, 0).applyQuaternion(inv).normalize(), up = new THREE.Vector3(0, 1, 0).applyQuaternion(inv).normalize();
      const sz = bb.getSize(new THREE.Vector3()); wheels.push({ o: piv, front: n.includes('F'), r: Math.max(0.15, Math.max(sz.y, Math.min(sz.x, sz.z)) / 2), axle, up, fwd: new THREE.Vector3().crossVectors(axle, up).normalize(), idx: ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].indexOf(n) }); }
    for (const n of ['thruster_FL', 'thruster_FR', 'thruster_RL', 'thruster_RR']) { const t = holder.getObjectByName(n); if (t) thrusters.push(t); }
    for (const s of v.spin ?? []) { if (/^wheel_[FR][LR]$/.test(s.name)) continue; const n = holder.getObjectByName(s.name); if (n) spins.push({ o: n, axis: s.axis, rate: s.rate }); }
    const bb = new THREE.Box3(); { // body-only bounds: skip attached light fixtures (beams / brake glows) so the contact shadow never stretches
      holder.updateMatrixWorld(true); const inv = new THREE.Matrix4().copy(holder.matrixWorld).invert(); const rel = new THREE.Matrix4(); const tb = new THREE.Box3();
      holder.traverse((o: any) => { if (!o.isMesh || !o.geometry) return; for (let q: any = o; q && q !== holder; q = q.parent) if (q.userData?.attachedFixture) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); if (!o.geometry.boundingBox) return; rel.multiplyMatrices(inv, o.matrixWorld); tb.copy(o.geometry.boundingBox).applyMatrix4(rel); bb.union(tb); });
      if (bb.isEmpty()) bb.setFromObject(holder); }
    const sz = bb.getSize(TMP_S); carR = Math.max(0.5, Math.min(sz.x, sz.z) * 0.5, v.fly ? 1.4 : 0.5); carHalfW = Math.max(0.5, Math.min(sz.x, sz.z) / 2); carLen = Math.max(sz.x, sz.z); carW = Math.max(1.0, sz.x); carD = Math.max(1.0, sz.z); blob.scale.set(Math.min(sz.x * 1.5, 6), 1, Math.min(sz.z * 1.25, 16));
    dmgVis = v.fly ? null : createDamageVisual(holder, carRoot); placeDecals(); // replays saved dents / parts / glass before the brake-light module clones the lamp materials
    brakeL = v.fly ? null : buildBrakeLights(holder, (v.file || '').split('/').pop()!.replace(/\.glb$/, '')); brakeK = 0;
    if (v.emergency) lightBar = buildLightBar(holder, v.emergency); // after the size probes (its glow cards would inflate the bbox)
    if (mode === 'foot' && !hasParkedSet) { /* keep */ }
  }
  let footOnly = false, hasParked = true, hasParkedSet = false; void hasParkedSet; let parkedAir = false;
  const NO_INPUT = { throttle: 0, steer: 0, climb: 0, boosting: false };
  /** t972u: an abandoned aircraft descends safely (helicopter: steady 3.5 m/s settle; plane: shallow glide then a braked roll-out) */
  const tickParkedAir = (dt: number) => { if (!parkedAir || mode !== 'foot' || !flies(veh)) return; const lo = groundAt(parked.x, parked.z, parked.y) + 0.7; /* t1041u: deck-aware: an abandoned aircraft settles ON a roof, not through it */ const grounded = parked.y <= lo + 0.05;
    NO_INPUT.climb = grounded ? 0 : -0.5; NO_INPUT.throttle = grounded ? -1 : 0; stepFlight(parked, veh, NO_INPUT, dt, lo, 480);
    if (grounded && Math.abs(parked.speed) < 0.05) { parked.speed = 0; parked.vy = 0; parked.roll = 0; parked.pitch = 0; parkedAir = false; } };

  // ---- input
  const input: DriveInput = newInput(); const keys = new Set<string>(); const cleanups: (() => void)[] = [];
  let camMode: CamMode = o.camera ?? 'regular'; let wasFP = false;
  const cycleCam = (): CamMode => { camMode = CAM_ORDER[(CAM_ORDER.indexOf(camMode) + 1) % 3]; o.onCamera?.(camMode); return camMode; };
  const kd = (e: KeyboardEvent) => { if (/^(Arrow|Key[WASDQERFC]|Space|Shift)/.test(e.code)) { keys.add(e.code); e.preventDefault(); } if (e.code === 'KeyE' && !e.repeat) { if (mode === 'drive') exitVehicle(); else api.interact(); } if (e.code === 'KeyC' && !e.repeat) cycleCam(); if (e.code === 'KeyT' && !e.repeat) { const n: TimeOfDay = tod === 'day' ? 'sunset' : tod === 'sunset' ? 'night' : 'day'; api.setTimeOfDay(n); } readKeys(); };
  const ku = (e: KeyboardEvent) => { keys.delete(e.code); readKeys(); };
  let keyDriven = false;
  const readKeys = () => {
    const f = keys.has('ArrowUp') || keys.has('KeyW'), b = keys.has('ArrowDown') || keys.has('KeyS'), l = keys.has('ArrowLeft') || keys.has('KeyA'), rr2 = keys.has('ArrowRight') || keys.has('KeyD');
    const move = f || b || l || rr2 || keys.has('Space');
    if (move || keyDriven) { input.throttle = f ? 1 : b ? -1 : 0; input.steer = (l ? 1 : 0) - (rr2 ? 1 : 0); input.brake = mode === 'drive' && keys.has('Space'); input.jump = mode === 'foot' && !swimState.swimming && keys.has('Space'); input.dive = mode === 'foot' && swimState.swimming && keys.has('KeyQ'); input.surface = mode === 'foot' && swimState.underwater && keys.has('Space'); keyDriven = move; }
    input.climb = (keys.has('KeyR') ? 1 : 0) - (keys.has('KeyF') || keys.has('KeyQ') ? 1 : 0);
    input.boost = keys.has('ShiftLeft') || keys.has('ShiftRight');
  };
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);

  // ---- sim state
  const cur = newCar(SPAWN.x, SPAWN.z, SPAWN.heading), prev = newCar(SPAWN.x, SPAWN.z, SPAWN.heading), draw = newCar();
  cur.y = prev.y = surfaceY(SPAWN.x, SPAWN.z) + LIFT;
  let acc = 0, lastBump = 0;
  const camPos = new THREE.Vector3(SPAWN.x, 6, SPAWN.z + 14), camLook = new THREE.Vector3(SPAWN.x, 1, SPAWN.z), wantPos = new THREE.Vector3(), wantLook = new THREE.Vector3();
  let bodyRoll = 0, bodyPitch = 0, mode: 'drive' | 'foot' = 'drive'; const parkedS = newCar(SPAWN.x, SPAWN.z, SPAWN.heading); const parked = parkedS;
  let boostLeft = 0, coolLeft = 0, boostHeld = false, boostMode: 'foot' | 'drive' | null = null; let runner: WorldCharacter | null = null; let free: { pos: THREE.Vector3; look: THREE.Vector3 } | null = null;
  let query = indexColliders(colliders); let colN = colliders.length;
  // ---- on-foot camera look + vehicle enter / exit state machine + interaction
  let lookYaw = SPAWN.heading, lookPitch = 0.3, lastLook = -1e9, glance = 0, charYaw = 0; let msg: string | null = null; let msgT = 0;
  // t1017u: damped FPV look / stick for Lamborfeeties only; unused in third-person and other vehicles
  let smoothLookYaw = SPAWN.heading, smoothLookPitch = 0, fpvStickS = 0, fpvStickT = 0;
  const moverBox = { hw: 0.9, hl: 2.2 };
  const parkedCol: (Collider & { kind: 'obb' })[] = [{ kind: 'obb', x: 0, z: 0, hx: 0.9, hz: 2.2, h: 0, id: 'mycar' }];
  { let drag: { id: number; x: number; y: number } | null = null; const cv = o.canvas;
    const pd = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); if (e.pointerType !== 'mouse' && e.clientX - r.left < r.width * 0.42) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { cv.setPointerCapture(e.pointerId); } catch {} };
    const pm = (e: PointerEvent) => { if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; lastLook = performance.now();
      if (mode === 'foot') {
        if (isLamborfeetiesFpv(camMode, veh)) { const n = applyFeetFpvLookDrag(lookYaw, lookPitch, dx, dy); lookYaw = n.lookYaw; lookPitch = n.lookPitch; }
        else { lookYaw -= dx * 0.0065; lookPitch = THREE.MathUtils.clamp(lookPitch + dy * 0.004, -0.15, 1.1); }
      } else glance = THREE.MathUtils.clamp(glance - dx * 0.006, -2.6, 2.6); };
    const pu = (e: PointerEvent) => { if (drag && e.pointerId === drag.id) drag = null; };
    cv.addEventListener('pointerdown', pd); cv.addEventListener('pointermove', pm); cv.addEventListener('pointerup', pu); cv.addEventListener('pointercancel', pu);
    cleanups.push(() => { cv.removeEventListener('pointerdown', pd); cv.removeEventListener('pointermove', pm); cv.removeEventListener('pointerup', pu); cv.removeEventListener('pointercancel', pu); }); }
  const blocked = (x: number, y: number, z: number) => { for (const c of query(x, z, 1)) { if (c.minY !== undefined && y < c.minY) continue; if (c.maxY !== undefined && y > c.maxY) continue; if (c.id === 'lamp' || c.id === 'tree') continue;
      if (c.kind === 'obb' ? Math.hypot(x - c.x, z - c.z) < Math.max(c.hx, c.hz) + 0.2 : c.kind === 'circle' ? Math.hypot(x - c.x, z - c.z) < c.r + 0.2 : x > c.minX - 0.2 && x < c.maxX + 0.2 && z > c.minZ - 0.2 && z < c.maxZ + 0.2) return true; } return false; };
  /** t981u: deep inside a solid box (a building / podium), not merely touching it */
  const embedded = (x: number, y: number, z: number) => { for (const c of query(x, z, 1)) { if (c.kind !== 'box' || c.layer === 'all') continue; if (c.minY !== undefined && y < c.minY) continue; if (c.maxY !== undefined && y > c.maxY) continue;
      if (x > c.minX + 0.6 && x < c.maxX - 0.6 && z > c.minZ + 0.6 && z < c.maxZ - 0.6) return true; } return false; };
  /** a free, dry, level spot for a person (exit point) */
  const freeSpot = (x: number, z: number, y: number) => { if (isWater(x, z)) return false; const gy = surfaceY(x, z, y); if (Math.abs(gy - y) > 1.3) return false; if (blocked(x, gy + 1, z)) return false;
    const tc = traffic?.colliders(x, z, 2) ?? []; for (const c of tc) if (c.kind === 'obb' && Math.hypot(x - c.x, z - c.z) < Math.max(c.hx, c.hz) + 0.5) return false; return true; };
  interface Tr { kind: 'enter' | 'exit'; phase: 'walk' | 'door'; t: number; x: number; y: number; z: number; h: number; walk: boolean; visible: boolean; ax: number; az: number; ay: number; ah: number; bx: number; bz: number; by: number; bh: number; door: { x: number; z: number } }
  let tr: Tr | null = null;
  // ---- hop into cars around the map (t936u): street-parked cars are enterable; borrowed cars never become owned.
  // Every car you step away from stays where you left it as a 'ghost' (your own car always; borrowed ones despawn when far).
  let paused = false; const POSE_KEY = 'pricelife.world.pose.v1';
  /** t982u: resume exactly where you left off: you (x, y, z, heading, on foot or driving), the vehicle and where your own car stands,
   * airborne or not. Saved on this device every 3 s and on hide / pagehide. ?unlockAll sessions use a session-only key and never
   * overwrite the real saved state. */
  const RESUME_KEY = 'pricelife.world.resume.v2'; const resumeStore = (): Storage | null => { try { return UNLOCK_ALL ? sessionStorage : localStorage; } catch { return null; } };
  const savePose = () => { if (tr) return; try { const st = resumeStore(); if (!st) return; const own = ghosts.find((g) => g.own);
    const car = mode === 'foot' && hasParked && !footOnly ? { x: parked.x, y: parked.y, z: parked.z, h: parked.heading } : own ? { x: own.x, y: own.y, z: own.z, h: own.heading } : null;
    st.setItem(RESUME_KEY, JSON.stringify({ v: 2, geo: GEO_VERSION, mode, x: cur.x, y: cur.y, z: cur.z, h: cur.heading, veh: veh.id, borrowed: !drivingOwn, air: mode === 'drive' && flies(veh) && cur.y - groundAt(cur.x, cur.z, cur.y) > 1.5, car, at: Date.now() }));
    if (!UNLOCK_ALL) localStorage.setItem(POSE_KEY, JSON.stringify({ geo: GEO_VERSION, x: mode === 'drive' ? cur.x : parked.x, z: mode === 'drive' ? cur.z : parked.z, h: mode === 'drive' ? cur.heading : parked.heading, at: Date.now() })); } catch { /* storage off */ } };
  { const onHide = () => { if (document.visibilityState === 'hidden') savePose(); }; const onPH = () => savePose(); document.addEventListener('visibilitychange', onHide); window.addEventListener('pagehide', onPH);
    cleanups.push(() => { document.removeEventListener('visibilitychange', onHide); window.removeEventListener('pagehide', onPH); }); }
  let lastSave = 0;
  interface Ghost { id: string; look?: DriveLook | null; own: boolean; x: number; z: number; y: number; heading: number; obj: THREE.Object3D; col: Collider & { kind: 'obb' } }
  const ghosts: Ghost[] = []; const ghostCols: Collider[] = []; let drivingOwn = true; const ownId = () => (drivingOwn ? veh.id : ghosts.find((g) => g.own)?.id ?? veh.id);
  const ghostR = 2.2; const TAKE_R = 4.2; const ZERO_M = new THREE.Matrix4().makeScale(0, 0, 0);
  /** distance from a point to a car's rectangle (heading = drive heading): the ENTER radius counts from the BODY, not its centre, so walking up to a door / bumper always triggers it */
  const bodyDist = (x: number, z: number, cx: number, cz: number, h: number, hl: number, hw: number) => { const dx = x - cx, dz = z - cz; const lf = dx * -Math.sin(h) + dz * -Math.cos(h), ls = dx * -Math.cos(h) + dz * Math.sin(h); return Math.hypot(Math.max(0, Math.abs(lf) - hl), Math.max(0, Math.abs(ls) - hw)); };
  /** t980u: you enter only standing right at a car: within ~1.5 m of its body (door side), up to 2 m for big vehicles (bus, truck, aircraft) */
  const enterReach = (hl: number) => Math.min(6.0, Math.max(3.8, 3.8 + (hl - 2.3) * 0.4)); const ENTER_BODY = 5.5;
  const nearParked = (x: number, z: number) => { let best: Place | null = null, bd = ENTER_BODY; for (const p of parkedCars) { if ((p as any).taken) continue; if (!parkedVehicleId(p.model)) continue; if (Math.abs(p.x - x) > 14 || Math.abs(p.z - z) > 14) continue; const hl = (p.model === 'business-jet' || p.model === 'city-bus' ? 5.5 : 2.3) * Math.max(0.5, p.scale ?? 1); const d = bodyDist(x, z, p.x, p.z, (p.rotY ?? 0) - Math.PI, hl, 1.2); if (d < enterReach(hl) && d < bd) { bd = d; best = p; } } return best; };
  const nearGhost = (x: number, z: number) => { let best: Ghost | null = null, bd = ENTER_BODY; for (const g of ghosts) { const hl = g.col.hz, hw = g.col.hx; const d = bodyDist(x, z, g.x, g.z, g.heading, hl, hw); if (d < enterReach(hl) && d < bd) { bd = d; best = g; } } return best; };
  function leaveCurrentAsGhost() { if (!car || footOnly || !hasParked) return; const obj = new THREE.Group(); obj.add(car.clone(true)); obj.position.set(parked.x, parked.y, parked.z); obj.rotation.y = parked.heading; scene.add(obj);
    const col = { kind: 'obb' as const, x: parked.x, z: parked.z, hx: carHalfW * 0.9 + 0.05, hz: carLen / 2 + 0.05, h: parked.heading, id: 'ghost', minY: parked.y - 2, maxY: parked.y + 2.5 }; ghosts.push({ id: veh.id, look: driveLook, own: drivingOwn, x: parked.x, z: parked.z, y: parked.y, heading: parked.heading, obj, col }); }
  function dropGhost(g: Ghost) { scene.remove(g.obj); const i = ghosts.indexOf(g); if (i >= 0) ghosts.splice(i, 1); }
  async function takeCar(target: { kind: 'parked'; p: Place } | { kind: 'ghost'; g: Ghost } | { kind: 'traffic'; t: { i: number; x: number; z: number; y: number; heading: number; model: string } }) {
    if (mode !== 'foot' || tr) return; const id = target.kind === 'parked' ? (parkedVehicleId(target.p.model) ?? target.p.model) : target.kind === 'traffic' ? (parkedVehicleId(target.t.model) ?? target.t.model) : target.g.id; if (!WORLD_VEHICLE_BY_ID[id]) return;
    leaveCurrentAsGhost();
    if (target.kind === 'parked') { const p = target.p; (p as any).taken = true; for (const [im, i] of (p as any).inst as [THREE.InstancedMesh, number][]) { im.setMatrixAt(i, ZERO_M); im.instanceMatrix.needsUpdate = true; } const c = (p as any).col; if (c) { c.minY = 1e9; c.maxY = -1e9; if (c.kind === 'circle') c.r = 0; }
      parked.x = p.x; parked.z = p.z; parked.y = p.y ?? surfaceY(p.x, p.z) + LIFT; parked.heading = (p.rotY ?? 0) - Math.PI; drivingOwn = false; }
    else if (target.kind === 'traffic') { const t = target.t; const tk = traffic?.take(t.i);
      // t956u: the driver hops out on his side, walks round the back to the kerb and carries on as a pedestrian
      if (tk && traffic) { const tr = traffic; const seat = tr.seatOf(tk.model); exitActor?.finish(); exitActor = null;
        if (driverRig && seat && tk.variant >= 0 && drvBaked[tk.variant]) exitActor = startExit({ rig: driverRig, outfit: DRIVER_OUTFITS[tk.variant], car: tk, seat, pelvis: drvBaked[tk.variant].pelvis, parent: scene, ground: (x, z) => surfaceY(x, z) + LIFT, handoff: (back) => tr.spawnExPed(tk, tk.variant, back) });
        else tr.spawnExPed(tk, -1, 0); } parked.x = t.x; parked.z = t.z; parked.y = t.y; parked.heading = t.heading; drivingOwn = false; }
    else { const g = target.g; parked.x = g.x; parked.z = g.z; parked.y = g.y; parked.heading = g.heading; drivingOwn = g.own; dropGhost(g); }
    parked.speed = 0; carRoot.visible = false; say(drivingOwn ? 'Back in your car' : 'Borrowed: it stays on the street, not in your garage');
    // borrowed ones far away despawn (your own car never does)
    for (const g of [...ghosts]) if (!g.own && (ghosts.filter((q) => !q.own).length > 3 || Math.hypot(g.x - cur.x, g.z - cur.z) > 400)) dropGhost(g);
    nextLook = target.kind === 'parked' ? { slug: target.p.model, tint: (target.p as any).tint } : target.kind === 'traffic' ? { slug: target.t.model } : (target.g.own ? null : (target.g.look ?? null));
    await setVehicle(id); startEnter(); }
  const doorPoint = () => { const h = parked.heading; const rx = Math.cos(h), rz = -Math.sin(h), fx = -Math.sin(h), fz = -Math.cos(h); const off = carHalfW + 0.9; return { x: parked.x - rx * off + fx * carLen * 0.08, z: parked.z - rz * off + fz * carLen * 0.08 }; };
  const seatPoint = () => { const h = parked.heading; const rx = Math.cos(h), rz = -Math.sin(h); return { x: parked.x - rx * carHalfW * 0.35, z: parked.z - rz * carHalfW * 0.35 }; };
  function startEnter() { if (mode !== 'foot' || !hasParked || tr) return; copyCar(cur, parked); cur.spool = 0; cur.vy = 0; cur.roll = 0; cur.pitch = 0; copyCar(prev, cur); mode = 'drive'; glance = 0; input.climb = 0; tr = null; }
  function stepTransition(dt: number) { const t = tr!; t.t += dt;
    if (t.kind === 'enter' && t.phase === 'walk') { // walk to the driver's door (real steps, collision-free straight line or a timed glide)
      const dx = t.door.x - t.x, dz = t.door.z - t.z, d = Math.hypot(dx, dz); const sp = 2.2 * dt;
      if (d > 0.08 && t.t < 4) { const k = Math.min(1, sp / d); t.x += dx * k; t.z += dz * k; t.y = surfaceY(t.x, t.z, t.y) + LIFT; let want = Math.atan2(-dx, -dz), dh = want - t.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); t.h += dh * Math.min(1, dt * 10); t.walk = true; }
      else { t.phase = 'door'; t.t = 0; t.walk = false; t.ax = t.x; t.az = t.z; t.ay = t.y; t.ah = t.h; const sp2 = seatPoint(); t.bx = sp2.x; t.bz = sp2.z; t.by = parked.y; t.bh = parked.heading; runner?.act('ENTERING_VEHICLE'); }
      cur.x = t.x; cur.z = t.z; cur.y = t.y; copyCar(prev, cur); return; }
    const D = 1.05; const k = Math.min(1, t.t / D); const e = k * k * (3 - 2 * k);
    // door phase: turn to the car, open (Interact clip), slide into / out of the seat
    t.x = t.ax + (t.bx - t.ax) * e; t.z = t.az + (t.bz - t.az) * e; t.y = t.ay + (t.by - t.ay) * e; let dh = t.bh - t.ah; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); t.h = t.ah + dh * Math.min(1, e * 1.6);
    t.visible = t.kind === 'enter' ? false : true;
    if (k >= 1) { runner?.act(null);
      if (t.kind === 'enter') { copyCar(cur, parked); cur.spool = 0; cur.vy = 0; cur.roll = 0; cur.pitch = 0; copyCar(prev, cur); mode = 'drive'; glance = 0; input.climb = 0; }
      else { cur.x = t.x; cur.z = t.z; cur.y = t.y; cur.heading = t.h; cur.speed = 0; cur.vy = 0; cur.roll = 0; cur.pitch = 0; input.climb = 0; input.throttle = 0; input.steer = 0; copyCar(prev, cur); lookYaw = t.h; charYaw = t.h; mode = 'foot'; }
      tr = null; }
    else if (t.kind === 'enter') { cur.x = t.x; cur.z = t.z; copyCar(prev, cur); } }
  const say = (m: string) => { msg = m; msgT = performance.now(); };
  // ---- damage v2 (t947u): impact severity from mass-equivalent normal speed; real vertex deformation + subtle scuffs (deform.ts);
  // lights / glass / parts / wheels / engine; persisted per OWNED vehicle (localStorage), borrowed cars keep transient damage ('~' keys)
  let dmgAll: Record<string, DamageState> = loadDamage(); const hitT: Tracker = { lastAt: 0, touching: false }; let dmgMode: 'cosmetic' | 'performance' = 'performance'; let shakeAdd = 0; let raceSafe = false;
  const dmgKey = () => (drivingOwn ? veh.id : '~' + veh.id);
  const dmgOf = () => (dmgAll[dmgKey()] ??= freshDamage());
  let dmgVis: DamageVisual | null = null; let eff: Effects = dmgEffects(freshDamage()); let carH0 = 1.4; let lastHit: { sev: Severity; vEq: number; zone: string; wheel: number; glass: boolean; parts: string[]; ms: number } | null = null;
  const fx = createCrashFx(scene);
  // gfx upgrade: soft sun-lit billboard dust behind the tires (driving) and small foot puffs (on foot)
  const groundDust = createDustPool(scene, 110, 'ground-dust'); disposables.push(groundDust); let dustAccW = 0;
  const waterFx = createWaterFx(scene); disposables.push(waterFx);
  const boatWakes = createBoatWakeSystem(scene); disposables.push(boatWakes);
  const aiBoats = createAiBoatFleet(scene); disposables.push(aiBoats);
  const waterCtrl = (city.oceanMesh?.userData?.waterCtrl as WaterController | undefined) ?? null;
  const waterBoatContacts: WaterBoatContact[] = [];
  let prevBoatSpeed = 0; let prevBoatWaveY = 0; let carveSplashT = 0; let wStLastStorm = 0;
  waterCtrl?.setQuality(resolvedTier);
  boatWakes.setQuality(resolvedTier);
  aiBoats.setQuality(resolvedTier);
  waterFx.setQuality(resolvedTier);
  const marinaVis = buildMarinaMeshes(scene); disposables.push(marinaVis);
  const treasureVis = buildTreasureMeshes(scene); disposables.push(treasureVis);
  const poolWaterVis = buildPoolWaterMeshes(scene); disposables.push(poolWaterVis);
  const swimState = createSwimState();
  const UNDERWATER_BG = new THREE.Color('#094a66');
  let activeBoatRig: BoatVisualRig | null = null;
  let waterFxT = 0; let lastSplashAt = 0;
  interface MooredBoat { slip: DockSlipBoat; rig: BoatVisualRig; taken: boolean; }
  const mooredBoats: MooredBoat[] = [];
  for (const dock of getMarinaDocks()) {
    for (const slip of dock.boats) {
      const rig = createBoatMesh(slip.boatType);
      rig.root.position.set(slip.x, WATER_Y - 0.04, slip.z);
      rig.root.rotation.y = slip.heading;
      scene.add(rig.root);
      mooredBoats.push({ slip, rig, taken: false });
    }
  }
  const nearMooredBoat = (x: number, z: number): MooredBoat | null => {
    let best: MooredBoat | null = null, bd = 8.0;
    for (const mb of mooredBoats) {
      if (mb.taken) continue;
      const sp = BOAT_SPECS[mb.slip.boatType];
      const d = bodyDist(x, z, mb.slip.x, mb.slip.z, mb.slip.heading, sp.length * 0.5, sp.beam * 0.5);
      if (d < Math.max(5.5, sp.beam + 3.0) && d < bd) { bd = d; best = mb; }
    }
    return best;
  };
  async function boardMooredBoat(mb: MooredBoat) {
    if (mode !== 'foot' || tr) return;
    leaveCurrentAsGhost();
    mb.taken = true;
    mb.rig.root.visible = false;
    parked.x = mb.slip.x; parked.z = mb.slip.z; parked.y = WATER_Y - 0.04; parked.heading = mb.slip.heading;
    drivingOwn = false;
    await setVehicle(mb.slip.boatType);
    copyCar(cur, parked); copyCar(prev, cur);
    mode = 'drive'; swimState.swimming = false; swimState.underwater = false; swimState.posture = 'dry';
    glance = 0; input.climb = 0; input.dive = false; input.surface = false;
    say(`Boarded ${BOAT_SPECS[mb.slip.boatType].name}`);
  }
  // t1180u: Parked procedural Airport Aircraft & Military Base Vehicles (enterable on foot)
  interface ParkedProcVeh { spawn: ProcVehicleSpawn; mesh: THREE.Group; taken: boolean; }
  const parkedProcFleet: ParkedProcVeh[] = [];
  for (const sp of [...airport.procVehicles, ...militaryBase.procVehicles]) {
    const holder = new THREE.Group();
    holder.rotation.y = Math.PI;
    const wrap = new THREE.Group();
    wrap.add(holder);
    wrap.position.set(sp.x, groundAt(sp.x, sp.z), sp.z);
    wrap.rotation.y = sp.rotY;
    scene.add(wrap);
    const entry: ParkedProcVeh = { spawn: sp, mesh: wrap, taken: false };
    parkedProcFleet.push(entry);
    void loadProcFleetMesh(sp.id, fleetGlbLoader).then((inner) => {
      if (disposed || entry.taken) return;
      holder.add(inner);
      // t1208u: ground from LOCAL matrices. The old world-space Box3 read stale (identity) ancestor matrices for the
      // synchronously built APC / tank, so those were lifted by the ground height and floated ~9.5 m over the tarmac.
      groundLocal(inner, 0.02);
    }).catch(() => {
      if (disposed || entry.taken) return;
      const fallback = createProcFleetMesh(sp.id);
      holder.add(fallback);
      groundLocal(fallback, 0.02);
    });
  }
  const nearProcFleet = (x: number, z: number): ParkedProcVeh | null => {
    let best: ParkedProcVeh | null = null, bd = 10.5;
    for (const pv of parkedProcFleet) {
      if (pv.taken) continue;
      if (pv.spawn.militaryOnly && !hasMilitaryCard) continue;
      const d = Math.hypot(x - pv.spawn.x, z - pv.spawn.z);
      if (d < bd) { bd = d; best = pv; }
    }
    return best;
  };
  async function boardProcFleet(pv: ParkedProcVeh) {
    if (mode !== 'foot' || tr) return;
    const vDef = WORLD_VEHICLE_BY_ID[pv.spawn.id];
    if (!vDef) return;
    leaveCurrentAsGhost();
    pv.taken = true;
    pv.mesh.visible = false;
    parked.x = pv.spawn.x; parked.z = pv.spawn.z; parked.y = groundAt(pv.spawn.x, pv.spawn.z); parked.heading = pv.spawn.rotY;
    drivingOwn = false;
    await setVehicle(pv.spawn.id);
    copyCar(cur, parked); copyCar(prev, cur);
    mode = 'drive'; swimState.swimming = false; swimState.underwater = false; swimState.posture = 'dry';
    glance = 0; input.climb = 0; input.throttle = 0; input.steer = 0;
    say(`Entered ${vDef.name}`);
  }
  const effV = { ...WORLD_VEHICLE_BY_ID['kei-van'] } as WorldVehicle;
  function effVeh(): WorldVehicle { Object.assign(effV, veh); effV.accel = veh.accel * eff.accel; effV.top = veh.top * eff.top; effV.grip = Math.min(1, veh.grip * eff.grip); effV.steer = veh.steer * eff.steer; return effV; }
  /** push the saved state into the visuals + gameplay effects (spawn, repair, after a hit) */
  function placeDecals() { if (!car) return; const d = dmgOf(); dmgVis?.apply(d); dmgLamp = d.lamp; dmgTail = !!d.tail; eff = dmgEffects(d, dmgMode === 'performance'); }
  const massOf = (id: string): number => { if (id === 'traffic' || id === 'parked' || id === 'ghost' || id === 'mycar') return 1500; return Infinity; };
  function onHit(sev: Severity, vEq: number) { const d = dmgOf(); const z = zoneOf(contact.nx, contact.nz, cur.heading);
    const out = applyImpact(d, { hw: carHalfW, hl: carLen / 2, h: carH0, wheelbase: veh.wheelbase ?? carLen * 0.6 }, { sev, vEq, r: z.lx, f: z.lz, seed: Math.floor(performance.now() * 7) % 100000 });
    dmgAll[dmgKey()] = out.state; saveDamage(dmgAll); placeDecals();
    lastHit = { sev, vEq: Math.round(vEq * 10) / 10, zone: out.hit?.zone ?? z.zone, wheel: out.wheel, glass: out.glassBroke, parts: out.partsLost, ms: dmgVis?.stats().lastMs ?? 0 };
    const lvl = SEV_ORDER.indexOf(sev); shakeAdd = Math.max(shakeAdd, [0, 0.04, 0.1, 0.2, 0.32][lvl]); audio.impact(lvl, out.glassBroke); o.onImpact?.(lvl);
    // effects at the contact point (world): sparks always, glass when a pane / lamp broke, debris when parts came off
    const cx = cur.x - contact.nx * carHalfW, cz = cur.z - contact.nz * carHalfW, cy = cur.y + carH0 * 0.4; const nx = contact.nx, nz = contact.nz;
    if (gfx.particles) fx.burst('spark', cx, cy, cz, nx, nz, 6 + lvl * 6, 2 + lvl * 1.5); if (out.glassBroke || out.lightsBroke) fx.burst('glass', cx, cy + 0.3, cz, nx, nz, 18 + lvl * 4, 2.2); if (out.partsLost.length || lvl >= 3) fx.burst('debris', cx, cy, cz, nx, nz, 6 + lvl * 3, 2.5);
    /* t972u: no damage pop-up text (flat tire / engine wrecked): the damage shows on the car itself */ }
  // ---- activity points (Price Hunts, job boards, cargo) as light beams: ONE instanced mesh, rebuilt only when the list changes
  let airportMsgT = 0;
  let dynCols: ((x: number, z: number) => Collider[] | null) | null = null; let runnerOn = false, crouchK = 0, crouchT = 0; let rGrip = 1, rStab = 0, gripV: WorldVehicle | null = null; let rSnap: { id: string; parked: typeof parked; has: boolean; own: boolean } | null = null;
  const gripVeh = () => { const g = Math.min(1, veh.grip * rGrip); if (!gripV || gripV.id !== veh.id || gripV.grip !== g) gripV = { ...veh, grip: g, steer: veh.steer * 1.12 }; return gripV; };
  const tickers: ((dt: number) => void)[] = []; const overlayGroup = new THREE.Group(); overlayGroup.name = 'overlay'; scene.add(overlayGroup);
  // t1042u: Meridian Fountain (landmark in the centre of Meridian Plaza, Elite International): ~4 draw calls, shader-animated, lighter on low
  const fountain = buildFountain({ quality: fountainQ(qName), lights: q.post }); scene.add(fountain.group); const fountainT0 = performance.now();
  let basePois: WorldPoi[] = [], extraPois: WorldPoi[] = []; let pois: WorldPoi[] = []; const beamGeo = new THREE.CylinderGeometry(0.55, 0.9, 1, 14, 1, true); beamGeo.translate(0, 0.5, 0);
  const beamMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const ringGeo = new THREE.RingGeometry(1.1, 1.5, 28); ringGeo.rotateX(-Math.PI / 2); const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
  let beams: THREE.InstancedMesh | null = null, rings: THREE.InstancedMesh | null = null;
  function buildPois() { for (const m of [beams, rings]) if (m) { scene.remove(m); m.dispose(); } beams = rings = null; if (!pois.length) return;
    beams = new THREE.InstancedMesh(beamGeo, beamMat, pois.length); rings = new THREE.InstancedMesh(ringGeo, ringMat, pois.length); const M = new THREE.Matrix4(), c = new THREE.Color();
    pois.forEach((p, i) => { const y = p.y ?? surfaceY(p.x, p.z); M.makeScale(1, p.beam ?? (p.kind === 'hunt' ? 12 : 26), 1); M.setPosition(p.x, y, p.z); beams!.setMatrixAt(i, M); M.makeTranslation(p.x, y + 0.06, p.z); rings!.setMatrixAt(i, M); c.set(p.color); beams!.setColorAt(i, c); rings!.setColorAt(i, c); });
    for (const m of [beams, rings]) { m.frustumCulled = false; m.renderOrder = 2; scene.add(m); } }
  // ---- cargo crate on the vehicle (pops in when loaded, out when delivered)
  const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 1.1), new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.8 })); crate.castShadow = true; crate.visible = false; carRoot.add(crate);
  { const band = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.16, 1.12), new THREE.MeshStandardMaterial({ color: 0xffd23f, emissive: 0x443300, roughness: 0.5 })); crate.add(band); }
  let cargoOn = false, cargoK = 0;
  const refreshIndex = () => { if (colliders.length !== colN) { colN = colliders.length; query = indexColliders(colliders); } };

  // Phase 1: baked contact shadows under static buildings & large props (all tiers, single draw)
  const staticContactAO = buildStaticContactShadows(colliders, (x, z) => surfaceY(x, z, 200));
  scene.add(staticContactAO.mesh); disposables.push(staticContactAO);

  // Phase 1: Half-res planar mirror water reflection (High/Ultra tier only, governor-scalable)
  const planarMirror = createPlanarWaterMirror(WATER_Y);
  disposables.push(planarMirror);
  const isHighTier = () => resolvedTier === 'high' || resolvedTier === 'ultra';
  let govNoMirror = false, govNoSsao = false, govNoShafts = false;
  const sunProjV = new THREE.Vector3(), camFwdV = new THREE.Vector3();

  // ---- post (Open World: decoupled bloom, FXAA/SMAA, High/Ultra depth SSAO & sun shafts, filmic grade)
  let post: ReturnType<typeof createWorldPost> | null = null; const drawScene = () => renderer.render(scene, camera);
  const makePost = () => {
    post?.dispose(); post = null;
    if (spec.postEffects && !noPost) {
      try {
        post = createWorldPost(renderer, drawScene, {
          msaa: gfx.antiAliasing ? spec.msaaSamples : 0,
          bloomEnabled: spec.bloom && gfx.bloom,
          bloomDiv: spec.bloomDiv,
          aaMode: gfx.antiAliasing ? spec.aaMode : 'off',
          aoScale: spec.aoQuality === 'high' ? 0.75 : 0.5,
        });
      } catch (e) { console.warn('world post disabled', e); noPost = true; post = null; return; }
      post.bloom.strength = 0.34; post.bloom.threshold = 0.88; post.bloom.radius = 0.48;
      post.grade.uniforms.exposure.value = 1.02; post.grade.uniforms.vignette.value = 0.12;
    }
  };
  makePost();
  let baseFov = 58; let shake = 0;
  const resize = () => { const w = o.canvas.clientWidth || 1, h = o.canvas.clientHeight || 1; renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / h; baseFov = chaseBaseFov(w / h); camera.fov = baseFov; camera.updateProjectionMatrix(); post?.setSize(w, h, dpr); planarMirror.setSize(w, h, dpr, mobileGpu, spec.reflectionQuality === 'planar-full' ? 'full' : 'half'); };
  resize(); const ro = new ResizeObserver(resize); ro.observe(o.canvas);

  // ---- traffic + pedestrians + audio
  let traffic: Traffic | null = null; const audio = createWorldAudio(o.soundOn ?? (() => true));
  const hdNpcs: { npc: AnimatedNpc; slot: THREE.Object3D; lastX: number; lastZ: number }[] = [];
  const npcWp = new THREE.Vector3();
  const RING = 240; const ft = new Float32Array(RING); let fi = 0, fn = 0, lastT = 0, raf = 0, disposed = false, hudT = 0, slowT = 0, lastDraw = 0, frameNo = 0;
  const minInterval = () => 1000 / (paceCap30 ? 30 : Math.min(q.fps, gfx.fpsTarget)) - 2; let lastPast = 0; void lastPast;
  const pad = (x: number, z: number) => { let best: (typeof DEALERS)[number] | null = null, bd = 1e9; for (const d of DEALERS) { const p = city.dealerDisplay.find((e) => e.id === d.id)!; const q = Math.abs(Math.sin(d.rotY)) >= 0.5; const ox = Math.max(0, Math.abs(x - p.x) - (q ? 6 : 12)), oz = Math.max(0, Math.abs(z - p.z) - (q ? 12 : 6)); const dd = Math.hypot(ox, oz); if (dd < 1.5 && dd < bd) { bd = dd; best = d; } } return best; }; // t980u: on the display pad (+1.5 m), not a 9 m circle

  /** t940u root-cause guard: some phone GPUs accept the HalfFloat+MSAA post targets and then draw NOTHING (no exception, a black canvas behind a working HUD).
   *  Two probes read a few pixels of the real output; all-black means post is switched off (direct render) once, still black means a visible error + Retry instead of a blank view. */
  let guardFixed = false;
  const blankGuard = () => { try { const gl = renderer.getContext() as WebGL2RenderingContext; const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight; const px = new Uint8Array(4); let lit = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); for (const [fx, fy] of [[0.5, 0.5], [0.25, 0.3], [0.75, 0.3], [0.5, 0.15], [0.3, 0.7], [0.7, 0.7]]) { gl.readPixels(Math.floor(w * fx), Math.floor(h * fy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (px[0] + px[1] + px[2] > 6) lit++; }
      if (lit > 0) return;
      if (!guardFixed && post) { guardFixed = true; noPost = true; console.warn('world: blank output with post on -> direct render'); makePost(); say('Graphics fallback: simpler rendering'); return; }
      if (guardFixed || !post) o.onFatal?.('The 3D view rendered blank on this device.'); } catch { /* readPixels unavailable: nothing to judge */ } };
  /** t987u: a frame can never kill the picture again: an exception in any part of the frame (the Sprite raycast in the driver-seat probe froze
   * police cars / ambulances / fire trucks on the preview) is caught, counted, and the scene is still rendered */
  let frameErrs = 0;

  // ---- dynamic quality governor (older phones): judged on the wall-clock interval between drawn frames, so a GPU-bound
  // phone is seen even when JS is idle. Sustained slow frames (> ~38 ms, or well under a 60 fps target) step down one notch
  // at a time: pixel ratio (down to 0.85 on phones), 60 -> steady 30 fps pacing, cheaper shadow updates (then a 512 map on
  // phones), fewer dust puffs, shorter decor draw distance. After several smooth seconds one notch is restored, never above
  // the chosen quality. Resolution changes are spaced out because a resize reallocates the drawing buffers.
  let autoSampleDone = false; const autoSamples: number[] = [];
  let govLevel = 0; const govStack: number[] = []; const govDprPrev: number[] = []; let govSlowT = 0, govFastT = 0, govLastChange = -1e9, govAvgMs = 16, govWarm = 0;
  function applyProfileState() {
    resolvedTier = resolveGfxTier(gfx.preset, gpuProbe.tier);
    spec = GFX_PROFILE_SPECS[resolvedTier];
    const norm = normalizeWorldQuality(presetToWorldQuality(gfx.preset, gpuProbe.tier));
    qName = norm; q = QUAL[norm];
    dpr = dprCeil = mobCap(canvasDpr(Math.min(spec.dprCap, texCapFor())));
    govReset();
    fountain.setQuality(fountainQ(norm));
    setShadow();
    camera.far = Math.max(3600, spec.drawDistance * 2.2);
    (scene.fog as THREE.Fog).far = Math.max(1800, spec.drawDistance * 1.45);
    applyHour(hour);
    makePost();
    resize();
    applyFoliageDensity(spec.foliageDensity);
    traffic?.setLevel(spec.cars, spec.peds);
    waterCtrl?.setQuality(resolvedTier);
    boatWakes.setQuality(resolvedTier);
    aiBoats.setQuality(resolvedTier);
    waterFx.setQuality(resolvedTier);
    scene.traverse((m: any) => { if (m.material?.needsUpdate !== undefined && m.isMesh) { const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach((x: any) => (x.needsUpdate = true)); } });
  }
  const govDprFloor = () => Math.min(dprCeil, mobileGpu ? Math.min(spec.dprFloor, 0.85) : spec.dprFloor);
  function govReset() { govLevel = 0; govStack.length = 0; govDprPrev.length = 0; govSlowT = govFastT = 0; paceCap30 = false; govShadowSkip = 0; govCull = 1; dustRate = 1; govNoMirror = false; govNoSsao = false; govNoShafts = false; if (govShadow512) { govShadow512 = false; } }
  function govApplyShadow() { setShadow(); }
  function govDown(): boolean {
    if ((spec.reflectionQuality === 'planar-half' || spec.reflectionQuality === 'planar-full') && gfx.reflections && !govNoMirror) { govStack.push(10); govNoMirror = true; return true; }
    if (spec.aoQuality !== 'off' && gfx.ambientOcclusion && !govNoSsao) { govStack.push(11); govNoSsao = true; return true; }
    if (spec.sunShafts && gfx.bloom && !govNoShafts) { govStack.push(12); govNoShafts = true; return true; }
    const fl = govDprFloor();
    if (dpr > fl + 0.01) { govStack.push(1); govDprPrev.push(dpr); dpr = Math.max(fl, dpr - (dpr > 1.2 ? 0.25 : 0.15)); resize(); return true; }
    if (!paceCap30 && Math.min(spec.fpsTarget, gfx.fpsTarget) > 30) { govStack.push(2); paceCap30 = true; return true; } // steady 30 beats 40-55 fps judder
    if (spec.shadowMapSize > 0 && gfx.shadows && govShadowSkip < 3) { govStack.push(3); govShadowSkip = 3; govApplyShadow(); return true; }
    if (mobileGpu && spec.shadowMapSize > 0 && gfx.shadows && !govShadow512) { govStack.push(4); govShadow512 = true; govApplyShadow(); return true; }
    if (dustRate > 0.4) { govStack.push(5); dustRate = 0.4; return true; }
    if (govCull > 0.75) { govStack.push(6); govCull = 0.75; return true; }
    return false;
  }
  function govUp(): boolean {
    const k = govStack.pop(); if (k === undefined) return false;
    if (k === 1) { dpr = Math.min(dprCeil, govDprPrev.pop() ?? dpr); resize(); }
    else if (k === 2) paceCap30 = false;
    else if (k === 3) { govShadowSkip = govStack.includes(3) ? 2 : 0; govApplyShadow(); }
    else if (k === 4) { govShadow512 = false; govApplyShadow(); }
    else if (k === 5) dustRate = 1;
    else if (k === 6) govCull = 1;
    else if (k === 10) govNoMirror = false;
    else if (k === 11) govNoSsao = false;
    else if (k === 12) govNoShafts = false;
    govLevel = govStack.length; return true;
  }
  function governWorld(rawDt: number, now: number) {
    if (govWarm < 45) { govWarm++; return; } // ignore load-in frames
    if (rawDt > 0.5 || (typeof document !== 'undefined' && document.hidden)) { govSlowT = 0; return; }
    const ms = rawDt * 1000; govAvgMs = govAvgMs * 0.9 + ms * 0.1;
    const target = paceCap30 ? 30 : Math.min(q.fps, gfx.fpsTarget);
    const slowMs = target > 30 ? 27 : 38; // 60 fps target: below ~37 fps is struggling; 30 fps target: missed frames (> 38 ms)
    if (ms > slowMs || govAvgMs > slowMs * 0.92) { govSlowT += rawDt; govFastT = 0; } else { govSlowT = Math.max(0, govSlowT - rawDt * 0.6); if (ms < (target > 30 || govStack[govStack.length - 1] === 2 ? 20 : 35.5)) govFastT += rawDt; /* a 30 fps pace lock is only undone when ~60 fps is really held */ else govFastT = Math.max(0, govFastT - rawDt); }
    if (govSlowT > 0.9 && now - govLastChange > 1200) { govSlowT = 0; if (govDown()) { govLevel = govStack.length; govLastChange = now; govFastT = 0; } }
    else if (govStack.length && govFastT > 7 && now - govLastChange > 7000) { if (govUp()) govLastChange = now; govFastT = 0; }
    void slowT;
  }
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    try { frameBody(now); } catch (e) { frameErrs++; (globalThis as any).__frameErrs = frameErrs; if (frameErrs <= 5) console.warn('world frame error', e); if (frameErrs === 3) { seatCache = null; (globalThis as any).__noSeatFit = true; }
      try { if (post) post.render(); else renderer.render(scene, camera); } catch { /* nothing left to draw with */ } }
  }
  function frameBody(now: number) {
    if (paused) { lastT = now; return; } // pause menu: the sim and the renderer both stop (the last frame stays on screen)
    if (lastDraw && now - lastDraw < minInterval()) return;
    const rawDt = lastT ? (now - lastT) / 1000 : 1 / 60; const clampedDt = Math.min(0.05, Math.max(0.001, rawDt));
    const dt = lastT ? (clampedDt * 0.65 + (ft[(fi + RING - 1) % RING] ? Math.min(0.05, ft[(fi + RING - 1) % RING] / 1000) : clampedDt) * 0.35) : 1 / 60;
    lastT = now; lastDraw = now; frameNo++;
    ft[fi] = dt * 1000; fi = (fi + 1) % RING; fn = Math.min(RING, fn + 1);
    if (gfx.preset === 'auto' && !autoSampleDone && frameNo >= 10 && frameNo <= 22) {
      autoSamples.push(rawDt * 1000);
      if (autoSamples.length >= 12) {
        autoSampleDone = true;
        const sorted = autoSamples.slice().sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        const refined = probeGpuTier(renderer, median);
        gpuProbe = refined;
        if (refined.tier !== resolvedTier) applyProfileState();
      }
    }
    governWorld(rawDt, now);
    if (boostMode !== mode) { boostLeft = 0; coolLeft = 0; boostHeld = false; boostMode = mode; } // t1057u: foot meter is not a vehicle burst
    { const st = { boostLeft, coolLeft, boostHeld }; input.boosting = tickWorldBoost(mode, input.boost, st, dt); boostLeft = st.boostLeft; coolLeft = st.coolLeft; boostHeld = st.boostHeld; }
    if (mode === 'foot') { let thr = input.throttle, st = input.steer;
      if (isLamborfeetiesFpv(camMode, veh)) { const f = filterFeetFpvStick(st, thr, fpvStickS, fpvStickT, dt, true); fpvStickS = f.filtSteer; fpvStickT = f.filtThr; st = f.steer; thr = f.throttle; }
      else { fpvStickS = 0; fpvStickT = 0; }
      const fwx = camLook.x - camPos.x, fwz = camLook.z - camPos.z; const fl = Math.hypot(fwx, fwz) || 1; const fx = fwx / fl, fz = fwz / fl; input.mx = fx * thr + fz * st; input.mz = fz * thr - fx * st; /* t927u: camera-relative, steer>0 = screen-left (right vector = (-fz, fx)) */ }
    refreshIndex();
    for (const t of tickers.slice()) { try { t(dt); } catch (e) { console.warn('world ticker', e); } }
    acc += dt;
    // damage effects (gradual): one reused vehicle object, no per-frame allocation
    const vehEff = mode === 'drive' && !veh.fly && dmgMode === 'performance' && !rSnap ? effVeh() : veh; // runner rides are borrowed: your car's damage does not apply
    if (tr) { stepTransition(Math.min(0.3, rawDt)); acc = 0; } // wall-clock: a janky frame never stalls getting in / out
    while (acc >= STEP) {
      copyCar(prev, cur); const px0 = cur.x, pz0 = cur.z;
      tickParkedAir(STEP);
      const inBoatNow = mode === 'drive' && isBoatId(veh.id);
      if (mode === 'foot') {
        const swimTook = stepSwim(cur, input, { dive: !!input.dive, surface: !!input.surface, climb: !!input.climbWater }, swimState, STEP, now / 1000);
        input.climbWater = false;
        if (!swimTook) stepFoot(cur, input, STEP, isLamborfeetiesFpv(camMode, veh) ? FPV_FEET_TURN_MUL : 1, wadingSpeedMul(swimState.posture));
      } else if (inBoatNow) {
        stepBoat(cur, BOAT_SPECS[veh.id as BoatTypeId], input, STEP, now / 1000);
      } else if (vehEff !== veh) { const s0 = input.steer, t0 = input.throttle; const sp = Math.min(1, Math.abs(cur.speed) / 8);
        input.steer = Math.max(-1, Math.min(1, s0 - eff.pull * sp + (1 - eff.stability) * 0.35 * sp * Math.sin(now / 170 + cur.x))); if (eff.dead) input.throttle = 0; stepCar(cur, vehEff, input, STEP); input.steer = s0; input.throttle = t0; }
      else if (rSnap && mode === 'drive') { const fl = flies(veh); stepCar(cur, !fl && rGrip > 1 ? gripVeh() : vehEff, input, STEP); // t1076u runner power-ups
        if (!fl && rGrip > 1) cur.vLat *= 0.8; if (fl && rStab > 0) { cur.roll = (cur.roll ?? 0) * (1 - 0.5 * rStab); cur.vLat *= 1 - 0.3 * rStab; cur.pitch = (cur.pitch ?? 0) * (1 - 0.2 * rStab); } }
      else stepCar(cur, vehEff, input, STEP);
      if (mode === 'drive' && flies(veh)) holdAirSlide(cur, STEP);
      const flyAlt = mode === 'drive' && flies(veh) ? cur.y - surfaceY(cur.x, cur.z, cur.y) : 0;
      const air = flyAlt > 10;
      const flyClear = flyAlt > AIR_PROP_CLEAR; // t1168u: belly above traffic / props: 3D building-only collision with wall sliding
      const near = query(cur.x, cur.z, Math.max(10, carLen * 0.8 + 4)); const tc = traffic && !air && !flyClear && !inBoatNow && !(runnerOn && mode === 'foot') ? traffic.colliders(cur.x, cur.z, 8) : null;
      // t948u: a car collides as its real oriented footprint (mesh bounds, mirrors trimmed), not a padded circle
      const mb = mode === 'drive' && !veh.fly && !air ? (moverBox.hw = carHalfW * 0.9, moverBox.hl = carLen / 2, moverBox) : undefined;
      const inPoolSwim = mode === 'foot' && swimState.inWater && swimState.sample.kind === 'pool';
      let hit = inPoolSwim ? null : (flyClear ? collideAir(cur, carR, near, surfaceY(cur.x, cur.z, cur.y), input, STEP) : collide(cur, mode === 'foot' ? 0.4 : carR, near, air, mb)); if (mode === 'foot' && hasParked) { parkedCol[0].x = parked.x; parkedCol[0].z = parked.z; parkedCol[0].hx = carHalfW * 0.9 + 0.05; parkedCol[0].hz = carLen / 2 + 0.05; parkedCol[0].h = parked.heading; parkedCol[0].minY = flies(veh) && parked.y - surfaceY(parked.x, parked.z, parked.y) > 1.5 ? parked.y - 0.3 : parked.y - 2; /* t1041u: an aircraft standing on a roof is not a wall for the pilot who stepped out on the same roof */ parkedCol[0].maxY = parked.y + 2.5; hit = collide(cur, 0.4, parkedCol, false) ?? hit; } if (ghosts.length) { ghostCols.length = 0; for (const g of ghosts) if (Math.abs(g.x - cur.x) < 12 && Math.abs(g.z - cur.z) < 12) ghostCols.push(g.col); const gc = ghostCols; if (gc.length) hit = (flyClear ? collideAir(cur, carR, gc, surfaceY(cur.x, cur.z, cur.y), input, STEP) : collide(cur, mode === 'foot' ? 0.4 : carR, gc, false, mb)) ?? hit; } if (tc && tc.length && !flyClear) hit = collide(cur, mode === 'foot' ? 0.4 : carR, tc, false, mb) ?? hit; if (dynCols && !air && !flyClear) { const dc = dynCols(cur.x, cur.z); if (dc && dc.length) hit = collide(cur, mode === 'foot' ? 0.4 : carR, dc, false, mb) ?? hit; }
      // Phase B: walkers & boats enter water freely; only ground cars are stopped at deep water (> 0.65m)
      if (mode === 'drive' && !flies(veh) && !isBoatId(veh.id)) {
        const ws = sampleWaterAt(cur.x, cur.z, cur.y, now / 1000);
        if (ws.inWater && ws.depth > 0.65 && ws.kind !== 'pool') {
          const gxW = surfaceY(px0 + 2, pz0) - surfaceY(px0 - 2, pz0), gzW = surfaceY(px0, pz0 + 2) - surfaceY(px0, pz0 - 2);
          const gL = Math.hypot(gxW, gzW) || 1;
          cur.x = px0 + (gxW / gL) * 0.35; cur.z = pz0 + (gzW / gL) * 0.35;
          cur.vLat = 0; cur.speed *= 0.25; hit = hit ?? 'water';
        }
      }
      // t1180u: Civilian PriceLife International Airport airspace is ALWAYS unrestricted.
      // Hidden Military Access Card collection at Abandoned Coastal Radar Bunker
      if (!hasMilitaryCard && Math.hypot(cur.x - MILITARY_CARD_SPOT.x, cur.z - MILITARY_CARD_SPOT.z) < 4.5) {
        hasMilitaryCard = true;
        saveMilitaryCard(true);
        militaryBase.setAuthorized(true);
        militaryBase.setCardCollected(true);
        say('MILITARY ACCESS CARD ACQUIRED — FORT PRICE GROUND & AIRSPACE UNLOCKED!');
        audio.impact(1, false);
      }
      // Fort Price Ground Security (WITHOUT Military Access Card)
      if (!hasMilitaryCard && !(mode === 'drive' && flies(veh))) {
        if (Math.hypot(cur.x - MILITARY_GATE.x, cur.z - MILITARY_GATE.z) < 16 && now - milWarnMsgT > 2600) {
          milWarnMsgT = now;
          say('ACCESS DENIED — Military Access Card required at Fort Price');
        }
        if (isInsideMilitaryGround(cur.x, cur.z, -2)) {
          cur.x = MILITARY_EJECT_SPOT.x; cur.z = MILITARY_EJECT_SPOT.z;
          cur.y = Math.max(9.5, surfaceY(cur.x, cur.z, 12)) + LIFT; cur.heading = MILITARY_EJECT_SPOT.heading;
          cur.speed = 0; cur.vy = 0; cur.vLat = 0; copyCar(prev, cur);
          if (now - milWarnMsgT > 1500) { milWarnMsgT = now; say('SECURITY BREACH — Escorted outside Fort Price checkpoint'); }
        }
      }
      // Fort Price ALL-ALTITUDE 3D Restricted Airspace (y = -100 to +Infinity, EVERY flyable aircraft)
      if (mode === 'drive' && flies(veh)) {
        const ac = checkMilitaryAirspace(cur.x, cur.z, hasMilitaryCard);
        if (ac.zone === 'clear') {
          milAirspaceHud = null;
          milIntrusionSec = Math.max(0, milIntrusionSec - STEP * 2);
          milClearToastShown = false;
          militaryBase.interceptor.visible = false;
        } else if (ac.zone === 'authorized') {
          milIntrusionSec = 0;
          militaryBase.interceptor.visible = false;
          milAirspaceHud = { zone: 'authorized', stage: 0, countdown: 0, title: 'MILITARY AIRSPACE CLEARED', detail: 'FORT PRICE CLEARANCE ACTIVE · AUTHORIZED TO LAND' };
          if (!milClearToastShown) { milClearToastShown = true; say('Fort Price ATC: Clearance verified — authorized to land.'); }
        } else if (ac.zone === 'warning') {
          milIntrusionSec = Math.max(0, milIntrusionSec - STEP * 0.4);
          militaryBase.interceptor.visible = false;
          milAirspaceHud = { zone: 'warning', stage: 1, countdown: 0, title: 'RESTRICTED MILITARY AIRSPACE', detail: 'FORT PRICE NO-FLY ZONE — TURN BACK IMMEDIATELY' };
          if (now - milWarnMsgT > 2800) { milWarnMsgT = now; say('FORT PRICE ATC: Restricted Military Airspace — Turn back!'); }
        } else {
          // Stage 2 -> Stage 3: Interceptor escort + forced diversion regardless of altitude!
          milIntrusionSec += STEP;
          const rem = Math.max(0, Math.ceil(2.2 - milIntrusionSec));
          const stage: 2 | 3 = milIntrusionSec >= 2.2 ? 3 : 2;
          milAirspaceHud = {
            zone: 'restricted',
            stage,
            countdown: rem,
            title: stage === 3 ? 'INTERCEPTOR FORCED DIVERSION' : 'MILITARY INTERCEPTOR ENGAGED',
            detail: stage === 3 ? 'DIVERTING AIRCRAFT OUT OF RESTRICTED AIRSPACE' : `VIOLATION DETECTED AT ALL ALTITUDES · DIVERTING IN ${rem}s`,
          };
          // Position 3D AI Military Interceptor Jet flying right off player's wingtip!
          militaryBase.interceptor.visible = true;
          const ix = cur.x + Math.cos(cur.heading) * 16 - Math.sin(cur.heading) * 10;
          const iz = cur.z - Math.sin(cur.heading) * 16 - Math.cos(cur.heading) * 10;
          militaryBase.interceptor.position.set(ix, cur.y + 3.2, iz);
          militaryBase.interceptor.rotation.set(cur.pitch ?? 0, cur.heading + Math.PI, (cur.roll ?? 0) * 0.7);
          if (now - milWarnMsgT > 2200) { milWarnMsgT = now; say('INTERCEPTOR: Unauthorized aircraft — diverting out of Fort Price!'); }
          if (stage === 3) {
            // Smooth forced turnback/diversion vector safely outside restricted airspace
            const pushDist = 42 * STEP;
            cur.x += ac.outX * pushDist;
            cur.z += ac.outZ * pushDist;
            cur.heading = Math.atan2(-ac.outX, -ac.outZ);
            cur.speed = Math.max(24, Math.min(cur.speed, 44));
            cur.vLat = 0;
          }
        }
      } else {
        if (milAirspaceHud) milAirspaceHud = null;
        milIntrusionSec = 0;
        militaryBase.interceptor.visible = false;
      }
      if (hit && now - lastBump > 400 && Math.abs(prev.speed) > (mode === 'foot' ? 1.5 : 4)) { lastBump = now; o.onBump?.(); }
      if (mode === 'drive' && !footOnly && !raceSafe) { const vEq = hit && hit !== 'water' ? equivalentSpeed(contact.impact, veh.mass ?? 1400, massOf(contact.id)) : 0; const sev = vEq > 0 ? classify(vEq) : 'none'; if (regHit(hitT, now, !!hit && hit !== 'water', sev)) onHit(sev, vEq); }
      acc -= STEP;
    }
    // t981u fall-through failsafe, once every 4th frame (cheap): below the ground by > 1 m, or deep inside a building, for 2 checks -> last good spot
    if (frameNo % 4 === 0 && !tr && !(mode === 'foot' && swimState.inWater) && !(mode === 'drive' && isBoatId(veh.id))) { const gy = groundAt(cur.x, cur.z, cur.y); const under = cur.y < gy - 1.0 || !Number.isFinite(cur.y); const inside = !under && embedded(cur.x, cur.y + 0.9, cur.z);
      if (under || inside) { if (++badSteps >= 2) { const lg = (lastGood && Math.hypot(lastGood.x - cur.x, lastGood.z - cur.z) < 30 ? lastGood : null) ?? (() => { for (let rr = 2; rr < 40; rr += 2) for (let k = 0; k < 12; k++) { const x = cur.x + Math.cos(k * 0.52) * rr, z = cur.z + Math.sin(k * 0.52) * rr; const y = groundAt(x, z); if (freeSpot(x, z, y)) return { x, y, z }; } return { x: SPAWN.x, y: groundAt(SPAWN.x, SPAWN.z), z: SPAWN.z }; })();
          cur.x = lg.x; cur.z = lg.z; cur.y = lg.y; cur.vy = 0; cur.speed = 0; copyCar(prev, cur); badSteps = 0; failsafeN++; (globalThis as any).__failsafe = { n: failsafeN, under, inside, at: [cur.x, cur.y, cur.z] }; } }
      else { badSteps = 0; if (Math.abs(cur.y - gy) < 0.3 && !(mode === 'drive' && flies(veh) && cur.y - gy > 1)) { if (!lastGood) lastGood = { x: 0, y: 0, z: 0 }; lastGood.x = cur.x; lastGood.y = cur.y; lastGood.z = cur.z; } } }
    input.jump = false;
    { const tgt = cargoOn ? 1 : 0; cargoK += (tgt - cargoK) * Math.min(1, dt * 5); crate.visible = cargoK > 0.02 && !!car; if (crate.visible) { const k = cargoK; crate.scale.setScalar(k * (1 + 0.25 * Math.sin(k * Math.PI))); crate.position.set(0, carH0 + 0.38 + (1 - k) * 1.6, carLen * 0.12); } }
    if (beams) { const pulse = 0.32 + 0.12 * Math.sin(now / 320); beamMat.opacity = pulse * (0.75 + 0.5 * nightK); }
    if (frameNo % 3 === 0) o.onFrame?.();
    const al = acc / STEP;
    draw.x = prev.x + (cur.x - prev.x) * al; draw.z = prev.z + (cur.z - prev.z) * al; draw.y = prev.y + (cur.y - prev.y) * al; draw.heading = prev.heading + (cur.heading - prev.heading) * al; draw.speed = prev.speed + (cur.speed - prev.speed) * al;
    const t = now / 1000;
    const driving = mode === 'drive';
    const carX = driving ? draw.x : parked.x, carZ = driving ? draw.z : parked.z, carH = driving ? draw.heading : parked.heading, carY = driving ? draw.y : parked.y;
    // body follows the slope: pitch / roll from the surface under the nose, tail, left and right
    const lf = Math.max(1.6, carR * 1.4);
    const fxn = -Math.sin(carH), fzn = -Math.cos(carH), rxn = Math.cos(carH), rzn = -Math.sin(carH);
    const gF = surfaceY(carX + fxn * lf, carZ + fzn * lf, carY) , gB = surfaceY(carX - fxn * lf, carZ - fzn * lf, carY), gR = surfaceY(carX + rxn * carR, carZ + rzn * carR, carY), gL = surfaceY(carX - rxn * carR, carZ - rzn * carR, carY);
    const fly = flies(veh);
    // t1181u: Landing dust/spark feedback when touching down from an airborne jump/fall
    if (driving && !fly && cur.landImpact && cur.landImpact > 2.2) {
      const imp = cur.landImpact;
      cur.landImpact = 0;
      fx.burst('debris', carX, carY + 0.15, carZ, fxn, fzn, Math.min(18, Math.round(imp * 2.2)), Math.min(9, imp * 0.9));
      fx.smoke(carX, carY + 0.1, carZ, Math.min(1, imp / 8), 0.35);
      if (imp > 5.8) {
        fx.burst('spark', carX, carY + 0.12, carZ, fxn, fzn, Math.min(16, Math.round(imp * 1.8)), Math.min(10, imp));
        o.onBump?.();
      }
    }
    const isBoatRender = isBoatId(veh.id);
    const pit = (fly || isBoatRender) ? (fly && driving ? cur.pitch ?? 0 : 0) : (driving && cur.suspPitch !== undefined ? cur.suspPitch : Math.atan2(gF - gB, lf * 2));
    const rol = (fly || isBoatRender) ? (fly && driving ? cur.roll ?? 0 : 0) : (driving && cur.suspRoll !== undefined ? cur.suspRoll : Math.atan2(gR - gL, carR * 2));
    const suspOffset = driving && !fly && !isBoatRender ? (cur.suspY ?? 0) : 0;
    const avgWheelY = (gF + gB + gR + gL) * 0.25 + LIFT;
    const groundedCar = !fly && !isBoatRender && !cur.airborne && carY <= groundAt(carX, carZ, carY) + 0.18;
    const renderCarY = isBoatRender ? carY : ((groundedCar ? Math.max(carY, avgWheelY) : carY) + suspOffset);
    carRoot.rotation.order = 'YXZ'; carRoot.position.set(carX, renderCarY, carZ); let pitD = pit, rolD = rol; if (car && !fly) { const d = dmgOf(); const fl = (i: number) => (d.tires[i] >= 0.8 ? 1 : 0); rolD += (fl(1) + fl(3) - fl(0) - fl(2)) * 0.035; pitD += (fl(0) + fl(1) - fl(2) - fl(3)) * -0.025; }
    carRoot.rotation.set(Math.max(-0.5, Math.min(0.5, pitD)), carH, Math.max(-0.4, Math.min(0.4, rolD)));
    // Animated garage doors, enterable Police HQ sliding doors & board, enterable Exotic Showroom, and Police Chase AI
    mechanicShop.update(dt, draw.x, draw.z);
    if (stationSet.policeInterior) {
      const pi = stationSet.policeInterior.update(dt, draw.x, draw.z);
      nearPoliceBoard = pi.nearBoard;
    }
    {
      const ed = exoticDealership.update(dt, draw.x, draw.z);
      nearShowroomCar = mode === 'foot' ? ed.nearCar : null;
    }
    if (policePursuit.active()) {
      const pr = policePursuit.step(dt, draw.x, draw.z, draw.speed, siren > 0, (ix, iy, iz) => {
        fx.burst('spark', ix, iy, iz, 0, 1, 16, 8);
        o.onBump?.();
      });
      policePursuitHud = pr.hud;
      if (pr.completed) {
        say(`SUSPECT CAPTURED! +${pr.completed.reward.toLocaleString()}`);
        o.onPoliceComplete?.(pr.completed);
      } else if (pr.failed) {
        say(pr.failed);
      }
    } else if (policePursuitHud) {
      policePursuitHud = null;
    }
    if (runner) {
      crouchK += (crouchT - crouchK) * Math.min(1, dt * 18); runner.root.scale.set(1, 1, 1);
      const attachSeated = driving && !!car && camMode !== 'first';
      if (attachSeated) {
        // t1154u: Parent visible seated driver directly under carRoot so it inherits 100% of vehicle transforms with zero drift
        if (runner.root.parent !== carRoot) carRoot.add(runner.root);
        const scfg = resolveSeatConfig(veh.id, car, !!veh.fly);
        if (scfg.hideDriver) {
          runner.root.visible = false;
        } else {
          runner.root.visible = true;
          runner.setPose(scfg.pose);
          runner.root.scale.set(1, 1, 1);
          runner.root.position.set(scfg.x, scfg.y, scfg.z);
          runner.root.rotation.order = 'YXZ';
          runner.root.rotation.set(scfg.recline, scfg.yaw, 0);
          runner.drive({ speed: 0, grounded: true, vy: 0, sprint: false });
        }
      } else {
        // Unparent cleanly back to scene when on foot, transitioning, or in first-person cockpit
        if (runner.root.parent !== scene) scene.add(runner.root);
        if (tr) { runner.root.visible = tr.visible; runner.setPose('foot'); runner.root.position.set(tr.x, tr.y, tr.z); charYaw = tr.h; runner.root.rotation.set(0, charYaw, 0); runner.drive({ speed: tr.walk ? 1.6 : 0, grounded: true, vy: 0, sprint: false }); }
        else if (!driving) { runner.root.visible = true; runner.setPose('foot'); runner.root.position.set(draw.x, draw.y, draw.z);
          let dh = draw.heading - charYaw; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); charYaw += dh * Math.min(1, dt * 14);
          runner.root.rotation.order = 'YXZ';
          const swimPitch = swimState.posture === 'dive' ? -1.18 : (swimState.posture === 'swim' || swimState.posture === 'fast-swim') ? -1.05 : swimState.posture === 'tread' ? -0.18 : 0;
          const swimRoll = (swimState.posture === 'swim' || swimState.posture === 'fast-swim') ? Math.sin(t * (swimState.posture === 'fast-swim' ? 8.5 : 5.5)) * 0.22 : 0;
          runner.root.rotation.set(swimPitch, charYaw, swimRoll);
          if (crouchK > 0.01 && !swimState.swimming) { runner.root.scale.set(1, 1 - 0.48 * crouchK, 1); runner.root.rotateX(-0.5 * crouchK); }
          const gy = groundAt(draw.x, draw.z, draw.y);
          // t1179u: allow slope tolerance so walking/running downhill never flashes FALLING pose
          const isGrounded = !swimState.swimming && (draw.y <= gy + 0.14 || (cur.vy <= 0.1 && draw.y <= gy + 0.55));
          runner.drive({ speed: Math.abs(draw.speed), grounded: isGrounded, vy: cur.vy, sprint: input.boosting, water: swimState.posture }); }
        else { runner.root.visible = false; }
      }
      if (!(driving && car && !veh.fly) && runner.root.scale.x !== 1) { runner.root.scale.setScalar(1); runner.root.rotation.order = 'XYZ'; runner.root.rotation.x = 0; }
      runner.update(dt);
      if (exitActor && !qaFrozen && !exitActor.tick(dt)) exitActor = null;
    }
    bodyRoll += ((-cur.yawRate * cur.speed * 0.006) - bodyRoll) * (1 - Math.exp(-dt * 6)); bodyPitch += ((cur.accel * 0.004) - bodyPitch) * (1 - Math.exp(-dt * 6));
    if (car) {
      if (driving && isBoatId(veh.id)) {
        car.rotation.z = cur.roll ?? 0;
        car.rotation.x = cur.pitch ?? 0;
      } else {
        car.rotation.z = THREE.MathUtils.clamp(bodyRoll, -0.07, 0.07);
        car.rotation.x = THREE.MathUtils.clamp(-bodyPitch, -0.04, 0.04);
      }
    }
    if (wheels.length) { const rr0 = wheels[0].r; wheelSpin += (draw.speed * dt) / rr0; const dd = car ? dmgOf() : null; for (const w of wheels) { WQ1.setFromAxisAngle(w.up, w.front ? cur.steer : 0); WQ2.setFromAxisAngle(w.axle, wheelSpin); w.o.quaternion.multiplyQuaternions(WQ1, WQ2);
        if (dd && w.idx >= 0 && (dd.wheels[w.idx] > 0.05 || dd.tires[w.idx] >= 0.8)) { const side = w.idx % 2 === 0 ? -1 : 1; WQ1.setFromAxisAngle(w.fwd, side * (0.16 * dd.wheels[w.idx] + (dd.tires[w.idx] >= 0.8 ? 0.06 : 0))); w.o.quaternion.premultiply(WQ1); } } } // bent rim = visible camber, a flat tire leans the wheel
    for (const s of spins) { s.o.rotation[s.axis] += fly ? s.rate * dt : (draw.speed * dt / 0.34) * s.rate; }
    for (const th of thrusters) th.rotation.x = -draw.speed * 0.004;
    blob.position.set(carX, carY + 0.08, carZ); blob.rotation.set(0, carH, 0); blob.visible = carRoot.visible && !fly && !isBoatId(veh.id);
    runnerBlob.visible = !driving && !!runner?.root.visible && !swimState.inWater;
    if (runnerBlob.visible) { const gy = surfaceY(draw.x, draw.z, draw.y + 0.4); runnerBlob.position.set(draw.x, gy + 0.04, draw.z); }
    // chase camera
    if (free) { camPos.copy(free.pos); camLook.copy(free.look); if (!driving && swimState.underwater) { camPos.y = Math.min(camPos.y, swimState.surfaceY - 0.35); } camera.position.copy(camPos); camera.lookAt(camLook);
      if (driving && !fly && camMode !== 'first') { camera.rotation.z += -cur.steer * Math.min(1, Math.abs(draw.speed) / 18) * 0.045; }
      if (car && car.userData._lightRig) {
        (car.userData._lightRig as VehicleLightRig).update({ dt, speedMps: draw.speed, braking: input.throttle < -0.05 || (Math.abs(draw.speed) < 0.3 && driving), nightK, sirenOn: siren > 0, t });
      } }
    else {
      const fx = -Math.sin(draw.heading), fz = -Math.cos(draw.heading); const bigV = driving ? Math.max(1, carR / 1.2) : 1;
      const isLarge = driving && (carD > 5.8 || carW > 2.8 || carH0 > 2.6);
      const baseBack = isLarge
        ? Math.min(62, Math.max(6.2 * Math.min(1.85, bigV), carD * 1.28 + 4.5, carW * 1.45 + 4.5))
        : (driving ? 6.2 * Math.min(1.85, bigV) : 4.3);
      const baseCamH = isLarge
        ? Math.min(24, Math.max(2.55 * Math.min(1.65, bigV), carH0 * 1.55 + 2.2, baseBack * 0.34))
        : (driving ? 2.55 * Math.min(1.65, bigV) : 2.25);
      const zf = camMode === 'far' ? (isLarge ? 1.55 : 2.0) : 1;
      const zfH = camMode === 'far' ? (isLarge ? 1.55 : 2.2) : 1;
      const drivingChase = chaseCameraOffsets(carW, carD, carH0, carR, draw.speed, camMode === 'far');
      const back = driving ? drivingChase.back : (baseBack + Math.min(2.4, Math.abs(draw.speed) * 0.05)) * zf;
      const camH = driving ? drivingChase.height : (!driving && swimState.underwater ? 0.15 : (baseCamH + Math.min(0.95, Math.abs(draw.speed) * 0.02))) * zfH;
      // look-drag (right side on touch, mouse drag on desktop): free orbit on foot, a temporary glance while driving
      const lookIdle = now - lastLook > 1600;
      if (!driving) { const tx = tr ? tr.x : draw.x, tz = tr ? tr.z : draw.z, ty = tr ? tr.y : draw.y;
        if (lookIdle && Math.abs(draw.speed) > 0.5 && !isLamborfeetiesFpv(camMode, veh)) { let d = draw.heading - lookYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); if (Math.abs(d) < 1.9) lookYaw += d * Math.min(1, dt * 1.2); } // never swing round when walking toward the camera (pad-down stays pad-down)
        const dist = (camMode === 'far' ? 9.5 : 4.6) + Math.min(1.2, Math.abs(draw.speed) * 0.12), cp = Math.cos(lookPitch), sp = Math.sin(lookPitch);
        const lx = -Math.sin(lookYaw), lz = -Math.cos(lookYaw); const hx = tx, hy = ty + 1.55, hz = tz;
        let k = 1; for (let i = 1; i <= 8; i++) { const f = i / 8; const sx = hx - lx * dist * cp * f, sy = hy + dist * sp * f, sz = hz - lz * dist * cp * f; if (sy < (swimState.inWater ? Math.max(WATER_Y, terrainY(sx, sz)) : surfaceY(sx, sz, sy)) + 0.4 || blocked(sx, sy, sz)) { k = Math.max(0.18, (i - 1) / 8 - 0.04); break; } }
        wantPos.set(hx - lx * dist * cp * k + Math.cos(lookYaw) * 0.45, hy + dist * sp * k, hz - lz * dist * cp * k - Math.sin(lookYaw) * 0.45); wantLook.set(hx + lx * 2.5, hy - 0.15, hz + lz * 2.5);
      } else {
        if (lookIdle) glance *= Math.exp(-dt * 2.5); const ang = draw.heading + glance; const fx2 = -Math.sin(ang), fz2 = -Math.cos(ang);
        const accK = THREE.MathUtils.clamp(-cur.accel * 0.06, -0.8, 0.8); // subtle push-back on acceleration
        const cxT = draw.x - fx2 * (back + accK), czT = draw.z - fz2 * (back + accK);
        const inBoatCam = isBoatId(veh.id);
        const minCamY = (inBoatCam ? Math.max(WATER_Y, terrainY(cxT, czT)) : surfaceY(cxT, czT, draw.y)) + 1.15;
        wantPos.set(cxT, Math.max(minCamY, draw.y + camH), czT);
        const chase = chaseCameraOffsets(carW, carD, carH0, carR, draw.speed, camMode === 'far');
        const lookAhead = chase.lookAhead;
        const lookY = draw.y + chase.lookHeight;
        wantLook.set(draw.x + fx * lookAhead, lookY, draw.z + fz * lookAhead);
      }
      const inWaterCam = (driving && isBoatId(veh.id)) || (!driving && swimState.inWater);
      const gc = (inWaterCam ? Math.max(WATER_Y, terrainY(wantPos.x, wantPos.z)) : surfaceY(wantPos.x, wantPos.z, draw.y)) + (driving ? 1.2 : 0.4); if (wantPos.y < gc) wantPos.y = gc;
      if (camMode === 'first' && isLamborfeetiesFpv(camMode, veh)) { // t1017u: eye-level look (yaw/pitch), damped; third-person orbit unchanged
        const eye = 1.65, fwd = 0.15;
        if (!wasFP) { lookYaw = draw.heading; lookPitch = 0; smoothLookYaw = lookYaw; smoothLookPitch = 0; fpvStickS = 0; fpvStickT = 0; }
        const sm = dampFeetFpvLook(smoothLookYaw, smoothLookPitch, lookYaw, lookPitch, dt); smoothLookYaw = sm.yaw; smoothLookPitch = sm.pitch;
        const cp = Math.cos(smoothLookPitch), sp = Math.sin(smoothLookPitch);
        const lx = -Math.sin(smoothLookYaw), lz = -Math.cos(smoothLookYaw);
        wantPos.set(draw.x + lx * fwd * cp, draw.y + eye, draw.z + lz * fwd * cp);
        wantLook.set(draw.x + lx * 30 * cp, draw.y + eye + 30 * sp, draw.z + lz * 30 * cp);
        const ck = 1 - Math.exp(-dt * FPV_FEET_CAM_SMOOTH); if (wasFP) { camPos.lerp(wantPos, ck); camLook.lerp(wantLook, ck); } else { camPos.copy(wantPos); camLook.copy(wantLook); }
        wasFP = true; if (runner) runner.root.visible = false;
      } else if (camMode === 'first') { // Shuto-style 3D cockpit when driving ground vehicles, eye-level otherwise
        const eye = driving ? Math.min(1.85, 1.12 + carR * 0.18) : 1.65, fwd = driving ? carR * 0.18 : 0.15;
        wantPos.set(draw.x + fx * fwd, renderCarY + eye, draw.z + fz * fwd); wantLook.set(draw.x + fx * 32, renderCarY + eye - 0.45, draw.z + fz * 32);
        camPos.copy(wantPos); camLook.copy(wantLook); wasFP = true;
        if (driving) { carRoot.visible = false; blob.visible = false; } if (runner) runner.root.visible = false;
      } else {
        if (wasFP) { wasFP = false; carRoot.visible = hasParked && !footOnly; blob.visible = carRoot.visible; if (footOnly || veh.foot) { lookYaw = draw.heading; lookPitch = 0.3; smoothLookYaw = lookYaw; smoothLookPitch = 0; } }
        const follow = driving ? 5 : 5 + Math.min(5, Math.abs(draw.speed) * 0.3); const k = 1 - Math.exp(-dt * follow); camPos.lerp(wantPos, k); const camFloor = (inWaterCam ? Math.max(WATER_Y, terrainY(camPos.x, camPos.z)) : surfaceY(camPos.x, camPos.z, draw.y)) + (driving ? 1.35 : 0.55); if (camPos.y < camFloor) camPos.y = camFloor; camLook.lerp(wantLook, 1 - Math.exp(-dt * 8)); // t1057u: on foot, keep lag ~the old 7.2 m/s feel
      }
      camera.position.copy(camPos); camera.lookAt(camLook);
      if (shakeAdd > 0) { shake = Math.max(shake, shakeAdd); shakeAdd = 0; }
      if (shake > 0.001) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; camera.position.z += (Math.random() - 0.5) * shake; shake *= Math.exp(-dt * 7); }
      const fovT = baseFov + (driving ? Math.min(7, Math.abs(draw.speed) * 0.12) : 0); if (Math.abs(camera.fov - fovT) > 0.05) { camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 4)); camera.updateProjectionMatrix(); }
    }
    // shadow follows the car
    if (q.shadow > 0 && sun.castShadow) { const sn = (q.shadowExtent * 2) / q.shadow; const sx = Math.round(draw.x / sn) * sn, sz = Math.round(draw.z / sn) * sn; sun.target.position.set(sx, draw.y, sz); sun.position.set(sx + lightDir.x * 180, draw.y + lightDir.y * 180, sz + lightDir.z * 180); sun.target.updateMatrixWorld(); if (shadowSkipNow() > 1 && frameNo % shadowSkipNow() === 0) renderer.shadowMap.needsUpdate = true; }
    city.update(dt, t, camera.position); mountain.update(dt, t, nightK); setLamps(t);
    if (!Number.isFinite(camera.position.x + camera.position.y + camera.position.z)) { camera.position.set(draw.x, draw.y + 4, draw.z); camPos.copy(camera.position); }
    followSky(camera.position);
    const wSt = weather.update(dt, camera.position, nightK);
    (city as any).setNight?.(nightK, wSt.wetK);
    const camUnderwater = mode === 'foot' && swimState.underwater && camera.position.y < swimState.surfaceY - 0.05;
    if (scene.fog instanceof THREE.Fog) {
      if (camUnderwater) {
        scene.fog.color.copy(UNDERWATER_BG);
        scene.fog.near = 1.5;
        scene.fog.far = 38;
        scene.background = UNDERWATER_BG;
        sky.visible = false;
      } else {
        if (scene.background !== null) { scene.background = null; const domeOp = nightDomeMat.uniforms.uOpacity.value as number; nightDome.visible = domeOp > 0.01; sky.visible = domeOp < 0.99 && !hdriSky.mesh.visible; }
        else if (hdriSky.mesh.visible && sky.visible) { sky.visible = false; }
        const fNearBase = 120 + (1 - nightK) * 100;
        scene.fog.near = Math.max(18, fNearBase * (1 - 0.65 * wSt.fogK - 0.35 * wSt.stormK));
        scene.fog.far = Math.max(115, q.far * (1 - 0.62 * wSt.fogK - 0.30 * wSt.stormK));
      }
    }
    // Phase B: Water VFX, moored boat bobbing, active boat wakes & sunken treasures
    waterFxT += dt;
    if (waterFxT >= 0.08) {
      waterFxT = 0;
      if (mode === 'foot' && swimState.inWater) {
        const sp = Math.abs(draw.speed);
        if (swimState.underwater) {
          waterFx.bubble(draw.x, draw.y + 1.1, draw.z, sp > 1 ? 2 : 1);
        } else if (swimState.swimming) {
          waterFx.ripple(draw.x, swimState.surfaceY, draw.z, 0.55, sp > 1 ? 2.8 : 1.9, 1.1);
          if (sp > 1.2) {
            waterFx.splash(draw.x, swimState.surfaceY, draw.z, 3, 1.8, 0.55);
            if (now - lastSplashAt > 520) { lastSplashAt = now; audio.splash(0.35); }
          }
        } else if (sp > 0.5) {
          const k = swimState.posture === 'waist' ? 1.0 : swimState.posture === 'knee' ? 0.72 : 0.45;
          waterFx.ripple(draw.x, swimState.surfaceY, draw.z, 0.35 * k, 1.8 * k, 0.85);
          waterFx.splash(draw.x, swimState.surfaceY, draw.z, Math.ceil(3 * k), 1.4 * k, 0.35);
          if (now - lastSplashAt > 480) { lastSplashAt = now; audio.splash(0.22 * k); }
        }
      } else if (driving && isBoatId(veh.id)) {
        const bsp = BOAT_SPECS[veh.id as BoatTypeId];
        const wyB = WATER_Y + waveHeightAt(draw.x, draw.z, t);
        const bAccel = Math.max(0, (draw.speed - prevBoatSpeed) / Math.max(0.08, dt));
        waterFx.wake(draw.x, wyB, draw.z, draw.heading, bsp.beam * 0.5, draw.speed);
        waterFx.bowSpray(draw.x, wyB, draw.z, draw.heading, bsp.beam * 0.5, bsp.length * 0.5, draw.speed, cur.steer, bAccel);
      }
    }
    // Phase 2: Dynamic curved V-wakes, hard-turn carve splashes, wave-hit splashes & AI cruising boats
    waterBoatContacts.length = 0;
    carveSplashT += dt;
    if (driving && isBoatId(veh.id)) {
      const bsp = BOAT_SPECS[veh.id as BoatTypeId];
      const wyB = WATER_Y + waveHeightAt(draw.x, draw.z, t);
      const bAccel = (draw.speed - prevBoatSpeed) / Math.max(0.016, dt);
      prevBoatSpeed = draw.speed;
      boatWakes.updateBoat(0, {
        x: draw.x, z: draw.z, heading: draw.heading, speed: draw.speed, steer: cur.steer,
        halfBeam: bsp.beam * 0.5, halfLength: bsp.length * 0.5, accel: Math.max(0, bAccel * 0.14), active: true,
      }, dt, t);
      waterBoatContacts.push({ x: draw.x, z: draw.z, heading: draw.heading, halfBeam: bsp.beam * 0.5, halfLength: bsp.length * 0.5, speed: draw.speed });
      // Hard-turn carving splash or wave-crest slam splash
      const waveDrop = prevBoatWaveY - wyB;
      prevBoatWaveY = wyB;
      if (carveSplashT > 0.24 && Math.abs(draw.speed) > 9 && (Math.abs(cur.steer) > 0.52 || waveDrop > 0.085)) {
        carveSplashT = 0;
        waterFx.carveSplash(draw.x, wyB, draw.z, draw.heading, bsp.beam * 0.5, draw.speed, cur.steer);
      }
    } else {
      prevBoatSpeed = 0;
      boatWakes.updateBoat(0, { x: draw.x, z: draw.z, heading: draw.heading, speed: 0, steer: 0, halfBeam: 1, halfLength: 2, accel: 0, active: false }, dt, t);
    }
    aiBoats.tick(dt, t, boatWakes, waterBoatContacts, nightK);
    boatWakes.tick(dt, t, sun.color, nightK, gfx.weather ? wSt.stormK : 0);
    wStLastStorm = gfx.weather ? wSt.stormK : 0;
    waterCtrl?.setWeather(gfx.weather ? wSt.rainK : 0, wStLastStorm, gfx.weather ? wSt.cloudK : 0);
    waterCtrl?.setNight(nightK);
    waterCtrl?.setBoats(waterBoatContacts);
    waterFx.tick(dt, t, swimState.inWater ? swimState.surfaceY : WATER_Y);
    if (activeBoatRig?.updateLights) activeBoatRig.updateLights(t, siren > 0);
    for (const mb of mooredBoats) {
      if (mb.taken) continue;
      mb.rig.root.position.y = WATER_Y + waveHeightAt(mb.slip.x, mb.slip.z, t) - 0.04;
      mb.rig.root.rotation.z = Math.sin(t * 1.6 + mb.slip.x) * 0.035;
      mb.rig.root.rotation.x = Math.cos(t * 1.3 + mb.slip.z) * 0.025;
      if (mb.rig.updateLights) mb.rig.updateLights(t, false);
    }
    const foundTr = treasureVis.tick(t, waterFx, draw.x, draw.y + 0.8, draw.z, mode === 'foot' && swimState.underwater);
    if (foundTr) {
      say(`💎 ${foundTr.name}! +${foundTr.reward.toLocaleString()}`);
      audio.splash(0.85);
      o.onTreasure?.(foundTr.reward, foundTr.name);
    }
    if (wSt.stormK > 0.02 || wSt.flashK > 0.01) {
      sun.intensity = Math.max(0, sun.intensity * (1 - 0.55 * wSt.stormK) + wSt.flashK * 2.2);
    }
    nightEnvTick();
    const lg = (city as any).lampGlow as THREE.Points | null; if (lg) (lg.material as THREE.PointsMaterial).opacity += (glowK * 0.55 - (lg.material as THREE.PointsMaterial).opacity) * Math.min(1, dt * 2);
    head.intensity = driving && !fly ? 16 * Math.min(1, nightK * 1.2) * (dmgLamp ? 0.55 : 1) : 0;
    // world clock: continuous day / night, lights fade with it
    if (now - lastSave > 3000 && !paused) { lastSave = now; savePose(); }
    hour = advanceHour(hour, dt * timeScale, dayMin); if (frameNo % 3 === 0) applyHour(hour); if (frameNo % 300 === 0) saveClock(hour);
    if (qName !== 'optimized-high' || frameNo % 2 === 0) city.tickWater(now / 1000); city.setWaterSun?.(sunDir, sun.color); fountain.update((now - fountainT0) / 1000, nightK, sunDir, camera, renderer.domElement.height);
    windows?.setNight(nightK); nightSky.update(nightK, sunDir, camera.position); traffic?.setNight(nightK);
    neonCity.group.visible = gfx.dynamicLighting; neonCity.setNight(gfx.dynamicLighting ? nightK : 0); neonCity.update(dt, camera.position, nightK);
    weather.group.visible = gfx.weather;
    const roadWet = (gfx.weather && (wSt.id === 'rain' || wSt.id === 'storm') ? 0.92 : 0) + (nightK > 0.35 && districtAt(cur.z, cur.x) === 'downtown' ? 0.55 * nightK : 0);
    city.setRoadWetness(gfx.reflections ? Math.min(1, roadWet) : 0);
    cockpit.update({ visible: driving && !fly && camMode === 'first', steer: draw.speed >= 0 ? cur.steer : -cur.steer, speedMps: draw.speed, nightK, rainK: wSt.rainK, dt, boost: input.boosting });
    // Storefront / sign emissives pop vibrantly at night; bloom stays crisp
    for (const e of emissives) e.m.emissiveIntensity = Math.min(e.base, 1.5) * (0.22 + 0.48 * nightK) + Math.min(e.base, 3.2) * 0.65 * nightK;
    if (post) post.bloom.strength = 0.10 + 0.14 * nightK; tickLampLights(dt);
    if (!sun.castShadow && q.shadow > 0) setShadow();
    if (traffic && !qaFrozen) traffic.update(dt, t, { x: draw.x, z: draw.z, speed: driving ? draw.speed : draw.speed * 0.5, heading: draw.heading, foot: !driving });
    tickLightBar(now); tickBrakeLights(dt, driving); airport.tick(dt, draw.x, draw.z); militaryBase.tick(dt, draw.x, draw.z, hasMilitaryCard);
    if (hdNpcs.length) {
      const cx = camera.position.x, cz = camera.position.z;
      for (const h of hdNpcs) {
        h.slot.getWorldPosition(npcWp);
        const dx = npcWp.x - h.lastX, dz = npcWp.z - h.lastZ;
        const speed = dt > 1e-4 ? Math.hypot(dx, dz) / dt : 0;
        if (speed > 0.15) h.npc.root.rotation.y = Math.atan2(dx, dz) - h.slot.rotation.y;
        h.lastX = npcWp.x; h.lastZ = npcWp.z;
        const distSq = (npcWp.x - cx) * (npcWp.x - cx) + (npcWp.z - cz) * (npcWp.z - cz);
        h.npc.update(dt, speed, distSq);
      }
    }
    if (car && veh.id === 'battle-tank') { const tur = car.getObjectByName('tank_turret'); if (tur) tur.rotation.y += (cur.steer * 0.75 - tur.rotation.y) * Math.min(1, dt * 4); }
    if (car && carRoot.visible && eff.smoke > 0) fx.smoke(carX - Math.sin(carH) * carLen * 0.36, carY + carH0 * 0.85, carZ - Math.cos(carH) * carLen * 0.36, eff.smoke, dt); fx.tick(dt, carY);
    { // ground dust: emitted behind the rear wheels when moving, tinted by the sun (warm by day, cool at night)
      const sp = Math.abs(draw.speed); const surf: string = surfaceTypeAt(draw.x, draw.z, draw.y);
      const loose = surf === 'dirt' || surf === 'gravel' || surf === 'mud' || surf === 'grass';
      const want = mode === 'drive' && !fly && !cur.airborne && sp > (loose ? 4 : 13) && !isBoatId(veh.id);
      const wantFoot = mode === 'foot' && sp > 3.2 && !swimState.inWater;
      if (want || wantFoot) {
        dustAccW += dt * (want ? Math.min(34, 6 + sp * 0.7) * (loose ? 1.6 : 0.55) : 7) * dustRate;
        const fxn2 = -Math.sin(draw.heading), fzn2 = -Math.cos(draw.heading);
        const warm = 1 - nightK; const tint: [number, number, number] = loose ? [0.62 * warm + 0.12, 0.52 * warm + 0.12, 0.38 * warm + 0.14] : [0.72 * warm + 0.16, 0.68 * warm + 0.16, 0.62 * warm + 0.18];
        while (dustAccW >= 1) { dustAccW -= 1;
          if (want) { const side = Math.random() < 0.5 ? -1 : 1; const rx2 = Math.cos(draw.heading) * side * carR * 0.7, rz2 = -Math.sin(draw.heading) * side * carR * 0.7;
            groundDust.emit(draw.x - fxn2 * carLen * 0.42 + rx2, draw.y + 0.25, draw.z - fzn2 * carLen * 0.42 + rz2, -fxn2 * 1.2 + (Math.random() - 0.5) * 1.4, 0.5 + Math.random() * 0.6, -fzn2 * 1.2 + (Math.random() - 0.5) * 1.4, loose ? 0.9 : 0.6, loose ? 1.3 : 0.9, tint[0], tint[1], tint[2]); }
          else groundDust.emit(draw.x - fxn2 * 0.25 + (Math.random() - 0.5) * 0.3, draw.y + 0.08, draw.z - fzn2 * 0.25 + (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.4, 0.35, (Math.random() - 0.5) * 0.4, 0.32, 0.6, tint[0], tint[1], tint[2]);
        }
      } else dustAccW = 0;
      groundDust.tick(dt);
    } if (siren === 1 && !driving) { siren = 2; audio.siren(null); }
    // distance culling of instanced cells (a few per frame)
    CULL_U.uCullCam.value.copy(camera.position); CULL_U.uCullBase.value = spec.lodCullDistance;
    if (frameNo % 6 === 0) { const cx = camera.position.x, cz = camera.position.z; for (const c of cells) { const bs = c.mesh.boundingSphere; if (!bs) continue; const d = Math.hypot(bs.center.x - cx, bs.center.z - cz) - bs.radius; c.mesh.visible = d < spec.lodCullDistance * govCull * (c.tall ? 2.4 : c.small ? 0.42 : c.heavy ? 0.68 : 1); if (c.caster) c.mesh.castShadow = d < shadowR(); } }
    audio.update({ speed: draw.speed, top: veh.top, mode, fly, boat: driving && isBoatId(veh.id), underwater: mode === 'foot' && swimState.underwater, boosting: input.boosting, city: Math.min(1, (traffic?.stats().cars ?? 0) / 20) });
    lastWeatherDim = gfx.weather ? Math.min(1, wSt.rainK * 0.9 + (wSt.id === 'fog' ? 0.55 : 0)) : 0;
    const mirrorOn = (spec.reflectionQuality === 'planar-half' || spec.reflectionQuality === 'planar-full') && gfx.reflections && !govNoMirror;
    const mirrorActive = planarMirror.render(renderer, scene, camera, city.oceanMesh ?? null, mirrorOn, frameNo);
    city.setWaterPlanar?.(mirrorActive ? planarMirror.texture : null, planarMirror.textureMatrix, mirrorActive ? (resolvedTier === 'ultra' ? 0.68 : 0.56) : 0);
    if (post) {
      post.setColorGrade(nightK, duskK);
      const shaftsOn = spec.sunShafts && gfx.bloom && !govNoShafts && sunDir.y > -0.02 && nightK < 0.65;
      if (shaftsOn) {
        camera.getWorldDirection(camFwdV);
        const lookSun = Math.max(0, camFwdV.dot(sunDir));
        sunProjV.copy(camera.position).addScaledVector(sunDir, 900).project(camera);
        const sx = sunProjV.x * 0.5 + 0.5, sy = sunProjV.y * 0.5 + 0.5;
        const elevBoost = THREE.MathUtils.clamp(1.15 - sunDir.y * 1.1, 0.35, 1.15);
        const strength = lookSun > 0.25 && sunProjV.z < 1 ? Math.pow((lookSun - 0.25) / 0.75, 1.6) * elevBoost * (1 - nightK) * (1 - lastWeatherDim * 0.85) * 0.62 : 0;
        post.setSunShafts(sx, sy, strength, sun.color);
      } else {
        post.setSunShafts(0.5, 0.5, 0);
      }
    }
    const ssaoOn = spec.aoQuality !== 'off' && gfx.ambientOcclusion && !govNoSsao;
    renderer.info.reset();
    if (post) post.render({ scene, camera, enabled: ssaoOn, intensity: spec.aoQuality === 'high' ? 0.48 : 0.40 }); else renderer.render(scene, camera);
    lastCalls = renderer.info.render.calls; lastTris = renderer.info.render.triangles;
    if (firstFrameMs === null) { firstFrameMs = performance.now() - t0; (globalThis as any).__worldFirstFrame = true; }
    if (frameNo === 20 || frameNo === 70) blankGuard();
    if (o.onHud && now - hudT > 150) { hudT = now;
      const locked = (id: DistrictId) => id !== 'starter' && !city.isOpen(id);
      const g = nearestGate(draw.x, draw.z, locked); const dl = driving && Math.abs(draw.speed) < 16 ? pad(draw.x, draw.z) : (!driving ? pad(draw.x, draw.z) : null);
      const nearCar = mode === 'foot' && !tr && hasParked && nearOwn(draw.x, draw.z);
      if (msg && now - msgT > 2500) msg = null;
      o.onHud({ vehicle: veh.id, condition: Math.round(dmgOf().condition), dead: !veh.fly && eff.dead && dmgMode === 'performance', interact: interactTarget(), charState: runner ? runner.state() : 'IDLE', msg, clock: clockLabel(hour), hour, phase: phaseOf(hour), weather: weather.state.id, speedKmh: Math.round((fly ? Math.hypot(draw.speed, draw.vLat) : Math.abs(draw.speed)) * 3.6), x: draw.x, z: draw.z, heading: draw.heading, mode, nearCar, flying: driving && fly, alt: Math.max(0, Math.round(draw.y - (groundAt(draw.x, draw.z, draw.y) - LIFT))), boostLeft, coolLeft,
        gate: g ? { district: g.district, dist: g.dist } : null, district: districtAt(draw.z, draw.x), dealer: dl ? { id: dl.id, name: dl.name, district: dl.district, tiers: dl.tiers } : null, car: ((): WorldHud['car'] => { const g = ghosts.find((q) => q.own); if (g) return { x: g.x, z: g.z, heading: g.heading }; return mode === 'foot' && hasParked ? { x: parked.x, z: parked.z, heading: parked.heading } : null; })(), borrowed: !drivingOwn, tod, police: driving && !!veh.emergency, siren, emergency: veh.emergency, elevM: Math.max(0, Math.round(draw.y)), surface: surfaceTypeAt(draw.x, draw.z, draw.y, onGroundRoad(draw.x, draw.z, 1.5)), waterPosture: mode === 'foot' ? swimState.posture : 'dry', swimming: mode === 'foot' && swimState.swimming, underwater: mode === 'foot' && swimState.underwater, canDive: mode === 'foot' && swimState.canDive, canClimbOut: mode === 'foot' && swimState.canClimbOut, oxygen: swimState.oxygen, waterDepth: Math.round(swimState.depth * 100) / 100, inBoat: driving && isBoatId(veh.id), hasMilitaryCard, airspace: milAirspaceHud, nearMilitaryCommand: hasMilitaryCard && Math.hypot(draw.x - MILITARY_COMMAND_SPOT.x, draw.z - MILITARY_COMMAND_SPOT.z) < 24, nearC130Ramp: mode === 'foot' && militaryBase.isNearC130Ramp(draw.x, draw.z), c130RampOpen: militaryBase.isC130RampOpen(), nearC130Cockpit: mode === 'foot' && hasMilitaryCard && militaryBase.isNearC130Cockpit(draw.x, draw.z), nearPoliceBoard, policePursuit: policePursuitHud, nearShowroomCar, airborne: driving && !!cur.airborne }); }
  }

  // ---- load everything (real progress), then start the loop
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const loadAll = () => {
    // stage 1 already happened (renderer, sky, fog, procedural terrain + roads + colliders are in and the loop is running)
    label = 'Warming up the garage'; (ktx2 as any).init?.(); // the texture transcoder downloads in parallel with the car, before any prop competes for the link
    const playable = setVehicle(veh.id).then(() => { stage = 'playable'; playableMs = performance.now() - t0; (globalThis as any).__worldPlayable = true; tick('Warming up the garage'); o.onLoad?.(Math.min(0.99, doneN / totalN), 'Loading the neighbourhood', 'playable'); });
    // the driver: needed to get out of the car, not to drive; retried once in the background if it fails
    // t955u: every traffic car gets a seated driver (two baked outfits, instanced; hidden past the quality's LOD radius)
    driverRig = null; let driversOn = false; let hdNpcsAttached = false;
    const attachHdNpcs = () => {
      if (hdNpcsAttached || !driverRig || disposed) return;
      hdNpcsAttached = true;
      try {
        const rig = driverRig;
        const slots: THREE.Object3D[] = [];
        scene.traverse((o) => { if (o.userData && o.userData.blockyNpc !== undefined) slots.push(o); });
        slots.forEach((slot, idx) => {
          for (const c of slot.children) c.visible = false;
          const role = (slot.userData.npcRole as NpcRole | undefined) ?? 'airport';
          const pool = NPC_ROLE_OUTFITS[role] ?? NPC_ROLE_OUTFITS.airport;
          const outfit = pool[idx % pool.length];
          const npcH = 1.74 + ((idx * 37) % 10) * 0.012;
          const npc = createAnimatedNpc(rig, outfit, npcH);
          npc.root.userData.attachedFixture = true;
          slot.add(npc.root);
          const wp = new THREE.Vector3();
          slot.getWorldPosition(wp);
          hdNpcs.push({ npc, slot, lastX: wp.x, lastZ: wp.z });
        });
      } catch (e) { console.warn('world hd npcs', e); }
    };
    const attachDrivers = () => { if (driversOn || !driverRig || !traffic || disposed || (globalThis as any).__worldNoDrivers) return; driversOn = true;
      try { const rig = driverRig;
        traffic.setHdPedestrians(PEDESTRIAN_OUTFITS.map((o) => bakeWalk(rig, o, 6)));
        drvBaked = DRIVER_OUTFITS.map((o) => bakeSeated(rig, o)); traffic.setDrivers(drvBaked, qName === 'optimized-high' ? 75 : qName === 'high' ? 95 : 120);
        traffic.setDriverWalkers(DRIVER_OUTFITS.map((o) => bakeWalk(rig, o, 6))); } catch (e) { console.warn('world drivers', e); } };
    const loadDriver = (attempt = 0): Promise<void> => loadRig({ loadAsync: (u: string) => fetchGltf(u, 1) } as any, `${roadBase}models/runner/`, `${base}models/runner-anims.glb`).then((rig) => { if (disposed) return; const rn = createCharacter(rig); runner = rn; driverRig = rig; attachHdNpcs(); attachDrivers(); rn.root.visible = false; scene.add(rn.root); tick('Dressing the driver'); }).catch((e) => { console.warn('world character', e); if (attempt < 1 && !disposed) { fetcher.resetFailed(); return sleep(8000).then(() => loadDriver(1)); } failedModels.push('__driver'); tick(); });
    let readyNear: () => void = () => {}; const ready = new Promise<void>((r) => { readyNear = () => { stage = stage === 'ready' ? 'ready' : 'playable'; (globalThis as any).__worldNearReady = true; r(); }; });
    const done = (async () => {
      await playable; if (disposed) return;
      const inst = instanceAll(); // stage 3/4 only start once the player can move: the car + transcoder get the whole link first
      const driver = loadDriver();
      await inst.near; TB.nearModels = Math.round(performance.now() - t0); label = 'Filling the streets';
      const gates = city.attachModels().then(() => tick()).catch((e) => { console.warn('world gates', e); tick(); });
      const env = Promise.all([loadDayEnv(), loadEnv(), loadNightEnv()]).then(() => tick('Lighting the skyline')).catch((e) => { console.warn('world env', e); tick(); });
      // Upfront preload + GPU warm-up (12 s safety cap so loader never hangs): compile all shaders & warm VRAM before gameplay starts!
      await Promise.race([Promise.all([gates, env, driver]), sleep(12000)]); if (disposed) return;
      try { renderer.compile(scene, camera); renderer.render(scene, camera); renderer.render(scene, camera); } catch { /* ignore warm-up error */ }
      readyNear();
      await sleep(fetcher.profile().trafficStartDelayMs); if (disposed) return;
      createTraffic({ loadModel: (sl: string) => model(sl, 20), parent: scene, isLocked, tick: () => tick('Filling the streets'), cars: q.cars, peds: q.peds }).then((t) => { if (disposed) { t.dispose(); return; } traffic = t; attachDrivers(); }).catch((e) => console.warn('world traffic', e));
      await Promise.all([inst.far, driver]); if (disposed) return; TB.farModels = Math.round(performance.now() - t0); const tw0 = performance.now();
      windows = buildFittedWindows(places, winTpl, cullMulBySlug, qName === 'optimized-high' ? 0.85 : 1); TB.windows = Math.round(performance.now() - tw0); scene.add(windows.mesh); // t969u: windows ON the real facades, culled with their building
      label = 'Ready'; stage = 'ready'; refreshIndex(); loadMs = performance.now() - t0; (globalThis as any).__worldLoaded = true; o.onLoad?.(1, 'Ready', 'ready');
      renderer.compileAsync(scene, camera).catch(() => undefined);
    })().catch((e) => console.warn('world background load', e));
    done.finally(() => readyNear()); return { playable, done, ready };
  };
  totalN = 6 + places.size + 4;
  raf = requestAnimationFrame(frame); const loading = loadAll();

  function exitVehicle(): boolean {
    if (mode !== 'drive' || footOnly || tr) return false;
    if (!runner && !veh.rider) { say(failedModels.includes('__driver') ? 'Driver model unavailable' : 'Your driver is still loading…'); return false; }
    // t972u: bail out of any flying vehicle mid-air: the character drops beside it and falls with gravity; the aircraft
    // settles / glides down on its own (tickParkedAir) and stays parked where it lands
    if (flies(veh) && (cur.y - surfaceY(cur.x, cur.z, cur.y) > 1.5 || Math.abs(cur.speed) > 2.2)) {
      copyCar(parked, cur); parked.vLat = 0; parkedAir = true; const h = cur.heading; const rx = Math.cos(h), rz = -Math.sin(h); const side = carHalfW + 1.2;
      const sp0 = Math.max(-6, Math.min(6, cur.speed)); { /* t1041u: step out on the side that is still over the same roof / ground (a landed aircraft near a roof edge), else the left */ const g0 = groundAt(cur.x, cur.z, cur.y); const fxx = -Math.sin(h), fzz = -Math.cos(h);
        const sides: [number, number][] = [[-rx, -rz], [rx, rz], [-fxx, -fzz], [fxx, fzz]]; const safe = (x: number, z: number) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => groundAt(x + a, z + b, cur.y) >= g0 - 0.3); // 1 m of the same surface all round
        let ok: [number, number] = [sides[0][0] * side, sides[0][1] * side]; let found = false; for (const k of [1, 0.6, 0.3]) { for (const [ux, uz] of sides) if (!found && safe(cur.x + ux * side * k, cur.z + uz * side * k) && !blocked(cur.x + ux * side * k, cur.y, cur.z + uz * side * k)) { ok = [ux * side * k, uz * side * k]; found = true; } } cur.x += ok[0]; cur.z += ok[1]; } cur.y -= 0.6; cur.vy = Math.min(0, cur.vy); cur.speed = Math.abs(sp0); cur.roll = 0; cur.pitch = 0;
      if (sp0 < 0) cur.heading = h + Math.PI; copyCar(prev, cur); mode = 'foot'; lookYaw = cur.heading; charYaw = cur.heading; input.climb = 0; input.throttle = 0; input.steer = 0; runner?.act(null); return true; }
    // Phase B: exit boat cleanly onto a nearby dock OR right into swimming mode on open water!
    if (isBoatId(veh.id)) {
      cur.speed = 0; cur.vLat = 0; copyCar(parked, cur);
      const h = parked.heading; const rx = Math.cos(h), rz = -Math.sin(h);
      const bsp = BOAT_SPECS[veh.id as BoatTypeId];
      const side = bsp.beam * 0.5 + 1.6;
      let landedDock: { x: number; z: number; y: number } | null = null;
      for (const sgn of [-1, 1]) {
        for (const dist of [side, side + 1.5, side + 2.8]) {
          const tx = parked.x + rx * sgn * dist, tz = parked.z + rz * sgn * dist;
          const dk = dockDeckAt(tx, tz);
          if (dk) { landedDock = { x: tx, z: tz, y: dk.deckY + LIFT }; break; }
        }
        if (landedDock) break;
      }
      if (landedDock) {
        cur.x = landedDock.x; cur.z = landedDock.z; cur.y = landedDock.y;
        swimState.swimming = false; swimState.underwater = false; swimState.posture = 'dry';
      } else {
        cur.x = parked.x - rx * side; cur.z = parked.z - rz * side; cur.y = WATER_Y - 1.15;
        swimState.swimming = true; swimState.underwater = false; swimState.posture = 'tread';
        waterFx.splash(cur.x, WATER_Y, cur.z, 10, 2.4, 0.7);
        audio.splash(0.75);
      }
      cur.roll = 0; cur.pitch = 0; cur.vy = 0; copyCar(prev, cur);
      mode = 'foot'; lookYaw = cur.heading; charYaw = cur.heading;
      input.throttle = 0; input.steer = 0; runner?.act(null);
      return true;
    }
    if (Math.abs(cur.speed) > 2.2) { say('Slow down to get out'); return false; }
    cur.speed = 0; cur.vLat = 0; copyCar(parked, cur); copyCar(prev, cur); // the car stays exactly here
    const h = parked.heading; const rx = Math.cos(h), rz = -Math.sin(h), fx = -Math.sin(h), fz = -Math.cos(h); const side = carHalfW + 1.25, endL = carLen / 2 + 1.35;
    const cands: [number, number, number][] = [[-rx * side, -rz * side, h - Math.PI / 2], [rx * side, rz * side, h + Math.PI / 2], [-fx * endL, -fz * endL, h + Math.PI], [fx * endL, fz * endL, h]];
    let pick = cands.find(([dx, dz]) => freeSpot(parked.x + dx, parked.z + dz, parked.y)); if (!pick) { say('No room to get out here'); return false; }
    const ex = parked.x + pick[0], ez = parked.z + pick[1], ey = surfaceY(ex, ez, parked.y) + LIFT;
    cur.x = ex; cur.z = ez; cur.y = ey; cur.heading = pick[2]; cur.speed = 0; cur.vy = 0; cur.roll = 0; cur.pitch = 0;
    input.climb = 0; input.throttle = 0; input.steer = 0; copyCar(prev, cur); lookYaw = pick[2]; charYaw = pick[2];
    mode = 'foot'; tr = null; runner?.act(null); return true;
  }
  function nearOwn(x: number, z: number) { return hasParked && bodyDist(x, z, parked.x, parked.z, parked.heading, carLen / 2, carHalfW) < enterReach(carLen / 2); }
  function enterVehicle(): boolean {
    if (mode !== 'foot' || tr) return false;
    if (hasParked && nearOwn(cur.x, cur.z) && !parkedAir) { startEnter(); return true; }
    const g = nearGhost(cur.x, cur.z); if (g) { void takeCar({ kind: 'ghost', g }); return true; }
    const mb = nearMooredBoat(cur.x, cur.z); if (mb) { void boardMooredBoat(mb); return true; }
    const pf = nearProcFleet(cur.x, cur.z); if (pf) { void boardProcFleet(pf); return true; }
    const p = nearParked(cur.x, cur.z); if (p && parkedVehicleId(p.model)) { void takeCar({ kind: 'parked', p }); return true; }
    const tc = traffic?.nearStopped(cur.x, cur.z, ENTER_BODY); if (tc && parkedVehicleId(tc.model)) { void takeCar({ kind: 'traffic', t: tc }); return true; }
    return false;
  }
  const interactTarget = (): WorldHud['interact'] => {
    if (tr || !nearReady) return null; // t983u: no buttons while loading
    // t1168u: ground-level prompts (ENTER, garage, dealership, delivery board, hunts, cargo) never show while flying above them
    if (mode === 'drive' && flies(veh) && cur.y - surfaceY(cur.x, cur.z, cur.y) > AIR_PROP_CLEAR) return null;
    if (mode === 'foot' && hasParked && nearOwn(cur.x, cur.z)) return { kind: 'car', label: 'ENTER' };
    if (mode === 'foot') {
      if (hasMilitaryCard && militaryBase.isNearC130Cockpit(cur.x, cur.z)) return { kind: 'car', label: 'FLY C-130J', id: 'c130-fly' };
      const g = nearGhost(cur.x, cur.z); if (g) return { kind: 'car', label: g.own ? 'ENTER' : 'ENTER', id: `ghost:${ghosts.indexOf(g)}` };
      const mb = nearMooredBoat(cur.x, cur.z); if (mb) return { kind: 'car', label: `ENTER ${BOAT_SPECS[mb.slip.boatType].name.toUpperCase()}`, id: `boat:${mb.slip.id}` };
      const pf = nearProcFleet(cur.x, cur.z); if (pf) return { kind: 'car', label: `ENTER ${(WORLD_VEHICLE_BY_ID[pf.spawn.id]?.name ?? pf.spawn.id).toUpperCase()}`, id: `proc:${parkedProcFleet.indexOf(pf)}` };
      const p = nearParked(cur.x, cur.z); if (p && parkedVehicleId(p.model)) return { kind: 'car', label: 'ENTER', id: `parked:${parkedCars.indexOf(p)}` };
      const tc = traffic?.nearStopped(cur.x, cur.z, ENTER_BODY); if (tc && parkedVehicleId(tc.model)) return { kind: 'car', label: 'ENTER', id: `traffic:${tc.i}` }; }
    if (mode === 'foot' || Math.abs(cur.speed) < 4) { let best: WorldPoi | null = null, bd = 1e9; for (const p of pois) { const d = Math.hypot(cur.x - p.x, cur.z - p.z); const r = (p.r ?? 4) + (mode === 'drive' ? carR + 2 : 0); if (d < r && d < bd) { bd = d; best = p; } }
      if (best) return { kind: best.kind, label: best.label, id: best.id }; }
    const dl = pad(cur.x, cur.z); if (dl && (mode === 'foot' || Math.abs(cur.speed) < 4)) return { kind: 'dealer', label: 'DEALERSHIP', id: dl.id };
    if (nearReady && (Math.hypot(cur.x - GARAGE_APRON.x, cur.z - GARAGE_APRON.z) < 13 || Math.hypot(cur.x - SPAWN.x, cur.z - SPAWN.z) < 8) && (mode === 'foot' || Math.abs(cur.speed) < 4)) return { kind: 'garage', label: dmgOf().condition < 100 ? 'MECHANIC · REPAIR' : 'MECHANIC · GARAGE' };
    return null; };
  /** t1025u: a race opponent's model: same loader / stretch / rotation / scale as setVehicle, wheels spin + front wheels steer, no driver, no lights */
  async function createRacerModel(id: string): Promise<Racer> {
    const v = WORLD_VEHICLE_BY_ID[id]; if (!v || v.foot || v.fly) throw new Error('not a race vehicle');
    let inner: THREE.Object3D; try { inner = (await (v.source === 'rr' ? loadAt(`${roadBase}models/${v.file}`, `rr:${v.file}`, 0) : model(v.id, 0))).clone(true); } catch (e) { console.warn('racer model', v.id, e); inner = placeholderCar(); }
    if (v.stretch) { inner.traverse((n: any) => { if (n.isMesh && !/wheel|caliper|brake|tire|rim/i.test(n.name) && !/wheel_/i.test(n.parent?.name || '')) { n.scale.z *= v.stretch!; n.position.z *= v.stretch!; } }); ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR'].forEach((nm) => { const x = inner.getObjectByName(nm); if (x) x.position.z *= v.stretch!; }); }
    if (v.rot) inner.rotation.set(v.rot[0], v.rot[1], v.rot[2]); if (v.scale) inner.scale.multiplyScalar(v.scale);
    inner.traverse((m: any) => { if (m.isMesh) { m.castShadow = false; m.receiveShadow = false; } });
    const holder = new THREE.Group(); holder.add(inner); holder.rotation.y = Math.PI; const group = new THREE.Group(); group.add(holder); group.visible = false; scene.add(group);
    holder.updateMatrixWorld(true); const hq = holder.getWorldQuaternion(new THREE.Quaternion()).invert(); const wl: { o: THREE.Object3D; front: boolean; r: number; axle: THREE.Vector3; up: THREE.Vector3 }[] = [];
    for (const n of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) { const w = holder.getObjectByName(n); if (!w || !w.parent) continue; const bb = new THREE.Box3().setFromObject(w); const ctr = bb.getCenter(new THREE.Vector3());
      const piv = new THREE.Group(); w.parent.add(piv); piv.position.copy(w.parent.worldToLocal(ctr.clone())); piv.updateMatrixWorld(true); piv.attach(w);
      const pq = hq.clone().multiply(piv.parent!.getWorldQuaternion(new THREE.Quaternion())); const inv = pq.clone().invert();
      const sz = bb.getSize(new THREE.Vector3()); wl.push({ o: piv, front: n.includes('F'), r: Math.max(0.15, Math.max(sz.y, Math.min(sz.x, sz.z)) / 2), axle: new THREE.Vector3(1, 0, 0).applyQuaternion(inv).normalize(), up: new THREE.Vector3(0, 1, 0).applyQuaternion(inv).normalize() }); }
    const bb = new THREE.Box3().setFromObject(holder); const sz = bb.getSize(new THREE.Vector3()); const hw = Math.max(0.5, Math.min(sz.x, sz.z) / 2), hl = Math.max(sz.x, sz.z) / 2;
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(); let spin = 0;
    return { group, hw, hl, dispose() { scene.remove(group); },
      setPose(x, y, z, heading, steer, speed, pitch = 0, roll = 0) { group.visible = true; group.position.set(x, y, z); group.rotation.set(pitch, heading, roll, 'YXZ'); spin += speed * (1 / 60);
        for (const w of wl) { qa.setFromAxisAngle(w.axle, -spin / w.r); if (w.front) { qb.setFromAxisAngle(w.up, steer * 0.8); w.o.quaternion.copy(qb).multiply(qa); } else w.o.quaternion.copy(qa); } } };
  }
    // t1199u: a watercraft chosen from the garage while on land is moored at the nearest deep-water spot off a marina / shore
  const boatOnLand = (x: number, z: number) => terrainY(x, z) >= WATER_Y - 0.3 || WATER_Y - terrainY(x, z) < 0.6 || !!dockDeckAt(x, z);
  const nearestDeepWater = (x: number, z: number) => {
    let best: { x: number; z: number; h: number; d: number } | null = null;
    for (const dk of getMarinaDocks()) { for (const b of dk.boats) { const d = Math.hypot(b.x - x, b.z - z); if (!best || d < best.d) best = { x: b.x, z: b.z, h: b.heading, d }; } }
    for (let r = 6; r < 260; r += 6) for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2; const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (WATER_Y - terrainY(px, pz) > 1.2 && !dockDeckAt(px, pz)) { const d = r; if (!best || d < best.d) best = { x: px, z: pz, h: Math.atan2(-(x - px), -(z - pz)) + Math.PI, d }; r = 1e9; break; } }
    return best;
  };
  const moorBoatIfOnLand = () => {
    if (!isBoatId(veh.id)) return;
    const drivingBoat = mode === 'drive';
    const tx = drivingBoat ? cur.x : parked.x, tz = drivingBoat ? cur.z : parked.z;
    if (!boatOnLand(tx, tz)) return;
    const spot = nearestDeepWater(tx, tz); if (!spot) return;
    const y = WATER_Y - 0.04;
    if (drivingBoat) { cur.x = spot.x; cur.z = spot.z; cur.y = y; cur.speed = 0; cur.vLat = 0; copyCar(prev, cur); }
    parked.x = spot.x; parked.z = spot.z; parked.y = y; parked.speed = 0;
    say('Your ' + (BOAT_SPECS[veh.id as BoatTypeId].name) + ' is moored at the nearest marina');
  };
  const api: WorldScene = {
    toggleC130Ramp() { const open = militaryBase.toggleC130Ramp(); say(open ? 'C-130 cargo ramp lowering — walk inside!' : 'C-130 cargo ramp raising...'); return open; },
    async flyC130() {
      if (mode !== 'foot' || tr) return false;
      if (!hasMilitaryCard) { say('Military Access Card required to fly Fort Price aircraft'); return false; }
      leaveCurrentAsGhost();
      militaryBase.closeC130Ramp();
      militaryBase.setC130Parked(false);
      const p = militaryBase.getC130Pose();
      parked.x = p.x; parked.z = p.z; parked.y = p.y; parked.heading = p.heading; parked.speed = 0;
      drivingOwn = false;
      await setVehicle('c130-hercules');
      copyCar(cur, parked); cur.spool = 0; cur.vy = 0; cur.roll = 0; cur.pitch = 0; copyCar(prev, cur);
      mode = 'drive'; glance = 0; input.climb = 0; tr = null;
      say('Boarded C-130J Super Hercules — cargo ramp sealed, cleared for taxi & takeoff!');
      return true;
    },
    toggleSiren: () => { if (!veh.emergency) return 0; siren = (siren + 1) % 3; audio.siren(siren === 1 ? veh.emergency : null); return siren; },
    input,
    climbOut() { if (mode !== 'foot') return false; return triggerClimbOut(cur, swimState); },
    qaWater() {
      const pools = getWaterPools();
      const docks = getMarinaDocks();
      const beach = getBeachAccessPoint();
      return {
        posture: swimState.posture,
        inWater: swimState.inWater,
        swimming: swimState.swimming,
        underwater: swimState.underwater,
        depth: swimState.depth,
        surfaceY: swimState.surfaceY,
        oxygen: swimState.oxygen,
        canDive: swimState.canDive,
        canClimbOut: swimState.canClimbOut,
        inBoat: mode === 'drive' && isBoatId(veh.id),
        vehicle: veh.id,
        poolCount: pools.length,
        islandPools: pools.filter((p) => p.id.startsWith('proc-is-')).slice(0, 5).map((p) => ({ id: p.id, x: p.x, z: p.z, surfaceY: p.surfaceY, deckY: p.deckY })),
        marinas: docks.map((d) => ({ id: d.id, name: d.name, landX: d.landX, landZ: d.landZ, seaX: d.seaX, seaZ: d.seaZ, deckY: d.deckY, boats: d.boats })),
        boatTypes: BOAT_IDS,
        beach,
      };
    },
    // the garage / dealer picker changes YOUR car: it comes to you (a borrowed car you were in is left behind, not kept)
    // t942u: picking a car in the Garage makes it the ACTIVE car: on foot it appears next to you (or comes to you if you picked the one you already own), while driving it swaps in place
    setVehicle: async (id: string) => { if (!WORLD_VEHICLE_BY_ID[id]) return; const wasFoot = mode === 'foot' && !tr; const same = id === veh.id && drivingOwn && !ghosts.some((q) => q.own);
      if (same && !wasFoot) return; const g = ghosts.find((q) => q.own); if (g) dropGhost(g); drivingOwn = true; await setVehicle(id);
      if (wasFoot && hasParked && !footOnly) { const h = cur.heading; const fx = -Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h); let spot: [number, number] | null = null;
        for (const [a, b] of [[5, 0], [4.2, 3], [4.2, -3], [0, 5.5], [0, -5.5], [-5, 0], [7, 0]] as const) { const x = cur.x + fx * a + rx * b, z = cur.z + fz * a + rz * b; if (freeSpot(x, z, cur.y)) { spot = [x, z]; break; } }
        const [px, pz] = spot ?? [cur.x + fx * 6, cur.z + fz * 6]; parked.x = px; parked.z = pz; parked.y = surfaceY(px, pz, cur.y) + LIFT; parked.heading = h + Math.PI / 2; parked.speed = 0; copyCar(prev, cur); say('Your ' + (WORLD_VEHICLE_BY_ID[id]?.name ?? 'car') + ' is ready: tap ENTER'); } moorBoatIfOnLand(); },
    setQuality(nq) { const norm = normalizeWorldQuality(nq); if (qName === norm) return; qName = norm; fountain.setQuality(fountainQ(norm)); city.setTerrainDetail(0); q = QUAL[norm]; dpr = dprCeil = mobCap(canvasDpr(q.dpr)); govReset(); setShadow(); camera.far = q.far * 2; (scene.fog as THREE.Fog).far = q.far; makePost(); resize(); traffic?.setLevel(q.cars, q.peds);
      scene.traverse((m: any) => { if (m.material?.needsUpdate !== undefined && m.isMesh) { const ms = Array.isArray(m.material) ? m.material : [m.material]; ms.forEach((x: any) => (x.needsUpdate = true)); } }); },
    setGraphics(cfg: GraphicsSettings) {
      gfx = { ...cfg };
      saveGraphicsSettings(gfx);
      applyProfileState();
    },
    getGraphics() { return { ...gfx }; },
    getResolvedTier() { return resolvedTier; },
    getGpuProbe() { return { ...gpuProbe }; },
    setDistrictOpen(id, open, animate) { city.setDistrictOpen(id, open, animate); refreshIndex(); if (open && animate) city.celebrate(id); },
    setMountainCheckpoint(cp) { mountain.setActiveCheckpoint(cp); },
    setMountainCollected(ids) { mountain.setCollected(ids); },
    celebrate: (id) => city.celebrate(id),
    setTimeOfDay(t) { applyTod(t); setShadow(); saveClock(hour); },
    setHour(h) { applyHour(((h % 24) + 24) % 24); saveClock(hour); },
    setTimeScale(k) { timeScale = k; },
    setCamera(m) { camMode = m; }, cycleCamera: cycleCam, setWeather(id, instant) { weather.setWeather(id, instant); }, cycleWeather() { return weather.cycleWeather(); },
    applyCustom(c: VehicleCustom) { if (car) applyVehicleCustomization(car, c); },
    qaCustom() { return car ? { id: veh.id, paintedCount: Number(car.userData._customPaintedCount ?? 0), sampleHex: (car.userData._customSampleHex ?? null) as string | null } : null; },
    stats() { const a = Array.from(ft.subarray(0, fn)).sort((x, y) => x - y); const avg = a.reduce((s, v) => s + v, 0) / Math.max(1, a.length); const ts = traffic?.stats() ?? { cars: 0, peds: 0, stopped: 0 };
      return { build: { ...TB, places: places.size, instances: [...places.values()].reduce((n, a) => n + a.length, 0), cells: cells.length }, terrain: city.terrainStats(), drivers: traffic?.driverStats(), fps: avg ? 1000 / avg : 0, frameMsAvg: avg, p95: a[Math.floor(0.95 * (a.length - 1))] ?? 0, calls: lastCalls, tris: lastTris, loadMs, firstFrameMs, playableMs, nearMs, net: fetcher.stats(), failedAssets: [...failedModels, ...fetcher.stats().failed], geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, heapMB: (performance as any).memory ? Math.round((performance as any).memory.usedJSHeapSize / 1048576) : null, dpr, quality: qName, resolvedTier, preset: gfx.preset, gpuProbe, cars: ts.cars, peds: ts.peds, stopped: ts.stopped }; },
    advance(sec) {
      const tNow = performance.now() / 1000;
      for (let i = 0; i < Math.round(sec / STEP); i++) {
        if (mode === 'foot') {
          if (Math.hypot(input.mx, input.mz) < 0.01 && Math.abs(input.throttle) > 0.01) {
            const fx = -Math.sin(cur.heading), fz = -Math.cos(cur.heading);
            input.mx = fx * input.throttle; input.mz = fz * input.throttle;
          }
          const swimTook = stepSwim(cur, input, { dive: !!input.dive, surface: !!input.surface, climb: !!input.climbWater }, swimState, STEP, tNow + i * STEP);
          if (!swimTook) stepFoot(cur, input, STEP, 1, wadingSpeedMul(swimState.posture));
        } else if (isBoatId(veh.id)) {
          const bsp = BOAT_SPECS[veh.id as BoatTypeId];
          const prevSp = cur.speed;
          const tStep = tNow + i * STEP;
          stepBoat(cur, bsp, input, STEP, tStep);
          const wyB = WATER_Y + waveHeightAt(cur.x, cur.z, tStep);
          const bAcc = Math.max(0, (cur.speed - prevSp) / STEP);
          boatWakes.updateBoat(0, { x: cur.x, z: cur.z, heading: cur.heading, speed: cur.speed, steer: cur.steer, halfBeam: bsp.beam * 0.5, halfLength: bsp.length * 0.5, accel: bAcc * 0.14, active: true }, STEP, tStep);
          boatWakes.tick(STEP, tStep, sun.color, nightK, gfx.weather ? wStLastStorm : 0);
          if (i % 3 === 0) waterFx.bowSpray(cur.x, wyB, cur.z, cur.heading, bsp.beam * 0.5, bsp.length * 0.5, cur.speed, cur.steer, bAcc);
          waterFx.tick(STEP, tStep, WATER_Y);
        } else {
          stepCar(cur, veh, input, STEP);
          if (flies(veh)) holdAirSlide(cur, STEP);
        }
        if (!(mode === 'drive' && isBoatId(veh.id)) && !(mode === 'foot' && swimState.inWater && swimState.sample.kind === 'pool')) {
          const fa = mode === 'drive' && flies(veh) ? cur.y - surfaceY(cur.x, cur.z, cur.y) : 0;
          const air = fa > 10;
          if (fa > AIR_PROP_CLEAR) collideAir(cur, carR, query(cur.x, cur.z, 8), surfaceY(cur.x, cur.z, cur.y), input, STEP);
          else collide(cur, mode === 'foot' ? 0.4 : carR, query(cur.x, cur.z, 8), air);
        }
      }
      copyCar(prev, cur); acc = 0;
    },
    qaTraffic() { return traffic?.list() ?? []; },
    qaPeds() { return traffic?.listPeds() ?? []; },
    qaFreeze(on: boolean) { if (IS_PREVIEW) qaFrozen = on; },
    qaDrivers(on: boolean) { traffic?.showDrivers(on); },
    qaParkedSupercars() { return parkedCars.filter((p) => ['supercar', 'electric-gt', 'sports-coupe', 'classic-coupe', 'muscle-car', 'rally-car', 'luxury-suv', 'luxury-sedan'].includes(p.model) && !(p as any).taken).map((p) => ({ x: p.x, z: p.z, y: p.y ?? 0, model: p.model })); },
    qaSeatAudit() {
      if (!car) return { id: veh.id, foot: !!veh.foot, scfg: null, carBounds: null, riderPos: null };
      carRoot.updateMatrixWorld(true);
      const scfg = resolveSeatConfig(veh.id, car, !!veh.fly);
      const inv = new THREE.Matrix4().copy(carRoot.matrixWorld).invert();
      const rel = new THREE.Matrix4(), bb = new THREE.Box3(), tb = new THREE.Box3();
      car.traverse((o: any) => {
        if (!o.isMesh || !o.geometry) return;
        for (let q2: any = o; q2 && q2 !== car; q2 = q2.parent) if (q2.userData?.attachedFixture) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        if (!o.geometry.boundingBox) return;
        rel.multiplyMatrices(inv, o.matrixWorld);
        tb.copy(o.geometry.boundingBox).applyMatrix4(rel);
        bb.union(tb);
      });
      const rPos = runner ? { x: +runner.root.position.x.toFixed(3), y: +runner.root.position.y.toFixed(3), z: +runner.root.position.z.toFixed(3), yaw: +runner.root.rotation.y.toFixed(3), visible: runner.root.visible } : null;
      return {
        id: veh.id,
        cls: scfg.vehicleClass,
        hideDriver: scfg.hideDriver,
        pose: scfg.pose,
        carBounds: { min: bb.min.toArray().map((n) => +n.toFixed(3)), max: bb.max.toArray().map((n) => +n.toFixed(3)) },
        riderPos: rPos,
      };
    },
    qaExit() { return exitActor ? { phase: exitActor.phase(), ...exitActor.pos() } : null; },
    pose() { return { x: cur.x, z: cur.z, y: cur.y, heading: cur.heading, speed: cur.speed, mode }; },
    teleport(x, z, heading) {
      cur.x = prev.x = x; cur.z = prev.z = z; cur.heading = prev.heading = heading; lookYaw = heading; charYaw = heading; cur.speed = prev.speed = 0;
      const wp = sampleWaterAt(x, z);
      cur.y = prev.y = wp.inWater ? (wp.kind === 'pool' ? wp.surfaceY - 0.5 : (isBoatId(veh.id) ? wp.surfaceY : Math.max(wp.surfaceY - 0.4, groundAt(x, z)))) : groundAt(x, z);
      input.mx = 0; input.mz = 0;
      const fx = -Math.sin(heading), fz = -Math.cos(heading);
      camPos.set(x - fx * 9, cur.y + 3.8, z - fz * 9); camLook.set(x + fx * 6, cur.y + 1.3, z + fz * 6);
    },
    freeCam(pos, look) { free = pos ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...(look ?? [pos[0], pos[1], pos[2] - 10])) } : null; },
    exitVehicle, enterVehicle,
    interact() { const it = interactTarget(); if (!it) return; if (it.kind === 'car') { if (it.id === 'c130-fly') void api.flyC130(); else if (it.id?.startsWith('proc:')) void boardProcFleet(parkedProcFleet[Number(it.id.slice(5))]); else if (it.id?.startsWith('boat:')) { const mb = nearMooredBoat(cur.x, cur.z); if (mb) void boardMooredBoat(mb); } else if (it.id?.startsWith('parked:')) void takeCar({ kind: 'parked', p: parkedCars[Number(it.id.slice(7))] }); else if (it.id?.startsWith('ghost:')) void takeCar({ kind: 'ghost', g: ghosts[Number(it.id.slice(6))] }); else if (it.id?.startsWith('traffic:')) { const t = traffic?.nearStopped(cur.x, cur.z, ENTER_BODY + 0.8); if (t) void takeCar({ kind: 'traffic', t }); } else startEnter(); } else o.onInteract?.(it.kind, it.id); },
    setPois(p) { basePois = p; pois = [...basePois, ...extraPois]; buildPois(); },
    setExtraPois(p) { extraPois = p; pois = [...basePois, ...extraPois]; buildPois(); },
    addTicker(fn) { tickers.push(fn); return () => { const i = tickers.indexOf(fn); if (i >= 0) tickers.splice(i, 1); }; },
    overlay: overlayGroup,
    addStaticColliders(cols) { for (const c of cols) colliders.push(c); return () => { for (const c of cols) { const i = colliders.indexOf(c); if (i >= 0) colliders.splice(i, 1); } }; },
    setDynamicColliders(fn) { dynCols = fn; },
    setRunner(on, crouch = 0) { runnerOn = on; crouchT = on ? Math.max(0, Math.min(1, crouch)) : 0; },
    async runnerBoard(id, o = {}) { const v = WORLD_VEHICLE_BY_ID[id]; if (!v || v.foot || tr || mode !== 'foot') return false;
      if (!rSnap) rSnap = { id: veh.id, parked: { ...parked }, has: hasParked, own: drivingOwn };
      const x = cur.x, z = cur.z, y = cur.y, h = cur.heading, sp = Math.abs(cur.speed);
      await setVehicle(id); if (mode !== 'foot' || tr) return false; drivingOwn = false;
      parked.x = x; parked.z = z; parked.y = o.air ? y + 28 : y; parked.heading = h; parked.speed = 0; hasParked = true; parkedAir = false;
      copyCar(cur, parked); cur.speed = o.air ? Math.max(14, v.top * 0.5) : Math.min(v.top * 0.6, Math.max(sp, 8)); cur.vy = 0; cur.vLat = 0; cur.roll = 0; cur.pitch = 0; cur.spool = o.air ? 1 : 0;
      copyCar(prev, cur); mode = 'drive'; glance = 0; input.climb = 0; input.throttle = 0; input.steer = 0; return true; },
    async runnerUnboard() { if (mode === 'drive') { const h = cur.heading; cur.y = surfaceY(cur.x, cur.z, cur.y) + LIFT; cur.speed = 0; cur.vy = 0; cur.vLat = 0; cur.roll = 0; cur.pitch = 0;
        input.climb = 0; input.throttle = 0; input.steer = 0; copyCar(prev, cur); mode = 'foot'; lookYaw = h; charYaw = h; runner?.act(null); }
      hasParked = false; const sn = rSnap; rSnap = null; rGrip = 1; rStab = 0; if (!sn) return;
      await setVehicle(sn.id); Object.assign(parked, sn.parked); hasParked = sn.has; drivingOwn = sn.own; parkedAir = false; },
    runnerAssist(o) { if (o.grip !== undefined) rGrip = o.grip; if (o.stab !== undefined) rStab = o.stab; },
    collidersNear(x, z, r) { refreshIndex(); return query(x, z, r).slice(); },
    dims() { return { hw: carHalfW, hl: carLen / 2, vehicle: veh }; },
    createRacer: (id: string) => createRacerModel(id),
    setCargo(on) { cargoOn = on; },
    vehicleId() { return veh.id; },
    qaParked() { return IS_PREVIEW ? parkedCars.filter((p) => !(p as any).taken && WORLD_VEHICLE_BY_ID[p.model]).map((p) => ({ x: p.x, z: p.z, model: p.model })) : []; },
    qaState() { return { tr: !!tr, drivingOwn, ghosts: ghosts.map((g) => ({ id: g.id, own: g.own, x: Math.round(g.x), z: Math.round(g.z) })), veh: veh.id, mode, steer: +cur.steer.toFixed(3), inSteer: input.steer, wheels: wheels.map((w) => w.o.name + (w.front ? 'F' : '') + ':' + [w.up.x, w.up.y, w.up.z, w.axle.x, w.axle.y, w.axle.z].map((v) => v.toFixed(2)).join(',')).join(' ') } as any; },
    damage() { return dmgOf(); },
    repair(kinds) { dmgAll[dmgKey()] = kinds ? repairKinds(dmgOf(), kinds) : freshDamage(); saveDamage(dmgAll); placeDecals(); },
    tow() { const g = GARAGE_APRON; cur.x = g.x; cur.z = g.z; cur.y = surfaceY(g.x, g.z) + LIFT; cur.speed = 0; cur.heading = g.heading; copyCar(prev, cur); if (mode !== 'drive') copyCar(parked, cur); say('Towed to Auto Mechanic Shop'); },
    qaImpact(r, f, vEq) { if (!IS_PREVIEW || !car) return null; const h = cur.heading; const fx0 = -Math.sin(h), fz0 = -Math.cos(h), rx = Math.cos(h), rz = -Math.sin(h); const dx = rx * r + fx0 * f, dz = rz * r + fz0 * f, l = Math.hypot(dx, dz) || 1;
      contact.nx = -dx / l; contact.nz = -dz / l; contact.impact = vEq; contact.id = 'wall'; const sev = classify(vEq); if (sev !== 'none' && !raceSafe) onHit(sev, vEq); return { sev: raceSafe ? 'none' : sev, last: lastHit, cond: dmgOf().condition, eff, vis: dmgVis?.stats() }; },
    qaDamage() { return IS_PREVIEW ? { key: dmgKey(), state: dmgOf(), eff, vis: dmgVis?.stats(), dbg: dmgVis?.debug(), last: lastHit, fx: fx.active() } : null; },
    setDamageMode(m) { dmgMode = m; placeDecals(); },
    setRaceSafe(on) { raceSafe = !!on; setSoftContacts(raceSafe); },
    setAirportOpen(_open, _animate) { airportOpen = true; airport.setOpen(true, false); },
    hasMilitaryCard() { return hasMilitaryCard; },
    setMilitaryCard(owned: boolean) {
      hasMilitaryCard = owned;
      saveMilitaryCard(owned);
      militaryBase.setAuthorized(owned);
      militaryBase.setCardCollected(owned);
      if (!owned) { milAirspaceHud = null; milIntrusionSec = 0; militaryBase.interceptor.visible = false; }
    },
    collectMilitaryCard() {
      if (hasMilitaryCard) return;
      hasMilitaryCard = true;
      saveMilitaryCard(true);
      militaryBase.setAuthorized(true);
      militaryBase.setCardCollected(true);
      say('MILITARY ACCESS CARD ACQUIRED — FORT PRICE UNLOCKED!');
    },
    startPoliceMission(m: PoliceMission) {
      policePursuit.start(m);
      say(`POLICE CHASE: ${m.title} — intercept ${m.suspectName}!`);
    },
    stopPoliceMission() {
      policePursuit.stop();
      policePursuitHud = null;
    },
    driveOutShowroom(vehicleId: string) {
      const sp = exoticDealership.driveOutSpawn;
      setVehicle(vehicleId).then(() => {
        cur.x = sp.x;
        cur.z = sp.z;
        cur.y = surfaceY(sp.x, sp.z) + LIFT;
        cur.heading = sp.heading;
        cur.speed = 0;
        cur.vLat = 0;
        cur.vy = 0;
        mode = 'drive';
        copyCar(prev, cur);
        copyCar(parked, cur);
        say('Enjoy your new exotic — drive safe!');
      });
    },
    qaFountain(visible) { if (visible !== undefined) fountain.group.visible = visible; return fountain.stats(); },
    qaNight(o?: { dy?: number; k?: number; pl?: number; depth?: boolean }) { const m = pools.mesh; if (o) { (globalThis as any).__poolK = o.k; (globalThis as any).__plK = o.pl; if (o.dy) { const e = new THREE.Matrix4(); for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, e); e.elements[13] += o.dy; m.setMatrixAt(i, e); } m.instanceMatrix.needsUpdate = true; } if ((o as any).solid) { const mm = m.material as THREE.MeshBasicMaterial; mm.map = null; mm.blending = THREE.NormalBlending; mm.transparent = false; mm.side = THREE.DoubleSide; (globalThis as any).__poolK = 3; mm.needsUpdate = true; } if ((o as any).side) { (m.material as THREE.Material).side = THREE.DoubleSide; (m.material as THREE.Material).needsUpdate = true; } if (o.depth !== undefined) { (m.material as THREE.Material).depthTest = o.depth; (m.material as THREE.Material).needsUpdate = true; } } const e = new THREE.Matrix4(); m.getMatrixAt(0, e); const p0 = new THREE.Vector3().setFromMatrixPosition(e); return { vis: m.visible, count: m.count, col: (m.material as THREE.MeshBasicMaterial).color.getHexString(), p0: [p0.x, p0.y, p0.z], inScene: !!m.parent, nightK, pl: lampPL.map((l) => [Math.round(l.position.x), Math.round(l.position.z), +l.intensity.toFixed(1)]) }; },
    qaSurface(at?: { x: number; z: number }) { const CELL = 0.5; const meshes: THREE.Mesh[] = []; scene.traverse((o: any) => { if (o.isMesh && (o.name === 'roads' || o.name === 'road-tile' || o.name === 'pavement')) meshes.push(o); });
      interface W { g: (typeof JGEO)[number]; x0: number; z0: number; n: number; rc: Uint8Array; wc: Uint8Array; ry: Float32Array; wy: Float32Array; mm: Uint8Array; zf: Uint8Array; rr: number; rw: number } const wins: W[] = []; const idx = new Map<string, W[]>();
      for (const g of JGEO) { if (!g.ok) continue; const r = g.reach + 6, n = Math.ceil((2 * r) / CELL); const w: W = { g, x0: g.j.x - r, z0: g.j.z - r, n, rc: new Uint8Array(n * n), wc: new Uint8Array(n * n), ry: new Float32Array(n * n), wy: new Float32Array(n * n), mm: new Uint8Array(n * n), zf: new Uint8Array(n * n), rr: 0, rw: 0 }; wins.push(w);
        for (let i = Math.floor((g.j.x - r) / 64); i <= Math.floor((g.j.x + r) / 64); i++) for (let k = Math.floor((g.j.z - r) / 64); k <= Math.floor((g.j.z + r) / 64); k++) { const key = i + ':' + k; (idx.get(key) ?? idx.set(key, []).get(key)!).push(w); } }
      const OFX = 0.137 * CELL, OFZ = 0.291 * CELL; const v = new THREE.Vector3();
      for (const m of meshes) { const pa = m.geometry.getAttribute('position'), ia = m.geometry.index, isW = m.name === 'pavement', cnt = ia ? ia.count : pa.count; const P = (k: number, o: number[]) => { const i = ia ? ia.getX(k) : k; o[0] = pa.getX(i); o[1] = pa.getY(i); o[2] = pa.getZ(i); };
        const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0];
        for (let t = 0; t < cnt; t += 3) { P(t, a); P(t + 1, b); P(t + 2, c); const ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); if (Math.abs(ny) < 1e-6) continue; const minX = Math.min(a[0], b[0], c[0]), maxX = Math.max(a[0], b[0], c[0]), minZ = Math.min(a[2], b[2], c[2]), maxZ = Math.max(a[2], b[2], c[2]);
          const seen = new Set<W>(); for (let i = Math.floor(minX / 64); i <= Math.floor(maxX / 64); i++) for (let k = Math.floor(minZ / 64); k <= Math.floor(maxZ / 64); k++) for (const w of idx.get(i + ':' + k) ?? []) seen.add(w);
          for (const w of seen) { if (maxX < w.x0 || minX > w.x0 + w.n * CELL || maxZ < w.z0 || minZ > w.z0 + w.n * CELL) continue; if (Math.abs((a[1] + b[1] + c[1]) / 3 - w.g.cy) > 4) continue;
            const i0 = Math.max(0, Math.floor((minX - w.x0) / CELL)), i1 = Math.min(w.n - 1, Math.floor((maxX - w.x0) / CELL)), k0 = Math.max(0, Math.floor((minZ - w.z0) / CELL)), k1 = Math.min(w.n - 1, Math.floor((maxZ - w.z0) / CELL));
            const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-9) continue;
            for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) { const px = w.x0 + (i + 0.5) * CELL + OFX, pz = w.z0 + (k + 0.5) * CELL + OFZ; const l1 = ((b[2] - c[2]) * (px - c[0]) + (c[0] - b[0]) * (pz - c[2])) / d, l2 = ((c[2] - a[2]) * (px - c[0]) + (a[0] - c[0]) * (pz - c[2])) / d, l3 = 1 - l1 - l2; if (l1 < 0 || l2 < 0 || l3 < 0) continue;
              const y = l1 * a[1] + l2 * b[1] + l3 * c[1], q = k * w.n + i; if (isW) { if (w.wc[q] < 255) w.wc[q]++; w.wy[q] = y; if (w.rc[q] > 0 && Math.abs(w.ry[q] - y) < 0.02) w.zf[q] = 1; } else { if (w.wc[q] > 0 && Math.abs(w.wy[q] - y) < 0.02) w.zf[q] = 1; if (w.rc[q] >= 1 && Math.abs(w.ry[q] - y) > 0.03) w.mm[q] = 1; if (w.rc[q] === 1 && Math.abs(w.ry[q] - y) > 0.003) w.rr++; else if (w.rc[q] >= 1 && Math.abs(w.ry[q] - y) <= 0.003) w.rr += 0; w.rc[q] = Math.min(255, w.rc[q] + 1); w.ry[q] = y; } } } } }
      void v; const out: any[] = []; const DIRS = [[1, 0], [0, 1], [1, 1], [1, -1]];
      for (const w of wins) { let rr = 0, rw = 0, gap = 0, double = 0, mmc = 0, zfc = 0, gapRR = 0, gapWW = 0; const n = w.n, R = Math.ceil(3 / CELL); const cov = (i: number, k: number) => i >= 0 && k >= 0 && i < n && k < n && (w.rc[k * n + i] > 0 || w.wc[k * n + i] > 0);
        const reachC = (w.g.reach + 2) / CELL, cx = n / 2;
        for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const q = k * n + i; if (w.rc[q] > 1) { if (w.rc[q] >= 2) double++; } if (w.mm[q]) mmc++; if (w.zf[q] & 1) zfc++; if (w.rc[q] > 0 && w.wc[q] > 0) rw++;
          if (w.rc[q] === 0 && w.wc[q] === 0 && Math.hypot(i - cx, k - cx) < reachC) { for (const [dx, dz] of DIRS) { let f = false, bk = false; for (let s = 1; s <= R && !f; s++) if (cov(i + dx * s, k + dz * s)) f = true; for (let s = 1; s <= R && !bk; s++) if (cov(i - dx * s, k - dz * s)) bk = true; if (f && bk) { gap++; break; } } { const rcv = (i2: number, k2: number) => i2 >= 0 && k2 >= 0 && i2 < n && k2 < n && w.rc[k2 * n + i2] > 0, anyv = (i2: number, k2: number) => i2 >= 0 && k2 >= 0 && i2 < n && k2 < n && (w.rc[k2 * n + i2] > 0 || w.wc[k2 * n + i2] > 0); const RN = Math.ceil(2.5 / CELL), RS = Math.ceil(4 / CELL);
          for (const [dx, dz] of DIRS) { const st = Math.hypot(dx, dz); let sf = 0, sb = 0, rf = false, rb = false, af = false, ab = false; for (let s2 = 1; s2 <= RN / st + 1 && !(af && ab); s2++) { if (!af && anyv(i + dx * s2, k + dz * s2)) { af = true; sf = s2 * st; rf = rcv(i + dx * s2, k + dz * s2); } if (!ab && anyv(i - dx * s2, k - dz * s2)) { ab = true; sb = s2 * st; rb = rcv(i - dx * s2, k - dz * s2); } }
            if (!(af && ab) || (sf + sb) * CELL > 2.5) continue; const px = -dz, pz = dx, ps = Math.hypot(px, pz); const okp = (sg: number) => { const ii = Math.round(i + sg * px / ps * RS), kk = Math.round(k + sg * pz / ps * RS); return !(ii >= 0 && kk >= 0 && ii < n && kk < n) || !anyv(ii, kk); }; if (!(okp(1) || okp(-1))) continue; if (rf && rb) gapRR++; else gapWW++; break; } } } }
        let poke = 0; { const cache = new Map<number, number>(); const TY = (i: number, k: number) => { const key = i * 100003 + k; let v = cache.get(key); if (v === undefined) { v = terrainY(i * 4, k * 4); cache.set(key, v); } return v; };
          for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) { const q = k * n + i; if (w.rc[q] === 0) continue; const px = w.x0 + (i + 0.5) * CELL, pz = w.z0 + (k + 0.5) * CELL; const gi = Math.floor(px / 4), gk = Math.floor(pz / 4), fx = px / 4 - gi, fz = pz / 4 - gk; const ya = TY(gi, gk), yb = TY(gi + 1, gk), yd = TY(gi, gk + 1), ye = TY(gi + 1, gk + 1);
            const yt = fx + fz <= 1 ? ya + fx * (yb - ya) + fz * (yd - ya) : ye + (1 - fx) * (yd - ye) + (1 - fz) * (yb - ye); if (yt > w.ry[q] + 0.2) { poke++; w.zf[q] |= 2; } } }
        void rr; if (poke * CELL * CELL > 1) { /* flagged below */ } if (poke * CELL * CELL > 1 || mmc * CELL * CELL > 1 || zfc * CELL * CELL > 1 || gapRR * CELL * CELL > 3 || gapWW * CELL * CELL > 3) out.push({ pokeM2: +(poke * CELL * CELL).toFixed(1), gapRR: +(gapRR * CELL * CELL).toFixed(1), gapWW: +(gapWW * CELL * CELL).toFixed(1), mmM2: +(mmc * CELL * CELL).toFixed(1), zfM2: +(zfc * CELL * CELL).toFixed(1), id: w.g.j.id, x: Math.round(w.g.j.x), z: Math.round(w.g.j.z), stackM2: +(double * CELL * CELL).toFixed(1), roadOnWalkM2: +(rw * CELL * CELL).toFixed(1), gapM2: +(gap * CELL * CELL).toFixed(1), n: w.g.prim.length }); }
      let img: string[] | undefined; if (at) { const w = wins.find((q) => Math.hypot(q.g.j.x - at.x, q.g.j.z - at.z) < 8); if (w) { img = []; for (let k = 0; k < w.n; k++) { let row = ''; for (let i = 0; i < w.n; i++) { const q = k * w.n + i, r = w.rc[q], wk = w.wc[q]; row += (w.zf[q] & 2) ? 'P' : w.mm[q] ? 'M' : r > 1 ? 'D' : r && wk ? 'X' : r ? 'R' : wk ? 'W' : '.'; } img.push(row); } } }
      return { junctions: wins.length, flagged: out.length, list: out, img }; },
    qaRoadTris() { const o: Record<string, number> = {}; scene.traverse((m: any) => { if (m.isMesh && !m.isInstancedMesh && m.geometry && ['roads', 'road-tile', 'pavement', 'road-marks', 'kerb', 'deck-under', 'deck-rail', 'terrain-chunk'].includes(m.name)) { const g = m.geometry; o[m.name] = (o[m.name] ?? 0) + (g.index ? g.index.count : g.getAttribute('position').count) / 3; } }); return o; },
    qaPick(nx = 0, ny = 0) { const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), camera); const hits = rc.intersectObjects(scene.children, true).filter((h) => h.object.visible && !(h.object as any).isSprite && !(h.object as any).isPoints).slice(0, 4);
      return hits.map((h) => { const o: any = h.object; const chain: string[] = []; for (let t: any = o; t && t !== scene; t = t.parent) chain.push(t.name || t.type); const cell = (o as any).isInstancedMesh ? cells.find((c) => c.mesh === o) : null; return { d: +h.distance.toFixed(1), chain: chain.join('<'), mat: (Array.isArray(o.material) ? o.material[0] : o.material)?.name, slug: cell?.slug, p: [h.point.x, h.point.y, h.point.z].map((v) => +v.toFixed(1)) }; }); },
    qaDraw() { let vis = 0, tot = 0, sh = 0; for (const c of cells) { tot++; if (c.mesh.visible) { vis++; if (c.mesh.castShadow) sh++; } } let other = 0; const byTop: Record<string, number> = {}; scene.traverseVisible((o: any) => { if (o.isMesh && !o.isInstancedMesh) { other++; let t = o; while (t.parent && t.parent !== scene) t = t.parent; const k = (t.name || t.type) + '#' + scene.children.indexOf(t); byTop[k] = (byTop[k] ?? 0) + 1; } }); (globalThis as any).__byTop = byTop; { const fr = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const bySlug: Record<string, number> = {}; for (const c of cells) { if (!c.mesh.visible || !c.mesh.boundingSphere) continue; const bs = c.mesh.boundingSphere.clone().applyMatrix4(c.mesh.matrixWorld); if (!fr.intersectsSphere(bs)) continue; const g = c.mesh.geometry; const t = (g.index ? g.index.count : g.getAttribute('position').count) / 3 * c.mesh.count; bySlug[c.slug ?? '?'] = (bySlug[c.slug ?? '?'] ?? 0) + t; } scene.traverseVisible((o: any) => { if (!o.isMesh || o.isInstancedMesh || !o.geometry) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere.clone().applyMatrix4(o.matrixWorld); if (!fr.intersectsSphere(bs)) return; let t = o; while (t.parent && t.parent !== scene) t = t.parent; const k = 'plain:' + (o.name || t.name || t.type); const g = o.geometry; bySlug[k] = (bySlug[k] ?? 0) + (g.index ? g.index.count : g.getAttribute('position').count) / 3; }); (globalThis as any).__trisBySlug = Object.entries(bySlug).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, v]) => [k, Math.round(v)]); } return { calls: lastCalls, tris: lastTris, cellsVisible: vis, cellsTotal: tot, cellsCasting: sh, plainMeshes: other, staticBefore: staticMerge.before, staticAfter: staticMerge.after, quality: qName }; },
    qaNet(n) { fetcher.setProfile(PROFILES[n]); },
    qaCamera() { if (!IS_PREVIEW) return null; return { camera, carRoot, car, cur, draw, camPos, camLook, stepCamera(n: number) { const render = renderer.render, postRender = post?.render; const pr = post; renderer.render = () => {}; if (pr) pr.render = () => {}; try { let now = Math.max(performance.now(), lastT); for (let i = 0; i < n; i++) { now += 50; lastDraw = 0; frameBody(now); } } finally { renderer.render = render; if (pr && postRender) pr.render = postRender; lastT = performance.now(); } }, dims: { w: carW, len: carD, h: carH0, r: carR }, mode, camMode, ground: surfaceY(cur.x, cur.z, cur.y) }; },
    qaSpeed(v: number) { if (IS_PREVIEW) { cur.speed = v; bst.lastV = v; } },
    qaEnter() { if (!IS_PREVIEW || mode !== 'foot' || !hasParked || tr) return false; copyCar(cur, parked); copyCar(prev, parked); mode = 'drive'; return true; },
    qaInteract() { return interactTarget(); },
    qaTeleport(x, z, h, yAt) { if (!IS_PREVIEW) return; const y = yAt ?? groundAt(x, z); cur.x = x; cur.z = z; cur.y = y; cur.speed = 0; if (h !== undefined) cur.heading = h; copyCar(prev, cur); if (mode === 'drive') copyCar(parked, cur); const fx = -Math.sin(cur.heading), fz = -Math.cos(cur.heading); const cx = cur.x - fx * 8.5, cz = cur.z - fz * 8.5; camPos.set(cx, Math.max(surfaceY(cx, cz, cur.y) + 2.0, cur.y + 3.2), cz); camLook.set(cur.x + fx * 6.5, cur.y + 1.3, cur.z + fz * 6.5); },
    charDebug() { if (!runner) return null; const rp = runner.root.getWorldPosition(new THREE.Vector3()); return { ...runner.debug(), tr: tr ? tr.kind + ':' + tr.phase + ':' + tr.t.toFixed(2) : '-', mode, vis: String(runner.root.visible) + '/' + String(runner.root.parent ? runner.root.parent.type : 'none'), rp: [rp.x, rp.y, rp.z].map((v) => v.toFixed(2)).join(','), hip: (() => { let h: THREE.Object3D | null = null; runner.root.traverse((n) => { if (!h && /hips|pelvis/i.test(n.name)) h = n; }); if (!h) return 'none'; const v = (h as THREE.Object3D).getWorldPosition(new THREE.Vector3()); return (h as THREE.Object3D).name + ':' + [v.x, v.y, v.z].map((q) => q.toFixed(2)).join(','); })(), meshes: (() => { let n = 0, vis = 0; runner.root.traverse((m: any) => { if (m.isMesh) { n++; let o: any = m, ok = true; while (o) { if (!o.visible) ok = false; o = o.parent; } if (ok) vis++; } }); return vis + '/' + n; })(), cp: [carRoot.position.x, carRoot.position.y, carRoot.position.z].map((v) => v.toFixed(2)).join(','), cam: camMode }; },
    setPaused(b: boolean) { paused = b; if (b) { savePose(); for (const k of Object.keys(input) as (keyof DriveInput)[]) if (typeof (input as any)[k] === 'number') (input as any)[k] = 0; else if (typeof (input as any)[k] === 'boolean') (input as any)[k] = false; } },
    savePose,
    dispose() { savePose(); disposed = true; fountain.dispose(); fx.dispose(); for (const c of cleanups) c(); runner?.dispose(); traffic?.dispose(); audio.dispose(); cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku);
      for (const h of hdNpcs) h.npc.dispose(); hdNpcs.length = 0; post?.dispose(); dayEnvRT?.dispose(); duskEnvRT?.dispose(); nightEnvRT?.dispose(); hdriSky.dispose(); windows?.dispose(); procLib.dispose(); nightSky.dispose(); saveClock(hour); pmrem.dispose(); ktx2.dispose(); for (const d of disposables) { try { d.dispose(); } catch {} }
      statics.traverse((m: any) => { if (m.isInstancedMesh) m.dispose(); }); renderer.dispose(); },
  };
  void DISTRICTS; void GATE_PANEL_R; void GEO_VERSION; void PARK; void MARINA;
  // t937u: come back where you left the World (pause menu / leaving saves it); only onto open, dry ground
  // t982u: resume (validated: dry, open district, never under the map or inside a building; an aircraft that was airborne is set down on the
  // nearest valid surface; a borrowed car is not kept, so you resume on foot where you were with your own car beside you); else the old pose / spawn
  const resumed = (() => { try { const st = resumeStore(); const r = JSON.parse(st?.getItem(RESUME_KEY) ?? 'null'); if (!r || r.v !== 2 || r.geo !== GEO_VERSION /* WORLD REBUILD: a pose from the old map is reset to spawn (the vehicle is kept) */ || !Number.isFinite(r.x) || !Number.isFinite(r.z) || footOnly) return false;
      const okAt = (x: number, z: number) => !isWater(x, z) && !isLocked(districtAt(z, x)) && Math.abs(x) < 3000 && Math.abs(z) < 3000; if (!okAt(r.x, r.z)) return false;
      const yHint = Number.isFinite(r.y) ? r.y : undefined; const h = Number.isFinite(r.h) ? r.h : 0;
      const groundOk = (x: number, z: number, y?: number) => { const gy = groundAt(x, z, y); return { gy, ok: gy >= surfaceY(x, z) - 0.2 && !embedded(x, gy + 0.9, z) }; };
      const placeCar = (x: number, z: number, hh: number, y?: number) => { const g = groundAt(x, z, y); const gy = g >= surfaceY(x, z) - 0.2 && !embedded(x, g + 0.9, z) ? g : groundAt(x, z); const s = validSpot(x, z, hh, carHalfW, carLen / 2, gy - LIFT); return s ? { x: s.x, z: s.z, y: groundAt(s.x, s.z, gy + 0.3) } : null; };
      const sameVeh = r.veh === veh.id && !r.borrowed;
      if (r.mode === 'drive' && sameVeh) { const p = placeCar(r.x, r.z, h, r.air ? undefined : yHint); if (!p) return false; // airborne -> landed on the nearest valid surface
        cur.x = prev.x = p.x; cur.z = prev.z = p.z; cur.y = prev.y = p.y; cur.heading = prev.heading = h; cur.speed = prev.speed = 0; cur.vy = 0; copyCar(parked, cur); lastGood = { x: p.x, y: p.y, z: p.z };
        const fx = -Math.sin(h), fz = -Math.cos(h); camPos.set(p.x - fx * 9, p.y + 3.8, p.z - fz * 9); camLook.set(p.x + fx * 6, p.y + 1.3, p.z + fz * 6); return true; }
      // on foot (or the car was borrowed / swapped): you stand where you were, your own car stands where you left it (or beside you)
      let px = r.x, pz = r.z; let g = groundOk(r.x, r.z, r.air ? undefined : yHint); if (!g.ok) { g = groundOk(r.x, r.z); if (!g.ok) return false; }
      if (!freeSpot(px, pz, g.gy)) { let f: [number, number] | null = null; for (let rr = 1.5; rr < 30 && !f; rr += 1.5) for (let k = 0; k < 12 && !f; k++) { const x = px + Math.cos(k * 0.52) * rr, z = pz + Math.sin(k * 0.52) * rr; if (okAt(x, z) && freeSpot(x, z, groundAt(x, z))) f = [x, z]; } if (!f) return false; [px, pz] = f; g = groundOk(px, pz); }
      const c = r.car && Number.isFinite(r.car.x) && okAt(r.car.x, r.car.z) && Math.hypot(r.car.x - px, r.car.z - pz) < 600 ? placeCar(r.car.x, r.car.z, r.car.h ?? 0, r.car.y) : null;
      const cs = c ?? placeCar(px + Math.cos(h) * (carHalfW + 2.5), pz - Math.sin(h) * (carHalfW + 2.5), h); if (!cs) return false;
      parked.x = cs.x; parked.z = cs.z; parked.y = cs.y; parked.heading = c ? r.car.h ?? 0 : h; parked.speed = 0; parked.vy = 0; hasParked = true; parkedAir = false;
      cur.x = prev.x = px; cur.z = prev.z = pz; cur.y = prev.y = g.gy; cur.heading = prev.heading = h; cur.speed = prev.speed = 0; cur.vy = 0; mode = 'foot'; lookYaw = h; charYaw = h; lastGood = { x: px, y: g.gy, z: pz };
      const fx = -Math.sin(h), fz = -Math.cos(h); camPos.set(px - fx * 6, g.gy + 3, pz - fz * 6); camLook.set(px, g.gy + 1.2, pz); return true; } catch { return false; } })();
  (globalThis as any).__resumed = resumed;
  if (!resumed && !UNLOCK_ALL) try { const sp = JSON.parse(localStorage.getItem(POSE_KEY) ?? 'null'); if (sp && sp.geo === GEO_VERSION && Number.isFinite(sp.x) && Number.isFinite(sp.z) && !isWater(sp.x, sp.z) && !isLocked(districtAt(sp.z, sp.x)) && !footOnly) api.teleport(sp.x, sp.z, sp.h ?? 0); } catch { /* fresh start */ }
  // Phase 2: HD rigged animated NPCs are attached in attachHdNpcs() as soon as driverRig loads
  await loading.ready; nearReady = true;
  return api;
}
