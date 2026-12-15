/**
 * Road to Riches graphics tier (David Nov 28 2026): Low / Medium / High / Ultra on top of the existing Effects quality
 * setting ('auto' | 'ultra' | 'high' | 'medium' | 'low' | 'off'). Auto detects the device; the runtime frame-rate
 * governor in scene.ts still steps things down (shadow, resolution, post) if a device cannot hold the frame rate.
 *
 *  low     direct render, no post, no shadow, 900x1600 plates, 1.25x pixel ratio, 30 fps, glTF props within 260 m
 *  medium  post (bloom + grade + vignette, 2x MSAA), blob shadow, 1.5x pixel ratio, 30 fps, props within 420 m
 *  high    post (2x MSAA), ride shadow (1024), 2x pixel ratio, 60 fps cap, props within 620 m
 *  ultra   post (4x MSAA, half-res bloom), ride shadow (2048), 2.5x pixel ratio, 60 fps cap, props within 1000 m
 *
 * 3D upgrade (Nov 30): pixel ratio is the biggest GPU cost on a phone (fill rate grows with its square) and the world's
 * detailed glTF props (trees ~1-2k triangles each) were placed out to 800-1000 m on every tier; past `detail` metres
 * the world now draws cheap procedural stand-ins (lo trees), and bloom runs at quarter resolution below Ultra.
 */
export type RoadTier = 'low' | 'medium' | 'high' | 'ultra';
export interface RoadTierConfig { tier: RoadTier; fps: number; maxDpr: number; hd: boolean; post: boolean; msaa: number; shadow: number; /** m ahead the detailed glTF props reach */ detail: number; /** bloom buffer = drawing buffer / bloomDiv */ bloomDiv: number }

export const TIER_CONFIG: Record<RoadTier, Omit<RoadTierConfig, 'tier' | 'hd'>> = {
  low: { fps: 30, maxDpr: 1.25, post: false, msaa: 0, shadow: 0, detail: 260, bloomDiv: 4 },
  medium: { fps: 30, maxDpr: 1.5, post: true, msaa: 2, shadow: 0, detail: 420, bloomDiv: 4 },
  high: { fps: 60, maxDpr: 2, post: true, msaa: 2, shadow: 1024, detail: 720, bloomDiv: 4 },
  // Maximum preset: intentionally opt-in through the new-player default / Settings. The runtime governor can
  // still reduce resolution and effects when a device cannot sustain the target frame rate.
  ultra: { fps: 60, maxDpr: 2.5, post: true, msaa: 4, shadow: 2048, detail: 1250, bloomDiv: 2 },
};

export interface DeviceHints { deviceMemory?: number; hardwareConcurrency?: number; saveData?: boolean }

/** The tier Auto picks. Never Ultra (that is opt-in).
 * iOS Safari reports no deviceMemory. Almost every iPhone reports 6 cores, including older ones that cannot hold High
 * (2× DPR, 60 fps, ride shadows). When memory is unknown, Auto stays at Medium; High and Ultra remain an explicit pick.
 */
export function detectTier(h: DeviceHints): RoadTier {
  const cores = h.hardwareConcurrency ?? 4;
  const mem = h.deviceMemory;
  if (h.saveData || (mem != null && mem < 4) || cores <= 4) return 'low';
  if (mem == null) return 'medium';
  if (mem >= 6 && cores >= 6) return 'high';
  return 'medium';
}

/** Setting -> tier ('off' keeps the road on the low tier: the 3D itself is not disabled by that setting). */
export function roadTier(setting: string, h: DeviceHints, runtimeLow = false): RoadTier {
  if (setting === 'ultra' || setting === 'high' || setting === 'medium' || setting === 'low') return setting;
  if (setting === 'off') return 'low';
  let t = detectTier(h);
  // phones (David 12/15): deviceMemory <= 4, or a touch screen with a small viewport, defaults to Medium at most
  try { if (typeof matchMedia !== 'undefined' && (t === 'high' || t === 'ultra') && ((h.deviceMemory != null && h.deviceMemory <= 4) || (matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) <= 500))) t = 'medium'; } catch { /* ignore */ }
  return runtimeLow ? 'low' : t;
}

export function tierConfig(tier: RoadTier, h: DeviceHints, explicit: boolean): RoadTierConfig {
  // low-memory / Save-Data devices keep the small plates even if Auto picked them (an explicit pick above Low is honoured)
  const hd = tier !== 'low' || (explicit ? false : !(h.saveData || (h.deviceMemory != null && h.deviceMemory < 4)));
  return { tier, hd, ...TIER_CONFIG[tier] };
}

/** The tier config RoadScreen opens with for this device and Effects setting (also used to prefetch the right plate size). */
export function roadConfigFor(quality: string, forced?: string | null): RoadTierConfig {
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const hints: DeviceHints = { deviceMemory: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined, hardwareConcurrency: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : undefined, saveData: !!nav.connection?.saveData };
  const setting = forced && ['low', 'medium', 'high', 'ultra'].includes(forced) ? forced : quality;
  return tierConfig(roadTier(setting, hints), hints, setting !== 'auto');
}
