/**
 * Open World lighting realism helpers (Phase 1):
 * - Baked soft contact shadows (all tiers): shared texture, player/NPC decals, and single-draw instanced building/prop AO.
 * - HDRI sky dome blending day/dusk Poly Haven CC0 HDRIs with time-of-day, weather overcast, and nightDome.
 * - Half-res planar mirror water reflection (High/Ultra tier only, governor-scalable).
 */
import * as THREE from 'three';
import type { Collider } from './physics';
import { WATER_Y } from './geo/region';

let sharedContactTex: THREE.CanvasTexture | null = null;
export function getContactShadowTexture(): THREE.CanvasTexture {
  if (sharedContactTex) return sharedContactTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0.0, 'rgba(0,0,0,0.62)');
    g.addColorStop(0.45, 'rgba(0,0,0,0.36)');
    g.addColorStop(0.78, 'rgba(0,0,0,0.10)');
    g.addColorStop(1.0, 'rgba(0,0,0,0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedContactTex = tex;
  return tex;
}

export function createContactShadowMat(opacity = 0.72, polyFactor = -5): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: polyFactor,
    polygonOffsetUnits: polyFactor,
  });
}

/** Single-draw instanced contact AO pads tucked around static buildings & large props (all tiers). */
export function buildStaticContactShadows(
  colliders: Collider[],
  groundAt: (x: number, z: number) => number,
): { mesh: THREE.InstancedMesh; dispose(): void } {
  const candidates: { x: number; y: number; z: number; sx: number; sz: number; rot: number }[] = [];
  for (const c of colliders) {
    let cx = 0, cz = 0, w = 0, l = 0, rot = 0;
    if (c.kind === 'box') {
      cx = (c.minX + c.maxX) * 0.5;
      cz = (c.minZ + c.maxZ) * 0.5;
      w = c.maxX - c.minX;
      l = c.maxZ - c.minZ;
    } else if (c.kind === 'obb') {
      cx = c.x; cz = c.z; w = c.hx * 2; l = c.hz * 2; rot = c.h;
    } else {
      continue;
    }
    // Skip tiny curbs/poles and giant invisible walls/barriers
    if (w < 2.2 || l < 2.2 || w > 95 || l > 95) continue;
    if (c.id && (c.id.startsWith('gate:') || c.id.startsWith('water'))) continue;
    const gy = groundAt(cx, cz);
    if (gy < WATER_Y + 0.25) continue;
    candidates.push({
      x: cx,
      y: gy + 0.05,
      z: cz,
      sx: w * 1.18 + 1.1,
      sz: l * 1.18 + 1.1,
      rot,
    });
    if (candidates.length >= 420) break;
  }
  const geo = new THREE.PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  const mat = createContactShadowMat(0.46, -4);
  const count = Math.max(1, candidates.length);
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'static-contact-ao';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const ay = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < candidates.length; i++) {
    const it = candidates[i];
    q.setFromAxisAngle(ay, it.rot);
    m.compose(p.set(it.x, it.y, it.z), q, s.set(it.sx, 1, it.sz));
    mesh.setMatrixAt(i, m);
  }
  mesh.count = candidates.length;
  mesh.instanceMatrix.needsUpdate = true;
  return {
    mesh,
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * HDRI Sky Dome: renders equirectangular Poly Haven CC0 day & dusk HDRIs behind the scene,
 * smoothly blending with time-of-day, horizon fog, overcast/rain weather, and nightDome.
 */
export interface HdriSkyDome {
  mesh: THREE.Mesh;
  setDayTexture(tex: THREE.Texture): void;
  setDuskTexture(tex: THREE.Texture): void;
  update(opts: {
    duskMix: number;
    night: number;
    fogColor: THREE.Color;
    weatherDim: number;
    exposure: number;
  }): void;
  dispose(): void;
}

export function createHdriSkyDome(): HdriSkyDome {
  const dummyData = new Uint8Array([140, 185, 235, 255]);
  const dummyTex = new THREE.DataTexture(dummyData, 1, 1, THREE.RGBAFormat);
  dummyTex.needsUpdate = true;

  let dayTex: THREE.Texture | null = null;
  let duskTex: THREE.Texture | null = null;
  let hasDay = false;
  let hasDusk = false;

  const uniforms = {
    uDayTex: { value: dummyTex as THREE.Texture },
    uDuskTex: { value: dummyTex as THREE.Texture },
    uHasDay: { value: 0.0 },
    uHasDusk: { value: 0.0 },
    uDuskMix: { value: 0.0 },
    uNight: { value: 0.0 },
    uWeatherDim: { value: 0.0 },
    uExposure: { value: 0.9 },
    uFogColor: { value: new THREE.Color('#cfe0ee') },
  };

  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
    fog: false,
    transparent: true,
    uniforms,
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: `
      #define PI 3.14159265359
      varying vec3 vDir;
      uniform sampler2D uDayTex;
      uniform sampler2D uDuskTex;
      uniform float uHasDay;
      uniform float uHasDusk;
      uniform float uDuskMix;
      uniform float uNight;
      uniform float uWeatherDim;
      uniform float uExposure;
      uniform vec3 uFogColor;

      vec2 dirToEquirect(vec3 d) {
        float u = atan(d.z, d.x) / (2.0 * PI) + 0.5;
        float v = asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5;
        return vec2(u, v);
      }

      void main() {
        if (uHasDay < 0.5 && uHasDusk < 0.5) discard;
        vec3 d = normalize(vDir);
        vec2 uv = dirToEquirect(d);
        vec3 dayC = uHasDay > 0.5 ? texture2D(uDayTex, uv).rgb : texture2D(uDuskTex, uv).rgb;
        vec3 duskC = uHasDusk > 0.5 ? texture2D(uDuskTex, uv).rgb : dayC * vec3(1.12, 0.78, 0.56);
        vec3 col = mix(dayC, duskC, clamp(uDuskMix, 0.0, 1.0));
        // Soft HDR shoulder compression so sky retains azure blue & cloud detail instead of clipping pure white
        col *= uExposure * 0.58;
        col = col / (1.0 + col * 0.65);
        // Overcast / rain / storm darkening toward cool slate-blue (never whiteout)
        float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
        vec3 stormTint = mix(vec3(luma * 0.62), uFogColor * vec3(0.68, 0.75, 0.86), 0.65);
        col = mix(col, stormTint, clamp(uWeatherDim * 0.82, 0.0, 0.86));
        col *= (1.0 - clamp(uWeatherDim, 0.0, 1.0) * 0.28);
        // Seamless horizon blend into fog so distant ridges & ocean horizon have zero seam
        float hBlend = 1.0 - smoothstep(-0.02, 0.16, d.y);
        vec3 horizonFog = mix(uFogColor, uFogColor * vec3(0.72, 0.78, 0.86), clamp(uWeatherDim, 0.0, 1.0) * 0.65);
        col = mix(col, horizonFog, hBlend * 0.85);
        // Fade cleanly out as nightDome fades in (never black)
        float alpha = (1.0 - smoothstep(0.28, 0.72, uNight)) * max(uHasDay, uHasDusk);
        if (alpha <= 0.01) discard;
        gl_FragColor = vec4(col, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });

  const geo = new THREE.SphereGeometry(8600, 32, 20);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'hdri-sky-dome';
  mesh.frustumCulled = false;
  mesh.renderOrder = -3;
  mesh.visible = false;

  return {
    mesh,
    setDayTexture(tex: THREE.Texture) {
      dayTex?.dispose();
      dayTex = tex;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      uniforms.uDayTex.value = tex;
      hasDay = true;
      uniforms.uHasDay.value = 1.0;
      mesh.visible = true;
    },
    setDuskTexture(tex: THREE.Texture) {
      duskTex?.dispose();
      duskTex = tex;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      uniforms.uDuskTex.value = tex;
      hasDusk = true;
      uniforms.uHasDusk.value = 1.0;
      mesh.visible = true;
    },
    update(opts) {
      uniforms.uDuskMix.value = opts.duskMix;
      uniforms.uNight.value = opts.night;
      uniforms.uFogColor.value.copy(opts.fogColor);
      uniforms.uWeatherDim.value = opts.weatherDim;
      uniforms.uExposure.value = opts.exposure;
      mesh.visible = (hasDay || hasDusk) && opts.night < 0.74;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      dummyTex.dispose();
      dayTex?.dispose();
      duskTex?.dispose();
    },
  };
}

/**
 * Half-resolution planar mirror reflection for the ocean surface (High/Ultra tier only).
 * Uses a reflected virtual camera with Lengyel oblique near-plane clipping so underwater
 * geometry never leaks above WATER_Y. Zero cost when disabled.
 */
export interface PlanarWaterMirror {
  texture: THREE.Texture;
  textureMatrix: THREE.Matrix4;
  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    mainCam: THREE.PerspectiveCamera,
    oceanMesh: THREE.Object3D | null,
    enabled: boolean,
    frameNo: number,
  ): boolean;
  setSize(w: number, h: number, dpr: number, mobile: boolean, quality?: 'half' | 'full'): void;
  dispose(): void;
}

export function createPlanarWaterMirror(waterY = WATER_Y): PlanarWaterMirror {
  const rt = new THREE.WebGLRenderTarget(384, 216, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
  });
  rt.texture.generateMipmaps = false;

  const vCam = new THREE.PerspectiveCamera();
  const textureMatrix = new THREE.Matrix4();
  const bias = new THREE.Matrix4().set(
    0.5, 0.0, 0.0, 0.5,
    0.0, 0.5, 0.0, 0.5,
    0.0, 0.0, 0.5, 0.5,
    0.0, 0.0, 0.0, 1.0,
  );
  const fwd = new THREE.Vector3();
  const target = new THREE.Vector3();
  const clipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -waterY);
  const clipPlaneCam = new THREE.Plane();
  const clipVec = new THREE.Vector4();
  const qVec = new THREE.Vector4();
  const normalMat = new THREE.Matrix3();
  let lastValid = false;
  let curW = 384, curH = 216;

  return {
    texture: rt.texture,
    textureMatrix,
    setSize(w: number, h: number, dpr: number, mobile: boolean, quality: 'half' | 'full' = 'half') {
      const full = quality === 'full';
      const maxW = mobile ? (full ? 540 : 360) : (full ? 960 : 640);
      const maxH = mobile ? (full ? 320 : 240) : (full ? 540 : 360);
      const scale = Math.min(full ? 0.75 : 0.5, maxW / Math.max(1, w * dpr), maxH / Math.max(1, h * dpr));
      const nw = Math.max(128, Math.round(w * dpr * scale));
      const nh = Math.max(96, Math.round(h * dpr * scale));
      if (nw !== curW || nh !== curH) {
        curW = nw;
        curH = nh;
        rt.setSize(nw, nh);
      }
    },
    render(renderer, scene, mainCam, oceanMesh, enabled, frameNo) {
      if (!enabled || mainCam.position.y <= waterY + 0.25 || mainCam.position.y > 240) {
        lastValid = false;
        return false;
      }
      // Update every 2nd frame for smooth mobile/desktop GPU headroom while keeping textureMatrix fresh
      mainCam.getWorldDirection(fwd);
      vCam.fov = mainCam.fov;
      vCam.aspect = mainCam.aspect;
      vCam.near = mainCam.near;
      vCam.far = Math.min(mainCam.far, 2400);
      vCam.position.set(mainCam.position.x, 2 * waterY - mainCam.position.y, mainCam.position.z);
      target.copy(mainCam.position).add(fwd);
      target.y = 2 * waterY - target.y;
      vCam.up.set(0, 1, 0);
      vCam.lookAt(target);
      vCam.updateMatrixWorld(true);
      vCam.updateProjectionMatrix();

      // Update projection UV matrix every frame so reflections never lag camera turns
      textureMatrix.copy(bias);
      textureMatrix.multiply(vCam.projectionMatrix);
      textureMatrix.multiply(vCam.matrixWorldInverse);

      if (lastValid && (frameNo & 1) === 1) return true;

      // Oblique near-plane clipping (Lengyel 2007) at y = waterY + 0.05
      clipPlane.setComponents(0, 1, 0, -(waterY + 0.05));
      clipPlaneCam.copy(clipPlane).applyMatrix4(vCam.matrixWorldInverse);
      // Verify normal points away from reflected camera
      clipVec.set(clipPlaneCam.normal.x, clipPlaneCam.normal.y, clipPlaneCam.normal.z, clipPlaneCam.constant);
      const proj = vCam.projectionMatrix;
      qVec.x = (Math.sign(clipVec.x) + proj.elements[8]) / proj.elements[0];
      qVec.y = (Math.sign(clipVec.y) + proj.elements[9]) / proj.elements[5];
      qVec.z = -1.0;
      qVec.w = (1.0 + proj.elements[10]) / proj.elements[14];
      const dot = clipVec.dot(qVec);
      if (Math.abs(dot) > 1e-5) {
        clipVec.multiplyScalar(2.0 / dot);
        proj.elements[2] = clipVec.x;
        proj.elements[6] = clipVec.y;
        proj.elements[10] = clipVec.z + 1.0;
        proj.elements[14] = clipVec.w;
      }
      void normalMat;

      const prevOceanVis = oceanMesh ? oceanMesh.visible : true;
      if (oceanMesh) oceanMesh.visible = false;
      const prevShadow = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      const prevRT = renderer.getRenderTarget();
      const prevXR = renderer.xr.enabled;
      renderer.xr.enabled = false;
      try {
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, vCam);
        lastValid = true;
      } catch {
        lastValid = false;
      } finally {
        renderer.setRenderTarget(prevRT);
        renderer.xr.enabled = prevXR;
        renderer.shadowMap.autoUpdate = prevShadow;
        if (oceanMesh) oceanMesh.visible = prevOceanVis;
      }
      return lastValid;
    },
    dispose() {
      rt.dispose();
    },
  };
}
