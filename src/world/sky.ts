/**
 * PRICELIFE WORLD clock + lighting curve (David t918u): one continuous day. A configurable world clock (default: one in-game
 * day = 30 real minutes) drives the sun's path, its colour, sky scattering, hemisphere / IBL levels, fog, exposure and a
 * 0..1 `night` factor that fades streetlights, windows, neon, stars and vehicle lights. Pure functions (unit-tested).
 *
 * Lighting fix (t918u #1): the old "day" preset stacked sun 3.4 + hemisphere 0.8 + IBL 0.85 under ACES at 0.9, which blew
 * the albedo of every pale facade into white. The budget below keeps the sun the key light (~2.4), fill light low (hemi
 * ~0.3, IBL ~0.45) so shadows keep shape, and exposure moderate so ACES' shoulder is not doing all the work.
 */
export const DAY_MINUTES_DEFAULT = 30;
export const CLOCK_KEY = 'pricelife.world.clock.v1';
const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mixN = (a: number, b: number, t: number) => a + (b - a) * t;
type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mixC = (a: RGB, b: RGB, t: number): RGB => [mixN(a[0], b[0], t), mixN(a[1], b[1], t), mixN(a[2], b[2], t)];

/** advance an hour value by real seconds at the given day length (minutes per in-game day) */
export function advanceHour(hour: number, realSec: number, dayMinutes = DAY_MINUTES_DEFAULT): number {
  const h = hour + (realSec / (Math.max(0.05, dayMinutes) * 60)) * 24; return ((h % 24) + 24) % 24;
}
export function clockLabel(hour: number): string { const h = Math.floor(hour) % 24, m = Math.floor((hour % 1) * 60); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; }
export type Phase = 'Pre-dawn' | 'Sunrise' | 'Morning' | 'Midday' | 'Afternoon' | 'Sunset' | 'Dusk' | 'Night';
export function phaseOf(h: number): Phase {
  return h < 5 ? 'Night' : h < 6 ? 'Pre-dawn' : h < 7.2 ? 'Sunrise' : h < 11 ? 'Morning' : h < 14 ? 'Midday' : h < 17.6 ? 'Afternoon' : h < 19 ? 'Sunset' : h < 20.2 ? 'Dusk' : 'Night';
}
/** sun elevation (deg) over the day: rises ~6:15, sets ~18:45, peaks ~62 deg at 12:30 */
export function sunElevation(h: number): number { const x = (h - 6.25) / 12.5; return x >= 0 && x <= 1 ? Math.sin(x * Math.PI) * 62 : -Math.sin(((x < 0 ? x + 2 : x) - 1) * Math.PI) * 30 - 0; }
export interface Light {
  elev: number; az: number; night: number; day: number;
  sun: RGB; sunI: number; moonI: number; hemiSky: RGB; hemiGround: RGB; hemiI: number; env: number; exposure: number;
  fog: RGB; fogNear: number; turbidity: number; rayleigh: number; mie: number; stars: number; bloom: number;
}
export function lightingAt(h: number): Light {
  const elev = sunElevation(h); const az = -115 + (h - 12.5) * 14;
  const day = smooth(-4, 18, elev); const high = smooth(2, 38, elev); const night = 1 - smooth(-8, 10, elev);
  const golden = day * (1 - high);
  const sun = mixC(hex('#ff9a55'), hex('#ffe9cc'), high); // gfx upgrade: warm natural sunlight even at midday
  const sunI = elev > -1 ? 0.15 + 2.25 * smooth(-1, 28, elev) : 0;
  const moonI = 0.88 * night; // crisp moonlight keeps streets, buildings & mountain silhouette readable under a true black night sky
  const hemiSky = mixC(mixC(hex('#141b2e'), hex('#e3a58b'), golden * 0.7), hex('#a6bfe2'), high);
  const hemiGround = mixC(hex('#0e111b'), hex('#4b3f2c'), day);
  const hemiI = 0.24 + 0.2 * day + 0.24 * night; // gfx upgrade: a touch more sky fill so shadows never crush to black
  const env = 0.34 + 0.18 * day; // keep night IBL strong so wet puddles & clearcoat cars reflect city lights
  const exposure = mixN(0.92, 0.76, day) + golden * 0.05;
  const fog = mixC(mixC(hex('#020306'), hex('#d29a86'), golden * 0.9 + (1 - high) * day * 0.1), hex('#86a9cf'), high); // t1208u: clearer azure daytime haze instead of a washed-out white horizon
  return { elev, az, night, day, sun, sunI, moonI, hemiSky, hemiGround, hemiI, env, exposure, fog, fogNear: mixN(140, 260, day), // gfx upgrade: earlier atmospheric depth fade toward the horizon
    turbidity: mixN(2.2, 5.5, golden), rayleigh: mixN(0.9, 2.6, golden) * (night > 0.9 ? 0.4 : 1), mie: 0.004 + golden * 0.004, stars: smooth(0.55, 1, night), bloom: 0.12 + 0.16 * night };
}
/** the old 3-step toggle maps onto clock hours */
export const TOD_HOUR = { day: 13, sunset: 18.4, night: 22.5 } as const;
export function readClock(nowMs: number, fallback = 9): number {
  try { const s = JSON.parse(globalThis.localStorage?.getItem(CLOCK_KEY) ?? 'null'); if (s && Number.isFinite(s.hour)) return ((s.hour % 24) + 24) % 24; } catch { /* first visit */ }
  void nowMs; return fallback;
}
export function saveClock(hour: number): void { try { globalThis.localStorage?.setItem(CLOCK_KEY, JSON.stringify({ hour, at: Date.now() })); } catch { /* private mode */ } }
