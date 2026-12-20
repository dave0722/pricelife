/**
 * PRICELIFE WORLD Shuto-style night neon dressing + subtle rain streaks:
 * - Vertical & horizontal neon signs on buildings (one instanced mesh)
 * - Purple "PRICELIFE" glowing neon storefront signs (one instanced mesh)
 * - Coloured wet-asphalt reflection pools in front of neon storefronts (one instanced mesh)
 * - Lightweight camera-following rain streaks at night (one LineSegments)
 * All zero-allocation per frame and faded cleanly by nightK.
 */
import * as THREE from 'three';
import { DIMS } from './footprints';
import { GLB_ROOFS } from './geo/roofs';
import { rng, surfaceY, onRoad, type Place } from './layout';

const COMMERCIAL = /proc-dt-|proc-el-|proc-is-resort|proc-sb-|proc-st-|mixed-tenant|office-tower|apartment-block|pencil-building|skyscraper|korean-apartment|corner-shop-block|roadside-diner|garage/;
const NEON_HEX = ['#00e5ff', '#ff2ec4', '#a855f7', '#ffb020', '#38bdf8', '#22ff99'];

export interface NeonCity {
  group: THREE.Group;
  setNight(k: number): void;
  update(dt: number, camPos: THREE.Vector3, nightK: number): void;
  dispose(): void;
}

function makePriceLifeSignTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const x = c.getContext('2d')!;
  x.fillStyle = '#120826';
  x.fillRect(0, 0, 512, 128);
  // Outer neon border
  x.strokeStyle = '#c066ff';
  x.lineWidth = 8;
  x.shadowColor = '#a855f7';
  x.shadowBlur = 18;
  x.strokeRect(10, 10, 492, 108);
  // Crown icon left
  x.fillStyle = '#ffffff';
  x.shadowColor = '#d988ff';
  x.shadowBlur = 14;
  x.beginPath();
  x.moveTo(42, 86); x.lineTo(36, 46); x.lineTo(58, 64); x.lineTo(76, 38);
  x.lineTo(94, 64); x.lineTo(116, 46); x.lineTo(110, 86); x.closePath();
  x.fill();
  // PRICELIFE bold neon text
  x.font = '900 58px sans-serif';
  x.fillStyle = '#f8e8ff';
  x.textBaseline = 'middle';
  x.fillText('PriceLife', 136, 67);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeVerticalSignTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 384;
  const x = c.getContext('2d')!;
  x.fillStyle = '#090c18';
  x.fillRect(0, 0, 128, 384);
  x.strokeStyle = '#ffffff';
  x.lineWidth = 7;
  x.shadowColor = '#ffffff';
  x.shadowBlur = 14;
  x.strokeRect(8, 8, 112, 368);
  // SHUTO-style vertical Katakana / commercial neon characters
  const glyphs = ['高', '速', '東', '京', '24', 'H', 'G', 'T'];
  x.fillStyle = '#ffffff';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.font = '900 34px system-ui, sans-serif';
  for (let i = 0; i < glyphs.length; i++) {
    x.fillText(glyphs[i], 64, 42 + i * 42);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makePoolTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.38, 'rgba(255,255,255,0.42)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.10)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  return t;
}

export function buildNeonCity(places: Map<string, Place[]>, density: number, lite: boolean): NeonCity {
  const group = new THREE.Group();
  group.name = 'neon-city';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  const r = rng(2026);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  const vertMats: THREE.Matrix4[] = [];
  const vertCols: THREE.Color[] = [];
  const plMats: THREE.Matrix4[] = [];
  const poolMats: THREE.Matrix4[] = [];
  const poolCols: THREE.Color[] = [];

  for (const [slug, ps] of places) {
    if (!COMMERCIAL.test(slug)) continue;
    const d = DIMS[slug];
    if (!d) continue;
    const isTower = /proc-dt-|proc-el-|office-tower|apartment-block|pencil-building|skyscraper|korean-apartment|mixed-tenant/.test(slug);
    for (const p of ps) {
      const sc = p.scale;
      const W = d[0] * sc, D = d[1] * sc, H = d[2] * sc;
      if (H < 4.5 || W < 4) continue;
      if (r() > (isTower ? 0.86 : 0.48) * density) continue;

      const y0 = p.y ?? surfaceY(p.x, p.z);
      const cs = Math.cos(p.rotY), sn = Math.sin(p.rotY);

      // Pick 1–2 faces on towers, 1 on shops/starter buildings
      const faceCount = isTower ? (r() < 0.5 ? 2 : 1) : 1;
      for (let fi = 0; fi < faceCount; fi++) {
        const fIdx = Math.floor(r() * 4);
        const [nx, nz, fw, hd] = ([[0, 1, W, D / 2], [0, -1, W, D / 2], [1, 0, D, W / 2], [-1, 0, D, W / 2]] as const)[fIdx];
        const faceYaw = p.rotY + Math.atan2(nx, nz);

        // World-space outward normal
        const wnx = nx * cs + nz * sn;
        const wnz = -nx * sn + nz * cs;

        // Horizontal PriceLife neon storefront sign on ~22% of selected buildings
        if (fi === 0 && r() < 0.24) {
          const lx = nx !== 0 ? nx * (hd + 0.08) : 0;
          const lz = nz !== 0 ? nz * (hd + 0.08) : 0;
          const wx = p.x + lx * cs + lz * sn;
          const wz = p.z - lx * sn + lz * cs;
          const sw = Math.min(fw * 0.78, 6.2);
          const sh = sw * 0.25;
          const sy = y0 + Math.min(H - sh * 0.6 - 0.5, 3.6 + r() * 1.4);
          M.compose(P.set(wx, sy, wz), Q.setFromAxisAngle(UP, faceYaw), S.set(sw, sh, 1));
          plMats.push(M.clone());

          // Add purple wet-road reflection pool in front of storefront if near a road
          const rx = wx + wnx * 5.2;
          const rz = wz + wnz * 5.2;
          if (onRoad(rx, rz, 2.5)) {
            const ry = surfaceY(rx, rz) + 0.10;
            M.compose(P.set(rx, ry, rz), Q.setFromAxisAngle(UP, faceYaw), S.set(8.5, 1, 6.5));
            poolMats.push(M.clone());
            poolCols.push(new THREE.Color('#a855f7'));
          }
          continue;
        }

        // Vertical glowing neon blade sign — strictly clamped to solid lower/podium wall height (zero floating beside setbacks)
        const tier0Y = GLB_ROOFS[slug]?.deck?.tiers?.[0]?.y;
        const solidWallH = Math.min(H, tier0Y ? tier0Y * sc : H * 0.72);
        if (solidWallH < 4.2) continue;
        const along = (r() - 0.5) * fw * 0.56;
        const lx = nx !== 0 ? nx * (hd + 0.14) : along;
        const lz = nz !== 0 ? nz * (hd + 0.14) : along;
        const wx = p.x + lx * cs + lz * sn;
        const wz = p.z - lx * sn + lz * cs;
        const sh = isTower ? Math.min(solidWallH * 0.52, 4.8 + r() * 4.2) : Math.min(solidWallH * 0.55, 2.4 + r() * 1.8);
        const sw = Math.max(0.85, sh * 0.28);
        const maxSy = Math.max(3.2 + sh * 0.5, solidWallH - sh * 0.5 - 0.6);
        const sy = y0 + Math.min(maxSy, 3.4 + sh * 0.48 + r() * Math.max(0.3, Math.min(6.5, maxSy - 3.4 - sh * 0.48)));
        M.compose(P.set(wx, sy, wz), Q.setFromAxisAngle(UP, faceYaw), S.set(sw, sh, 1));
        vertMats.push(M.clone());
        const col = new THREE.Color(NEON_HEX[Math.floor(r() * NEON_HEX.length)]);
        vertCols.push(col);

        // Coloured wet-road reflection pool for street-adjacent neon
        const rx = wx + wnx * 5.5;
        const rz = wz + wnz * 5.5;
        if (onRoad(rx, rz, 2.5)) {
          const ry = surfaceY(rx, rz) + 0.10;
          M.compose(P.set(rx, ry, rz), Q.setFromAxisAngle(UP, faceYaw), S.set(7.5 + r() * 4, 1, 6.0 + r() * 3));
          poolMats.push(M.clone());
          poolCols.push(col.clone());
        }
      }
    }
  }

  // 1. Vertical neon signs
  const vTex = track(makeVerticalSignTex());
  const vGeo = track(new THREE.PlaneGeometry(1, 1));
  const vMat = track(new THREE.MeshBasicMaterial({ map: vTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: true }));
  const vMesh = new THREE.InstancedMesh(vGeo, vMat, Math.max(1, vertMats.length));
  vertMats.forEach((m, i) => { vMesh.setMatrixAt(i, m); vMesh.setColorAt(i, vertCols[i]); });
  vMesh.count = vertMats.length;
  vMesh.frustumCulled = false;
  vMesh.visible = false;
  group.add(vMesh);

  // 2. PriceLife neon storefronts
  const plTex = track(makePriceLifeSignTex());
  const plGeo = track(new THREE.PlaneGeometry(1, 1));
  const plMat = track(new THREE.MeshBasicMaterial({ map: plTex, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, fog: true }));
  const plMesh = new THREE.InstancedMesh(plGeo, plMat, Math.max(1, plMats.length));
  plMats.forEach((m, i) => plMesh.setMatrixAt(i, m));
  plMesh.count = plMats.length;
  plMesh.frustumCulled = false;
  plMesh.visible = false;
  group.add(plMesh);

  // 3. Wet-asphalt coloured neon reflection pools
  const poolTex = track(makePoolTex());
  const poolGeo = track(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const poolMat = track(new THREE.MeshBasicMaterial({
    map: poolTex, transparent: true, opacity: 0, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false, fog: true,
    polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5,
  }));
  const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, Math.max(1, poolMats.length));
  poolMats.forEach((m, i) => { poolMesh.setMatrixAt(i, m); poolMesh.setColorAt(i, poolCols[i]); });
  poolMesh.count = poolMats.length;
  poolMesh.frustumCulled = false;
  poolMesh.visible = false;
  poolMesh.renderOrder = 1;
  group.add(poolMesh);

  // 4. Lightweight night rain streaks around camera (zero per-frame allocations)
  const RAIN_N = lite ? 140 : 260;
  const RAIN_R = 26;
  const RAIN_H = 18;
  const rainPos = new Float32Array(RAIN_N * 6);
  const rainBase = new Float32Array(RAIN_N * 3);
  const rr = rng(777);
  for (let i = 0; i < RAIN_N; i++) {
    rainBase[i * 3] = (rr() - 0.5) * RAIN_R * 2;
    rainBase[i * 3 + 1] = rr() * RAIN_H;
    rainBase[i * 3 + 2] = (rr() - 0.5) * RAIN_R * 2;
  }
  const rainGeo = track(new THREE.BufferGeometry());
  const rainAttr = new THREE.BufferAttribute(rainPos, 3);
  rainGeo.setAttribute('position', rainAttr);
  const rainMat = track(new THREE.LineBasicMaterial({ color: '#8ec8ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  let rainFall = 0;

  return {
    group,
    setNight(k: number) {
      const show = k > 0.04;
      vMesh.visible = show && vertMats.length > 0;
      plMesh.visible = show && plMats.length > 0;
      poolMesh.visible = show && poolMats.length > 0;
      vMat.opacity = Math.min(0.95, k * 1.15);
      plMat.opacity = Math.min(0.98, 0.25 + k * 0.85);
      poolMat.opacity = Math.min(0.52, k * 0.54);
      if (plMats.length > 0) plMesh.visible = true; // PriceLife signs stay crisp in daytime too
    },
    update(dt: number, camPos: THREE.Vector3, nightK: number) {
      const rVis = false; // rain is rendered by weather.ts
      rainLines.visible = rVis;
      if (!rVis) return;
      rainMat.opacity = Math.min(0.28, (nightK - 0.35) * 0.42);
      rainFall = (rainFall + dt * 24) % RAIN_H;
      const cx = camPos.x, cy = camPos.y, cz = camPos.z;
      for (let i = 0; i < RAIN_N; i++) {
        const bx = rainBase[i * 3];
        const by = (rainBase[i * 3 + 1] - rainFall + RAIN_H) % RAIN_H;
        const bz = rainBase[i * 3 + 2];
        const wx = cx + bx;
        const wy = cy - 4 + by;
        const wz = cz + bz;
        const o = i * 6;
        rainPos[o] = wx; rainPos[o + 1] = wy; rainPos[o + 2] = wz;
        rainPos[o + 3] = wx - 0.06; rainPos[o + 4] = wy - 0.72; rainPos[o + 5] = wz;
      }
      rainAttr.needsUpdate = true;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
