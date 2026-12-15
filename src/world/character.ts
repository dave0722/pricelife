/**
 * PRICELIFE WORLD on-foot character (David t920u). The CC0 Quaternius Superhero body (Universal Base Characters, same file
 * Road to Riches uses) wearing the PriceLife outfit (indigo bomber, dark denim, white / magenta sneakers) tailored in the
 * shader from the rig's own skin weights, blond hair rebound to THIS skeleton, and Quaternius' Universal Animation
 * Library (CC0) clips: Idle, Walk, Jog, Sprint, Jump start / loop / land, Interact (door), Driving.
 *
 * T-POSE ROOT CAUSE (old runner.ts): the hair was attached as a SkeletonUtils.clone of hair.gltf's WHOLE scene, which
 * carries its own copy of the 65-bone rig. Parented under the head bone, those duplicate bones ('thigh_l', 'upperarm_r',
 * ...) sat earlier in the depth-first search PropertyBinding uses to bind tracks by name, so the clips drove the hidden
 * hair skeleton while the body stayed in its bind (T) pose. The "jacket" was a literal dark box on the spine.
 * Fix: rebind the hair SkinnedMesh to the body's own bones (no second skeleton), no box, real clothing in the shader.
 *
 * Animation: an explicit state machine (IDLE, WALKING, RUNNING, SPRINTING, JUMPING, FALLING, LANDING, ENTERING_VEHICLE,
 * DRIVING, EXITING_VEHICLE); locomotion weights blend smoothly by speed and each loop's playback rate is locked to the
 * ground speed by its measured stride, so feet do not slide. Every state has a real clip: it can never fall back to T.
 */
import * as THREE from 'three';
import type { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export type CharState = 'IDLE' | 'WALKING' | 'RUNNING' | 'SPRINTING' | 'JUMPING' | 'FALLING' | 'LANDING' | 'ENTERING_VEHICLE' | 'DRIVING' | 'EXITING_VEHICLE';
export interface CharInput { speed: number; grounded: boolean; vy: number; sprint: boolean }
export interface WorldCharacter {
  root: THREE.Object3D;
  /** on foot, standing on a board / scooter, or seated (bikes, driving) */
  setPose(p: 'foot' | 'stand' | 'sit'): void;
  /** locomotion / air state from the controller; returns the resulting state */
  drive(i: CharInput): CharState;
  /** scripted states: the door interaction going in / out of a vehicle */
  act(s: 'ENTERING_VEHICLE' | 'EXITING_VEHICLE' | null): void;
  state(): CharState;
  update(dt: number): void;
  /** QA: the main weights + a bone's rotation, proves the rig is animating */
  debug(): Record<string, number | string>;
  dispose(): void;
  /** legacy (runner.ts API) */
  setSpeed(mps: number, sprint: boolean): void;
}

export const OUTFIT_SHADER = (sh: any) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCloth; varying vec4 vCloth; varying vec3 vBind;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloth = aCloth; vBind = position; transformed += normal * (aCloth.x * (0.038 + 0.014 * smoothstep(1.0, 1.25, position.y) * (1.0 - smoothstep(0.18, 0.3, abs(position.x)))) + aCloth.y * (0.024 + 0.014 * (1.0 - smoothstep(0.15, 0.5, position.y))) + aCloth.z * 0.02);');
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vCloth; varying vec3 vBind; uniform vec3 uJacket; uniform vec3 uPants; uniform vec3 uShoe;')
    .replace('#include <map_fragment>', `#include <map_fragment>
float jk = smoothstep(0.3, 0.7, vCloth.x), dk = smoothstep(0.3, 0.7, vCloth.y), sk = smoothstep(0.3, 0.7, vCloth.z); float cl = clamp(jk + dk + sk, 0.0, 1.0);
vec3 jacket = uJacket * (0.92 + 0.08 * sin(vBind.y * 420.0));
float twill = 0.88 + 0.12 * sin((vBind.x + vBind.y) * 520.0) * sin(vBind.y * 90.0 + vBind.x * 40.0);
vec3 denim = uPants * twill;
float sole = 1.0 - smoothstep(0.022, 0.03, vBind.y);
vec3 shoe = mix(uShoe, vec3(0.9, 0.9, 0.92), sole);
float fold = 0.86 + 0.14 * smoothstep(-0.6, 0.9, sin(vBind.y * 46.0 + sin(vBind.x * 30.0) * 1.6));
diffuseColor.rgb = mix(diffuseColor.rgb, (jacket * jk + denim * dk) * fold + shoe * sk, cl);`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, jk * 0.6 + dk * 0.85 + sk * 0.5, cl);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, cl));');
};
/** which part of the outfit each vertex wears, from the bones that move it: x jacket, y jeans, z sneakers, w skin */
export function outfitWeights(m: THREE.SkinnedMesh) {
  const g = m.geometry; if (g.attributes.aCloth) return; const si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position; const names = m.skeleton.bones.map((b) => b.name);
  const part = names.map((n) => /^(spine|clavicle|upperarm|lowerarm)/.test(n) ? 0 : /^(pelvis|thigh|calf)/.test(n) ? 1 : /^(foot|ball)/.test(n) ? 2 : /^neck/.test(n) ? 4 : 3);
  const out = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const w = [0, 0, 0, 0, 0]; for (let c = 0; c < 4; c++) w[part[si.getComponent(i, c)] ?? 3] += sw.getComponent(i, c);
    const y = pos.getY(i);
    if (y > 0.9 && w[1] > 0) { w[0] += w[1]; w[1] = 0; }
    if (w[4] > 0) { if (y < 1.5) w[0] += w[4]; else w[3] += w[4]; }
    if (y < 0.13 && w[1] > 0) { w[2] += w[1]; w[1] = 0; }
    let best = 0; for (let k = 1; k < 4; k++) if (w[k] > w[best]) best = k; out[i * 4 + best] = 1;
  }
  g.setAttribute('aCloth', new THREE.BufferAttribute(out, 4));
}
export interface Outfit { jacket: string; pants: string; shoe: string; hair: string; skin?: string }
export const PLAYER_OUTFIT: Outfit = { jacket: '#0b0b0d', pants: '#0d0d0f', shoe: '#f2f2f4', hair: '#2a2422', skin: '#6b4632' }; /* runner hoodie look (David 12/15) */

function measureSpeed(root: THREE.Object3D, clip: THREE.AnimationClip): number {
  const mx = new THREE.AnimationMixer(root); const act = mx.clipAction(clip); act.play(); let foot: THREE.Object3D | null = null;
  root.traverse((n: any) => { if (!foot && n.isBone && /^foot_l$/i.test(n.name)) foot = n; });
  if (!foot) { mx.stopAllAction(); return 0; }
  let zmin = 1e9, zmax = -1e9; const inv = new THREE.Matrix4(); const v = new THREE.Vector3();
  for (let i = 0; i < 40; i++) { mx.setTime((i / 40) * clip.duration); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); v.setFromMatrixPosition((foot as THREE.Object3D).matrixWorld).applyMatrix4(inv); zmin = Math.min(zmin, v.z); zmax = Math.max(zmax, v.z); }
  mx.stopAllAction(); mx.uncacheRoot(root); mx.uncacheClip(clip);
  return (2 * (zmax - zmin) * 0.92 * root.scale.z) / clip.duration; // metres per second at timeScale 1 (two strides per cycle)
}

export interface RigAssets { body: THREE.Object3D; hair: THREE.Object3D; clips: THREE.AnimationClip[] }
export async function loadRig(loader: GLTFLoader, bodyBase = '/road/models/runner/', animUrl = '/world/models/runner-anims.glb'): Promise<RigAssets> {
  const [body, hair, anims] = await Promise.all([loader.loadAsync(`${bodyBase}body.gltf`), loader.loadAsync(`${bodyBase}hair.gltf`), loader.loadAsync(animUrl)]);
  return { body: body.scene, hair: hair.scene, clips: anims.animations };
}
/** a dressed, correctly bound copy of the rig (no animation state) */
export function dressRig(a: RigAssets, o: Outfit, height = 1.8): THREE.Object3D {
  const r = SkeletonUtils.clone(a.body) as THREE.Object3D; r.animations = a.clips;
  const byName: Record<string, THREE.Bone> = {}; r.traverse((n: any) => { if (n.isBone) byName[n.name] = n; });
  let host: THREE.Object3D | null = null;
  const U = { uJacket: { value: new THREE.Color(o.jacket) }, uPants: { value: new THREE.Color(o.pants) }, uShoe: { value: new THREE.Color(o.shoe) } };
  r.traverse((n: any) => {
    if (!n.isMesh) return; n.frustumCulled = false; n.castShadow = true; n.receiveShadow = true; host ??= n.parent;
    const m0 = n.material as THREE.MeshStandardMaterial; const m = m0.clone();
    if (/Superhero/.test(m0.name)) { outfitWeights(n); m.onBeforeCompile = (sh) => { Object.assign(sh.uniforms, U); OUTFIT_SHADER(sh); }; m.customProgramCacheKey = () => 'outfit'; if (o.skin) m.color.set(o.skin); }
    else if (/Eyes/.test(m0.name)) m.color.set('#4a7ec8');
    n.material = m;
  });
  // hair: rebind each hair SkinnedMesh to THIS body's bones by name (never add the hair file's own skeleton to the tree)
  a.hair.traverse((n: any) => {
    if (!n.isSkinnedMesh || !host) return; const hm = (n.material as THREE.MeshStandardMaterial).clone(); hm.color.set(o.hair); hm.alphaTest = 0.4; hm.transparent = false; hm.side = THREE.DoubleSide;
    const sm = new THREE.SkinnedMesh(n.geometry, hm); sm.frustumCulled = false; n.updateMatrix(); sm.matrix.copy(n.matrix); sm.matrix.decompose(sm.position, sm.quaternion, sm.scale); host.add(sm);
    sm.bind(new THREE.Skeleton(n.skeleton.bones.map((b: THREE.Bone) => byName[b.name] ?? b), n.skeleton.boneInverses.map((x: THREE.Matrix4) => x.clone())), n.bindMatrix.clone());
  });
  r.scale.multiplyScalar(height / 1.81);
  return r;
}

export function createCharacter(a: RigAssets, outfit: Outfit = PLAYER_OUTFIT): WorldCharacter {
  const root = dressRig(a, outfit); const mixer = new THREE.AnimationMixer(root);
  // open-world makeover (David 12/15): the runner's white crown + PriceLife back decal, re-placed each frame on the upper spine
  let patch: THREE.Mesh | null = null; let spine: THREE.Object3D | null = null; let backSign = 1; const _bp = new THREE.Vector3();
  const placePatch = () => { if (!patch || !spine) return; spine.getWorldPosition(_bp); root.updateMatrixWorld(true); const lp = root.worldToLocal(_bp.clone()); patch.position.set(lp.x, lp.y + 0.07, lp.z + backSign * 0.2); };
  try { if (typeof document !== 'undefined') {
    let bone: THREE.Object3D | null = null; root.traverse((n: any) => { if (!bone && n.isBone && n.name === 'spine_03') bone = n; });
    if (bone) {
      const c = document.createElement('canvas'); c.width = 256; c.height = 192; const g = c.getContext('2d');
      if (g) {
        g.clearRect(0, 0, 256, 192); g.fillStyle = '#ffffff'; g.textAlign = 'center';
        g.beginPath(); g.moveTo(68, 92); g.lineTo(60, 26); g.lineTo(98, 58); g.lineTo(128, 14); g.lineTo(158, 58); g.lineTo(196, 26); g.lineTo(188, 92); g.closePath(); g.fill();
        /* crown only: no PriceLife text on the hoodie (David) */
        const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
        root.updateMatrixWorld(true); let faceZ: number | null = null; const v = new THREE.Vector3();
        root.traverse((n: any) => { if (n.isMesh && /^Face/.test(n.name) && faceZ == null) faceZ = new THREE.Box3().setFromObject(n).getCenter(v).z; });
        const bp = (bone as THREE.Object3D).getWorldPosition(new THREE.Vector3()); backSign = faceZ != null && (faceZ as number) < bp.z ? 1 : -1;
        patch = new THREE.Mesh(new THREE.PlaneGeometry(0.15, 0.15 * 192 / 256), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        patch.name = 'pricelife-back-patch'; patch.frustumCulled = false;
        patch.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), backSign > 0 ? 0 : Math.PI);
        root.add(patch); spine = bone; placePatch();
      } } } } catch (e) { console.warn('back patch', e); }
  const clip = (n: string) => THREE.AnimationClip.findByName(a.clips, n);
  const mk = (n: string, loop = true) => { const c = clip(n); if (!c) return null; const x = mixer.clipAction(c); if (!loop) { x.setLoop(THREE.LoopOnce, 1); x.clampWhenFinished = true; } x.enabled = true; x.setEffectiveWeight(0); x.play(); return x; };
  const A = { idle: mk('Idle_Loop')!, walk: mk('Walk_Loop'), jog: mk('Jog_Fwd_Loop'), sprint: mk('Sprint_Loop'), jStart: mk('Jump_Start', false), jLoop: mk('Jump_Loop'), jLand: mk('Jump_Land', false), interact: mk('Interact', false), sit: mk('Driving_Loop') ?? mk('Sitting_Idle_Loop') };
  const natural: Record<string, number> = {}; for (const k of ['walk', 'jog', 'sprint'] as const) { const x = A[k]; if (x) natural[k] = measureSpeed(dressRigShadow(root), x.getClip()) || ({ walk: 1.4, jog: 3.6, sprint: 6.5 } as any)[k]; }
  const w: Record<string, number> = { idle: 1, walk: 0, jog: 0, sprint: 0, jStart: 0, jLoop: 0, jLand: 0, interact: 0, sit: 0 };
  const target: Record<string, number> = { ...w };
  let st: CharState = 'IDLE'; let pose: 'foot' | 'stand' | 'sit' = 'foot'; let airT = 0, landT = 0, scripted: 'ENTERING_VEHICLE' | 'EXITING_VEHICLE' | null = null; let lastSpeed = 0;
  const setT = (o: Partial<Record<string, number>>) => { for (const k in target) target[k] = 0; Object.assign(target, o); };
  // t927u: the Quaternius rig faces +Z, the World's heading 0 faces -Z, so the model sits in a holder turned 180 degrees:
  // callers set holder yaw = heading and the character faces where it walks (on foot, entering/exiting, seated)
  const holder = new THREE.Group(); holder.name = 'character'; root.rotation.y = Math.PI; holder.add(root);
  return {
    root: holder,
    setPose(p) { pose = p; },
    setSpeed(mps, sprint) { this.drive({ speed: mps, grounded: true, vy: 0, sprint }); },
    act(s) { scripted = s; if (s && A.interact) { A.interact.reset(); A.interact.setEffectiveTimeScale(1.25); A.interact.play(); } },
    drive(i) {
      lastSpeed = i.speed;
      if (scripted) { st = scripted; setT({ interact: 0.75, idle: 0.25 }); return st; }
      if (pose === 'sit') { st = 'DRIVING'; setT({ sit: 1 }); return st; }
      if (pose === 'stand') { st = 'IDLE'; setT({ idle: 1 }); return st; }
      if (!i.grounded) {
        if (airT === 0 && i.vy > 0.5 && A.jStart) { A.jStart.reset().play(); }
        airT += 1 / 60; st = i.vy > 0 ? 'JUMPING' : 'FALLING';
        setT(st === 'JUMPING' && airT < 0.35 ? { jStart: 1 } : { jLoop: 1 }); return st;
      }
      if (airT > 0.2) { landT = 0.32; if (A.jLand) A.jLand.reset().play(); } airT = 0;
      const s = Math.abs(i.speed);
      if (landT > 0) { st = 'LANDING'; setT({ jLand: 0.7, idle: s < 0.3 ? 0.3 : 0, jog: s >= 0.3 ? 0.3 : 0 }); return st; }
      if (s < 0.15) { st = 'IDLE'; setT({ idle: 1 }); return st; }
      if (i.sprint && s > 5 && A.sprint) { st = 'SPRINTING'; const k = Math.min(1, (s - 5) / 1.5); setT({ sprint: k, jog: 1 - k }); return st; }
      if (s < 2.0 && A.walk) { st = 'WALKING'; const k = Math.min(1, s / 0.6); setT({ walk: k, idle: 1 - k }); return st; }
      st = 'RUNNING'; const k = A.walk ? Math.min(1, (s - 2.0) / 1.2) : 1; setT({ jog: k, walk: A.walk ? 1 - k : 0 }); return st;
    },
    state: () => st,
    update(dt) {
      if (landT > 0) landT = Math.max(0, landT - dt);
      const rate = 1 - Math.exp(-dt * 12);
      let sum = 0; for (const k in w) { w[k] += (target[k] - w[k]) * rate; if ((A as any)[k]) sum += w[k]; }
      if (sum < 1e-3) { w.idle = 1; sum = 1; } // never let every weight hit zero (that IS the T-pose)
      for (const k in w) { const x = (A as any)[k] as THREE.AnimationAction | null; if (!x) continue; x.setEffectiveWeight(w[k] / sum); }
      const s = Math.abs(lastSpeed);
      for (const k of ['walk', 'jog', 'sprint'] as const) { const x = A[k]; if (x && natural[k]) x.setEffectiveTimeScale(Math.max(0.5, Math.min(2.8, s / natural[k]))); } // t1057u: 2.8 covers jog at 9.2 m/s (~2.56× natural)
      mixer.update(dt); placePatch();
      if (scripted && A.interact && !A.interact.isRunning()) { /* hold the last frame until the scene ends the state */ }
    },
    debug() { const b = root.getObjectByName('thigh_l') as THREE.Object3D | undefined; return { state: st, idle: +w.idle.toFixed(2), walk: +w.walk.toFixed(2), jog: +w.jog.toFixed(2), sprint: +w.sprint.toFixed(2), thighX: b ? +b.quaternion.x.toFixed(3) : NaN, natWalk: natural.walk ?? 0, natJog: natural.jog ?? 0 }; },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); },
  };
}
/** measureSpeed needs a root it can pose without disturbing the live one: the live root is fine before the first update */
function dressRigShadow(r: THREE.Object3D) { return r; }

/**
 * t955u: a traffic driver: the dressed rig frozen in its seated Driving pose and baked to static geometry (no skinning
 * cost), in the CAR frame (x right, y up, z rear: the rig is turned 180 degrees), so traffic can instance it in every car.
 * `pelvis` = where the pelvis ends up (car frame), to put it on the seat.
 */
export function bakeSeated(a: RigAssets, o: Outfit): { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; pelvis: THREE.Vector3 } {
  return bakePose(a, o, ['Driving_Loop', 'Sitting_Idle_Loop'], 0.25, true);
}
/** t956u: the same dressed driver walking, baked to `frames` static poses in the rig's own frame (faces +Z, like the
 * pedestrian models), so a driver who hops out keeps his clothes when he joins the pedestrian system */
export function bakeWalk(a: RigAssets, o: Outfit, frames: number): { geo: THREE.BufferGeometry; mat: THREE.Material }[][] {
  const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[][] = []; for (let f = 0; f < frames; f++) out.push(bakePose(a, o, ['Walk_Loop'], f / frames, false).parts); return out;
}
function bakePose(a: RigAssets, o: Outfit, clips: string[], frac: number, flipIt: boolean): { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; pelvis: THREE.Vector3 } {
  const root = dressRig(a, o); const mixer = new THREE.AnimationMixer(root);
  let c: THREE.AnimationClip | null = null; for (const n of clips) { c ??= THREE.AnimationClip.findByName(a.clips, n); }
  if (c) { mixer.clipAction(c).play(); mixer.setTime(c.duration * frac); }
  root.updateMatrixWorld(true);
  const flip = new THREE.Matrix4(); if (flipIt) flip.makeRotationY(Math.PI); const v = new THREE.Vector3(); const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  let pelvis: THREE.Vector3 | null = null; root.traverse((n) => { if (!pelvis && /hips|pelvis/i.test(n.name)) pelvis = n.getWorldPosition(new THREE.Vector3()).applyMatrix4(flip); });
  root.traverse((n: any) => {
    if (!n.isMesh) return; const src = n.geometry as THREE.BufferGeometry; const pos = src.attributes.position; const out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { if (n.isSkinnedMesh) n.getVertexPosition(i, v); else v.fromBufferAttribute(pos, i); v.applyMatrix4(n.matrixWorld).applyMatrix4(flip); out[i * 3] = v.x; out[i * 3 + 1] = v.y; out[i * 3 + 2] = v.z; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(out, 3));
    for (const k of Object.keys(src.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'skinIndex' && k !== 'skinWeight') geo.setAttribute(k, src.attributes[k]);
    if (src.index) geo.setIndex(src.index); geo.computeVertexNormals(); geo.computeBoundingSphere();
    parts.push({ geo, mat: n.material as THREE.Material });
  });
  mixer.stopAllAction(); return { parts, pelvis: pelvis ?? new THREE.Vector3(0, 0.53, 0.31) };
}
