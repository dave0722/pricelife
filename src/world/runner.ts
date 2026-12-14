/**
 * PriceLife World on-foot character: the same CC0 Quaternius runner + PriceLife outfit used in Road to Riches
 * (public/road/models/runner/). Idle / jog / sprint clips; jump is a vertical hop (no jump clip in the pack).
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface WorldRunner {
  root: THREE.Object3D;
  setSpeed(mps: number, sprint: boolean): void;
  /** on foot (idle / jog / sprint by speed), standing on a board / scooter, or seated on a bike */
  setPose(p: 'foot' | 'stand' | 'sit'): void;
  update(dt: number): void;
  dispose(): void;
}

export async function loadWorldRunner(loader: GLTFLoader, base = '/road/models/runner/'): Promise<WorldRunner> {
  const [body, hair, anims] = await Promise.all([
    loader.loadAsync(`${base}body.gltf`),
    loader.loadAsync(`${base}hair.gltf`),
    loader.loadAsync(`${base}anims.glb`),
  ]);
  const root = SkeletonUtils.clone(body.scene) as THREE.Object3D;
  root.animations = anims.animations;
  const byName: Record<string, THREE.Bone> = {};
  root.traverse((n: any) => { if (n.isBone) byName[n.name] = n; });
  let host: THREE.Object3D | null = null;
  root.traverse((n: any) => { if (n.isSkinnedMesh && /Superhero/.test(n.name) && !host) host = n; });
  const hairR = SkeletonUtils.clone(hair.scene) as THREE.Object3D;
  const head = byName.head || byName.Head || host;
  if (head) head.add(hairR);

  const jacket = new THREE.Color('#0d0824');
  root.traverse((n: any) => {
    if (!n.isMesh) return;
    n.castShadow = n.receiveShadow = true;
    const mats = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of mats) {
      if (/hair|Hair/i.test(n.name) || /hair/i.test(m.name || '')) {
        m.color = new THREE.Color('#f0c26a'); m.roughness = 0.55;
      } else if (/eye|Eye/i.test(n.name)) {
        m.color = new THREE.Color('#4a7ec8');
      } else if (/Superhero|body|Body|skin/i.test(n.name) || m.map) {
        // simple cloth tint (the RR tailor shader is heavier; indigo jacket look via vertex height)
        const c = m.color as THREE.Color;
        if (c) c.set('#c8a88a');
      }
    }
  });
  // a thin indigo "jacket" overlay: two boxes parented to the spine if present, otherwise skip
  const spine = byName.spine_01 || byName.spine || byName.Spine;
  if (spine) {
    const coat = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.55, 0.28), new THREE.MeshStandardMaterial({ color: jacket, roughness: 0.55, metalness: 0.05 }));
    coat.position.set(0, 0.12, 0.02); spine.add(coat);
  }

  const mixer = new THREE.AnimationMixer(root);
  const find = (n: string) => THREE.AnimationClip.findByName(root.animations, n);
  const idleC = find('Idle_Loop') ?? root.animations[0];
  const runC = find('Jog_Fwd_Loop') ?? idleC;
  const sprC = find('Sprint_Loop');
  const idle = mixer.clipAction(idleC); idle.play();
  const run = mixer.clipAction(runC); run.play(); run.setEffectiveWeight(0);
  const sprint = sprC ? mixer.clipAction(sprC) : null; if (sprint) { sprint.play(); sprint.setEffectiveWeight(0); }

  const sitC = find('Driving_Loop'); const sit = sitC ? mixer.clipAction(sitC) : null; if (sit) { sit.play(); sit.setEffectiveWeight(0); }
  let pose: 'foot' | 'stand' | 'sit' = 'foot';
  return {
    root,
    setPose(p) { pose = p; },
    setSpeed(mps, isSprint) {
      if (pose !== 'foot') { idle.setEffectiveWeight(pose === 'stand' || !sit ? 1 : 0); run.setEffectiveWeight(0); sprint?.setEffectiveWeight(0); sit?.setEffectiveWeight(pose === 'sit' ? 1 : 0); return; }
      sit?.setEffectiveWeight(0);
      const k = Math.max(0, Math.min(1, mps / 4.6));
      idle.setEffectiveWeight(1 - k);
      if (sprint && isSprint && mps > 5) { run.setEffectiveWeight(0); sprint.setEffectiveWeight(k); sprint.timeScale = Math.max(0.8, mps / 6.5); }
      else { if (sprint) sprint.setEffectiveWeight(0); run.setEffectiveWeight(k); run.timeScale = Math.max(0.8, mps / 4.6); }
    },
    update(dt) { mixer.update(dt); },
    dispose() { mixer.stopAllAction(); },
  };
}
