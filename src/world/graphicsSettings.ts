/**
 * Persistent Graphics Quality Profiles for PriceLife Open World & Road to Riches.
 * Supports Auto (GPU probe + short frame-time sample) and Low / Medium / High / Ultra profiles,
 * individual toggles, and 30 / 60 FPS target.
 */
import type * as THREE from 'three';

export type GfxPreset = 'auto' | 'low' | 'medium' | 'high' | 'ultra';
export type ResolvedGfxTier = 'low' | 'medium' | 'high' | 'ultra';
export type TextureQuality = 'low' | 'medium' | 'high';
export type FpsTarget = 30 | 60;
export type AoQuality = 'off' | 'half' | 'high';
export type AaMode = 'off' | 'fxaa' | 'smaa';
export type ReflectionQuality = 'off' | 'env' | 'planar-half' | 'planar-full';

export interface GfxProfileSpec {
  tier: ResolvedGfxTier;
  dprCap: number;
  dprFloor: number;
  shadowMapSize: number;
  shadowDistance: number;
  shadowSkip: number;
  aoQuality: AoQuality;
  bloom: boolean;
  bloomDiv: number;
  aaMode: AaMode;
  msaaSamples: number;
  drawDistance: number;
  lodCullDistance: number;
  foliageDensity: number;
  reflectionQuality: ReflectionQuality;
  postEffects: boolean;
  sunShafts: boolean;
  cars: number;
  peds: number;
  fpsTarget: FpsTarget;
}

export const GFX_PROFILE_SPECS: Record<ResolvedGfxTier, GfxProfileSpec> = {
  low: {
    tier: 'low',
    dprCap: 1.0,
    dprFloor: 0.75,
    shadowMapSize: 0,
    shadowDistance: 0,
    shadowSkip: 4,
    aoQuality: 'off',
    bloom: false,
    bloomDiv: 4,
    aaMode: 'off',
    msaaSamples: 0,
    drawDistance: 1800,
    lodCullDistance: 380,
    foliageDensity: 0.45,
    reflectionQuality: 'off',
    postEffects: false,
    sunShafts: false,
    cars: 10,
    peds: 14,
    fpsTarget: 30,
  },
  medium: {
    tier: 'medium',
    dprCap: 1.35,
    dprFloor: 0.85,
    shadowMapSize: 1024,
    shadowDistance: 52,
    shadowSkip: 2,
    aoQuality: 'off',
    bloom: false,
    bloomDiv: 4,
    aaMode: 'fxaa',
    msaaSamples: 0,
    drawDistance: 2400,
    lodCullDistance: 560,
    foliageDensity: 0.72,
    reflectionQuality: 'env',
    postEffects: true,
    sunShafts: false,
    cars: 16,
    peds: 24,
    fpsTarget: 30,
  },
  high: {
    tier: 'high',
    dprCap: 1.85,
    dprFloor: 1.0,
    shadowMapSize: 2048,
    shadowDistance: 76,
    shadowSkip: 1,
    aoQuality: 'half',
    bloom: true,
    bloomDiv: 4,
    aaMode: 'fxaa',
    msaaSamples: 2,
    drawDistance: 3100,
    lodCullDistance: 840,
    foliageDensity: 1.0,
    reflectionQuality: 'planar-half',
    postEffects: true,
    sunShafts: true,
    cars: 24,
    peds: 38,
    fpsTarget: 60,
  },
  ultra: {
    tier: 'ultra',
    dprCap: 2.5,
    dprFloor: 1.25,
    shadowMapSize: 4096,
    shadowDistance: 110,
    shadowSkip: 1,
    aoQuality: 'high',
    bloom: true,
    bloomDiv: 2,
    aaMode: 'smaa',
    msaaSamples: 4,
    drawDistance: 3800,
    lodCullDistance: 1400,
    foliageDensity: 1.0,
    reflectionQuality: 'planar-full',
    postEffects: true,
    sunShafts: true,
    cars: 38,
    peds: 60,
    fpsTarget: 60,
  },
};

export interface GraphicsSettings {
  preset: GfxPreset;
  shadows: boolean;
  reflections: boolean;
  bloom: boolean;
  ambientOcclusion: boolean;
  antiAliasing: boolean;
  weather: boolean;
  particles: boolean;
  dynamicLighting: boolean;
  textureQuality: TextureQuality;
  fpsTarget: FpsTarget;
}

export interface GpuProbeResult {
  tier: ResolvedGfxTier;
  rendererStr: string;
  maxTextureSize: number;
  isSoftware: boolean;
  isMobile: boolean;
  frameMsMedian: number | null;
  reason: string;
}

const STORAGE_KEY = 'pricelife_gfx_v1';

export const GFX_PRESETS: Record<GfxPreset, GraphicsSettings> = {
  auto: {
    preset: 'auto',
    shadows: true,
    reflections: true,
    bloom: true,
    ambientOcclusion: true,
    antiAliasing: true,
    weather: true,
    particles: true,
    dynamicLighting: true,
    textureQuality: 'high',
    fpsTarget: 60,
  },
  low: {
    preset: 'low',
    shadows: false,
    reflections: false,
    bloom: false,
    ambientOcclusion: false,
    antiAliasing: false,
    weather: false,
    particles: false,
    dynamicLighting: false,
    textureQuality: 'low',
    fpsTarget: 30,
  },
  medium: {
    preset: 'medium',
    shadows: true,
    reflections: true,
    bloom: false,
    ambientOcclusion: false,
    antiAliasing: true,
    weather: true,
    particles: true,
    dynamicLighting: true,
    textureQuality: 'medium',
    fpsTarget: 30,
  },
  high: {
    preset: 'high',
    shadows: true,
    reflections: true,
    bloom: true,
    ambientOcclusion: true,
    antiAliasing: true,
    weather: true,
    particles: true,
    dynamicLighting: true,
    textureQuality: 'high',
    fpsTarget: 60,
  },
  ultra: {
    preset: 'ultra',
    shadows: true,
    reflections: true,
    bloom: true,
    ambientOcclusion: true,
    antiAliasing: true,
    weather: true,
    particles: true,
    dynamicLighting: true,
    textureQuality: 'high',
    fpsTarget: 60,
  },
};

export function defaultGraphicsSettings(): GraphicsSettings {
  return { ...GFX_PRESETS.auto };
}

export function loadGraphicsSettings(): GraphicsSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return defaultGraphicsSettings();
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const preset: GfxPreset =
      parsed.preset === 'auto' ||
      parsed.preset === 'low' ||
      parsed.preset === 'medium' ||
      parsed.preset === 'high' ||
      parsed.preset === 'ultra'
        ? parsed.preset
        : 'auto';
    const base = GFX_PRESETS[preset];
    return {
      preset,
      shadows: typeof parsed.shadows === 'boolean' ? parsed.shadows : base.shadows,
      reflections: typeof parsed.reflections === 'boolean' ? parsed.reflections : base.reflections,
      bloom: typeof parsed.bloom === 'boolean' ? parsed.bloom : base.bloom,
      ambientOcclusion: typeof parsed.ambientOcclusion === 'boolean' ? parsed.ambientOcclusion : base.ambientOcclusion,
      antiAliasing: typeof parsed.antiAliasing === 'boolean' ? parsed.antiAliasing : base.antiAliasing,
      weather: typeof parsed.weather === 'boolean' ? parsed.weather : base.weather,
      particles: typeof parsed.particles === 'boolean' ? parsed.particles : base.particles,
      dynamicLighting: typeof parsed.dynamicLighting === 'boolean' ? parsed.dynamicLighting : base.dynamicLighting,
      textureQuality:
        parsed.textureQuality === 'low' || parsed.textureQuality === 'medium' || parsed.textureQuality === 'high'
          ? parsed.textureQuality
          : base.textureQuality,
      fpsTarget: parsed.fpsTarget === 30 || parsed.fpsTarget === 60 ? parsed.fpsTarget : base.fpsTarget,
    };
  } catch {
    return defaultGraphicsSettings();
  }
}

export function saveGraphicsSettings(cfg: GraphicsSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
    }
  } catch {
    // ignore quota / private mode
  }
}

/**
 * Quick GPU probe for Auto profile: inspects WebGL renderer string, maxTextureSize,
 * device hints, and optional short frame-time sample. Never auto-selects Ultra (opt-in).
 */
export function probeGpuTier(
  renderer: THREE.WebGLRenderer,
  frameMsMedian: number | null = null,
): GpuProbeResult {
  const gl = renderer.getContext();
  let rendererStr = 'unknown';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) {
      const r = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
      if (typeof r === 'string' && r.trim()) rendererStr = r.trim();
    } else {
      const r = gl.getParameter(gl.RENDERER);
      if (typeof r === 'string' && r.trim()) rendererStr = r.trim();
    }
  } catch {
    // ignore
  }
  const maxTextureSize = renderer.capabilities?.maxTextureSize ?? 4096;
  const isSoftware = /swiftshader|llvmpipe|softpipe|mesa offscreen|basic render driver|microsoft basic/i.test(rendererStr);

  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const mem: number | undefined = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : undefined;
  const cores: number = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const saveData = !!nav.connection?.saveData;
  let isMobile = false;
  try {
    isMobile =
      /Android|iPhone|iPad|iPod/i.test(nav.userAgent || '') ||
      (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches);
  } catch {
    // ignore
  }

  let tier: ResolvedGfxTier = 'medium';
  let reason = 'balanced default';

  if (saveData || maxTextureSize < 4096 || (mem != null && mem < 4)) {
    tier = 'low';
    reason = saveData ? 'save-data enabled' : maxTextureSize < 4096 ? `maxTex ${maxTextureSize}` : `low RAM (${mem}GB)`;
  } else if (isSoftware) {
    tier = 'low';
    reason = 'software WebGL renderer';
  } else if (isMobile) {
    const highEndMobile =
      /apple gpu|apple a1[5-9]|apple m[1-9]|adreno \(tm\) [78]|adreno [78]|immortalis|mali-g7[1289]|xclipse/i.test(rendererStr);
    if (highEndMobile && maxTextureSize >= 8192 && (mem == null || mem >= 6) && cores >= 6) {
      tier = 'high';
      reason = 'high-end mobile GPU';
    } else if (cores <= 4 || (mem != null && mem <= 4)) {
      tier = 'low';
      reason = 'entry mobile device';
    } else {
      tier = 'medium';
      reason = 'standard mobile GPU';
    }
  } else {
    // Desktop / tablet non-mobile GPU
    const discreteOrStrong =
      /nvidia|geforce|rtx|gtx|radeon|rx |apple m[1-9]|arc|iris xe|radeon pro/i.test(rendererStr);
    if (maxTextureSize >= 8192 && (discreteOrStrong || (cores >= 6 && (mem == null || mem >= 8)))) {
      tier = 'high';
      reason = 'capable desktop GPU';
    } else {
      tier = 'medium';
      reason = 'integrated desktop GPU';
    }
  }

  // Refine with short frame-time sample when provided (Auto stays <= high)
  if (frameMsMedian != null && Number.isFinite(frameMsMedian)) {
    if (frameMsMedian > 42 && tier === 'high') {
      tier = 'medium';
      reason += `, frame ${Math.round(frameMsMedian)}ms -> stepped down`;
    } else if (frameMsMedian > 52 && tier === 'medium') {
      tier = 'low';
      reason += `, frame ${Math.round(frameMsMedian)}ms -> stepped down`;
    } else if (frameMsMedian < 14 && tier === 'medium' && !isSoftware && maxTextureSize >= 8192) {
      tier = 'high';
      reason += `, fast ${Math.round(frameMsMedian)}ms -> stepped up`;
    }
  }

  return { tier, rendererStr, maxTextureSize, isSoftware, isMobile, frameMsMedian, reason };
}

export function resolveGfxTier(preset: GfxPreset, probedTier: ResolvedGfxTier = 'medium'): ResolvedGfxTier {
  return preset === 'auto' ? probedTier : preset;
}

export function presetToWorldQuality(preset: GfxPreset, probedTier: ResolvedGfxTier = 'medium'): 'optimized-high' | 'high' | 'ultra' {
  const t = resolveGfxTier(preset, probedTier);
  if (t === 'ultra') return 'ultra';
  if (t === 'high') return 'high';
  return 'optimized-high';
}

export function worldQualityToPreset(q: string): GfxPreset {
  if (q === 'auto') return 'auto';
  if (q === 'ultra') return 'ultra';
  if (q === 'high') return 'high';
  if (q === 'low') return 'low';
  return 'medium';
}
