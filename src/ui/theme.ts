import { Platform } from 'react-native';
import { THEME_BY_ID, ThemeId, neonTokens } from './themes';

export const C = {
  bgDeep: '#1E0847',
  bg: '#2A0B5E',
  purple: '#4A1A9E',
  purple2: '#6A2BD8',
  violet: '#8C4BFF',
  pink: '#E0479E',
  gold: '#FFD23F',
  gold2: '#FFB800',
  goldDark: '#B56A00',
  green: '#3DD16B',
  green2: '#16A34A',
  greenDark: '#0B6B2E',
  red: '#FF5A5F',
  white: '#FFFFFF',
  ink: '#22104A',
  panel: 'rgba(30, 8, 71, 0.78)',
  panelBorder: '#8C5BFF',
  cream: '#FFF8E7',
  sky: '#5BC0EB',
  // modern tokens (set by applyTheme)
  surface: '#34127A', surface2: '#451C96', text: '#FFFFFF', textDim: '#C9B8F2', line: 'rgba(255,255,255,0.08)',
  accent: '#FFC933', accentText: '#3B1C00', accent2: '#6A2BD8', accent2Text: '#FFFFFF', good: '#3DD16B', bad: '#FF5A5F', shadowCol: 'rgba(10,2,30,0.35)',
  // neon layout tokens
  glowA: '#22E6FF', glowB: '#FF3FD0', win: '#39FF6A', lose: '#FF3B7A', card: 'rgba(18,26,58,0.86)', cardLine: '#22E6FF', sky0: '#0B1030', sky1: '#1A1245', sky2: '#3A1A78', goldB: '#FF9A1F', tabBar: '#080B24',
};
export const R = { card: 16, btn: 14, chip: 999, sm: 10 };
export let THEME_ID: ThemeId = 'neon';
export let THEME_DARK = true;
/** Switch the colour tokens in place (components read C at render; App remounts on change). */
export function applyTheme(id: ThemeId) {
  const t = THEME_BY_ID[id] ?? THEME_BY_ID.neon; const u = t.ui; const n = neonTokens(t);
  THEME_ID = t.id; THEME_DARK = t.dark;
  Object.assign(C, {
    bgDeep: u.bgDeep, bg: u.bg, surface: u.surface, surface2: u.surface2, text: u.text, textDim: u.textDim, line: u.line,
    accent: u.accent, accentText: u.accentText, accent2: u.accent2, accent2Text: u.accent2Text, good: u.good, bad: u.bad, shadowCol: u.shadow,
    purple: u.surface, purple2: u.accent2, violet: u.accent2, gold: u.gold, gold2: u.gold, green: u.good, green2: u.good, red: u.bad, ink: u.ink,
    panel: u.surface, panelBorder: u.line, pink: t.id === 'original' ? '#E0479E' : u.accent,
    glowA: n.glowA, glowB: n.glowB, win: n.win, lose: n.lose, card: n.card, cardLine: n.cardLine, sky0: n.sky0, sky1: n.sky1, sky2: n.sky2, goldB: n.gold2, tabBar: n.tabBar,
  });
}

/** Fonts (all SIL OFL): Inter for body/UI text; pixel fonts only for titles and big numbers. */
export const F = {
  /** Headings / wordmark: Montserrat ExtraBold Italic. */
  display: 'MontserratXBI',
  /** Extra-heavy italic for hero words (CORRECT!, big numbers). */
  black: 'MontserratBlackI',
  /** Numbers, buttons, labels: Montserrat Bold / ExtraBold upright. */
  hud: 'MontserratXB',
  bold: 'MontserratB',
  body: 'Inter',
  bodyHeavy: 'InterBold',
  /** Old pixel fonts (kept for the archived pixel road). */
  pixel: 'PixelifySans',
};

/** Krillion-like motion timing (measured from its CSS): ease-out (.22,1,.36,1), snap (.34,1.56,.64,1). */
export const EASE = { out: [0.22, 1, 0.36, 1] as const, snap: [0.34, 1.56, 0.64, 1] as const, io: [0.65, 0, 0.35, 1] as const };

/** Soft, subtle elevation shadow. */
export const shadow = (elev = 6) => {
  const d = Math.max(1, Math.round(elev / 3));
  return Platform.select({
    web: { boxShadow: `0px ${d}px ${d * 4}px ${C.shadowCol}` } as any,
    default: { elevation: Math.round(elev / 2), shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: d * 3, shadowOffset: { width: 0, height: d } },
  });
};

export const MAX_W = 480;
applyTheme('neon');
