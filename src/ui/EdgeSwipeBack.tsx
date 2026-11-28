/**
 * iOS-style edge swipe back (David, Nov 20 1:29 PM: "integrate side wipe to go back to previous screens").
 *
 * Web (the shipped PWA): a drag that STARTS within EDGE px of the left edge and moves mostly to the right slides the current
 * screen with the finger (shadow on its left edge, the previous screen parallaxing in underneath); release past ~35% of
 * the width or with a flick commits `inAppBack()`, otherwise it springs back.
 *  - never on root screens (Title, Home) or inside a timed round (`canGoBack()`), so a question can't break; the result screen swipes back to Home;
 *  - vertical drags and anything that doesn't start at the very edge are ignored (no preventDefault), so vertical and
 *    horizontal scrolling elsewhere keep working; touch-action is not changed;
 *  - touch (TouchEvent) and mouse/pen (PointerEvent) both work; reduced motion commits without the slide animation.
 * Native builds keep the OS back button (App.tsx); this component is a pass-through there.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { canGoBack, inAppBack, getStore } from '../store/game';
import { edgeFor } from '../store/backPolicy';

export { EDGE } from '../store/backPolicy';
const COMMIT_FRAC = 0.35;
const FLICK = 0.45; // px/ms
const MS = 240;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** Set while a swipe commits so the next screen skips its entrance animation (it was already revealed underneath). */
export const swipeState = { skipEnter: false, lastCommit: 0, lastSwipe: 0 };

export function EdgeSwipeBack({ children, renderUnder }: { children: React.ReactNode; renderUnder: (screen: string) => React.ReactNode }) {
  const host = useRef<any>(null);
  const layer = useRef<any>(null);
  const under = useRef<any>(null);
  const [prev, setPrev] = useState<string | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const el: HTMLElement | null = host.current;
    if (!el) return;
    type T = { x0: number; y0: number; t0: number; dx: number; lock: null | 'h' | 'v'; w: number; hist: [number, number][]; kind: 'touch' | 'pointer'; id: number };
    let tr: T | null = null;
    let busy = false;
    const L = () => layer.current as HTMLElement | null;
    const U = () => under.current as HTMLElement | null;
    const reduced = () => !!getStore().game.settings.reducedMotion;
    const paint = (dx: number, w: number, anim: boolean) => {
      const l = L(), u = U();
      const p = Math.max(0, Math.min(1, dx / w));
      if (l) { l.style.transition = anim ? `transform ${MS}ms ${EASE}, box-shadow ${MS}ms ${EASE}` : 'none'; l.style.transform = dx ? `translate3d(${dx}px,0,0)` : ''; l.style.boxShadow = dx ? `-10px 0 28px rgba(0,0,0,${0.5 * (1 - p)})` : ''; }
      if (u) { u.style.transition = anim ? `transform ${MS}ms ${EASE}, opacity ${MS}ms ${EASE}` : 'none'; u.style.transform = `translate3d(${-0.3 * w * (1 - p)}px,0,0)`; u.style.opacity = String(0.55 + 0.45 * p); }
    };
    const begin = (x: number, y: number, kind: T['kind'], id: number) => {
      if (busy || tr) return false;
      const r = el.getBoundingClientRect();
      if (x > r.left + edgeFor(getStore().ui.screen) || !canGoBack()) return false; // the app's left edge (on a tablet, also the margin beside the phone column)
      const ui = getStore().ui;
      tr = { x0: x, y0: y, t0: performance.now(), dx: 0, lock: null, w: r.width, hist: [[performance.now(), x]], kind, id };
      setPrev(ui.screen === 'summary' ? 'map' : ui.history[ui.history.length - 1] ?? 'map');
      return true;
    };
    const move = (x: number, y: number, ev: Event) => {
      if (!tr) return;
      const dx = x - tr.x0, dy = y - tr.y0;
      if (!tr.lock) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        tr.lock = dx > 0 && Math.abs(dx) > Math.abs(dy) * 1.2 ? 'h' : 'v';
        if (tr.lock === 'v') { tr = null; setPrev(null); return; }
        el.setAttribute('data-swiping', 'true');
      }
      if (ev.cancelable) ev.preventDefault();
      tr.dx = Math.max(0, dx);
      const now = performance.now(); tr.hist.push([now, x]); while (tr.hist.length > 2 && now - tr.hist[0][0] > 90) tr.hist.shift();
      paint(tr.dx, tr.w, false);
    };
    const end = (cancelled: boolean) => {
      const t = tr; tr = null;
      if (!t) return;
      el.removeAttribute('data-swiping');
      if (t.lock !== 'h') { setPrev(null); return; }
      swipeState.lastSwipe = Date.now();
      const [ta, xa] = t.hist[0]; const v = (t.hist[t.hist.length - 1][1] - xa) / Math.max(1, performance.now() - ta);
      const commit = !cancelled && (t.dx > t.w * COMMIT_FRAC || (v > FLICK && t.dx > 40));
      if (!commit || !canGoBack()) { paint(0, t.w, !reduced()); setTimeout(() => { setPrev(null); paint(0, t.w, false); }, reduced() ? 0 : MS); return; }
      busy = true;
      const finish = () => { swipeState.skipEnter = true; swipeState.lastCommit = Date.now(); inAppBack(); paint(0, t.w, false); setPrev(null); busy = false; };
      if (reduced()) finish(); else { paint(t.w, t.w, true); setTimeout(finish, MS); }
    };
    const ts = (e: TouchEvent) => { swipeState.lastSwipe = 0; /* a new press is never swallowed */ if (e.touches.length !== 1) { if (tr) end(true); return; } const p = e.touches[0]; begin(p.clientX, p.clientY, 'touch', p.identifier); };
    const tm = (e: TouchEvent) => { if (!tr || tr.kind !== 'touch') return; const p = [...e.touches].find((q) => q.identifier === tr!.id); if (p) move(p.clientX, p.clientY, e); };
    const te = (e: TouchEvent) => { if (tr?.kind === 'touch') end(e.type === 'touchcancel'); };
    const pd = (e: PointerEvent) => { swipeState.lastSwipe = 0; if (e.pointerType === 'touch' || e.button !== 0) return; begin(e.clientX, e.clientY, 'pointer', e.pointerId); };
    const pm = (e: PointerEvent) => { if (tr?.kind === 'pointer' && e.pointerId === tr.id) move(e.clientX, e.clientY, e); };
    const pu = (e: PointerEvent) => { if (tr?.kind === 'pointer' && e.pointerId === tr.id) end(e.type === 'pointercancel'); };
    window.addEventListener('touchstart', ts, { passive: true });
    window.addEventListener('touchmove', tm, { passive: false });
    window.addEventListener('touchend', te); window.addEventListener('touchcancel', te);
    window.addEventListener('pointerdown', pd);
    window.addEventListener('pointermove', pm, { passive: false });
    window.addEventListener('pointerup', pu); window.addEventListener('pointercancel', pu);
    // a swipe that moved the screen must not also "click" whatever was under the finger
    const swallow = (e: MouseEvent) => { if (Date.now() - swipeState.lastSwipe < 400 || el.hasAttribute('data-swiping')) { e.stopPropagation(); e.preventDefault(); } };
    window.addEventListener('click', swallow, true);
    return () => {
      window.removeEventListener('touchstart', ts); window.removeEventListener('touchmove', tm); window.removeEventListener('touchend', te); window.removeEventListener('touchcancel', te);
      window.removeEventListener('pointerdown', pd); window.removeEventListener('pointermove', pm); window.removeEventListener('pointerup', pu); window.removeEventListener('pointercancel', pu);
      window.removeEventListener('click', swallow, true);
    };
  }, []);
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View ref={host} style={StyleSheet.absoluteFill} testID="swipe-host">
      {prev ? <View ref={under} pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.55 } as any]} testID="swipe-under">{renderUnder(prev)}</View> : null}
      <View ref={layer} style={[StyleSheet.absoluteFill, { willChange: 'transform' } as any]} testID="swipe-layer">{children}</View>
    </View>
  );
}
