/** Neon glow helpers: crisp vector glows (CSS box/text-shadow + drop-shadow on web, native shadows elsewhere). */
import { Platform } from 'react-native';
import { isIosWeb } from '../iosWeb';
const web = Platform.OS === 'web';
const ios = web && isIosWeb();
/** Outer glow around a box (borders, cards, buttons). */
export function boxGlow(color: string, r = 12, strength = 1): any {
  if (web && ios) return { boxShadow: `0 0 ${Math.round(r * 0.45)}px ${hexA(color, 0.8 * strength)}, 0 0 ${r}px ${hexA(color, 0.4 * strength)}` };
  if (web) return { boxShadow: `0 0 ${Math.round(r * 0.45)}px ${hexA(color, 0.75 * strength)}, 0 0 ${r}px ${hexA(color, 0.45 * strength)}, 0 0 ${r * 2}px ${hexA(color, 0.18 * strength)}` };
  return { shadowColor: color, shadowOpacity: 0.8 * strength, shadowRadius: r * 0.6, shadowOffset: { width: 0, height: 0 }, elevation: 0 };
}
/** Inner glow too (neon tube look). */
export function tubeGlow(color: string, r = 12, strength = 1): any {
  if (web && ios) return { boxShadow: `0 0 ${Math.round(r * 0.45)}px ${hexA(color, 0.8 * strength)}, 0 0 ${r}px ${hexA(color, 0.4 * strength)}, inset 0 0 ${Math.round(r * 0.5)}px ${hexA(color, 0.28 * strength)}` };
  if (web) return { boxShadow: `0 0 ${Math.round(r * 0.45)}px ${hexA(color, 0.8 * strength)}, 0 0 ${r}px ${hexA(color, 0.45 * strength)}, 0 0 ${r * 2}px ${hexA(color, 0.2 * strength)}, inset 0 0 ${Math.round(r * 0.6)}px ${hexA(color, 0.28 * strength)}` };
  return boxGlow(color, r, strength);
}
/** Glowing text. */
export function textGlow(color: string, r = 10, strength = 1): any {
  if (web && ios) return { textShadow: `0 0 ${Math.max(2, Math.round(r * 0.3))}px ${hexA(color, 0.9 * strength)}, 0 0 ${r}px ${hexA(color, 0.55 * strength)}` };
  if (web) return { textShadow: `0 0 ${Math.max(2, Math.round(r * 0.3))}px ${hexA(color, 0.9 * strength)}, 0 0 ${r}px ${hexA(color, 0.6 * strength)}, 0 0 ${r * 2}px ${hexA(color, 0.3 * strength)}` };
  return { textShadowColor: color, textShadowRadius: r * 0.8, textShadowOffset: { width: 0, height: 0 } };
}
/** Drop-shadow glow for arbitrary shapes (SVG, cut-out images). */
export function dropGlow(color: string, r = 10, strength = 1): any {
  if (web && ios) return { filter: `drop-shadow(0 0 ${Math.max(1, Math.round(r * 0.4))}px ${hexA(color, 0.85 * strength)})` };
  if (web) return { filter: `drop-shadow(0 0 ${Math.max(1, Math.round(r * 0.35))}px ${hexA(color, 0.9 * strength)}) drop-shadow(0 0 ${r}px ${hexA(color, 0.55 * strength)})` };
  return { shadowColor: color, shadowOpacity: 0.9 * strength, shadowRadius: r * 0.6, shadowOffset: { width: 0, height: 0 } };
}
export function hexA(c: string, a: number) {
  if (c.startsWith('rgba') || c.startsWith('rgb')) return c;
  const h = c.replace('#', ''); const n = parseInt(h.length === 3 ? h.split('').map((x) => x + x).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}
