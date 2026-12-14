/**
 * Window size as the screens should lay out in. Phones: exactly the real window (nothing changes). Tablets (iPad): the
 * centred content column width, so every screen keeps its phone proportions inside the column while backgrounds and the
 * 3D view fill the whole window (see App.tsx, RoadScreen.tsx, WorldScreen.tsx).
 */
import React from 'react';
import { useWindowDimensions as useRNWindowDimensions } from 'react-native';
import { frameFor, type FrameInfo } from './frameMath';
export { frameFor, PHONE_MAX_W, WIDE_SCREENS } from './frameMath';
export type { FrameInfo } from './frameMath';

/** App.tsx provides the frame of the current screen (its column width); without a provider it is the default column. */
export const FrameContext = React.createContext<FrameInfo | null>(null);
export function useFrame(): FrameInfo {
  const w = useRNWindowDimensions();
  const ctx = React.useContext(FrameContext);
  return ctx && ctx.width === Math.round(w.width) && ctx.height === Math.round(w.height) ? ctx : frameFor(w.width, w.height);
}
/** Drop-in for react-native's useWindowDimensions: the column width on tablets, the raw window on phones. */
export function useWindowDimensions(): { width: number; height: number; scale: number; fontScale: number } {
  const w = useRNWindowDimensions();
  const f = useFrame();
  return f.tablet ? { ...w, width: f.col } : w;
}
