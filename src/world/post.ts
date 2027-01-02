/**
 * Open World post-processing:
 * - HalfFloat + optional WebGL2 MSAA + optional UnrealBloomPass (decoupled from post enable).
 * - Optional depth-pass Screen-Space AO (High = half-res, Ultra = 0.75x high-quality).
 * - Optional fake volumetric sun shafts / light glow (High/Ultra).
 * - Filmic color grade + subtle LUT-style S-curve.
 * - Optional FXAA (Medium/High) or SMAA (Ultra) anti-aliasing pass.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { FXAAShader } from 'three/examples/jsm/shaders/FXAAShader.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import type { AaMode } from './graphicsSettings';

class DrawPass extends Pass {
  constructor(private draw: () => void) { super(); this.needsSwap = false; }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    this.draw();
  }
}

const WorldGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uAoEnabled: { value: 0.0 },
    uAoIntensity: { value: 0.42 },
    uCamNear: { value: 0.3 },
    uCamFar: { value: 3000.0 },
    uTexel: { value: new THREE.Vector2(1 / 640, 1 / 360) },
    uSunScreen: { value: new THREE.Vector2(0.5, 0.75) },
    uSunShaft: { value: 0.0 },
    uSunCol: { value: new THREE.Vector3(1.0, 0.86, 0.65) },
    exposure: { value: 1.02 },
    contrast: { value: 1.08 },
    saturation: { value: 1.12 },
    vignette: { value: 0.12 },
    aspect: { value: 1.0 },
    shadowTint: { value: new THREE.Vector3(0.97, 0.99, 1.03) },
    hiTint: { value: new THREE.Vector3(1.03, 1.00, 0.96) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float uAoEnabled;
    uniform float uAoIntensity;
    uniform float uCamNear;
    uniform float uCamFar;
    uniform vec2 uTexel;
    uniform vec2 uSunScreen;
    uniform float uSunShaft;
    uniform vec3 uSunCol;
    uniform float exposure;
    uniform float contrast;
    uniform float saturation;
    uniform float vignette;
    uniform float aspect;
    uniform vec3 shadowTint;
    uniform vec3 hiTint;
    varying vec2 vUv;

    float linDepth(vec2 uv) {
      float z = texture2D(tDepth, clamp(uv, vec2(0.002), vec2(0.998))).x;
      if (z >= 0.9995) return uCamFar;
      float vZ = perspectiveDepthToViewZ(z, uCamNear, uCamFar);
      return -vZ;
    }

    float computeSsao(vec2 uv) {
      float centerZ = linDepth(uv);
      if (centerZ > 160.0) return 1.0;
      float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      float s = sin(ang), cs = cos(ang);
      mat2 rot = mat2(cs, -s, s, cs);
      float radPx = clamp(24.0 / max(centerZ, 3.0), 2.5, 11.0);
      vec2 rad = uTexel * radPx;
      float occ = 0.0;
      vec2 dirs[8];
      dirs[0] = vec2( 0.85,  0.15);
      dirs[1] = vec2(-0.82, -0.22);
      dirs[2] = vec2( 0.18,  0.88);
      dirs[3] = vec2(-0.24, -0.84);
      dirs[4] = vec2( 0.58,  0.58);
      dirs[5] = vec2(-0.62,  0.54);
      dirs[6] = vec2( 0.54, -0.62);
      dirs[7] = vec2(-0.56, -0.58);
      for (int i = 0; i < 8; i++) {
        vec2 off = (rot * dirs[i]) * rad;
        float sz = linDepth(uv + off);
        float dz = centerZ - sz;
        float range = smoothstep(0.0, 1.0, 1.0 - abs(dz) / max(1.8, centerZ * 0.12));
        occ += smoothstep(0.10, 0.95, dz) * range;
      }
      float distFade = 1.0 - smoothstep(75.0, 155.0, centerZ);
      float ao = 1.0 - (occ / 8.0) * uAoIntensity * distFade;
      return clamp(ao, 0.52, 1.0);
    }

    vec3 computeSunShafts(vec2 uv) {
      if (uSunShaft <= 0.002) return vec3(0.0);
      vec2 delta = (uSunScreen - uv);
      float distToSun = length(vec2(delta.x * aspect, delta.y));
      float radialMask = smoothstep(1.25, 0.05, distToSun);
      if (radialMask <= 0.001) return vec3(0.0);
      vec2 stepUv = delta * (0.48 / 8.0);
      vec2 p = uv;
      float decay = 1.0;
      float accum = 0.0;
      for (int i = 0; i < 8; i++) {
        p += stepUv;
        vec3 sc = texture2D(tDiffuse, clamp(p, vec2(0.002), vec2(0.998))).rgb;
        float l = dot(sc, vec3(0.299, 0.587, 0.114));
        accum += smoothstep(0.68, 1.05, l) * decay;
        decay *= 0.84;
      }
      return uSunCol * (accum / 8.0) * uSunShaft * radialMask * 0.55;
    }

    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 c = base.rgb;

      if (uAoEnabled > 0.5) {
        c *= computeSsao(vUv);
      }

      c += computeSunShafts(vUv);

      c *= exposure;
      c = clamp((c - 0.5) * contrast + 0.5, 0.0, 1.25);
      vec3 sc = c * c * (3.0 - 2.0 * clamp(c, 0.0, 1.0));
      c = mix(c, sc, 0.14);

      float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(luma), c, saturation);
      c *= mix(shadowTint, hiTint, smoothstep(0.18, 0.84, luma));

      vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
      c *= 1.0 - smoothstep(0.42, 1.20, length(p)) * vignette;
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), base.a);
    }
  `,
};

export interface WorldPostOpts {
  msaa?: number;
  bloomEnabled?: boolean;
  bloomDiv?: number;
  aaMode?: AaMode;
  aoScale?: number;
}

export function createWorldPost(
  renderer: THREE.WebGLRenderer,
  draw: () => void,
  opts: WorldPostOpts = {},
) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
    type: THREE.HalfFloatType,
    samples: renderer.capabilities.isWebGL2 ? (opts.msaa ?? 2) : 0,
  });
  const composer = new EffectComposer(renderer, rt);
  for (const t of [composer.renderTarget1, composer.renderTarget2]) {
    t.texture.colorSpace = THREE.SRGBColorSpace;
    (t as any).isXRRenderTarget = true;
  }
  composer.addPass(new DrawPass(draw));
  const bd = opts.bloomDiv ?? 4;
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(Math.max(1, size.x / bd), Math.max(1, size.y / bd)),
    0.34,
    0.45,
    0.90,
  );
  if (bd !== 2) {
    const bs = bloom.setSize.bind(bloom);
    bloom.setSize = (w: number, h: number) => bs((w * 2) / bd, (h * 2) / bd);
  }
  bloom.enabled = opts.bloomEnabled !== false;
  composer.addPass(bloom);

  const grade = new ShaderPass(WorldGradeShader);
  composer.addPass(grade);
  grade.material.toneMapped = false;
  const u = grade.material.uniforms;

  // Optional FXAA or SMAA pass after grading
  let fxaaPass: ShaderPass | null = null;
  let smaaPass: SMAAPass | null = null;
  const aaMode: AaMode = opts.aaMode ?? 'off';
  if (aaMode === 'smaa') {
    try {
      smaaPass = new SMAAPass();
      composer.addPass(smaaPass);
    } catch {
      fxaaPass = new ShaderPass(FXAAShader);
      composer.addPass(fxaaPass);
    }
  } else if (aaMode === 'fxaa') {
    fxaaPass = new ShaderPass(FXAAShader);
    composer.addPass(fxaaPass);
  }

  const aoScale = opts.aoScale ?? 0.5;
  const aoMaxW = aoScale > 0.6 ? 960 : 640;
  const aoMaxH = aoScale > 0.6 ? 720 : 480;

  let depthRT: THREE.WebGLRenderTarget | null = null;
  let depthMat: THREE.MeshDepthMaterial | null = null;
  let depthW = 0, depthH = 0;

  function ensureDepthRT(w: number, h: number, dpr: number) {
    const nw = Math.max(128, Math.min(aoMaxW, Math.round(w * dpr * aoScale)));
    const nh = Math.max(96, Math.min(aoMaxH, Math.round(h * dpr * aoScale)));
    if (!depthRT) {
      const dt = new THREE.DepthTexture(nw, nh);
      dt.type = THREE.UnsignedIntType;
      depthRT = new THREE.WebGLRenderTarget(nw, nh, {
        minFilter: THREE.NearestFilter,
        magFilter: THREE.NearestFilter,
        depthBuffer: true,
        stencilBuffer: false,
        depthTexture: dt,
      });
      depthMat = new THREE.MeshDepthMaterial();
      u.tDepth.value = dt;
      depthW = nw;
      depthH = nh;
      u.uTexel.value.set(1 / nw, 1 / nh);
    } else if (nw !== depthW || nh !== depthH) {
      depthW = nw;
      depthH = nh;
      depthRT.setSize(nw, nh);
      u.uTexel.value.set(1 / nw, 1 / nh);
    }
  }

  let curW = size.x, curH = size.y, curDpr = 1;

  return {
    bloom,
    grade,
    aaMode,
    render(aoCtx?: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; enabled: boolean; intensity?: number }) {
      if (aoCtx && aoCtx.enabled) {
        ensureDepthRT(curW, curH, curDpr);
        if (depthRT && depthMat) {
          const prevOverride = aoCtx.scene.overrideMaterial;
          const prevShadow = renderer.shadowMap.autoUpdate;
          const prevRT = renderer.getRenderTarget();
          renderer.shadowMap.autoUpdate = false;
          aoCtx.scene.overrideMaterial = depthMat;
          try {
            renderer.setRenderTarget(depthRT);
            renderer.clear();
            renderer.render(aoCtx.scene, aoCtx.camera);
            u.uAoEnabled.value = 1.0;
            u.uAoIntensity.value = aoCtx.intensity ?? 0.42;
            u.uCamNear.value = aoCtx.camera.near;
            u.uCamFar.value = aoCtx.camera.far;
          } catch {
            u.uAoEnabled.value = 0.0;
          } finally {
            aoCtx.scene.overrideMaterial = prevOverride;
            renderer.setRenderTarget(prevRT);
            renderer.shadowMap.autoUpdate = prevShadow;
          }
        }
      } else {
        u.uAoEnabled.value = 0.0;
      }
      composer.render();
    },
    setSunShafts(screenX: number, screenY: number, strength: number, col?: THREE.Color) {
      u.uSunScreen.value.set(screenX, screenY);
      u.uSunShaft.value = strength;
      if (col) u.uSunCol.value.set(col.r, col.g, col.b);
    },
    setColorGrade(nightK: number, duskMix: number) {
      const warm = 0.03 + 0.05 * duskMix * (1 - nightK);
      u.hiTint.value.set(1.0 + warm, 1.0 + warm * 0.25, 1.0 - warm * 0.85);
      u.shadowTint.value.set(0.97 - 0.03 * nightK, 0.99 - 0.01 * nightK, 1.03 + 0.05 * nightK);
      u.saturation.value = 1.10 + 0.06 * duskMix - 0.04 * nightK;
    },
    setSize(w: number, h: number, dpr: number) {
      curW = w;
      curH = h;
      curDpr = dpr;
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      u.aspect.value = w / Math.max(1, h);
      if (fxaaPass) {
        const res = fxaaPass.material.uniforms['resolution'];
        if (res) res.value.set(1 / Math.max(1, w * dpr), 1 / Math.max(1, h * dpr));
      }
      if (depthRT) ensureDepthRT(w, h, dpr);
    },
    dispose() {
      composer.dispose();
      rt.dispose();
      bloom.dispose();
      grade.dispose();
      fxaaPass?.dispose();
      smaaPass?.dispose();
      depthRT?.depthTexture?.dispose();
      depthRT?.dispose();
      depthMat?.dispose();
    },
  };
}
