/** iPhone / iPad (including iPadOS that reports as MacIntel). WebKit here is the laggy path: no deviceMemory, no Network Information API, and filter/blur + 3× canvases are expensive. */
export function isIosWeb(): boolean {
  try {
    const n: any = typeof navigator !== 'undefined' ? navigator : undefined;
    if (!n) return false;
    const ua = String(n.userAgent || '');
    if (/iPad|iPhone|iPod/.test(ua)) return true;
    return n.platform === 'MacIntel' && (n.maxTouchPoints ?? 0) > 1;
  } catch {
    return false;
  }
}

/** Hard cap for canvases / WebGL on iOS (devicePixelRatio is 2 or 3). 2× is still sharp; 3× is a large fill-rate cost. */
export const IOS_CANVAS_DPR_CAP = 2;

export function canvasDpr(cap = IOS_CANVAS_DPR_CAP): number {
  const raw = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) || 1;
  return Math.min(raw, isIosWeb() ? Math.min(cap, IOS_CANVAS_DPR_CAP) : cap);
}

/** Phones / tablets (touch-first). Used to cap fill-rate cost for older mobile GPUs. */
export function isMobileGpu(): boolean {
  try {
    if (isIosWeb()) return true;
    if (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) return true;
    const n: any = typeof navigator !== 'undefined' ? navigator : undefined;
    if (n && (n.maxTouchPoints ?? 0) > 0 && typeof screen !== 'undefined' && Math.min(screen.width, screen.height) <= 820) return true;
  } catch { /* ignore */ }
  return false;
}

/** Conservative pixel-ratio ceiling on phones: 3x retina fill rate is what crushes older GPUs. */
export const MOBILE_DPR_CAP = 1.5;
