/**
 * Web-only entrance animations as CSS keyframes (react-native-web `animationKeyframes`): they run on the compositor,
 * touch only transform/opacity, and cost no JS per frame or Reanimated mappers at mount. Native returns null
 * (callers fall back to Reanimated).
 */
import { Platform } from 'react-native';
export const EASE_OUT = 'cubic-bezier(.22,1,.36,1)';
export const EASE_SNAP = 'cubic-bezier(.34,1.56,.64,1)';
type Frame = { opacity?: number; transform?: any[] };
export function cssAnim(from: Frame, to: Frame, ms: number, opts: { delay?: number; ease?: string; mid?: Frame } = {}): any {
  if (Platform.OS !== 'web') return null;
  const kf: any = { '0%': from, '100%': to };
  if (opts.mid) kf['60%'] = opts.mid;
  return { animationKeyframes: [kf], animationDuration: `${ms}ms`, animationTimingFunction: opts.ease ?? EASE_OUT, animationDelay: `${opts.delay ?? 0}ms`, animationFillMode: 'both', willChange: 'transform, opacity' };
}
export const isWeb = Platform.OS === 'web';
