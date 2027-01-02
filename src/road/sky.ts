/**
 * THE SKY DOME (David, Nov 25 2026 4:09 PM: "make the horizon detailed and realistic"). One camera-centred sphere drawn
 * first, whatever you ride, on the ground and in flight: a per-zone sunset / night gradient, a sun glow with a hot
 * core, two layers of drifting volumetric-looking clouds (fbm, lit from the sun side), two ranges of distant
 * silhouetted mountains or islands, a distant city skyline with lit windows and blinking tower lights, and stars. Below
 * the horizon it is the zone's haze colour, which is also the fog colour, so the far ground / sea dissolve into the sky
 * with no hard line. Procedural shader code written for this project: no third-party art. One draw call.
 */
import * as THREE from 'three';

export interface SkyZone {
  zenith: number; mid: number; haze: number; sun: number; sunEl: number; sunAz: number;
  clouds: number; mountains: number; mtnCol: number; islands: number; city: number; stars: number;
}
/** per zone: colours (sRGB hex), sun elevation / azimuth (rad, 0 = straight ahead), and how much of each layer */
export const SKY_ZONES: Record<string, SkyZone> = {
  backroads: { zenith: 0x071024, mid: 0x162544, haze: 0x3b3d58, sun: 0xffa868, sunEl: 0.02, sunAz: -0.35, clouds: 0.28, mountains: 0.78, mtnCol: 0x0f192c, islands: 0, city: 0.0, stars: 0.72 },
  'road-town': { zenith: 0x09132e, mid: 0x1f305c, haze: 0x64547e, sun: 0xffa870, sunEl: 0.035, sunAz: -0.35, clouds: 0.32, mountains: 0.75, mtnCol: 0x131d38, islands: 0, city: 0.12, stars: 0.35 },
  suburbs: { zenith: 0x0a1430, mid: 0x243462, haze: 0x6e5c86, sun: 0xffb076, sunEl: 0.04, sunAz: 0.45, clouds: 0.34, mountains: 0.65, mtnCol: 0x15203a, islands: 0, city: 0.18, stars: 0.25 },
  coast: { zenith: 0x0c1838, mid: 0x2a3b6e, haze: 0x9e6a7c, sun: 0xffb46a, sunEl: 0.05, sunAz: 0.55, clouds: 0.38, mountains: 0.55, mtnCol: 0x1a203e, islands: 0.6, city: 0.55, stars: 0.15 },
  uptown: { zenith: 0x060b1c, mid: 0x142042, haze: 0x303b66, sun: 0x90a8d8, sunEl: 0.02, sunAz: -0.5, clouds: 0.18, mountains: 0.35, mtnCol: 0x0d152c, islands: 0, city: 0.95, stars: 0.65 },
  'road-city': { zenith: 0x040710, mid: 0x0a1226, haze: 0x16223c, sun: 0x6078a8, sunEl: -0.04, sunAz: 0.3, clouds: 0.14, mountains: 0.16, mtnCol: 0x091020, islands: 0, city: 1.0, stars: 0.90 },
  checkpoint: { zenith: 0x0a0824, mid: 0x341a58, haze: 0x8a4a80, sun: 0xffb05a, sunEl: 0.01, sunAz: -0.3, clouds: 0.35, mountains: 0.3, mtnCol: 0x1a1234, islands: 0, city: 0.9, stars: 0.0 },
  'mansion-menu': { zenith: 0x0c0d30, mid: 0x3a2266, haze: 0xb0688a, sun: 0xffbe72, sunEl: 0.05, sunAz: 0.45, clouds: 0.6, mountains: 1, mtnCol: 0x1d1840, islands: 0, city: 0.2, stars: 0.0 },
  island: { zenith: 0x0e1240, mid: 0x5a3480, haze: 0xe8907a, sun: 0xffc070, sunEl: 0.06, sunAz: 0.25, clouds: 0.7, mountains: 0.25, mtnCol: 0x2a1c44, islands: 1, city: 0.25, stars: 0.0 },
  riches: { zenith: 0x120c2a, mid: 0x5a2a5a, haze: 0xe0a070, sun: 0xffd27a, sunEl: 0.07, sunAz: -0.2, clouds: 0.55, mountains: 0.6, mtnCol: 0x2a1a34, islands: 0.5, city: 0.6, stars: 0.0 },
};

const VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const FS = `uniform vec3 zenith; uniform vec3 mid; uniform vec3 haze; uniform vec3 sunCol; uniform vec3 sunDir; uniform vec3 mtnCol;
uniform float clouds; uniform float mountains; uniform float islands; uniform float city; uniform float stars; uniform float time; uniform float hz; varying vec3 vDir;
float h11(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * n2(p); p = p * 2.02 + 7.3; a *= 0.5; } return v; }
float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(h11(i), h11(i + 1.0), f); }
float ridge(float az, float s, float o){ return n1(az * s + o) * 0.6 + n1(az * s * 2.3 + o * 1.7) * 0.28 + n1(az * s * 6.1 + o) * 0.12; }
void main(){
  vec3 d = normalize(vDir); float el = d.y - hz; float az = atan(d.x, -d.z);
  // gradient: haze at the horizon (= the fog colour), through the sunset band to the night zenith
  float up = max(el, 0.0);
  vec3 col = mix(haze, mid, smoothstep(0.0, 0.16, up)); col = mix(col, zenith, smoothstep(0.12, 0.75, up));
  float sd = max(dot(d, sunDir), 0.0);
  col += sunCol * (pow(sd, 6.0) * 0.45 + pow(sd, 48.0) * 0.6) * (1.0 - smoothstep(0.0, 0.5, up) * 0.6);
  // stars (fade out near the horizon glow)
  if (stars > 0.0 && up > 0.12) { vec2 sc = vec2(az * 260.0, up * 260.0); float s = h21(floor(sc)); float tw = 0.6 + 0.4 * sin(time * (1.0 + s * 3.0) + s * 50.0);
    col += vec3(0.9, 0.9, 1.0) * step(0.994, s) * (1.0 - smoothstep(0.0, 0.45, length(fract(sc) - 0.5))) * tw * stars * smoothstep(0.12, 0.4, up); }
  // the sun disc just above / at the horizon
  col += sunCol * smoothstep(0.9993, 0.9997, sd) * 2.5;
  // two cloud layers on a plane above you, lit from the sun side, thinning toward the zenith and the horizon
  if (clouds > 0.0 && el > -0.02) {
    vec2 uv = d.xz / (max(el, 0.0) + 0.06);
    float c1 = fbm(uv * 0.55 + vec2(time * 0.008, time * 0.003));
    float c2 = fbm(uv * 1.3 + vec2(-time * 0.012, 4.0));
    float m1 = smoothstep(0.62 - clouds * 0.2, 0.95, c1), m2 = smoothstep(0.66 - clouds * 0.18, 1.0, c2) * 0.7;
    float fade = smoothstep(-0.01, 0.05, el) * (1.0 - smoothstep(0.35, 0.8, up));
    float lit = pow(sd, 3.0);
    vec3 cdark = mix(zenith, mid, 0.55) * 0.8; vec3 clit = mix(mid, sunCol, 0.75) * 1.15;
    vec3 ccol = mix(cdark, clit, clamp(lit * 1.4 + (c1 - 0.6) * 0.8, 0.0, 1.0));
    col = mix(col, ccol, m1 * fade * 0.42); col = mix(col, ccol * 1.08 + sunCol * 0.08 * lit, m2 * fade * 0.28);
  }
  // distant mountain ranges (far one hazier), islands as low separated humps on the sea
  float far = ridge(az, 3.0, 11.0) * 0.07 * mountains + 0.004;
  float near = (ridge(az, 5.5, 3.0) - 0.25) * 0.075 * mountains;
  float isl = max(0.0, n1(az * 9.0 + 2.0) - 0.55) * 0.09 * islands + max(0.0, n1(az * 17.0 + 5.0) - 0.62) * 0.06 * islands;
  vec3 hazed = mix(mtnCol, haze, 0.55);
  if (mountains > 0.0 && el < far && el > -0.002) col = mix(col, hazed + sunCol * 0.05 * pow(sd, 4.0), 0.9 * smoothstep(-0.002, 0.004, el));
  if (mountains > 0.0 && el < near && el > -0.002) col = mix(col, mix(mtnCol, haze, 0.32), 0.95);
  if (islands > 0.0 && el < isl && el > -0.002) { col = mix(col, mix(mtnCol, haze, 0.25), 0.95); col += vec3(1.0, 0.7, 0.4) * step(0.985, h21(floor(vec2(az * 900.0, el * 900.0)))) * 0.8; }
  // the distant city skyline with lit windows and blinking red tower lights (densest straight ahead)
  if (city > 0.0) {
    float cellW = 0.012; float ci = floor(az / cellW); float hb = h21(vec2(ci, 3.0));
    float dens = city * smoothstep(1.6, 0.0, abs(az)) ; float bh = (0.004 + pow(hb, 3.0) * 0.06) * step(0.25, hb) * dens;
    if (el < bh && el > -0.002) {
      vec3 bc = mix(mtnCol * 0.6, haze, 0.35);
      vec2 w = vec2(az / cellW * 6.0, el * 900.0); float on = step(0.6, h21(floor(w) + ci)) * step(0.3, fract(w.x)) * step(0.35, fract(w.y));
      bc += vec3(1.0, 0.78, 0.5) * on * 0.9 * (0.7 + 0.3 * h21(floor(w) * 1.3));
      col = bc;
      if (bh > 0.03 && el > bh - 0.0025 && fract(az / cellW) > 0.42 && fract(az / cellW) < 0.58) col += vec3(1.0, 0.1, 0.15) * 2.0 * step(0.5, fract(time * 0.5 + hb * 7.0));
    }
  }
  // haze over the horizon line, and below it the fog colour
  col = mix(col, haze, (1.0 - smoothstep(-0.01, 0.025, el)) * 0.85);
  if (el < -0.01) col = haze;
  // smooth triangular screen-space dithering eliminates 8-bit dark sky color banding
  float dither = (h21(gl_FragCoord.xy) + h21(gl_FragCoord.xy + 17.3) - 1.0) * (1.25 / 255.0);
  col = max(vec3(0.0), col + dither);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function createSky() {
  const u = {
    zenith: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, haze: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() },
    sunDir: { value: new THREE.Vector3(0, 0.05, -1) }, mtnCol: { value: new THREE.Color() },
    clouds: { value: 0.5 }, mountains: { value: 0.5 }, islands: { value: 0 }, city: { value: 0.5 }, stars: { value: 0.5 }, time: { value: 0 }, hz: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), mat); mesh.frustumCulled = false; mesh.renderOrder = -10;
  const hazeColor = new THREE.Color();
  function setZone(name: string) {
    const z = SKY_ZONES[name] ?? SKY_ZONES['road-town'];
    u.zenith.value.setHex(z.zenith); u.mid.value.setHex(z.mid); u.haze.value.setHex(z.haze); u.sunCol.value.setHex(z.sun); u.mtnCol.value.setHex(z.mtnCol);
    u.sunDir.value.set(Math.sin(z.sunAz) * Math.cos(z.sunEl), Math.sin(z.sunEl), -Math.cos(z.sunAz) * Math.cos(z.sunEl)).normalize();
    u.clouds.value = z.clouds; u.mountains.value = z.mountains; u.islands.value = z.islands; u.city.value = z.city; u.stars.value = z.stars;
    hazeColor.setHex(z.haze);
  }
  setZone('road-town');
  return {
    mesh, setZone, hazeColor, sunDir: u.sunDir.value, sunColor: u.sunCol.value,
    /** follow the camera; `dip` lowers the horizon a little when you fly high (the Earth's horizon drops below eye level) */
    update(cam: THREE.Camera, t: number, dip = 0) { mesh.position.copy(cam.position); u.time.value = t; u.hz.value = -dip; },
  };
}
export type RoadSky = ReturnType<typeof createSky>;
