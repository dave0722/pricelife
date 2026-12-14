/**
 * Tablet layout (iPad, David Nov 28 2026): phones keep the original phone frame (480 max, screens read the window size).
 * A tablet-class window (both sides >= 600 px: every iPad portrait and landscape from 768x1024 up to 1366x1024) gets a
 * centred content column; backgrounds and the Road / World 3D views run edge to edge behind it. Pure, no React Native imports.
 */
export const PHONE_MAX_W = 480;
export const TABLET_MIN_SHORT_SIDE = 600;
/** Portrait columns up to this window width use the whole width (768 / 810 / 820 / 834 iPads): no dead strips. */
export const TABLET_FULL_WIDTH_UP_TO = 840;
export const TABLET_PORTRAIT_COL = 760;
export const TABLET_LANDSCAPE_COL = 680;
/** Card / list screens (results, ladder, leaderboard, settings...) keep phone proportions in a column this wide. */
export const TABLET_CARD_COL = 640;
/** Painted-art screens that use the whole column width (the rest are cards; Road and World run their 3D view edge to edge behind a card-width panel column). */
export const FULL_BLEED_SCREENS: readonly string[] = ['title', 'map'];
/** 3D views that fill the window on tablets; their HUD sits in a card-width centred column (App.tsx). */
export const WIDE_SCREENS: readonly string[] = ['road', 'world'];

export interface FrameInfo { tablet: boolean; landscape: boolean; /** content column width */ col: number; width: number; height: number }

export function frameFor(width: number, height: number, screen?: string): FrameInfo {
  const W = Math.max(0, Math.round(width)), H = Math.max(0, Math.round(height));
  const tablet = Math.min(W, H) >= TABLET_MIN_SHORT_SIDE;
  const landscape = W > H;
  if (!tablet) return { tablet: false, landscape, col: Math.min(W, PHONE_MAX_W), width: W, height: H };
  let col = landscape ? Math.min(W, TABLET_LANDSCAPE_COL) : W <= TABLET_FULL_WIDTH_UP_TO ? W : Math.min(W, TABLET_PORTRAIT_COL);
  if (screen && !FULL_BLEED_SCREENS.includes(screen)) col = Math.min(col, TABLET_CARD_COL);
  return { tablet: true, landscape, col, width: W, height: H };
}
