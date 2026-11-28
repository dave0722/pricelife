/**
 * Gentle in-place character hover (AYE-13, first on Daily Challenges; David Nov 21 asked for it on Home too):
 * a few px up/down, ease-in-out, transform-only, ~2.3s loop, with a soft ground shadow that breathes in sync.
 * Web-only CSS keyframes (compositor, no JS per frame). prefers-reduced-motion and the in-game Reduced motion
 * setting both turn it off (callers pass `reduced`).
 */
import { web } from './motion';

export const HOVER_MS = 2300;
export const HOVER_PX = 5;

const HOVER_CSS = `
@keyframes pl-challenges-bob {
  from { transform: translateY(${HOVER_PX}px); }
  to { transform: translateY(-${HOVER_PX}px); }
}
@keyframes pl-challenges-shadow {
  from { transform: scale(1.08); opacity: 0.45; }
  to { transform: scale(0.82); opacity: 0.25; }
}
@media (prefers-reduced-motion: reduce) {
  [data-testid="challenges-hero-bob"],
  [data-testid="challenges-hero-shadow"],
  [data-testid="map-vehicle-bob"],
  [data-testid="map-vehicle-shadow"],
  [data-testid="top-rocket-hover"],
  [data-testid="item-hover"],
  [data-testid="item-shadow"] { animation: none !important; }
}
`;

export function ensureHoverCss() {
  if (!web || typeof document === 'undefined') return;
  if (document.getElementById('pl-challenges-bob-css')) return;
  const el = document.createElement('style');
  el.id = 'pl-challenges-bob-css';
  el.textContent = HOVER_CSS;
  document.head.appendChild(el);
}

export const hoverAnim = {
  animationName: 'pl-challenges-bob',
  animationDuration: `${HOVER_MS}ms`,
  animationTimingFunction: 'ease-in-out',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationFillMode: 'both',
} as const;

export const hoverShadowAnim = {
  animationName: 'pl-challenges-shadow',
  animationDuration: `${HOVER_MS}ms`,
  animationTimingFunction: 'ease-in-out',
  animationIterationCount: 'infinite',
  animationDirection: 'alternate',
  animationFillMode: 'both',
  transformOrigin: 'center',
} as const;
