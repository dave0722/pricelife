import { tk } from '../i18n';
/**
 * Theme tokens: one object drives the UI colours (C), the road/world palette and sprite recolouring.
 * applyTheme() mutates C in place (every component reads C at render time) and the App remounts on change.
 */
export type ThemeId = 'neon' | 'black' | 'original' | 'midnight' | 'sunset' | 'mint' | 'mono';
/** Default: the neon night look from David's mockup (supersedes Black). */
export const DEFAULT_THEME: ThemeId = 'neon';

export interface Theme {
  id: ThemeId; name: string; dark: boolean;
  ui: {
    bgDeep: string; bg: string; surface: string; surface2: string; text: string; textDim: string; line: string;
    accent: string; accentText: string; accent2: string; accent2Text: string; gold: string; good: string; bad: string; ink: string; shadow: string;
  };
  /** World palette for the pixel road (engine COL keys). */
  road: Record<string, string>;
  /** Sprite recolours: source sheet colour → theme colour. */
  sprite: Record<string, string>;
  /** Neon layout tokens (glows, cards, sky gradient). Missing keys are derived from `ui`. */
  neon?: Partial<NeonTokens>;
}
export interface NeonTokens {
  glowA: string; glowB: string; win: string; lose: string; card: string; cardLine: string; sky0: string; sky1: string; sky2: string; gold2: string; tabBar: string;
}
export function neonTokens(t: Theme): NeonTokens {
  const u = t.ui;
  return { glowA: u.accent, glowB: u.bad, win: u.good, lose: u.bad, card: u.surface, cardLine: u.accent, sky0: u.bgDeep, sky1: u.bg, sky2: u.surface2, gold2: u.gold, tabBar: u.bgDeep, ...(t.neon ?? {}) };
}

const ORIGINAL_ROAD = {
  sky: '#5BC0EB', grassDry: '#C9B458', grassDry2: '#B39B45', grass: '#3DD16B', grass2: '#2FA84F', park: '#4CC46A', park2: '#3BAF57',
  pave: '#9AA4B2', pave2: '#868FA0', gold: '#FFD23F', gold2: '#E9B92A', asphalt: '#3A3550', asphalt2: '#2E2A42', edge: '#FFF8E7',
  dash: '#FFD23F', ink: '#22104A', white: '#FFFFFF', red: '#FF5A5F', board: '#4A1A9E', board2: '#6A2BD8', green: '#3DD16B',
};

export const THEMES: Theme[] = [
  {
    // Default. Synthwave night: navy -> indigo sky, neon cyan + magenta glows, gold coins (NEON-SPEC.md).
    id: 'neon', name: tk('Neon Night'), dark: true,
    ui: { bgDeep: '#070A22', bg: '#0B1030', surface: 'rgba(18,26,58,0.86)', surface2: '#1C2550', text: '#FFFFFF', textDim: '#B9C0E0', line: 'rgba(34,230,255,0.22)',
      accent: '#22E6FF', accentText: '#041526', accent2: '#FF3FD0', accent2Text: '#FFFFFF', gold: '#FFC53D', good: '#39FF6A', bad: '#FF3B7A', ink: '#050720', shadow: 'rgba(0,0,0,0.55)' },
    neon: { glowA: '#22E6FF', glowB: '#FF3FD0', win: '#39FF6A', lose: '#FF3B7A', card: 'rgba(18,26,58,0.86)', cardLine: '#22E6FF', sky0: '#0B1030', sky1: '#1A1245', sky2: '#3A1A78', gold2: '#FF9A1F', tabBar: '#080B24' },
    road: ORIGINAL_ROAD, sprite: {},
  },
  {
    // Default. Premium black: true near-black layers, warm gold accent, depth from tonal steps rather than borders.
    id: 'black', name: tk('Black'), dark: true,
    ui: { bgDeep: '#060608', bg: '#0B0B0F', surface: '#15151B', surface2: '#1E1E26', text: '#F5F3EE', textDim: '#8E8B84', line: 'rgba(255,255,255,0.06)',
      accent: '#D9B45A', accentText: '#141008', accent2: '#23232C', accent2Text: '#F5F3EE', gold: '#E2BE68', good: '#7BD6A0', bad: '#E5737A', ink: '#050506', shadow: 'rgba(0,0,0,0.6)' },
    road: { ...ORIGINAL_ROAD, sky: '#101018', grassDry: '#1B1A20', grassDry2: '#16151B', grass: '#1C1F22', grass2: '#17191C', park: '#1F2326', park2: '#1A1D20',
      pave: '#2A2A33', pave2: '#24242C', gold: '#B8954A', gold2: '#9E7F3D', asphalt: '#0A0A0D', asphalt2: '#050507', edge: '#3A3A44', dash: '#D9B45A',
      board: '#15151B', board2: '#23232C', ink: '#050506', green: '#7BD6A0', red: '#E5737A' },
    sprite: { '#2FA84F': '#3E5A4A', '#16A34A': '#34503F', '#3DD16B': '#5C7D69', '#C0392B': '#2B2B33', '#8E2A20': '#1E1E24', '#F3E3C3': '#B9B4A8', '#D9C29A': '#958F82',
      '#FFF8E7': '#D8D3C6', '#FFE58A': '#F2D58A', '#5BC0EB': '#7E8AA0', '#2F7FB8': '#56607A', '#FF7A00': '#D9B45A', '#C24F00': '#A8873F' },
  },
  {
    id: 'original', name: tk('Original'), dark: true,
    ui: { bgDeep: '#1E0847', bg: '#2A0B5E', surface: '#34127A', surface2: '#451C96', text: '#FFFFFF', textDim: '#C9B8F2', line: 'rgba(255,255,255,0.08)',
      accent: '#FFC933', accentText: '#3B1C00', accent2: '#6A2BD8', accent2Text: '#FFFFFF', gold: '#FFD23F', good: '#3DD16B', bad: '#FF5A5F', ink: '#22104A', shadow: 'rgba(10,2,30,0.35)' },
    road: ORIGINAL_ROAD, sprite: {},
  },
  {
    id: 'midnight', name: tk('Midnight'), dark: true,
    ui: { bgDeep: '#070B1A', bg: '#0D1430', surface: '#151F45', surface2: '#1E2A5A', text: '#EAF2FF', textDim: '#8EA0C8', line: 'rgba(255,255,255,0.07)',
      accent: '#3CF2B5', accentText: '#04241A', accent2: '#24346E', accent2Text: '#EAF2FF', gold: '#FFCF4A', good: '#3CF2B5', bad: '#FF6B81', ink: '#050817', shadow: 'rgba(0,0,0,0.45)' },
    road: { ...ORIGINAL_ROAD, sky: '#16224F', grassDry: '#1C3B3F', grassDry2: '#173236', grass: '#1E4D46', grass2: '#18403A', park: '#225A4F', park2: '#1B4B42',
      pave: '#3A4670', pave2: '#323D63', gold: '#C9A23A', gold2: '#AE8B2F', asphalt: '#0F1530', asphalt2: '#0A0F24', edge: '#3CF2B5', dash: '#FFCF4A', board: '#151F45', board2: '#24346E', ink: '#050817' },
    sprite: { '#FFF8E7': '#BFD3FF', '#F3E3C3': '#9FB1D9', '#D9C29A': '#7E8FB8', '#C0392B': '#2BB58B', '#8E2A20': '#1F8366', '#FFE58A': '#FFF0A6', '#2FA84F': '#2A8F6E', '#3DD16B': '#3CF2B5' },
  },
  {
    id: 'sunset', name: tk('Sunset'), dark: true,
    ui: { bgDeep: '#2A0E2E', bg: '#3D1440', surface: '#4E1C4F', surface2: '#64265F', text: '#FFF4EC', textDim: '#F2B9A8', line: 'rgba(255,255,255,0.08)',
      accent: '#FF7A66', accentText: '#2A0E2E', accent2: '#FFC2A1', accent2Text: '#3D1440', gold: '#FFC86B', good: '#7FE0A8', bad: '#FF5470', ink: '#1E0820', shadow: 'rgba(20,4,20,0.4)' },
    road: { ...ORIGINAL_ROAD, sky: '#FF9E7A', grassDry: '#E8A27A', grassDry2: '#D88E68', grass: '#E58B7A', grass2: '#D27565', park: '#D9877F', park2: '#C6736C',
      pave: '#B27D8C', pave2: '#9E6B7B', gold: '#FFC86B', gold2: '#EDB056', asphalt: '#4E1C4F', asphalt2: '#3D1440', edge: '#FFE3CF', dash: '#FFC86B', board: '#64265F', board2: '#FF7A66', ink: '#1E0820' },
    sprite: { '#2FA84F': '#B9516A', '#16A34A': '#9C3F58', '#3DD16B': '#FF9E8A', '#5BC0EB': '#FF8A7A', '#2F7FB8': '#C9586A', '#C0392B': '#6B2D6B', '#8E2A20': '#4E1C4F' },
  },
  {
    id: 'mint', name: tk('Mint Clean'), dark: false,
    ui: { bgDeep: '#E9F3EF', bg: '#F5FAF8', surface: '#FFFFFF', surface2: '#EEF6F2', text: '#1E2A28', textDim: '#5F716D', line: 'rgba(30,42,40,0.08)',
      accent: '#2BC48A', accentText: '#FFFFFF', accent2: '#E3F1EB', accent2Text: '#1E2A28', gold: '#E0A800', good: '#1FA971', bad: '#E5484D', ink: '#1E2A28', shadow: 'rgba(30,60,50,0.12)' },
    road: { ...ORIGINAL_ROAD, sky: '#CDEFE3', grassDry: '#D7EBD9', grassDry2: '#C7E0CA', grass: '#A9E3C4', grass2: '#93D6B2', park: '#B6E8CC', park2: '#9EDDBA',
      pave: '#DDE5E3', pave2: '#CDD7D4', gold: '#F4D35E', gold2: '#E8C34A', asphalt: '#3C4846', asphalt2: '#323C3A', edge: '#FFFFFF', dash: '#FFFFFF', board: '#1E2A28', board2: '#2BC48A', ink: '#1E2A28' },
    sprite: { '#2FA84F': '#4FC79A', '#16A34A': '#2BA67A', '#C0392B': '#3C4846', '#8E2A20': '#2B3533' },
  },
  {
    id: 'mono', name: tk('Mono Gold'), dark: true,
    ui: { bgDeep: '#000000', bg: '#0B0B0B', surface: '#161616', surface2: '#222222', text: '#FFFFFF', textDim: '#9A9A9A', line: 'rgba(255,255,255,0.08)',
      accent: '#E9C46A', accentText: '#111111', accent2: '#2A2A2A', accent2Text: '#FFFFFF', gold: '#E9C46A', good: '#E9C46A', bad: '#9A9A9A', ink: '#000000', shadow: 'rgba(0,0,0,0.5)' },
    road: { ...ORIGINAL_ROAD, sky: '#2A2A2A', grassDry: '#3A3A3A', grassDry2: '#333333', grass: '#454545', grass2: '#3C3C3C', park: '#4D4D4D', park2: '#444444',
      pave: '#5A5A5A', pave2: '#505050', gold: '#E9C46A', gold2: '#D1AE57', asphalt: '#141414', asphalt2: '#0C0C0C', edge: '#F2F2F2', dash: '#E9C46A', board: '#161616', board2: '#2A2A2A', ink: '#000000', green: '#E9C46A', red: '#9A9A9A' },
    sprite: { '#2FA84F': '#6E6E6E', '#16A34A': '#5A5A5A', '#3DD16B': '#8A8A8A', '#5BC0EB': '#BDBDBD', '#2F7FB8': '#8A8A8A', '#C0392B': '#2A2A2A', '#8E2A20': '#1A1A1A', '#FF7A00': '#E9C46A', '#C24F00': '#B8963F', '#E0479E': '#E9C46A', '#F3E3C3': '#D9D9D9', '#D9C29A': '#B5B5B5', '#FFE58A': '#F5E2A8' },
  },
];
export const THEME_BY_ID = Object.fromEntries(THEMES.map((t) => [t.id, t])) as Record<ThemeId, Theme>;
export const isThemeId = (x: unknown): x is ThemeId => typeof x === 'string' && x in THEME_BY_ID;

/** Recolour a sprite sheet (exact-match palette swap; pixel art has no anti-aliasing so this is lossless). */
export function recolorSheet(img: HTMLImageElement, map: Record<string, string>): HTMLCanvasElement | HTMLImageElement {
  const keys = Object.keys(map);
  if (!keys.length || typeof document === 'undefined') return img;
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height); const px = d.data;
  const hex = (h: string) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const lut = new Map<number, number[]>();
  for (const k of keys) { const [r, gg, b] = hex(k); lut.set((r << 16) | (gg << 8) | b, hex(map[k])); }
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] === 0) continue;
    const t = lut.get((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
    if (t) { px[i] = t[0]; px[i + 1] = t[1]; px[i + 2] = t[2]; }
  }
  g.putImageData(d, 0, 0);
  return c;
}
