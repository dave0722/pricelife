/**
 * Bottom clearance for anything pinned to the bottom of the screen (David, Nov 20 1:29 PM: "the bottom buttons are hidden by
 * the netlify logo").
 *
 * - env(safe-area-inset-bottom) (via react-native-safe-area-context) for the iPhone home indicator / Android gesture bar;
 * - plus, on the web, the visible height of a host-injected corner badge. Netlify injects a "Powered by Netlify" badge on
 *   Free-plan projects (an <iframe id="nl-badge-frame"> fixed at bottom:0; right:0, z-index 2147483645, clipped to the
 *   visible pill). We never ship it, but we keep every bottom button above it while it is on screen. The badge's visitor
 *   "Hide this badge" (or the project setting) removes the frame and the clearance drops back to 0.
 */
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const BOTTOM_MARGIN = 8;
const BADGE_IDS = ['nl-badge-frame', 'nl-hud-frame'];
const MAX_BADGE = 96; // an opened badge card is the visitor's choice; never shove the whole layout up for it

let badgeH = 0;
const subs = new Set<(h: number) => void>();

/** Visible height (px from the viewport bottom) of the badge, 0 when absent or clipped shut. Exported for tests. */
export function measureBadge(doc: Document = document, vh: number = typeof window !== 'undefined' ? window.innerHeight : 0): number {
  let h = 0;
  for (const id of BADGE_IDS) {
    const f = doc.getElementById(id) as HTMLElement | null;
    if (!f) continue;
    const cs = typeof getComputedStyle === 'function' ? getComputedStyle(f) : null;
    if (cs && (cs.display === 'none' || cs.visibility === 'hidden')) continue;
    const r = f.getBoundingClientRect();
    if (!r.width || !r.height || r.top >= vh) continue;
    const clip = (f.style.clipPath || (cs as any)?.clipPath || '').replace(/["']/g, '');
    let top = 0;
    if (clip && clip !== 'none') {
      const ys = [...clip.matchAll(/M\s*(-?[\d.]+)[\s,]+(-?[\d.]+)/g)].map((m) => Number(m[2]));
      const shut = /M\s*0[\s,]+0\s*Z/.test(clip) && ys.length === 1;
      if (shut) continue;
      if (ys.length) top = Math.min(...ys);
    }
    h = Math.max(h, Math.round(vh - (r.top + top)));
  }
  return Math.max(0, Math.min(MAX_BADGE, h));
}

let started = false;
function start() {
  if (started || Platform.OS !== 'web' || typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
  started = true;
  let raf = 0;
  const update = () => { raf = 0; const h = measureBadge(); if (h !== badgeH) { badgeH = h; subs.forEach((f) => f(h)); } };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: false, attributes: true, attributeFilter: ['style'], });
  // the badge's own style (clip-path) changes when it opens/closes: observe the frame itself once it exists
  const watchFrames = new MutationObserver(schedule);
  const attach = () => BADGE_IDS.forEach((id) => { const f = document.getElementById(id); if (f && !(f as any).__plWatched) { (f as any).__plWatched = true; watchFrames.observe(f, { attributes: true, attributeFilter: ['style'] }); } });
  new MutationObserver(() => { attach(); schedule(); }).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', schedule); addEventListener('orientationchange', schedule);
  attach(); update();
}

/** Height of a host corner badge currently covering the bottom of the viewport (web only; 0 elsewhere). */
export function useCornerBadge(): number {
  const [h, setH] = useState(badgeH);
  useEffect(() => { start(); setH(badgeH); subs.add(setH); return () => { subs.delete(setH); }; }, []);
  return h;
}

/** Clearance below bottom-pinned content: max(safe-area inset, corner badge). Add BOTTOM_MARGIN (or more) on top. */
export function useBottomInset(): number {
  const ins = useSafeAreaInsets();
  const badge = useCornerBadge();
  return Math.max(ins.bottom, badge);
}
/** Bottom padding of the tab bar (kept in one place: MapScreen sizes its scroll area with it). */
export function useTabBarPad(): number {
  const ins = useSafeAreaInsets();
  const badge = useCornerBadge();
  return Math.max(6, ins.bottom, badge ? badge + 4 : 0);
}
