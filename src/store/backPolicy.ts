/**
 * Which screens accept the AYE-1 edge-swipe / browser back.
 *
 * Timed questions and mid-run results can be left: the run is paused and saved.
 * Upgrade celebrations and a challenge landing stay blocked. Showdown 1v1 is
 * swipeable but its live clock is not frozen (handled in inAppBack).
 */
export const NO_BACK_SCREENS = ['upgrade', 'challenge', 'world'] as const;

export function canSwipeBack(screen: string): boolean {
  return screen !== 'title' && screen !== 'map' && !(NO_BACK_SCREENS as readonly string[]).includes(screen);
}

/** Width of the left-edge zone where a back swipe may start. */
export const EDGE = 24;
/** Road to Riches has nothing that scrolls sideways, so its back swipe may start a little further in (a thumb rarely lands inside the first 24px; David t664u). */
export const ROAD_EDGE = 56;
export const edgeFor = (screen: string) => (screen === 'road' ? ROAD_EDGE : EDGE);
