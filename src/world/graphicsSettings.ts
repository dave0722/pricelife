/**
 * Persistent Graphics Settings for PriceLife Open World & Road to Riches (AYE-139).
 * Supports Low / Medium / High / Ultra presets, individual toggles, and 30 / 60 FPS target.
 */
export type GfxPreset = 'low' | 'medium' | 'high' | 'ultra';
export type TextureQuality = 'low' | 'medium' | 'high';
export type FpsTarget = 30 | 60;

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

const STORAGE_KEY = 'pricelife_gfx_v1';

export const GFX_PRESETS: Record<GfxPreset, GraphicsSettings> = {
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
  return { ...GFX_PRESETS.high };
}

export function loadGraphicsSettings(): GraphicsSettings {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return defaultGraphicsSettings();
    const parsed = JSON.parse(raw) as Partial<GraphicsSettings>;
    const preset: GfxPreset =
      parsed.preset === 'low' || parsed.preset === 'medium' || parsed.preset === 'high' || parsed.preset === 'ultra'
        ? parsed.preset
        : 'high';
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

export function presetToWorldQuality(preset: GfxPreset): 'optimized-high' | 'high' | 'ultra' {
  if (preset === 'ultra') return 'ultra';
  if (preset === 'high') return 'high';
  return 'optimized-high';
}

export function worldQualityToPreset(q: string): GfxPreset {
  if (q === 'ultra') return 'ultra';
  if (q === 'high') return 'high';
  if (q === 'low') return 'low';
  return 'medium';
}
