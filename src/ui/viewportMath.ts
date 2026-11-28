/** Pure viewport-size helpers (no React Native) so unit tests can import them. */

/** Height changes smaller than this are treated as the URL bar toggling, not a real resize. */
export const VIEWPORT_TOOLBAR_SLACK = 140;

export type ViewportSize = { width: number; height: number };

/** Keep the previous height when only a toolbar-sized height flicker happened. Width changes (rotation) always apply. */
export function stabilizeViewport(prev: ViewportSize, next: ViewportSize, slack = VIEWPORT_TOOLBAR_SLACK): ViewportSize {
  if (next.width !== prev.width) return { width: next.width, height: next.height };
  if (Math.abs(next.height - prev.height) > slack) return { width: next.width, height: next.height };
  return prev;
}
