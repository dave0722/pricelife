/**
 * PRICELIFE — MOUNT PRICE RIDGE 3D SCENE BUILDER (t1159u)
 * Builds the massive mountain highway, bridge, guardrails, off-road trails, stunt ramps,
 * instanced alpine pine forests & boulders, Crystal Lake & animated waterfall, hidden locations
 * (Ranger Station, Campsite, Abandoned Cabin, Old Mine, Hidden Cave), Summit Observation Deck
 * + 78 m Red-and-White Radio Tower with attached blinking aviation beacon, collectibles & activity rings.
 */
import * as THREE from 'three';
import { rng } from './layout';
import { terrainY } from './geo/world';
import type { Collider } from './physics';
import {
  MOUNTAIN_ROAD,
  MOUNTAIN_TRAILS,
  MOUNTAIN_SUMMIT,
  MOUNTAIN_LAKE,
  MOUNTAIN_GATE,
  MOUNTAIN_DISCOVERIES,
  MOUNTAIN_ACTIVITIES,
  MOUNTAIN_STUNT_RAMPS,
  MOUNTAIN_COLLECTIBLES,
  mountainRoadNear,
  mountainTrailNear,
  type MountainPoint,
} from './mountainData';

export interface MountainSceneHandle {
  group: THREE.Group;
  colliders: Collider[];
  update(dt: number, t: number, nightK: number): void;
  setCollected(ids: ReadonlySet<string>): void;
  setActiveCheckpoint(cp: { x: number; z: number; r: number; color: string } | null): void;
  dispose(): void;
}

function makeSignTexture(title: string, subtitle: string, bg = '#132030', accent = '#4CD07D'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 144;
  const x = c.getContext('2d')!;
  x.fillStyle = bg;
  x.fillRect(0, 0, 512, 144);
  x.strokeStyle = accent;
  x.lineWidth = 8;
  x.strokeRect(8, 8, 496, 128);
  x.fillStyle = '#ffffff';
  x.font = '900 38px system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(title, 256, 56);
  x.fillStyle = accent;
  x.font = '700 24px system-ui, sans-serif';
  x.fillText(subtitle, 256, 104);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeAsphaltTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#40434a';
  x.fillRect(0, 0, 256, 256);
  const r = rng(404);
  for (let i = 0; i < 1800; i++) {
    const g = r() < 0.5 ? 50 : 84;
    x.fillStyle = `rgba(${g},${g},${g + 4},0.22)`;
    x.fillRect(r() * 256, r() * 256, 2, 2);
  }
  // White shoulder stripes
  x.fillStyle = '#e8e6de';
  x.fillRect(10, 0, 6, 256);
  x.fillRect(240, 0, 6, 256);
  // Yellow dashed centerline
  x.fillStyle = '#f2c230';
  x.fillRect(125, 0, 6, 118);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

function buildRibbonGeometry(ptsIn: MountainPoint[], width: number, yOffset: number, uvScale = 10, sub = 4.5, cross = 4): THREE.BufferGeometry {
  // JAGGED ASPHALT FIX: the ribbon used to be a single quad strip between points ~14-16 m apart and only 2 vertices across, while the
  // terrain mesh is triangulated every 4 m, so terrain triangles poked up through the asphalt between the ribbon vertices.
  // Subdivide lengthwise (~4.5 m) and crosswise, conform every vertex to the terrain, and lift by a safer offset.
  const pts: MountainPoint[] = [];
  for (let i = 0; i < ptsIn.length - 1; i++) {
    const a = ptsIn[i], b = ptsIn[i + 1];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(L / sub));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      let tx = a.tx * (1 - t) + b.tx * t, tz = a.tz * (1 - t) + b.tz * t;
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      pts.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, tx, tz, s: a.s + (b.s - a.s) * t });
    }
  }
  pts.push(ptsIn[ptsIn.length - 1]);
  const half = width * 0.5;
  const n = pts.length;
  const cols = cross + 1;
  const pos = new Float32Array(n * cols * 3);
  const norm = new Float32Array(n * cols * 3);
  const uv = new Float32Array(n * cols * 2);
  const idx: number[] = [];

  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const rx = -p.tz, rz = p.tx;
    // centre height follows the driving surface; cross vertices conform to terrain but never sink below the centre line
    const cy = terrainY(p.x, p.z) + yOffset;
    for (let c = 0; c < cols; c++) {
      const u = c / cross;
      const off = -half + width * u;
      const vx = p.x + rx * off, vz = p.z + rz * off;
      const vy = Math.max(terrainY(vx, vz) + yOffset, cy - 0.05);
      const v = i * cols + c;
      pos[v * 3] = vx; pos[v * 3 + 1] = vy; pos[v * 3 + 2] = vz;
      norm[v * 3] = 0; norm[v * 3 + 1] = 1; norm[v * 3 + 2] = 0;
      uv[v * 2] = u; uv[v * 2 + 1] = p.s / uvScale;
    }
    if (i < n - 1) {
      for (let c = 0; c < cross; c++) {
        const a = i * cols + c, b = a + 1, cc = a + cols, d = cc + 1;
        idx.push(a, cc, b, b, cc, d);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function buildMountainScene(scene: THREE.Scene): MountainSceneHandle {
  const group = new THREE.Group();
  group.name = 'mount-price-ridge';
  scene.add(group);

  const colliders: Collider[] = [];
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  // 1. Paved Mount Price Highway ribbon
  const asphaltTex = track(makeAsphaltTex());
  const roadMat = track(new THREE.MeshStandardMaterial({
    map: asphaltTex,
    roughness: 0.86,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -6,
  }));
  const roadGeo = track(buildRibbonGeometry(MOUNTAIN_ROAD.pts, MOUNTAIN_ROAD.width, 0.3, 12));
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'mountain-highway';
  group.add(roadMesh);

  // 2. Cliffside Guardrails + Mountain Bridge + Hairpin Warning Signs along Mount Price Highway
  const railMat = track(new THREE.MeshStandardMaterial({ color: '#c4cad2', roughness: 0.45, metalness: 0.55 }));
  const postMat = track(new THREE.MeshStandardMaterial({ color: '#58606a', roughness: 0.7, metalness: 0.3 }));
  const warnMat = track(new THREE.MeshStandardMaterial({ color: '#f5b82e', roughness: 0.5 }));
  const railGeo = track(new THREE.BoxGeometry(0.18, 0.45, 1));
  const postGeo = track(new THREE.BoxGeometry(0.16, 1.05, 0.16));
  const railMats: THREE.Matrix4[] = [];
  const postMats: THREE.Matrix4[] = [];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  const rpts = MOUNTAIN_ROAD.pts;
  for (let i = 4; i < rpts.length - 5; i += 2) {
    const a = rpts[i], b = rpts[Math.min(rpts.length - 1, i + 2)];
    const segLen = Math.hypot(b.x - a.x, b.z - a.z);
    if (segLen < 2) continue;
    const mx = (a.x + b.x) * 0.5, mz = (a.z + b.z) * 0.5;
    const my = terrainY(mx, mz);
    const yaw = Math.atan2(b.x - a.x, b.z - a.z);
    const rx = -a.tz, rz = a.tx;
    // Place guardrails on steep cliff drop-offs (outer edge) and both sides on the Mountain Bridge near (1945, 225)
    const isBridge = Math.hypot(mx - 1945, mz - 225) < 55;
    for (const side of [-1, 1]) {
      const gx = mx + rx * side * (MOUNTAIN_ROAD.width * 0.5 + 0.55);
      const gz = mz + rz * side * (MOUNTAIN_ROAD.width * 0.5 + 0.55);
      const dropY = terrainY(gx + rx * side * 6, gz + rz * side * 6);
      if (!isBridge && my - dropY < 2.2) continue;
      const gy = Math.max(my, terrainY(gx, gz));
      Q.setFromAxisAngle(UP, yaw);
      M.compose(P.set(gx, gy + 0.72, gz), Q, S.set(1, 1, segLen + 0.4));
      railMats.push(M.clone());
      M.compose(P.set(gx, gy + 0.45, gz), Q, S.set(1, 1, 1));
      postMats.push(M.clone());
      // Non-snagging cliff guardrail collider so cars never tumble off cliffs
      colliders.push({ kind: 'obb', x: gx, z: gz, hx: 0.35, hz: segLen * 0.5, h: -yaw, id: 'guardrail', minY: gy - 1.5, maxY: gy + 2.5 });
    }
  }
  if (railMats.length) {
    const railIM = new THREE.InstancedMesh(railGeo, railMat, railMats.length);
    const postIM = new THREE.InstancedMesh(postGeo, postMat, postMats.length);
    railMats.forEach((m, i) => railIM.setMatrixAt(i, m));
    postMats.forEach((m, i) => postIM.setMatrixAt(i, m));
    railIM.frustumCulled = false; postIM.frustumCulled = false;
    group.add(railIM, postIM);
  }
  // Hairpin chevron warning signs at key switchbacks
  const signPostGeo = track(new THREE.CylinderGeometry(0.08, 0.08, 2.8, 6));
  const chevronGeo = track(new THREE.BoxGeometry(1.1, 1.1, 0.1));
  for (const [wx, wz] of [[1865, 365], [2085, -185], [2265, 175], [2545, -365]]) {
    const wy = terrainY(wx, wz);
    const g = new THREE.Group();
    g.position.set(wx, wy, wz);
    const sp = new THREE.Mesh(signPostGeo, postMat); sp.position.y = 1.4;
    const ch = new THREE.Mesh(chevronGeo, warnMat); ch.position.y = 2.6; ch.rotation.z = Math.PI / 4;
    g.add(sp, ch);
    group.add(g);
  }

  // 3. Single Clean Scenic Welcome Gate for Mount Price Ridge (non-blocking!)
  {
    const gy = terrainY(MOUNTAIN_GATE.x, MOUNTAIN_GATE.z);
    const gateG = new THREE.Group();
    gateG.position.set(MOUNTAIN_GATE.x, gy, MOUNTAIN_GATE.z);
    gateG.rotation.y = MOUNTAIN_GATE.heading;
    const timberM = track(new THREE.MeshStandardMaterial({ color: '#5c4028', roughness: 0.88 }));
    const stoneM = track(new THREE.MeshStandardMaterial({ color: '#787570', roughness: 0.9 }));
    const pillarG = track(new THREE.BoxGeometry(1.1, 7.6, 1.1));
    const baseG = track(new THREE.BoxGeometry(1.8, 2.2, 1.8));
    for (const sx of [-7.2, 7.2]) {
      const b = new THREE.Mesh(baseG, stoneM); b.position.set(sx, 1.1, 0); b.castShadow = true; gateG.add(b);
      const p = new THREE.Mesh(pillarG, timberM); p.position.set(sx, 4.0, 0); p.castShadow = true; gateG.add(p);
    }
    const beam = new THREE.Mesh(track(new THREE.BoxGeometry(16.0, 1.1, 1.0)), timberM);
    beam.position.set(0, 7.6, 0); beam.castShadow = true; gateG.add(beam);
    const signTex = track(makeSignTexture('MOUNT PRICE RIDGE', 'OPEN MOUNTAIN & OFF-ROAD • 380m SUMMIT', '#14241e', '#5EE698'));
    const signMat = track(new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 }));
    const signMesh = new THREE.Mesh(track(new THREE.BoxGeometry(10.8, 2.4, 0.28)), signMat);
    signMesh.position.set(0, 7.6, 0);
    gateG.add(signMesh);
    group.add(gateG);
  }

  // 4. Separate Off-Road Trail Ribbons (dirt, mud, rock, gravel)
  const trailColors: Record<string, string> = { dirt: '#8c6946', mud: '#523e2c', rock: '#787470', gravel: '#968f84', snow: '#dce6f0' };
  for (const trail of MOUNTAIN_TRAILS) {
    const mat = track(new THREE.MeshStandardMaterial({
      color: trailColors[trail.surface] ?? '#8c6946',
      roughness: 0.96,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -6,
    }));
    const geo = track(buildRibbonGeometry(trail.pts, trail.width, 0.24, 10));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    mesh.name = `trail-${trail.id}`;
    group.add(mesh);
  }

  // 5. Stunt Jump Ramps (low entry edge at y=0 facing approach, high launch lip facing forward!)
  const rampWoodM = track(new THREE.MeshStandardMaterial({ color: '#8a5d36', roughness: 0.85 }));
  const rampStripeM = track(new THREE.MeshStandardMaterial({ color: '#ff9f1c', emissive: '#552800', emissiveIntensity: 0.4, roughness: 0.5 }));
  for (const r of MOUNTAIN_STUNT_RAMPS) {
    const ry = terrainY(r.x, r.z);
    const rg = new THREE.Group();
    rg.position.set(r.x, ry, r.z);
    rg.rotation.y = r.heading;
    // Wedge geometry: local +Z is low entry (y=0), local -Z is high launch lip (y=r.height) so forward (-Z) drives UP the slope
    const shape = new THREE.Shape();
    shape.moveTo(-r.length / 2, 0);
    shape.lineTo(r.length / 2, 0);
    shape.lineTo(-r.length / 2, r.height);
    shape.closePath();
    const ext = track(new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false }));
    ext.translate(0, 0, -r.width / 2);
    ext.rotateY(-Math.PI / 2);
    const wedge = new THREE.Mesh(ext, rampWoodM);
    wedge.castShadow = true; wedge.receiveShadow = true;
    rg.add(wedge);
    const lip = new THREE.Mesh(track(new THREE.BoxGeometry(r.width + 0.1, 0.18, 0.45)), rampStripeM);
    lip.position.set(0, r.height, -r.length / 2 + 0.25);
    rg.add(lip);
    group.add(rg);
  }

  // 6. SPECTACULAR MOUNT PRICE SUMMIT (380 m): Observation Deck, Parking, Railings, Landmark Sign & 78 m Radio Tower
  let beaconMat: THREE.MeshStandardMaterial | null = null;
  {
    const sx = MOUNTAIN_SUMMIT.x, sz = MOUNTAIN_SUMMIT.z, sy = MOUNTAIN_SUMMIT.y;
    const sumG = new THREE.Group();
    sumG.position.set(sx, sy, sz);

    // Concrete observation platform & parking deck
    const deckMat = track(new THREE.MeshStandardMaterial({ color: '#8d8f94', roughness: 0.85 }));
    const deck = new THREE.Mesh(track(new THREE.CylinderGeometry(MOUNTAIN_SUMMIT.deckRadius, MOUNTAIN_SUMMIT.deckRadius + 3, 2.2, 36)), deckMat);
    // deck top now sits ~0.5 m above the summit ground (was 0.15 m, so terrain triangles clipped through it); rim is buried
    deck.position.y = -0.6; deck.receiveShadow = true;
    (deck.material as THREE.MeshStandardMaterial).polygonOffset = true;
    (deck.material as THREE.MeshStandardMaterial).polygonOffsetFactor = -4;
    (deck.material as THREE.MeshStandardMaterial).polygonOffsetUnits = -6;
    sumG.add(deck);

    // Perimeter safety railings (leaving road entry open on the east side)
    const railRingMat = track(new THREE.MeshStandardMaterial({ color: '#d0d6de', roughness: 0.45, metalness: 0.6 }));
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2;
      if (Math.cos(a) > 0.72 && Math.abs(Math.sin(a)) < 0.45) continue; // open entrance for Mount Price Highway
      const rx = Math.cos(a) * (MOUNTAIN_SUMMIT.deckRadius - 1.2);
      const rz = Math.sin(a) * (MOUNTAIN_SUMMIT.deckRadius - 1.2);
      const post = new THREE.Mesh(track(new THREE.CylinderGeometry(0.12, 0.12, 1.35, 6)), railRingMat);
      post.position.set(rx, 0.68 + 0.35, rz);
      sumG.add(post);
    }

    // Wooden scenic overlook benches facing Downtown (-X)
    const benchM = track(new THREE.MeshStandardMaterial({ color: '#6e4a2b', roughness: 0.85 }));
    for (const bz of [-12, 0, 12]) {
      const bench = new THREE.Mesh(track(new THREE.BoxGeometry(0.8, 0.55, 2.6)), benchM);
      bench.position.set(-MOUNTAIN_SUMMIT.deckRadius + 5.5, 0.35 + 0.35, bz);
      sumG.add(bench);
    }

    // Summit Landmark Sign
    const sumSignTex = track(makeSignTexture('MOUNT PRICE SUMMIT', 'ELEVATION 380m • CITY OVERLOOK', '#1b1d28', '#FFD23F'));
    const sumSign = new THREE.Mesh(track(new THREE.BoxGeometry(0.4, 2.6, 8.6)), track(new THREE.MeshStandardMaterial({ map: sumSignTex, roughness: 0.4 })));
    sumSign.position.set(-MOUNTAIN_SUMMIT.deckRadius + 3.2, 2.4 + 0.35, -18);
    sumG.add(sumSign);

    // TALL 78 m RED-AND-WHITE SUMMIT RADIO TOWER (clearly visible from Downtown!)
    const towerG = new THREE.Group();
    towerG.position.set(-14, 0.5, -20); // base stands on the raised deck top
    const redM = track(new THREE.MeshStandardMaterial({ color: '#e63946', roughness: 0.45, metalness: 0.35 }));
    const whiteM = track(new THREE.MeshStandardMaterial({ color: '#f4f6fa', roughness: 0.45, metalness: 0.35 }));
    const segs = 10;
    const segH = MOUNTAIN_SUMMIT.towerHeight / segs;
    for (let s = 0; s < segs; s++) {
      const rBot = 4.6 * (1 - (s / segs) * 0.82);
      const rTop = 4.6 * (1 - ((s + 1) / segs) * 0.82);
      const mat = s % 2 === 0 ? redM : whiteM;
      const sec = new THREE.Mesh(track(new THREE.CylinderGeometry(rTop, rBot, segH, 4, 1, false)), mat);
      sec.position.y = s * segH + segH * 0.5;
      sec.castShadow = true;
      towerG.add(sec);
    }
    // Communications dish platform near top
    const dishMat = track(new THREE.MeshStandardMaterial({ color: '#e8edf2', roughness: 0.35, metalness: 0.5 }));
    const dishRing = new THREE.Mesh(track(new THREE.CylinderGeometry(3.4, 3.4, 0.7, 12)), dishMat);
    dishRing.position.y = MOUNTAIN_SUMMIT.towerHeight * 0.78;
    towerG.add(dishRing);
    // Attached blinking red aviation beacon right at the spire tip (y = towerHeight + 1.8)
    beaconMat = track(new THREE.MeshStandardMaterial({ color: '#ff2030', emissive: '#ff1828', emissiveIntensity: 3.5, roughness: 0.2 }));
    const beacon = new THREE.Mesh(track(new THREE.SphereGeometry(1.5, 12, 10)), beaconMat);
    beacon.position.y = MOUNTAIN_SUMMIT.towerHeight + 1.6;
    beacon.userData.attachedFixture = true;
    towerG.add(beacon);
    sumG.add(towerG);

    // Base collider around tower feet
    colliders.push({ kind: 'circle', x: sx - 14, z: sz - 20, r: 5.0, id: 'summit-tower', minY: sy - 2, maxY: sy + 90, air: true });
    group.add(sumG);
  }

  // 7. Crystal Lake & Animated Waterfall
  let waterfallTex: THREE.CanvasTexture | null = null;
  {
    const lakeMat = track(new THREE.MeshStandardMaterial({
      color: '#1f88a8',
      roughness: 0.14,
      metalness: 0.08,
      transparent: true,
      opacity: 0.88,
    }));
    const lakeGeo = track(new THREE.CircleGeometry(1, 32));
    lakeGeo.rotateX(-Math.PI / 2);
    lakeGeo.scale(MOUNTAIN_LAKE.rx * 0.92, 1, MOUNTAIN_LAKE.rz * 0.92);
    const lake = new THREE.Mesh(lakeGeo, lakeMat);
    lake.position.set(MOUNTAIN_LAKE.x, MOUNTAIN_LAKE.waterY, MOUNTAIN_LAKE.z);
    group.add(lake);

    // Cascading waterfall ribbon on east cliff feeding Crystal Lake
    const wc = document.createElement('canvas'); wc.width = 64; wc.height = 128;
    const wx = wc.getContext('2d')!;
    const wg = wx.createLinearGradient(0, 0, 0, 128);
    wg.addColorStop(0, 'rgba(215,245,255,0.92)');
    wg.addColorStop(0.5, 'rgba(130,215,245,0.75)');
    wg.addColorStop(1, 'rgba(235,250,255,0.95)');
    wx.fillStyle = wg; wx.fillRect(0, 0, 64, 128);
    waterfallTex = track(new THREE.CanvasTexture(wc));
    waterfallTex.wrapS = waterfallTex.wrapT = THREE.RepeatWrapping;
    const wfMat = track(new THREE.MeshBasicMaterial({ map: waterfallTex, transparent: true, opacity: 0.84, side: THREE.DoubleSide }));
    const wf = new THREE.Mesh(track(new THREE.PlaneGeometry(14, 34)), wfMat);
    wf.position.set(1875, MOUNTAIN_LAKE.waterY + 15, 220);
    wf.rotation.y = -Math.PI / 2;
    wf.rotation.z = 0.22;
    group.add(wf);
  }

  // 8. Hidden Locations Structures (Ranger Station, Campsite, Abandoned Cabin, Old Mine, Hidden Cave)
  const cabinWoodM = track(new THREE.MeshStandardMaterial({ color: '#6b472a', roughness: 0.9 }));
  const roofDarkM = track(new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.85 }));
  const tentOrangeM = track(new THREE.MeshStandardMaterial({ color: '#e07a24', roughness: 0.8 }));
  const tentGreenM = track(new THREE.MeshStandardMaterial({ color: '#2f855a', roughness: 0.8 }));
  const rockDarkM = track(new THREE.MeshStandardMaterial({ color: '#585552', roughness: 0.95 }));
  const fireMat = track(new THREE.MeshStandardMaterial({ color: '#ff8820', emissive: '#ff5500', emissiveIntensity: 2.2 }));

  const addCabin = (x: number, z: number, w: number, h: number, d: number, rotY: number) => {
    const y = terrainY(x, z);
    const cg = new THREE.Group();
    cg.position.set(x, y, z); cg.rotation.y = rotY;
    const body = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), cabinWoodM);
    body.position.y = h * 0.5; body.castShadow = true; body.receiveShadow = true;
    const roof = new THREE.Mesh(track(new THREE.ConeGeometry(Math.max(w, d) * 0.78, h * 0.65, 4)), roofDarkM);
    roof.position.y = h + h * 0.32; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    cg.add(body, roof);
    group.add(cg);
    colliders.push({ kind: 'box', minX: x - w * 0.55, maxX: x + w * 0.55, minZ: z - d * 0.55, maxZ: z + d * 0.55, id: 'cabin', minY: y - 2, maxY: y + h + 4 });
  };

  // Ranger Station (1560, 190)
  addCabin(1552, 174, 11, 4.4, 7.5, 0.2);
  // Abandoned Cabin (1980, -320)
  addCabin(1980, -320, 7.5, 3.6, 6.0, -0.5);

  // Pine Creek Campsite (1680, 390): 2 tents + glowing campfire
  {
    const cy = terrainY(1680, 390);
    const campG = new THREE.Group(); campG.position.set(1680, cy, 390);
    const t1 = new THREE.Mesh(track(new THREE.ConeGeometry(2.4, 2.2, 4)), tentOrangeM); t1.position.set(-4.5, 1.1, -2);
    const t2 = new THREE.Mesh(track(new THREE.ConeGeometry(2.2, 2.0, 4)), tentGreenM); t2.position.set(4.2, 1.0, 2.5);
    const fire = new THREE.Mesh(track(new THREE.ConeGeometry(0.65, 1.1, 6)), fireMat); fire.position.set(0, 0.55, 0); fire.userData.attachedFixture = true;
    campG.add(t1, t2, fire);
    group.add(campG);
  }

  // Old Silver Mine Entrance (2190, 360) & Hidden Alpine Cave (2340, -480)
  for (const [mx, mz, rot, isMine] of [[2190, 360, 0.4, true], [2340, -480, -0.8, false]] as const) {
    const my = terrainY(mx, mz);
    const mg = new THREE.Group(); mg.position.set(mx, my, mz); mg.rotation.y = rot;
    const arch = new THREE.Mesh(track(new THREE.TorusGeometry(3.8, 1.3, 7, 12, Math.PI)), isMine ? cabinWoodM : rockDarkM);
    arch.position.y = 0.2;
    const dark = new THREE.Mesh(track(new THREE.CircleGeometry(3.3, 12)), track(new THREE.MeshBasicMaterial({ color: '#07080a', side: THREE.DoubleSide })));
    dark.position.set(0, 1.8, -0.2);
    mg.add(arch, dark);
    group.add(mg);
  }

  // 9. INSTANCED ALPINE PINE FORESTS & BOULDERS (lean draw calls for 30 FPS mobile!)
  const r = rng(1159);
  const trunkGeo = track(new THREE.CylinderGeometry(0.24, 0.42, 4.2, 6));
  trunkGeo.translate(0, 2.1, 0);
  const foliageGeo = track(new THREE.ConeGeometry(2.6, 8.8, 7));
  foliageGeo.translate(0, 6.8, 0);
  const trunkMat = track(new THREE.MeshStandardMaterial({ color: '#4f3723', roughness: 0.94 }));
  const foliageMat = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 }));

  const treeMats: THREE.Matrix4[] = [];
  const treeCols: THREE.Color[] = [];
  const pinePalette = [new THREE.Color('#274d2c'), new THREE.Color('#2f5d34'), new THREE.Color('#1f3f26'), new THREE.Color('#3b6938')];

  for (let i = 0; i < 620; i++) {
    const tx = 1340 + r() * 1580;
    const tz = -960 + r() * 1800;
    const ty = terrainY(tx, tz);
    if (ty < 8 || ty > 284) continue; // timberline stops below snow peaks
    // Keep clear of Crystal Lake, Summit Deck, Mountain Highway & Off-Road Trails
    if (Math.hypot((tx - MOUNTAIN_LAKE.x) / MOUNTAIN_LAKE.rx, (tz - MOUNTAIN_LAKE.z) / MOUNTAIN_LAKE.rz) < 1.18) continue;
    if (Math.hypot(tx - MOUNTAIN_SUMMIT.x, tz - MOUNTAIN_SUMMIT.z) < MOUNTAIN_SUMMIT.deckRadius + 16) continue;
    if (mountainRoadNear(tx, tz, MOUNTAIN_ROAD.width * 0.5 + 6.5)) continue;
    if (mountainTrailNear(tx, tz, 7.5)) continue;
    const sc = (0.78 + r() * 0.85) * (ty > 120 ? 0.72 : 1.0);
    Q.setFromAxisAngle(UP, r() * Math.PI * 2);
    M.compose(P.set(tx, ty - 0.3, tz), Q, S.set(sc, sc * (0.9 + r() * 0.35), sc));
    treeMats.push(M.clone());
    treeCols.push(pinePalette[Math.floor(r() * pinePalette.length)]);
  }
  if (treeMats.length) {
    const trunkIM = new THREE.InstancedMesh(trunkGeo, trunkMat, treeMats.length);
    const foliageIM = new THREE.InstancedMesh(foliageGeo, foliageMat, treeMats.length);
    treeMats.forEach((m, i) => {
      trunkIM.setMatrixAt(i, m);
      foliageIM.setMatrixAt(i, m);
      foliageIM.setColorAt(i, treeCols[i]);
    });
    trunkIM.frustumCulled = false; foliageIM.frustumCulled = false;
    group.add(trunkIM, foliageIM);
  }

  // Instanced Boulders & Alpine Rocks
  const rockGeo = track(new THREE.DodecahedronGeometry(1.5, 0));
  const rockMat = track(new THREE.MeshStandardMaterial({ color: '#7a756f', roughness: 0.94 }));
  const rockMats: THREE.Matrix4[] = [];
  for (let i = 0; i < 240; i++) {
    const rx = 1420 + r() * 1500;
    const rz = -920 + r() * 1720;
    const ry = terrainY(rx, rz);
    if (ry < 22) continue;
    if (Math.hypot(rx - MOUNTAIN_SUMMIT.x, rz - MOUNTAIN_SUMMIT.z) < MOUNTAIN_SUMMIT.deckRadius + 8) continue;
    if (mountainRoadNear(rx, rz, MOUNTAIN_ROAD.width * 0.5 + 4.5)) continue;
    if (mountainTrailNear(rx, rz, 5.2)) continue;
    const sx = 0.8 + r() * 2.2, sy = 0.6 + r() * 1.6, sz = 0.8 + r() * 2.2;
    Q.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3));
    M.compose(P.set(rx, ry + sy * 0.35, rz), Q, S.set(sx, sy, sz));
    rockMats.push(M.clone());
  }
  if (rockMats.length) {
    const rockIM = new THREE.InstancedMesh(rockGeo, rockMat, rockMats.length);
    rockMats.forEach((m, i) => rockIM.setMatrixAt(i, m));
    rockIM.frustumCulled = false;
    group.add(rockIM);
  }

  // 10. Rotating Golden Mountain Collectibles & Activity Start Beacons
  const collGeo = track(new THREE.OctahedronGeometry(1.15, 0));
  const collMat = track(new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffaa00', emissiveIntensity: 0.9, metalness: 0.7, roughness: 0.25 }));
  const collMeshes = new Map<string, THREE.Mesh>();
  for (const c of MOUNTAIN_COLLECTIBLES) {
    const cy = terrainY(c.x, c.z) + 1.8;
    const m = new THREE.Mesh(collGeo, collMat);
    m.position.set(c.x, cy, c.z);
    m.userData.baseY = cy;
    group.add(m);
    collMeshes.set(c.id, m);
  }

  const beaconRingGeo = track(new THREE.TorusGeometry(3.2, 0.22, 8, 24));
  beaconRingGeo.rotateX(Math.PI / 2);
  for (const act of MOUNTAIN_ACTIVITIES) {
    const ay = terrainY(act.start.x, act.start.z) + 0.45;
    const bm = track(new THREE.MeshBasicMaterial({ color: act.color, transparent: true, opacity: 0.75 }));
    const ring = new THREE.Mesh(beaconRingGeo, bm);
    ring.position.set(act.start.x, ay, act.start.z);
    group.add(ring);
  }

  // Active checkpoint ring (shown during active Hill-Climb / Off-Road / Downhill / Summit Trial)
  const cpMat = track(new THREE.MeshBasicMaterial({ color: '#22E6FF', transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
  const cpRing = new THREE.Mesh(track(new THREE.TorusGeometry(6.5, 0.45, 10, 28)), cpMat);
  cpRing.visible = false;
  group.add(cpRing);

  return {
    group,
    colliders,
    update(dt, t, nightK) {
      // Blink Summit Radio Tower aviation beacon (attached to spire)
      if (beaconMat) {
        const blink = Math.sin(t * 3.8) > 0.15 ? 1 : 0.15;
        beaconMat.emissiveIntensity = (2.0 + nightK * 2.5) * blink;
      }
      // Animate waterfall flow
      if (waterfallTex) {
        waterfallTex.offset.y = (waterfallTex.offset.y + dt * 0.85) % 1;
      }
      // Spin collectibles
      for (const m of collMeshes.values()) {
        if (!m.visible) continue;
        m.rotation.y += dt * 2.2;
        m.position.y = (m.userData.baseY as number) + Math.sin(t * 2.8 + m.position.x * 0.1) * 0.35;
      }
      if (cpRing.visible) {
        cpRing.rotation.y += dt * 1.6;
      }
    },
    setCollected(ids) {
      for (const [id, m] of collMeshes) m.visible = !ids.has(id);
    },
    setActiveCheckpoint(cp) {
      if (!cp) { cpRing.visible = false; return; }
      cpRing.visible = true;
      cpMat.color.set(cp.color);
      cpRing.position.set(cp.x, terrainY(cp.x, cp.z) + 5.0, cp.z);
    },
    dispose() {
      scene.remove(group);
      for (const d of disposables) d.dispose();
    },
  };
}
void MOUNTAIN_DISCOVERIES;
