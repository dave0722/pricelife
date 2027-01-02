/**
 * Pooled HD Water VFX (splashes, bow spray, surface ripples, boat wakes, underwater bubbles)
 * + Walkable Marina Docks & Sunken Treasure 3D Meshes.
 * Zero per-frame allocations; instanced & pooled for 30+ FPS across Optimized High / High / Ultra.
 */
import * as THREE from 'three';
import { getMarinaDocks, getSunkenTreasures, getWaterPools, type SunkenTreasure } from './waterSystem';
import { terrainY } from './geo/world';
import { WATER_Y } from './geo/region';
import type { ResolvedGfxTier } from './graphicsSettings';

function softDotTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.4, 'rgba(235,248,255,0.75)');
  gr.addColorStop(1, 'rgba(210,240,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(c);
}

function ringTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 64, 64);
  const gr = g.createRadialGradient(32, 32, 16, 32, 32, 31);
  gr.addColorStop(0, 'rgba(255,255,255,0)');
  gr.addColorStop(0.45, 'rgba(235,250,255,0.75)');
  gr.addColorStop(0.75, 'rgba(255,255,255,0.85)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(32, 32, 31, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(c);
}

export interface WaterFx {
  splash(x: number, y: number, z: number, count: number, speed: number, spread?: number): void;
  ripple(x: number, y: number, z: number, startScale: number, endScale: number, life?: number): void;
  wake(x: number, y: number, z: number, heading: number, halfBeam: number, speed: number): void;
  bowSpray(x: number, y: number, z: number, heading: number, halfBeam: number, halfLength: number, speed: number, steer: number, accel: number): void;
  carveSplash(x: number, y: number, z: number, heading: number, halfBeam: number, speed: number, steer: number): void;
  setQuality(tier: ResolvedGfxTier): void;
  bubble(x: number, y: number, z: number, count?: number): void;
  tick(dt: number, t: number, waterSurfaceY: number): void;
  dispose(): void;
}

export function createWaterFx(scene: THREE.Scene): WaterFx {
  const dot = softDotTex();
  const rTex = ringTex();

  // ---- 1. Pooled Splash & Bow Spray Particles (256)
  const SN = 384;
  let sprayScale = 1.0;
  const sPos = new Float32Array(SN * 3);
  const sVel = new Float32Array(SN * 3);
  const sLife = new Float32Array(SN);
  for (let i = 0; i < SN; i++) sPos[i * 3 + 1] = -9999;
  let sHead = 0;
  const sGeo = new THREE.BufferGeometry();
  sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3).setUsage(THREE.DynamicDrawUsage));
  const sMat = new THREE.PointsMaterial({
    size: 0.34,
    map: dot,
    color: 0xeaf8ff,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const sPts = new THREE.Points(sGeo, sMat);
  sPts.frustumCulled = false;
  scene.add(sPts);

  // ---- 2. Pooled Surface Ripple & Wake Foam Rings (160 instanced quads)
  const RN = 160;
  const rX = new Float32Array(RN);
  const rY = new Float32Array(RN);
  const rZ = new Float32Array(RN);
  const rAge = new Float32Array(RN);
  const rMax = new Float32Array(RN);
  const rS0 = new Float32Array(RN);
  const rS1 = new Float32Array(RN);
  let rHead = 0;
  const rGeo = new THREE.PlaneGeometry(1, 1);
  rGeo.rotateX(-Math.PI / 2);
  const rMat = new THREE.MeshBasicMaterial({
    map: rTex,
    color: 0xf0fbff,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const rMesh = new THREE.InstancedMesh(rGeo, rMat, RN);
  rMesh.frustumCulled = false;
  const dummy = new THREE.Object3D();
  dummy.position.set(0, -9999, 0);
  dummy.scale.set(0.001, 0.001, 0.001);
  dummy.updateMatrix();
  for (let i = 0; i < RN; i++) rMesh.setMatrixAt(i, dummy.matrix);
  rMesh.instanceMatrix.needsUpdate = true;
  scene.add(rMesh);

  // ---- 3. Pooled Underwater Bubbles (128)
  const BN = 128;
  const bPos = new Float32Array(BN * 3);
  const bVel = new Float32Array(BN * 3);
  const bLife = new Float32Array(BN);
  for (let i = 0; i < BN; i++) bPos[i * 3 + 1] = -9999;
  let bHead = 0;
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute('position', new THREE.BufferAttribute(bPos, 3).setUsage(THREE.DynamicDrawUsage));
  const bMat = new THREE.PointsMaterial({
    size: 0.19,
    map: dot,
    color: 0xbff4ff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    sizeAttenuation: true,
  });
  const bPts = new THREE.Points(bGeo, bMat);
  bPts.frustumCulled = false;
  scene.add(bPts);

  let wakeAcc = 0;

  const splash = (x: number, y: number, z: number, count: number, speed: number, spread = 0.6) => {
    for (let k = 0; k < count; k++) {
      const i = sHead;
      sHead = (sHead + 1) % SN;
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.45 + Math.random() * 0.75);
      sPos[i * 3] = x + (Math.random() - 0.5) * spread;
      sPos[i * 3 + 1] = y + 0.06;
      sPos[i * 3 + 2] = z + (Math.random() - 0.5) * spread;
      sVel[i * 3] = Math.cos(a) * sp * 0.7;
      sVel[i * 3 + 1] = sp * (0.7 + Math.random() * 0.65);
      sVel[i * 3 + 2] = Math.sin(a) * sp * 0.7;
      sLife[i] = 0.35 + Math.random() * 0.35;
    }
  };

  const ripple = (x: number, y: number, z: number, startScale: number, endScale: number, life = 1.15) => {
    const i = rHead;
    rHead = (rHead + 1) % RN;
    rX[i] = x;
    rY[i] = y + 0.05;
    rZ[i] = z;
    rAge[i] = 0.001;
    rMax[i] = life;
    rS0[i] = startScale;
    rS1[i] = endScale;
  };

  const wake = (x: number, y: number, z: number, heading: number, halfBeam: number, speed: number) => {
    const sp = Math.abs(speed);
    if (sp < 1.2) return;
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    // Stern foam V-wake
    const sx = x - fx * (halfBeam * 1.4);
    const sz = z - fz * (halfBeam * 1.4);
    const w0 = Math.max(0.9, halfBeam * 0.9);
    const w1 = Math.min(7.5, w0 * 2.5 + sp * 0.12);
    ripple(sx + rx * halfBeam * 0.55, y, sz + rz * halfBeam * 0.55, w0, w1, 1.4);
    ripple(sx - rx * halfBeam * 0.55, y, sz - rz * halfBeam * 0.55, w0, w1, 1.4);
    // Bow spray at higher speeds
    if (sp > 6) {
      const bx = x + fx * (halfBeam * 1.35);
      const bz = z + fz * (halfBeam * 1.35);
      splash(bx + rx * halfBeam * 0.45, y, bz + rz * halfBeam * 0.45, 2, Math.min(4.2, sp * 0.14), 0.35);
      splash(bx - rx * halfBeam * 0.45, y, bz - rz * halfBeam * 0.45, 2, Math.min(4.2, sp * 0.14), 0.35);
    }
  };

  const bowSpray = (x: number, y: number, z: number, heading: number, halfBeam: number, halfLength: number, speed: number, steer: number, accel: number) => {
    const sp = Math.abs(speed);
    if (sp < 4.5 || sprayScale <= 0.05) return;
    const fx = -Math.sin(heading);
    const fz = -Math.cos(heading);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    const bx = x + fx * (halfLength * 0.72);
    const bz = z + fz * (halfLength * 0.72);
    const baseCount = Math.max(1, Math.round((1 + (sp / 14) + Math.max(0, accel) * 0.35) * sprayScale));
    const spraySpeed = Math.min(6.5, 1.4 + sp * 0.16);
    for (let side = -1; side <= 1; side += 2) {
      // Boost spray on outside of turn
      const turnBoost = 1 + Math.max(0, -side * steer) * 1.15;
      const cnt = Math.min(8, Math.round(baseCount * turnBoost));
      for (let k = 0; k < cnt; k++) {
        const i = sHead;
        sHead = (sHead + 1) % SN;
        const spread = halfBeam * 0.45;
        sPos[i * 3] = bx + rx * side * halfBeam * 0.65 + (Math.random() - 0.5) * spread;
        sPos[i * 3 + 1] = y + 0.12 + Math.random() * 0.25;
        sPos[i * 3 + 2] = bz + rz * side * halfBeam * 0.65 + (Math.random() - 0.5) * spread;
        const out = (0.65 + Math.random() * 0.75) * spraySpeed * turnBoost;
        sVel[i * 3] = rx * side * out + fx * sp * 0.18 + (Math.random() - 0.5) * 0.9;
        sVel[i * 3 + 1] = (1.6 + Math.random() * 2.2) * (0.6 + sp * 0.03) * turnBoost;
        sVel[i * 3 + 2] = rz * side * out + fz * sp * 0.18 + (Math.random() - 0.5) * 0.9;
        sLife[i] = 0.38 + Math.random() * 0.36;
      }
    }
  };

  const carveSplash = (x: number, y: number, z: number, heading: number, halfBeam: number, speed: number, steer: number) => {
    if (sprayScale <= 0.05) return;
    const sp = Math.abs(speed);
    const rx = Math.cos(heading);
    const rz = -Math.sin(heading);
    const outSide = steer >= 0 ? -1 : 1;
    const cnt = Math.min(18, Math.max(4, Math.round((6 + sp * 0.25) * sprayScale)));
    const sx = x + rx * outSide * halfBeam * 0.85;
    const sz = z + rz * outSide * halfBeam * 0.85;
    for (let k = 0; k < cnt; k++) {
      const i = sHead;
      sHead = (sHead + 1) % SN;
      const vOut = (2.8 + Math.random() * 3.8) * Math.min(1.6, 0.7 + sp * 0.04);
      sPos[i * 3] = sx + (Math.random() - 0.5) * 0.9;
      sPos[i * 3 + 1] = y + 0.1;
      sPos[i * 3 + 2] = sz + (Math.random() - 0.5) * 0.9;
      sVel[i * 3] = rx * outSide * vOut + (Math.random() - 0.5) * 1.4;
      sVel[i * 3 + 1] = 2.6 + Math.random() * 3.2;
      sVel[i * 3 + 2] = rz * outSide * vOut + (Math.random() - 0.5) * 1.4;
      sLife[i] = 0.45 + Math.random() * 0.42;
    }
    ripple(sx, y, sz, halfBeam * 1.1, Math.min(9.5, halfBeam * 3.8 + sp * 0.14), 1.5);
  };

  const setQuality = (tier: ResolvedGfxTier) => {
    sprayScale = tier === 'low' ? 0.0 : tier === 'medium' ? 0.55 : tier === 'high' ? 1.0 : 1.55;
    sPts.visible = tier !== 'low';
    sMat.size = tier === 'ultra' ? 0.44 : 0.36;
  };

  const bubble = (x: number, y: number, z: number, count = 2) => {
    for (let k = 0; k < count; k++) {
      const i = bHead;
      bHead = (bHead + 1) % BN;
      bPos[i * 3] = x + (Math.random() - 0.5) * 0.45;
      bPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.25;
      bPos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.45;
      bVel[i * 3] = (Math.random() - 0.5) * 0.35;
      bVel[i * 3 + 1] = 0.85 + Math.random() * 0.75;
      bVel[i * 3 + 2] = (Math.random() - 0.5) * 0.35;
      bLife[i] = 1.4 + Math.random() * 1.3;
    }
  };

  const tick = (dt: number, t: number, waterSurfaceY: number) => {
    // Splashes
    let sDirty = false;
    for (let i = 0; i < SN; i++) {
      if (sLife[i] <= 0) continue;
      sDirty = true;
      sLife[i] -= dt;
      if (sLife[i] <= 0) {
        sPos[i * 3 + 1] = -9999;
        continue;
      }
      sVel[i * 3 + 1] -= 12.5 * dt;
      sPos[i * 3] += sVel[i * 3] * dt;
      sPos[i * 3 + 1] += sVel[i * 3 + 1] * dt;
      sPos[i * 3 + 2] += sVel[i * 3 + 2] * dt;
    }
    if (sDirty) (sGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;

    // Ripples / Wake Rings
    let rDirty = false;
    for (let i = 0; i < RN; i++) {
      if (rAge[i] <= 0) continue;
      rDirty = true;
      rAge[i] += dt;
      if (rAge[i] >= rMax[i]) {
        rAge[i] = 0;
        dummy.position.set(0, -9999, 0);
        dummy.scale.set(0.001, 0.001, 0.001);
        dummy.updateMatrix();
        rMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      const u = rAge[i] / rMax[i];
      const sc = rS0[i] + (rS1[i] - rS0[i]) * (1 - (1 - u) * (1 - u));
      dummy.position.set(rX[i], rY[i], rZ[i]);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(sc, 1, sc);
      dummy.updateMatrix();
      rMesh.setMatrixAt(i, dummy.matrix);
    }
    if (rDirty) rMesh.instanceMatrix.needsUpdate = true;

    // Underwater Bubbles
    let bDirty = false;
    for (let i = 0; i < BN; i++) {
      if (bLife[i] <= 0) continue;
      bDirty = true;
      bLife[i] -= dt;
      bPos[i * 3] += (bVel[i * 3] + Math.sin(t * 4 + i) * 0.18) * dt;
      bPos[i * 3 + 1] += bVel[i * 3 + 1] * dt;
      bPos[i * 3 + 2] += (bVel[i * 3 + 2] + Math.cos(t * 3.5 + i) * 0.18) * dt;
      if (bLife[i] <= 0 || bPos[i * 3 + 1] >= waterSurfaceY - 0.05) {
        bLife[i] = 0;
        bPos[i * 3 + 1] = -9999;
      }
    }
    if (bDirty) (bGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    void wakeAcc;
  };

  const dispose = () => {
    scene.remove(sPts, rMesh, bPts);
    sGeo.dispose(); sMat.dispose();
    rGeo.dispose(); rMat.dispose();
    bGeo.dispose(); bMat.dispose();
    dot.dispose(); rTex.dispose();
  };

  return { splash, ripple, wake, bowSpray, carveSplash, setQuality, bubble, tick, dispose };
}

// ---------------------------------------------------------------- Walkable Marina Piers & Docks
export function buildMarinaMeshes(scene: THREE.Scene): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'marina-docks';
  const docks = getMarinaDocks();

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x8a6443, roughness: 0.78, metalness: 0.04 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x5c422c, roughness: 0.85, metalness: 0.05 });
  const pilingMat = new THREE.MeshStandardMaterial({ color: 0x483d33, roughness: 0.9, metalness: 0.05 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e4ec, roughness: 0.22, metalness: 0.88 });
  const lanternMat = new THREE.MeshStandardMaterial({ color: 0xfff0c2, emissive: 0xffc864, emissiveIntensity: 1.4, roughness: 0.3 });
  const policeMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, roughness: 0.45, metalness: 0.25 });
  const asphaltMat = new THREE.MeshStandardMaterial({ color: 0x3b3f47, roughness: 0.88, metalness: 0.04 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0xb9b6ae, roughness: 0.82, metalness: 0.04 });
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xf0ead8, roughness: 0.65, metalness: 0.02 });
  const lampPoleMat = new THREE.MeshStandardMaterial({ color: 0x2c323b, roughness: 0.45, metalness: 0.65 });


  const geos: THREE.BufferGeometry[] = [];
  const mkBox = (w: number, h: number, d: number) => { const g = new THREE.BoxGeometry(w, h, d); geos.push(g); return g; };
  const mkCyl = (rt: number, rb: number, h: number, seg = 10) => { const g = new THREE.CylinderGeometry(rt, rb, h, seg); geos.push(g); return g; };

  const pilingGeo = mkCyl(0.24, 0.28, 6.5, 8);
  const cleatGeo = mkBox(0.18, 0.14, 0.55);
  const postGeo = mkCyl(0.08, 0.09, 1.35, 8);
  const lampGeo = mkCyl(0.14, 0.12, 0.26, 8);
  const railGeo = mkCyl(0.035, 0.035, 2.3, 6);
  const rungGeo = mkCyl(0.025, 0.025, 0.55, 6);
  const streetPoleGeo = mkCyl(0.08, 0.11, 4.2, 8);
  const streetLampGeo = mkBox(0.32, 0.16, 0.55);

  for (const d of docks) {
    const dg = new THREE.Group();
    dg.position.set(d.x, d.deckY, d.z);
    dg.rotation.y = d.rotY;

    const L = d.hl * 2;
    const W = d.hw * 2;

    // Main timber deck slab
    const deck = new THREE.Mesh(mkBox(W, 0.28, L), woodMat);
    deck.position.set(0, -0.14, 0);
    deck.receiveShadow = true;
    deck.castShadow = true;
    dg.add(deck);

    // Curb/fender rails along both sides
    for (const sx of [-1, 1]) {
      const curb = new THREE.Mesh(mkBox(0.22, 0.16, L), d.id === 'police-dock' ? policeMat : trimMat);
      curb.position.set(sx * (d.hw - 0.11), 0.08, 0);
      dg.add(curb);
    }

    // Pilings every 6m extending deep into seabed + dockside mooring cleats & warm bollards
    const nPilings = Math.max(4, Math.floor(L / 6));
    for (let i = 0; i <= nPilings; i++) {
      const z = -d.hl + (i / nPilings) * L;
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(pilingGeo, pilingMat);
        p.position.set(sx * (d.hw - 0.18), -2.9, z);
        dg.add(p);

        if (i > 0 && i % 2 === 0) {
          const cleat = new THREE.Mesh(cleatGeo, chromeMat);
          cleat.position.set(sx * (d.hw - 0.22), 0.18, z);
          dg.add(cleat);
        }
        if (i === nPilings || i % 3 === 0) {
          const post = new THREE.Mesh(postGeo, trimMat);
          post.position.set(sx * (d.hw - 0.18), 0.68, z);
          dg.add(post);
          const lamp = new THREE.Mesh(lampGeo, lanternMat);
          lamp.position.set(sx * (d.hw - 0.18), 1.42, z);
          dg.add(lamp);
        }
      }
    }

    // Chrome climb-out ladders on both sides extending into the water
    for (const side of [-1, 1]) {
      const lz = side === 1 ? -d.hl + 18 : d.hl - 10;
      const lg = new THREE.Group();
      lg.position.set(side * (d.hw + 0.08), -0.65, lz);
      for (const rz of [-0.26, 0.26]) {
        const rail = new THREE.Mesh(railGeo, chromeMat);
        rail.position.set(0, 0.15, rz);
        lg.add(rail);
      }
      for (let r = 0; r < 5; r++) {
        const rung = new THREE.Mesh(rungGeo, chromeMat);
        rung.rotation.x = Math.PI / 2;
        rung.position.set(0, -0.75 + r * 0.36, 0);
        lg.add(rung);
      }
      dg.add(lg);
    }

    group.add(dg);

    // Connecting paved walkway/access road from street (d.roadX, d.roadZ) to waterfront landing (d.landX, d.landZ)
    const wdx = d.landX - d.roadX;
    const wdz = d.landZ - d.roadZ;
    const wLen = Math.hypot(wdx, wdz);
    if (wLen > 2) {
      const ux = wdx / wLen, uz = wdz / wLen;
      const px = -uz, pz = ux;
      const yaw = Math.atan2(ux, uz);
      const segs = Math.max(2, Math.ceil(wLen / 4.5));
      const segLen = wLen / segs;
      for (let si = 0; si < segs; si++) {
        const t0 = si / segs, t1 = (si + 1) / segs;
        const x0 = d.roadX + wdx * t0, z0 = d.roadZ + wdz * t0;
        const x1 = d.roadX + wdx * t1, z1 = d.roadZ + wdz * t1;
        const y0 = Math.max(WATER_Y + 0.55, terrainY(x0, z0) + 0.06);
        const y1 = Math.max(WATER_Y + 0.55, terrainY(x1, z1) + 0.06);
        const mx = (x0 + x1) * 0.5, mz = (z0 + z1) * 0.5, my = (y0 + y1) * 0.5;
        const dy = y1 - y0;
        const slopeLen = Math.hypot(segLen, dy);
        const pitch = -Math.atan2(dy, segLen);
        const segG = new THREE.Group();
        segG.position.set(mx, my, mz);
        segG.rotation.order = 'YXZ';
        segG.rotation.set(pitch, yaw, 0);
        const roadSlab = new THREE.Mesh(mkBox(5.2, 0.22, slopeLen + 0.25), asphaltMat);
        roadSlab.position.y = -0.09;
        roadSlab.receiveShadow = true;
        segG.add(roadSlab);
        for (const sd of [-1, 1]) {
          const curb = new THREE.Mesh(mkBox(0.32, 0.24, slopeLen + 0.25), curbMat);
          curb.position.set(sd * 2.75, -0.02, 0);
          segG.add(curb);
        }
        group.add(segG);
        if (si % 3 === 1) {
          for (const sd of [-1, 1]) {
            const lx = mx + px * sd * 3.1, lz = mz + pz * sd * 3.1;
            const ly = Math.max(WATER_Y + 0.55, terrainY(lx, lz));
            const pole = new THREE.Mesh(streetPoleGeo, lampPoleMat);
            pole.position.set(lx, ly + 2.1, lz);
            group.add(pole);
            const head = new THREE.Mesh(streetLampGeo, lanternMat);
            head.position.set(lx, ly + 4.2, lz);
            head.rotation.y = yaw;
            group.add(head);
          }
        }
      }
      const padY = Math.max(WATER_Y + 0.65, terrainY(d.landX, d.landZ) + 0.08);
      const padG = new THREE.Group();
      padG.position.set(d.landX, padY, d.landZ);
      padG.rotation.y = d.rotY;
      const apron = new THREE.Mesh(mkBox(11.0, 0.28, 7.5), asphaltMat);
      apron.position.set(0, -0.12, -2.5);
      apron.receiveShadow = true;
      padG.add(apron);
      for (const sx of [-3.6, -1.2, 1.2, 3.6]) {
        const st = new THREE.Mesh(mkBox(0.14, 0.04, 3.8), stripeMat);
        st.position.set(sx, 0.03, -3.2);
        padG.add(st);
      }
      const rdy = d.deckY - padY;
      const rLen = Math.hypot(4.2, rdy);
      const ramp = new THREE.Mesh(mkBox(d.hw * 2, 0.22, rLen), woodMat);
      ramp.position.set(0, rdy * 0.5 - 0.1, 1.8);
      ramp.rotation.x = -Math.atan2(rdy, 4.2);
      ramp.receiveShadow = true;
      padG.add(ramp);
      group.add(padG);
    }
  }

  scene.add(group);
  return {
    group,
    dispose() {
      scene.remove(group);
      geos.forEach((g) => g.dispose());
      woodMat.dispose(); trimMat.dispose(); pilingMat.dispose();
      chromeMat.dispose(); lanternMat.dispose(); policeMat.dispose(); asphaltMat.dispose(); curbMat.dispose(); stripeMat.dispose(); lampPoleMat.dispose();
    },
  };
}

// ---------------------------------------------------------------- Sunken Treasure Chests
export function buildTreasureMeshes(scene: THREE.Scene): {
  tick(t: number, fx: WaterFx, playerX: number, playerY: number, playerZ: number, underwater: boolean): SunkenTreasure | null;
  dispose(): void;
} {
  const group = new THREE.Group();
  group.name = 'sunken-treasures';
  const treasures = getSunkenTreasures();
  const meshes: { tr: SunkenTreasure; root: THREE.Group; glow: THREE.Mesh }[] = [];

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5a3519, roughness: 0.7, metalness: 0.15 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffd154, emissive: 0xd4961a, emissiveIntensity: 0.65, roughness: 0.22, metalness: 0.92 });
  const pearlMat = new THREE.MeshBasicMaterial({ color: 0x8ef7ff, transparent: true, opacity: 0.65 });

  const baseGeo = new THREE.BoxGeometry(1.1, 0.62, 0.72);
  const lidGeo = new THREE.BoxGeometry(1.14, 0.22, 0.74);
  const bandGeo = new THREE.BoxGeometry(0.14, 0.66, 0.76);
  const glowGeo = new THREE.SphereGeometry(0.42, 10, 10);

  for (const tr of treasures) {
    const root = new THREE.Group();
    root.position.set(tr.x, tr.y, tr.z);
    const base = new THREE.Mesh(baseGeo, woodMat);
    base.position.y = 0.31;
    root.add(base);
    const lid = new THREE.Mesh(lidGeo, goldMat);
    lid.position.set(0, 0.72, -0.06);
    lid.rotation.x = -0.25;
    root.add(lid);
    for (const bx of [-0.36, 0.36]) {
      const band = new THREE.Mesh(bandGeo, goldMat);
      band.position.set(bx, 0.33, 0);
      root.add(band);
    }
    const glow = new THREE.Mesh(glowGeo, pearlMat);
    glow.position.y = 0.75;
    root.add(glow);
    group.add(root);
    meshes.push({ tr, root, glow });
  }

  scene.add(group);
  let bubbleT = 0;

  return {
    tick(t, fx, px, py, pz, underwater) {
      bubbleT += 0.016;
      const emitBubbles = bubbleT > 0.35;
      if (emitBubbles) bubbleT = 0;
      let collectedNow: SunkenTreasure | null = null;
      for (const m of meshes) {
        if (m.tr.collected) {
          m.root.visible = false;
          continue;
        }
        m.glow.scale.setScalar(0.85 + Math.sin(t * 3.2 + m.tr.x) * 0.2);
        const dist = Math.hypot(px - m.tr.x, py - m.tr.y, pz - m.tr.z);
        if (emitBubbles && dist < 45) {
          fx.bubble(m.tr.x, m.tr.y + 0.7, m.tr.z, 1);
        }
        if (underwater && dist < 2.8) {
          m.tr.collected = true;
          m.root.visible = false;
          fx.bubble(m.tr.x, m.tr.y + 0.8, m.tr.z, 10);
          collectedNow = m.tr;
        }
      }
      void WATER_Y;
      return collectedNow;
    },
    dispose() {
      scene.remove(group);
      baseGeo.dispose(); lidGeo.dispose(); bandGeo.dispose(); glowGeo.dispose();
      woodMat.dispose(); goldMat.dispose(); pearlMat.dispose();
    },
  };
}

// ---------------------------------------------------------------- Instanced Translucent Turquoise Water for All Registered Pools (1 draw call)
export function buildPoolWaterMeshes(scene: THREE.Scene): { dispose(): void } {
  const pools = getWaterPools();
  if (!pools.length) return { dispose() {} };
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1fc8eb,
    emissive: 0x09607c,
    emissiveIntensity: 0.35,
    roughness: 0.08,
    metalness: 0.14,
    transparent: true,
    opacity: 0.84,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, pools.length);
  const d = new THREE.Object3D();
  for (let i = 0; i < pools.length; i++) {
    const p = pools[i];
    d.position.set(p.x, p.surfaceY + 0.03, p.z);
    d.rotation.set(0, p.rotY, 0);
    d.scale.set(p.hx * 2, 1, p.hz * 2);
    d.updateMatrix();
    mesh.setMatrixAt(i, d.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return {
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
