/**
 * Open World post-processing (Phase 1 realism pass):
 * - Same proven HalfFloat + optional MSAA + UnrealBloomPass pipeline as Road to Riches (blankGuard-safe on mobile).
 * - Optional half-res Screen-Space AO (High/Ultra tier only, depth-only pass + 8-tap horizon AO in composite).
 * - Optional fake volumetric sun shafts / light glow (High/Ultra tier only, 8-tap radial sun-ray gather in composite).
 * - Light filmic color grade + subtle LUT-style S-curve (all post tiers).
 * Every high-tier effect toggles cleanly at runtime for the dynamic quality governor.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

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
      // Interleaved gradient noise angle per pixel so 8 taps look smooth without banding
      float ang = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
      float s = sin(ang), cs = cos(ang);
      mat2 rot = mat2(cs, -s, s, cs);
      // Perspective-scaled radius in UV space, clamped so distant silhouettes never halo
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
        // Count only nearby occluders (0.12 m .. 2.8 m in front of center)
        float rangeCheck = smoothstep(3.2, 0.4, abs(dz));
        occ += step(0.10, dz) * rangeCheck;
      }
      float distFade = 1.0 - smoothstep(65.0, 155.0, centerZ);
      float ao = 1.0 - (occ / 8.0) * uAoIntensity * distFade;
      return clamp(ao, 0.52, 1.0);
    }

    vec3 computeSunShafts(vec2 uv) {
      vec2 delta = (uSunScreen - uv) * 0.095;
      // Limit max step so off-screen sun never stretches streaks excessively
      float len = length(delta);
      if (len > 0.045) delta *= (0.045 / len);
      vec2 p = uv;
      float decay = 1.0;
      float accum = 0.0;
      for (int i = 0; i < 8; i++) {
        p += delta;
        vec3 sc = texture2D(tDiffuse, clamp(p, vec2(0.002), vec2(0.998))).rgb;
        float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
        // Only bright sky / horizon pixels cast volumetric shafts
        accum += smoothstep(0.66, 1.08, lum) * decay;
        decay *= 0.84;
      }
      float distToSun = length((uv - uSunScreen) * vec2(aspect, 1.0));
      float radialFalloff = exp(-distToSun * 1.45);
      return uSunCol * (accum * 0.085) * radialFalloff * uSunShaft;
    }

    void main() {
      vec3 c = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0));
      c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)) * exposure;

      // High-tier half-res Screen-Space AO
      if (uAoEnabled > 0.5) {
        c *= computeSsao(vUv);
      }

      // High-tier fake volumetric sun shafts / light glow
      if (uSunShaft > 0.005) {
        c += computeSunShafts(vUv);
      }

      // Khronos PBR Neutral highlight shoulder (smooth filmic roll-off)
      {
        float pk = max(c.r, max(c.g, c.b));
        const float ks = 0.90;
        if (pk > ks) {
          float np = 1.0 - (1.0 - ks) * (1.0 - ks) / (pk + 1.0 - 2.0 * ks);
          c *= np / pk;
          float gw = 1.0 - 1.0 / (0.15 * (pk - np) + 1.0);
          c = mix(c, vec3(np), gw);
        }
      }

      // Subtle LUT-style filmic S-curve + split toning (cool shadows, warm highlights)
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = mix(vec3(l), c, saturation);
      c = mix(c * shadowTint, c * hiTint, smoothstep(0.06, 0.62, l));
      vec3 g = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2));
      // Gentle S-curve LUT blend (preserves shadow detail while adding crisp midtone pop)
      vec3 scurve = g * g * (3.0 - 2.0 * g);
      g = mix(g, scurve, 0.14);
      g = clamp((g - 0.48) * contrast + 0.48, 0.0, 1.0);
      c = pow(g, vec3(2.2));

      // Soft oval vignette
      vec2 d = (vUv - 0.5) * vec2(aspect * 1.6, 1.0);
      c *= 1.0 - vignette * smoothstep(0.28, 0.88, dot(d, d) * 1.55);

      gl_FragColor = vec4(c, 1.0);
      #include <colorspace_fragment>
    }
  `,
};

export interface WorldPostOpts {
  msaa?: number;
  bloomDiv?: number;
  enableDepthAo?: boolean;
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
  composer.addPass(bloom);
  const grade = new ShaderPass(WorldGradeShader);
  composer.addPass(grade);
  grade.material.toneMapped = false;
  const u = grade.material.uniforms;

  // Half-res depth target for High/Ultra Screen-Space AO (created lazily only if requested)
  let depthRT: THREE.WebGLRenderTarget | null = null;
  let depthMat: THREE.MeshDepthMaterial | null = null;
  let depthW = 0, depthH = 0;

  function ensureDepthRT(w: number, h: number, dpr: number) {
    const nw = Math.max(128, Math.min(640, Math.round(w * dpr * 0.5)));
    const nh = Math.max(96, Math.min(480, Math.round(h * dpr * 0.5)));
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
    render(aoCtx?: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; enabled: boolean }) {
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
      // Subtle time-of-day LUT shift: warm golden highlights at dusk, crisp cool shadows at night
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
      if (depthRT) ensureDepthRT(w, h, dpr);
    },
    dispose() {
      composer.dispose();
      rt.dispose();
      bloom.dispose();
      grade.dispose();
      depthRT?.depthTexture?.dispose();
      depthRT?.dispose();
      depthMat?.dispose();
    },
  };
}
