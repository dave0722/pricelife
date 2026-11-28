/**
 * Shared press feedback (smoothness pass, David Nov 21 4:14 PM "Smooth everything out too"): every tappable eases its
 * squash in and out instead of snapping (transform / opacity only, so it stays on the compositor), and taps register
 * at once on mobile browsers (touch-action: manipulation removes the double-tap-zoom wait; no grey tap flash).
 */
import { Platform } from 'react-native';
export const PRESS_EASE = 'cubic-bezier(.2,.8,.2,1)';
export const PRESS_MS = 140;
export function pressWeb(extra = '', cursor = true): any {
  if (Platform.OS !== 'web') return null;
  return { transition: `transform ${PRESS_MS}ms ${PRESS_EASE}, opacity 160ms ease${extra ? ', ' + extra : ''}`, touchAction: 'manipulation', userSelect: 'none', WebkitTapHighlightColor: 'transparent', cursor: cursor ? 'pointer' : 'default' };
}
