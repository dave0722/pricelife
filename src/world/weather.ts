/**
 * PRICELIFE WORLD Dynamic Weather System:
 * States: 'clear' | 'rain' | 'storm' | 'fog'
 * - Smooth transitions for rain, storm clouds, dense mist/fog, daytime+nighttime wet road sheen,
 *   multi-layer falling rain streaks, animated asphalt puddle splash rings, drifting clouds,
 *   and subtle distant lightning flashes in Heavy Storm.
 * - Zero per-frame allocations; 3 lightweight draw calls total.
 */
import * as THREE from 'three';
import { rng, surfaceY } from './layout';

export type WeatherId = 'clear' | 'rain' | 'storm' | 'fog';
export const WEATHER_ORDER: WeatherId[] = ['clear', 'rain', 'storm', 'fog'];
export const WEATHER_META: Record<WeatherId, { label: string; icon: string }> = {
  clear: { label: 'Clear', icon: '☀️' },
  rain: { label: 'Rain', icon: '🌧️' },
  storm: { label: 'Storm', icon: '⛈️' },
  fog: { label: 'Fog', icon: '🌫️' },
};

export interface WeatherState {
  id: WeatherId;
  rainK: number;    // 0..1 rain intensity (0.65 in rain, 1.0 in storm)
  stormK: number;   // 0..1 storm darkening & wind slant
  fogK: number;     // 0..1 dense mist/fog
  wetK: number;     // 0..1 road wetness (works in daytime AND nighttime!)
  cloudK: number;   // 0..1 cloud cover
  flashK: number;   // 0..1 lightning flash spike in storm
}

export interface WeatherSystem {
  group: THREE.Group;
  state: WeatherState;
  setWeather(id: WeatherId, instant?: boolean): void;
  cycleWeather(): WeatherId;
  update(dt: number, camPos: THREE.Vector3, nightK: number): WeatherState;
  dispose(): void;
}

function makeCloudTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 128;
  const x = c.getContext('2d')!;
  const blobs = [
    [128, 68, 76, 38], [82, 74, 54, 30], [176, 74, 54, 30],
    [110, 52, 48, 28], [150, 54, 46, 26],
  ];
  for (const [bx, by, rx, ry] of blobs) {
    const g = x.createRadialGradient(bx, by, 4, bx, by, rx);
    g.addColorStop(0, 'rgba(255,255,255,0.62)');
    g.addColorStop(0.55, 'rgba(255,255,255,0.24)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    x.save();
    x.translate(bx, by);
    x.scale(1, ry / rx);
    x.fillStyle = g;
    x.beginPath(); x.arc(0, 0, rx, 0, Math.PI * 2); x.fill();
    x.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeSplashTex(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const x = c.getContext('2d')!;
  x.strokeStyle = 'rgba(210, 235, 255, 0.9)';
  x.lineWidth = 4;
  x.beginPath();
  x.arc(32, 32, 24, 0, Math.PI * 2);
  x.stroke();
  x.strokeStyle = 'rgba(210, 235, 255, 0.45)';
  x.lineWidth = 2;
  x.beginPath();
  x.arc(32, 32, 14, 0, Math.PI * 2);
  x.stroke();
  return new THREE.CanvasTexture(c);
}

export function createWeatherSystem(lite: boolean): WeatherSystem {
  const group = new THREE.Group();
  group.name = 'weather-system';
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(o: T): T => { disposables.push(o); return o; };

  let targetId: WeatherId = 'clear';
  let autoTimer = 210; // auto-cycle every ~3.5 real minutes unless manually changed
  let lightningTimer = 6;
  let flashK = 0;

  const state: WeatherState = {
    id: 'clear', rainK: 0, stormK: 0, fogK: 0, wetK: 0, cloudK: 0.2, flashK: 0,
  };

  // ---- 1. Multi-layer 3D Rain Streaks (near + mid volume around camera)
  const RAIN_N = lite ? 300 : 620;
  const RAIN_R = 28;
  const RAIN_H = 20;
  const rainPos = new Float32Array(RAIN_N * 6);
  const rainSeed = new Float32Array(RAIN_N * 4); // x, y, z, speedMul
  const rr = rng(9041);
  for (let i = 0; i < RAIN_N; i++) {
    rainSeed[i * 4] = (rr() - 0.5) * RAIN_R * 2;
    rainSeed[i * 4 + 1] = rr() * RAIN_H;
    rainSeed[i * 4 + 2] = (rr() - 0.5) * RAIN_R * 2;
    rainSeed[i * 4 + 3] = 0.8 + rr() * 0.55;
  }
  const rainGeo = track(new THREE.BufferGeometry());
  const rainAttr = new THREE.BufferAttribute(rainPos, 3);
  rainGeo.setAttribute('position', rainAttr);
  const rainMat = track(new THREE.LineBasicMaterial({
    color: '#b8dcff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending,
  }));
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.frustumCulled = false;
  rainLines.visible = false;
  group.add(rainLines);

  // ---- 2. Animated Wet Asphalt Splash Rings around camera
  const SPLASH_N = lite ? 32 : 64;
  const splashGeo = track(new THREE.PlaneGeometry(0.45, 0.45).rotateX(-Math.PI / 2));
  const splashTex = track(makeSplashTex());
  const splashMat = track(new THREE.MeshBasicMaterial({
    map: splashTex, color: '#cfe8ff', transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7,
  }));
  const splashMesh = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_N);
  splashMesh.frustumCulled = false;
  splashMesh.visible = false;
  splashMesh.renderOrder = 3;
  group.add(splashMesh);

  const splashData = Array.from({ length: SPLASH_N }, () => ({
    ox: (rr() - 0.5) * 32,
    oz: (rr() - 0.5) * 32,
    phase: rr(),
    rate: 1.4 + rr() * 1.4,
  }));
  const SM = new THREE.Matrix4(), SQ = new THREE.Quaternion(), SP = new THREE.Vector3(), SS = new THREE.Vector3();

  // ---- 3. Volumetric-style Drifting Sky Clouds
  const CLOUD_N = lite ? 24 : 44;
  const cloudGeo = track(new THREE.PlaneGeometry(180, 90).rotateX(Math.PI / 2));
  const cloudTex = track(makeCloudTex());
  const cloudMat = track(new THREE.MeshBasicMaterial({
    map: cloudTex, color: '#ffffff', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: true,
  }));
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_N);
  cloudMesh.frustumCulled = false;
  group.add(cloudMesh);

  const cloudData = Array.from({ length: CLOUD_N }, () => ({
    ox: (rr() - 0.5) * 1400,
    oy: 125 + rr() * 70,
    oz: (rr() - 0.5) * 1400,
    sc: 0.8 + rr() * 1.6,
    rot: rr() * Math.PI * 2,
    spd: 3 + rr() * 6,
  }));
  const CM = new THREE.Matrix4(), CQ = new THREE.Quaternion(), CP = new THREE.Vector3(), CS = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

  let rainFall = 0;
  let cloudDrift = 0;

  const targets = (id: WeatherId) => {
    if (id === 'rain') return { rain: 0.65, storm: 0.38, fog: 0.25, wet: 0.92, cloud: 0.82 };
    if (id === 'storm') return { rain: 1.0, storm: 1.0, fog: 0.42, wet: 1.0, cloud: 1.0 };
    if (id === 'fog') return { rain: 0.0, storm: 0.15, fog: 1.0, wet: 0.45, cloud: 0.78 };
    return { rain: 0.0, storm: 0.0, fog: 0.0, wet: 0.0, cloud: 0.24 };
  };

  function setWeather(id: WeatherId, instant = false) {
    targetId = id;
    state.id = id;
    autoTimer = 240;
    if (instant) {
      const t = targets(id);
      state.rainK = t.rain;
      state.stormK = t.storm;
      state.fogK = t.fog;
      state.wetK = t.wet;
      state.cloudK = t.cloud;
      flashK = 0;
      state.flashK = 0;
    }
  }

  function cycleWeather(): WeatherId {
    const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(targetId) + 1) % WEATHER_ORDER.length];
    setWeather(next, false);
    return next;
  }

  return {
    group,
    state,
    setWeather,
    cycleWeather,
    update(dt: number, camPos: THREE.Vector3, nightK: number): WeatherState {
      autoTimer -= dt;
      if (autoTimer <= 0) {
        autoTimer = 210;
        const next = WEATHER_ORDER[(WEATHER_ORDER.indexOf(targetId) + 1) % WEATHER_ORDER.length];
        targetId = next;
        state.id = next;
      }

      const tgt = targets(targetId);
      const k = Math.min(1, dt * 1.1);
      state.rainK += (tgt.rain - state.rainK) * k;
      state.stormK += (tgt.storm - state.stormK) * k;
      state.fogK += (tgt.fog - state.fogK) * k;
      state.wetK += (tgt.wet - state.wetK) * Math.min(1, dt * 0.65);
      state.cloudK += (tgt.cloud - state.cloudK) * k;

      // Subtle distant lightning flashes in Heavy Storm
      if (state.stormK > 0.7) {
        lightningTimer -= dt;
        if (lightningTimer <= 0) {
          flashK = 0.85 + Math.random() * 0.15;
          lightningTimer = 4.5 + Math.random() * 8.5;
        }
      }
      flashK = Math.max(0, flashK - dt * 5.2);
      state.flashK = flashK;

      // 1. Update rain streaks
      const showRain = state.rainK > 0.04;
      rainLines.visible = showRain;
      if (showRain) {
        const speed = 26 + state.stormK * 14;
        const slant = 0.14 + state.stormK * 0.34;
        const len = 0.85 + state.stormK * 0.65;
        rainFall = (rainFall + dt * speed) % RAIN_H;
        rainMat.opacity = Math.min(0.62, state.rainK * (0.42 + 0.18 * nightK));
        const cx = camPos.x, cy = camPos.y, cz = camPos.z;
        for (let i = 0; i < RAIN_N; i++) {
          const sx = rainSeed[i * 4];
          const sy = (rainSeed[i * 4 + 1] - rainFall * rainSeed[i * 4 + 3] + RAIN_H * 4) % RAIN_H;
          const sz = rainSeed[i * 4 + 2];
          const wx = cx + sx, wy = cy - 4 + sy, wz = cz + sz;
          const o = i * 6;
          rainPos[o] = wx; rainPos[o + 1] = wy; rainPos[o + 2] = wz;
          rainPos[o + 3] = wx - slant; rainPos[o + 4] = wy - len; rainPos[o + 5] = wz - slant * 0.4;
        }
        rainAttr.needsUpdate = true;
      }

      // 2. Update wet splash rings on road around camera
      splashMesh.visible = showRain;
      if (showRain) {
        splashMat.opacity = Math.min(0.55, state.rainK * 0.52);
        const cx = camPos.x, cz = camPos.z;
        for (let i = 0; i < SPLASH_N; i++) {
          const sp = splashData[i];
          sp.phase += dt * sp.rate * (0.7 + 0.6 * state.stormK);
          if (sp.phase >= 1) {
            sp.phase -= 1;
            sp.ox = (Math.random() - 0.5) * 32;
            sp.oz = (Math.random() - 0.5) * 32;
          }
          const wx = cx + sp.ox, wz = cz + sp.oz;
          const wy = surfaceY(wx, wz) + 0.095;
          const sc = 0.25 + sp.phase * 1.35;
          SM.compose(SP.set(wx, wy, wz), SQ, SS.set(sc, 1, sc));
          splashMesh.setMatrixAt(i, SM);
        }
        splashMesh.instanceMatrix.needsUpdate = true;
      }

      // 3. Update drifting overhead clouds
      cloudDrift += dt;
      // flight blackout fix: night clouds stay moonlit blue-grey (never near-black slabs)
      const dark = 1 - state.stormK * 0.45 - nightK * 0.5 + flashK * 0.45;
      const cVal = Math.max(0.3, Math.min(1, dark));
      cloudMat.color.setRGB(cVal * 0.86, cVal * 0.92, Math.min(1, cVal * 1.08));
      // flight blackout fix: the cloud layer (≈95–195 m) sits right at common flight altitudes; fade each slab out as the
      // camera passes through it so flying never puts the camera inside / against an opaque cloud plane.
      cloudMat.opacity = Math.min(0.75, 0.16 + state.cloudK * 0.48);
      for (let i = 0; i < CLOUD_N; i++) {
        const cl = cloudData[i];
        const rx = ((cl.ox + cloudDrift * cl.spd + 700) % 1400) - 700;
        const cy = cl.oy - state.stormK * 28;
        const dy = Math.abs(camPos.y - cy);
        const pass = dy >= 34 ? 1 : dy <= 14 ? 0.0001 : (dy - 14) / 20; // shrink slabs the camera is flying through
        CM.compose(
          CP.set(camPos.x + rx, cy, camPos.z + cl.oz),
          CQ.setFromAxisAngle(UP, cl.rot),
          CS.set(cl.sc * pass, 1, cl.sc * pass)
        );
        cloudMesh.setMatrixAt(i, CM);
      }
      cloudMesh.instanceMatrix.needsUpdate = true;

      return state;
    },
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}
