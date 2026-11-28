/** Viewport hook that ignores mobile-browser toolbar show/hide so full-bleed scenes stay still. */
import { useEffect, useRef, useState } from 'react';
import { useWindowDimensions, Platform } from 'react-native';
import { stabilizeViewport, type ViewportSize } from './viewportMath';

export { stabilizeViewport, VIEWPORT_TOOLBAR_SLACK } from './viewportMath';
export type { ViewportSize } from './viewportMath';

/** Like useWindowDimensions, but the height does not jump when Chrome's address bar shows or hides. */
export function useStableViewport(): ViewportSize {
  const live = useWindowDimensions();
  const hold = useRef<ViewportSize>({ width: live.width, height: live.height });
  const [, bump] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'web') {
      if (hold.current.width !== live.width || hold.current.height !== live.height) {
        hold.current = { width: live.width, height: live.height };
        bump((n) => n + 1);
      }
      return;
    }
    const next = stabilizeViewport(hold.current, { width: live.width, height: live.height });
    if (next !== hold.current) {
      hold.current = next;
      bump((n) => n + 1);
    }
  }, [live.width, live.height]);
  return hold.current;
}
