/**
 * PRICELIFE WORLD Dense Street-Level & Architectural Detail (all InstancedMesh, ~7 draw calls total):
 * - Lush street palm trees (trunks + multi-frond crowns) along avenues & starter streets
 * - Dense yard bushes / hedges & concrete street planters eliminating empty grass patches
 * - Striped storefront awnings mounted over commercial & starter building entrances
 * - Rooftop HVAC units & radio antennas on buildings
 * - Sidewalk bollards & urban trash bins along curbs
 */
import * as THREE from 'three';
import { applyDetail } from '../gfx/procSurface';
import { DIMS } from './footprints';
import { GLB_ROOFS } from './geo/roofs';
const LIFT = 0.07;
import { ROADS, DECK_NONE, CURB, roadPoint, surfaceY, onRoad, onOtherGroundRoad, isWater, rng, buildLots, type Place } from './layout';

const BLDG_RE = /proc-|house|cottage|lodge|tower|block|diner|garage|building|shop|store/;
const COMMERCIAL_RE = /proc-dt-|proc-el-|proc-st-|proc-sb-|corner-shop|mixed-tenant|roadside-diner|general-store|village-shop|apartment|office/;
const AWNING_HEX = ['#d9384a', '#1e88a8', '#7c3aed', '#d97706', '#15803d', '#2563eb'];

function makeAwningTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const x = c.getContext('2d')!;
  for (let i = 0; i < 8; i++) {
    x.fillStyle = i % 2 === 0 ? '#ffffff' : '#d6dce6';
    x.fillRect(i * 16, 0, 16, 64);
  }
  x.fillStyle = 'rgba(0,0,0,0.18)';
  x.fillRect(0, 52, 128, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function buildStreetDetail(
  places: Map<string, Place[]>,
  density: number,
  nearJunction: (x: number, z: number, pad: number) => boolean
): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = 'street-detail';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  const r = rng(4409);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0), E = new THREE.Euler();

  const bushMats: THREE.Matrix4[] = [];
  const bushCols: THREE.Color[] = [];
  const trunkMats: THREE.Matrix4[] = [];
  const frondMats: THREE.Matrix4[] = [];
  const bollardMats: THREE.Matrix4[] = [];
  const binMats: THREE.Matrix4[] = [];
  const grateMats: THREE.Matrix4[] = [];
  const planterMats: THREE.Matrix4[] = [];
  const awningMats: THREE.Matrix4[] = [];
  const awningCols: THREE.Color[] = [];
  const hvacMats: THREE.Matrix4[] = [];

  // ---- 1. Roadside foliage (bushes/hedges, palm trees, bollards, trash bins) along streets & avenues
  const palmStep = Math.round(28 / Math.sqrt(density));
  for (const rd of ROADS) {
    if (rd.kind === 'drive' || rd.kind === 'highway') continue;
    const isCity = rd.district === 'starter' || rd.district === 'suburban' || rd.district === 'downtown' || rd.district === 'island';
    if (!isCity) continue;

    for (let t = 10; t < rd.length - 10; t += palmStep) {
      const p = roadPoint(rd, t);
      if (p.deck !== DECK_NONE) continue;
      const nx = -p.tz, nz = p.tx;
      const yaw = Math.atan2(p.tx, p.tz);

      for (const sd of [-1, 1]) {
        // Curb-side urban props (bollards & trash bins)
        if (rd.walk > 0 && r() < 0.55 * density) {
          const cx = p.x + nx * sd * (rd.w / 2 + 0.42);
          const cz = p.z + nz * sd * (rd.w / 2 + 0.42);
          if (!nearJunction(cx, cz, 5) && !onOtherGroundRoad(cx, cz, rd.id, 0.5) && !isWater(cx, cz)) {
            if (r() < 0.35) {
              const gx = p.x + nx * sd * (rd.w / 2 - 0.38), gz = p.z + nz * sd * (rd.w / 2 - 0.38);
              M.compose(P.set(gx, surfaceY(gx, gz) + LIFT + 0.015, gz), Q.setFromAxisAngle(UP, yaw), S.set(1, 1, 1));
              grateMats.push(M.clone());
            }
            const cy = surfaceY(cx, cz) + LIFT + CURB;
            if (r() < 0.65) {
              M.compose(P.set(cx, cy + 0.42, cz), Q.setFromAxisAngle(UP, yaw), S.set(1, 1, 1));
              bollardMats.push(M.clone());
            } else {
              M.compose(P.set(cx + p.tx * 1.4, cy + 0.48, cz + p.tz * 1.4), Q.setFromAxisAngle(UP, yaw), S.set(1, 1, 1));
              binMats.push(M.clone());
            }
          }
        }

        // Lush bushes / hedges lining the outer sidewalk edge so lawns never feel bare!
        const bushOff = rd.w / 2 + rd.walk + 0.9 + r() * 2.2;
        const bx = p.x + nx * sd * bushOff + p.tx * (r() - 0.5) * 6;
        const bz = p.z + nz * sd * bushOff + p.tz * (r() - 0.5) * 6;
        if (!nearJunction(bx, bz, 4) && !onRoad(bx, bz, rd.walk + 0.5) && !isWater(bx, bz)) {
          const by = surfaceY(bx, bz);
          const clusterN = 2 + (r() < 0.5 ? 1 : 0);
          for (let ci = 0; ci < clusterN; ci++) {
            const jx = bx + (r() - 0.5) * 2.4;
            const jz = bz + (r() - 0.5) * 2.4;
            const scX = 0.75 + r() * 0.85, scY = 0.55 + r() * 0.65, scZ = 0.75 + r() * 0.85;
            M.compose(P.set(jx, by + scY * 0.48, jz), Q.setFromAxisAngle(UP, r() * 6.28), S.set(scX, scY, scZ));
            bushMats.push(M.clone());
            const gShade = 0.28 + r() * 0.22;
            bushCols.push(new THREE.Color(gShade * 0.58, gShade * 1.15, gShade * 0.46));
          }
        }

        // Palm trees lining avenues, downtown, and starter boulevards
        if (r() < (rd.kind === 'avenue' || rd.district === 'downtown' ? 0.65 : 0.38) * density) {
          const poff = rd.w / 2 + rd.walk + 1.4 + r() * 1.4;
          const px = p.x + nx * sd * poff + p.tx * 5;
          const pz = p.z + nz * sd * poff + p.tz * 5;
          if (!nearJunction(px, pz, 5) && !onRoad(px, pz, rd.walk + 0.8) && !isWater(px, pz) && !buildLots().some((l) => Math.abs(l.house.x - px) < 26 && Math.abs(l.house.z - pz) < 26)) { // t1198u: never inside mansion yards / driveways
            const py = surfaceY(px, pz);
            if (Math.max(Math.abs(surfaceY(px + 1, pz) - py), Math.abs(surfaceY(px - 1, pz) - py), Math.abs(surfaceY(px, pz + 1) - py), Math.abs(surfaceY(px, pz - 1) - py)) > 0.55) continue; // t1198u: never on steep slopes
            const h = 6.2 + r() * 3.4;
            const lean = (r() - 0.5) * 0.14;
            const rot = r() * Math.PI * 2;
            Q.setFromEuler(E.set(lean, rot, (r() - 0.5) * 0.10));
            M.compose(P.set(px, py + h * 0.5, pz), Q, S.set(1, h, 1));
            trunkMats.push(M.clone());
            M.compose(P.set(px, py + 0.14, pz), Q.setFromAxisAngle(UP, rot), S.set(1, 1, 1));
            planterMats.push(M.clone());

            const topX = px + Math.sin(lean) * h * 0.3;
            const topY = py + h - 0.15;
            const topZ = pz;
            // 6 arched fronds per palm crown
            for (let fi = 0; fi < 6; fi++) {
              const fa = rot + (fi / 6) * Math.PI * 2;
              Q.setFromEuler(E.set(0.42 + (fi % 2) * 0.18, fa, 0, 'YXZ'));
              M.compose(P.set(topX, topY, topZ), Q, S.set(1, 1, 1));
              frondMats.push(M.clone());
            }
          }
        }
      }
    }
  }

  // ---- 2. Architectural Building Detail: Storefront Awnings, Yard Shrubs & Rooftop HVAC Units
  for (const [slug, ps] of places) {
    if (!BLDG_RE.test(slug)) continue;
    const d = DIMS[slug];
    if (!d) continue;
    const isComm = COMMERCIAL_RE.test(slug);
    for (const p of ps) {
      const sc = p.scale;
      const W = d[0] * sc, D = d[1] * sc, H = d[2] * sc;
      if (W < 3.5 || H < 3.5) continue;
      const y0 = p.y ?? surfaceY(p.x, p.z);
      const cs = Math.cos(p.rotY), sn = Math.sin(p.rotY);

      // Rooftop HVAC units ONLY on verified flat-roof GLB buildings (strictly inside deck tier rect at exact roof Y — zero floating boxes)
      const glbDeck = !slug.startsWith('proc-') ? GLB_ROOFS[slug]?.deck?.tiers?.[0] : undefined;
      if (glbDeck && glbDeck.y * sc >= 6.0 && glbDeck.rect[2] * sc >= 5.0 && glbDeck.rect[3] * sc >= 5.0 && r() < 0.65 * density) {
        const [rcx, rcz, rw, rd] = glbDeck.rect;
        const roofTopY = y0 + glbDeck.y * sc;
        const count = glbDeck.y * sc > 14 ? 2 : 1;
        for (let hi = 0; hi < count; hi++) {
          const lx = (rcx + (r() - 0.5) * rw * 0.48) * sc;
          const lz = (rcz + (r() - 0.5) * rd * 0.48) * sc;
          const wx = p.x + lx * cs + lz * sn;
          const wz = p.z - lx * sn + lz * cs;
          const sx = Math.min(rw * sc * 0.3, 1.2 + r() * 1.2);
          const sy = 0.75 + r() * 0.65;
          const sz = Math.min(rd * sc * 0.3, 1.0 + r() * 1.0);
          M.compose(P.set(wx, roofTopY + sy * 0.48, wz), Q.setFromAxisAngle(UP, p.rotY), S.set(sx, sy, sz));
          hvacMats.push(M.clone());
        }
      }

      // Striped storefront awnings over commercial/starter ground floors
      if (isComm && r() < 0.58 * density) {
        const fIdx = r() < 0.5 ? 0 : 1;
        const nz = fIdx === 0 ? 1 : -1;
        const awW = Math.min(W * 0.65, 5.4);
        const lz = nz * (D / 2 + 0.68);
        const wx = p.x + lz * sn;
        const wz = p.z + lz * cs;
        const faceYaw = p.rotY + (nz > 0 ? 0 : Math.PI);
        Q.setFromEuler(E.set(0.32, faceYaw, 0, 'YXZ'));
        M.compose(P.set(wx, y0 + Math.min(H - 1.2, 3.1), wz), Q, S.set(awW, 0.14, 1.35));
        awningMats.push(M.clone());
        awningCols.push(new THREE.Color(AWNING_HEX[Math.floor(r() * AWNING_HEX.length)]));
      }

      // Front yard ornamental shrubs beside houses
      if (!isComm && r() < 0.65 * density) {
        for (const side of [-1, 1]) {
          const lx = side * (W * 0.36);
          const lz = D / 2 + 0.85;
          const wx = p.x + lx * cs + lz * sn;
          const wz = p.z - lx * sn + lz * cs;
          if (!onRoad(wx, wz, 0.5)) {
            const by = surfaceY(wx, wz);
            M.compose(P.set(wx, by + 0.45, wz), Q.setFromAxisAngle(UP, r() * 6.28), S.set(0.95, 0.72, 0.95));
            bushMats.push(M.clone());
            bushCols.push(new THREE.Color(0.24, 0.48 + r() * 0.15, 0.20));
          }
        }
      }
    }
  }

  const makeIM = (geo: THREE.BufferGeometry, mat: THREE.Material, mats: THREE.Matrix4[], cols?: THREE.Color[], shadow = false) => {
    track(geo); track(mat);
    if (!mats.length) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) {
      im.setMatrixAt(i, mats[i]);
      if (cols) im.setColorAt(i, cols[i]);
    }
    im.count = mats.length;
    im.castShadow = shadow;
    im.receiveShadow = true;
    im.computeBoundingSphere();
    group.add(im);
  };

  // 0. Curb storm-drain grates & street tree planters (2 instanced draw calls total)
  makeIM(new THREE.BoxGeometry(0.46, 0.025, 0.88), new THREE.MeshStandardMaterial({ color: '#2b3038', roughness: 0.72, metalness: 0.65 }), grateMats, undefined, false);
  makeIM(new THREE.CylinderGeometry(0.68, 0.76, 0.28, 8), new THREE.MeshStandardMaterial({ color: '#9c968d', roughness: 0.9, metalness: 0.04 }), planterMats, undefined, true);

  // 1. Lush organic bushes / hedges
  makeIM(
    new THREE.DodecahedronGeometry(0.85, 1),
    applyDetail(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.88, metalness: 0.02 }), 'foliage', 0.8, 1),
    bushMats,
    bushCols,
    false
  );

  // 2. Palm trunks
  makeIM(
    new THREE.CylinderGeometry(0.14, 0.24, 1.0, 6),
    new THREE.MeshStandardMaterial({ color: '#5c4738', roughness: 0.92 }),
    trunkMats,
    undefined,
    true
  );

  // 3. Palm fronds (elongated diamond blade offset from crown)
  // t1198u: arched feather frond: 7 segments drooping outward, with leaflet serration
  const frondG = (() => {
    const pos: number[] = [], idx: number[] = []; const N = 8;
    for (let i = 0; i <= N; i++) {
      const t = i / N; const z = t * 3.3; const y = 0.55 * t - 1.35 * t * t; // rises then droops
      const w = (0.12 + 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08))) * (i % 2 ? 0.72 : 1);
      pos.push(-w, y - 0.06 * (1 - t), z, 0, y + 0.05, z, w, y - 0.06 * (1 - t), z);
    }
    for (let i = 0; i < N; i++) { const a = i * 3, b = a + 3; idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  })();
  makeIM(
    frondG,
    applyDetail(new THREE.MeshStandardMaterial({ color: '#2f7a36', roughness: 0.78, side: THREE.DoubleSide }), 'foliage', 1.2, 1),
    frondMats,
    undefined,
    false
  );

  // 4. Sidewalk bollards
  makeIM(
    new THREE.CylinderGeometry(0.08, 0.095, 0.84, 7),
    new THREE.MeshStandardMaterial({ color: '#2c3240', roughness: 0.42, metalness: 0.65 }),
    bollardMats
  );

  // 5. Urban trash bins
  makeIM(
    new THREE.BoxGeometry(0.55, 0.92, 0.55),
    new THREE.MeshStandardMaterial({ color: '#26433a', roughness: 0.65, metalness: 0.3 }),
    binMats
  );

  // 6. Striped storefront awnings
  const awTex = track(makeAwningTex());
  makeIM(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ map: awTex, color: '#ffffff', roughness: 0.78 }),
    awningMats,
    awningCols
  );

  // 7. Rooftop HVAC units
  makeIM(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color: '#7a828e', roughness: 0.62, metalness: 0.38 }),
    hvacMats
  );

  return {
    group,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
