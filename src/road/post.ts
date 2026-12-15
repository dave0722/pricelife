/**
 * Road to Riches post-processing (the "paid game" look, David Nov 28 2026). The frame is drawn exactly as the direct
 * path draws it (same tone mapping, sRGB encoding and fog order, so the painted plates and the art keep their colours)
 * but into a half-float 4x MSAA target, so the un-tone-mapped neon (edge lines, lamp heads, coins, sparks, glows) keeps
 * its values over 1.0. Only those bloom (threshold 1.0: the plates and lit surfaces never exceed it, so the bloom is
 * selective for free); then one full-screen pass rolls the hot highlights off to white, applies a light colour grade
 * (contrast, saturation, cool shadows / warm highlights) and a soft vignette.
 * Only the full-effects tier uses it; low tier / slow devices keep the direct render path (scene.ts).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

class DrawPass extends Pass {
  constructor(private draw: () => void) { super(); this.needsSwap = false; }
  render(renderer: THREE.WebGLRenderer, _w: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.draw();
  }
}

const GradeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null }, exposure: { value: 1.0 }, contrast: { value: 1.16 }, saturation: { value: 1.22 },
    vignette: { value: 0.16 }, aspect: { value: 0.46 }, shadowTint: { value: new THREE.Vector3(1.0, 0.99, 1.01) }, hiTint: { value: new THREE.Vector3(1.02, 1.0, 0.98) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float exposure; uniform float contrast; uniform float saturation; uniform float vignette; uniform float aspect; uniform vec3 shadowTint; uniform vec3 hiTint; varying vec2 vUv;
void main(){
  vec3 c = max(texture2D(tDiffuse, vUv).rgb, vec3(0.0)); // sRGB-encoded (may be > 1 where the neon / bloom is hot)
  c = mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)) * exposure; // to linear
  // highlight shoulder (Khronos PBR Neutral's, without its toe): everything under 0.9 passes through untouched,
  // the hot neon / bloom rolls off smoothly toward white instead of clipping
  { float pk = max(c.r, max(c.g, c.b)); const float ks = 0.9;
    if (pk > ks) { float np = 1.0 - (1.0 - ks) * (1.0 - ks) / (pk + 1.0 - 2.0 * ks); c *= np / pk; float gw = 1.0 - 1.0 / (0.15 * (pk - np) + 1.0); c = mix(c, vec3(np), gw); } }
  // grade in display-ish space: a gentle S-curve around mid grey, saturation, split tone
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  c = mix(c * shadowTint, c * hiTint, smoothstep(0.05, 0.6, l));
  // contrast in perceptual (gamma 2.2) space so the dark asphalt keeps its purple instead of crushing to black
  vec3 g = pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); g = clamp((g - 0.45) * contrast + 0.45, 0.0, 1.0); c = pow(g, vec3(2.2));
  // soft vignette (oval to the screen's shape)
  vec2 d = (vUv - 0.5) * vec2(aspect * 1.6, 1.0); c *= 1.0 - vignette * smoothstep(0.25, 0.85, dot(d, d) * 1.6);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};

export interface PostOpts { msaa?: number; /** bloom buffer = drawing buffer / bloomDiv (4 = quarter: a 5-mip blur at half res was the post pass's main cost on phones) */ bloomDiv?: number }
export function createPost(renderer: THREE.WebGLRenderer, draw: () => void, opts: PostOpts = {}) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: renderer.capabilities.isWebGL2 ? (opts.msaa ?? 4) : 0 });
  const composer = new EffectComposer(renderer, rt);
  // draw into both ping-pong targets the way three draws to the screen (renderer tone mapping + sRGB output, fog
  // mixed after encoding as the art was tuned): three only does that for the screen or an XR target, so flag them
  for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.texture.colorSpace = THREE.SRGBColorSpace; (t as any).isXRRenderTarget = true; }
  composer.addPass(new DrawPass(draw));
  // strength / radius / threshold tuned for the neon road: only the un-tone-mapped neon / coins / flames over ~1.0 glow (the painted plates top out just under it)
  const bd = opts.bloomDiv ?? 2; const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / bd, size.y / bd), bd > 2 ? 0.48 : 0.55, bd > 2 ? 0.3 : 0.4, 0.98); // a coarser buffer spreads the same blur wider: a tighter radius keeps the glow restrained
  // UnrealBloomPass always works at half the size it is given (and the composer hands it the full buffer): scale that
  if (bd !== 2) { const bs = bloom.setSize.bind(bloom); bloom.setSize = (w: number, h: number) => bs((w * 2) / bd, (h * 2) / bd); }
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  grade.material.toneMapped = false; // the draw already applied the renderer's tone mapping; this pass only shoulders the HDR neon
  const u = grade.material.uniforms;
  return {
    bloom, grade,
    render() { composer.render(); },
    setSize(w: number, h: number, dpr: number) { composer.setPixelRatio(dpr); composer.setSize(w, h); u.aspect.value = w / Math.max(1, h); },
    dispose() { composer.dispose(); rt.dispose(); bloom.dispose(); grade.dispose(); },
  };
}
