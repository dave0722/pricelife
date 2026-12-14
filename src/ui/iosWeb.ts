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
