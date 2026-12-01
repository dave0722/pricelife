/**
 * Road to Riches: the road (and the sky route) as a fixed world-space path (David, Nov 28 12:12 PM: "fast enough to
 * reveal the turns and hills, not a stack moving background").
 *
 * The path is defined by distance travelled: heading Θ(u) and grade g(u) are fixed smooth functions of u = s / L, where L
 * is the distance one 8 s drive covers at this ride's drive speed. So every ride sweeps through about one real turn
 * (highway-like radii, ~L/2 or more) and one hill per drive, and the shape never wobbles in place: a turn you see coming
 * is the turn you drive through.
 *
 * Everything in the scene stays laid out in flat "road space" (x = lateral, z = -distance ahead of the ride), so coin
 * pickup and steering are unchanged. Each frame we sample the path relative to the ride (position + heading, ride at the
 * origin heading -Z) into a small table; the vertex shaders (bend()) and the JS helper below map flat points onto it.
 */

/** shortest wavelength (m) of the path: with the heading swing in scene.ts that is a >= 150 m turn radius for every ride, however slow */
export const PATH_MIN_L = 250;
export const PATH_N = 160; // samples in the table
export const PATH_BEHIND = 24; // samples behind the ride (the camera / road behind it)

export interface PathShape { /** metres per path unit (one drive) */ L: number; /** heading swing (rad) */ head: number; /** max grade */ grade: number; /** flight: the world stays flat, the route climbs / dives instead */ fly: boolean; }

const TAU = Math.PI * 2;
// one gentle left/right swing per ~1.8 drives plus a slower drift: each 8 s drive sees a turn in, a turn out or an S
export function headingAt(u: number, A: number): number { return A * (0.78 * Math.sin(TAU * 0.55 * u + 0.4) + 0.22 * Math.sin(TAU * 1.15 * u + 2.1)); }
/** d heading / du (rad per drive) */
export function headingRate(u: number, A: number): number { return A * TAU * (0.78 * 0.55 * Math.cos(TAU * 0.55 * u + 0.4) + 0.22 * 1.15 * Math.cos(TAU * 1.15 * u + 2.1)); }
const HF = 0.62, HF2 = 1.4;
/** grade (rise per metre) */
export function gradeAt(u: number, G: number): number { return G * (0.8 * Math.sin(TAU * HF * u + 1.3) + 0.2 * Math.sin(TAU * HF2 * u + 0.2)); }
/** elevation (m) = ∫ grade ds */
export function elevAt(u: number, G: number, L: number): number { return -G * L * ((0.8 / (TAU * HF)) * Math.cos(TAU * HF * u + 1.3) + (0.2 / (TAU * HF2)) * Math.cos(TAU * HF2 * u + 0.2)); }

/**
 * Fill `out` (PATH_N x RGBA: centre x, centre y, centre z, heading) for the ride at path position u0. Returns the sample
 * spacing (m). Ground: y follows the road's elevation (the ride and camera pitch with the grade under them). Flight: the
 * world below stays flat (y = 0); the climb / dive of the route is reported by routeY().
 */
export function fillPath(out: Float32Array, u0: number, s: PathShape): number {
  const d = Math.max(1.5, Math.min(26, s.L / 34)); const sub = 3; const h = d / sub;
  const th0 = headingAt(u0, s.head); const e0 = s.fly ? 0 : elevAt(u0, s.grade, s.L);
  const set = (i: number, x: number, z: number, a: number) => {
    const o = i * 4; const u = u0 + a / s.L;
    out[o] = x; out[o + 1] = s.fly ? 0 : elevAt(u, s.grade, s.L) - e0; out[o + 2] = z; out[o + 3] = headingAt(u, s.head) - th0;
  };
  // forward from the ride, then backward, integrating the heading (midpoint rule, 3 sub-steps per sample)
  let x = 0, z = 0; set(PATH_BEHIND, 0, 0, 0);
  for (let i = PATH_BEHIND + 1; i < PATH_N; i++) {
    for (let k = 0; k < sub; k++) { const a = (i - PATH_BEHIND - 1) * d + (k + 0.5) * h; const th = headingAt(u0 + a / s.L, s.head) - th0; x += Math.sin(th) * h; z -= Math.cos(th) * h; }
    set(i, x, z, (i - PATH_BEHIND) * d);
  }
  x = 0; z = 0;
  for (let i = PATH_BEHIND - 1; i >= 0; i--) {
    for (let k = 0; k < sub; k++) { const a = -((PATH_BEHIND - 1 - i) * d + (k + 0.5) * h); const th = headingAt(u0 + a / s.L, s.head) - th0; x -= Math.sin(th) * h; z += Math.cos(th) * h; }
    set(i, x, z, (i - PATH_BEHIND) * d);
  }
  return d;
}

/** the flat road-space point (x lateral, y up, a metres ahead) on the path: same maths as the GLSL bend() */
export function pathPoint(tab: Float32Array, d: number, a: number, x: number, y: number, out: { x: number; y: number; z: number }) {
  const u = a / d + PATH_BEHIND; const un = Math.max(0, Math.min(PATH_N - 1, u)); const i0 = Math.min(Math.floor(un), PATH_N - 2); const f = un - i0;
  const o0 = i0 * 4, o1 = o0 + 4; const m = (k: number) => tab[o0 + k] + (tab[o1 + k] - tab[o0 + k]) * f;
  const cx = m(0), cy = m(1), cz = m(2), th = m(3); const ex = (u - un) * d;
  out.x = cx + Math.sin(th) * ex + Math.cos(th) * x; out.y = cy + y; out.z = cz - Math.cos(th) * ex + Math.sin(th) * x;
  return out;
}
/** relative heading (rad) of the path `a` metres ahead */
export function pathHeading(tab: Float32Array, d: number, a: number): number {
  const u = Math.max(0, Math.min(PATH_N - 1, a / d + PATH_BEHIND)); const i0 = Math.min(Math.floor(u), PATH_N - 2); const f = u - i0;
  return tab[i0 * 4 + 3] + (tab[i0 * 4 + 7] - tab[i0 * 4 + 3]) * f;
}

/** GLSL twin of pathPoint (needs: uniform sampler2D bendTex; uniform float bendD;) */
export const BEND_GLSL = `uniform sampler2D bendTex; uniform float bendD;
vec3 bend(vec3 w){ float u = -w.z / bendD + ${PATH_BEHIND}.0; float un = clamp(u, 0.0, ${PATH_N - 1}.0); float i0 = min(floor(un), ${PATH_N - 2}.0); float f = un - i0;
  vec4 p = mix(texelFetch(bendTex, ivec2(int(i0), 0), 0), texelFetch(bendTex, ivec2(int(i0) + 1, 0), 0), f); float ex = (u - un) * bendD;
  float s = sin(p.w), c = cos(p.w); return vec3(p.x + s * ex + c * w.x, p.y + w.y, p.z - c * ex + s * w.x); }
float bendHead(float z){ float u = clamp(-z / bendD + ${PATH_BEHIND}.0, 0.0, ${PATH_N - 1}.0); float i0 = min(floor(u), ${PATH_N - 2}.0);
  return mix(texelFetch(bendTex, ivec2(int(i0), 0), 0).w, texelFetch(bendTex, ivec2(int(i0) + 1, 0), 0).w, u - i0); }
// a rigid prop (house, tower, gantry, lamp, tree): its centre c sits on the path and the whole piece turns with the road's heading
// there, so big buildings are never sheared or stretched by a curve (only the long rails / kerbs bend vertex by vertex)
vec3 bendRigid(vec3 w, vec3 c){ vec3 b = bend(c); float h = bendHead(c.z); float cs = cos(h), sn = sin(h); vec3 d = w - c; float f = -d.z;
  return vec3(b.x + cs * d.x + sn * f, b.y + d.y, b.z + sn * d.x - cs * f); }
`;
