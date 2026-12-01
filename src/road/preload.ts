/**
 * Road to Riches warm-up while the Map is idle (load-time fix, Nov 29 2026: older phones waited ~1 min on a first visit).
 * The 3D code chunk, the light map (HDR), the ride you will see and today's backdrop are fetched in the background,
 * two at a time at low priority, so tapping Road to Riches finds them in the service worker / HTTP cache. Nothing is
 * fetched on Save-Data or 2G. When the Road screen mounts it stops the queue (stopRoadPrefetch) and the scene waits for
 * whatever is still in flight (prefetchSettled) instead of downloading the same file twice. No three.js in here: this
 * module sits in the main bundle.
 */
import type { RideId } from './road';
import { rideModelFiles } from './vehicles';

const inflight = new Map<string, Promise<void>>();
let queue: string[] = []; let active = 0; let started = false; let stopped = false;

/** The files the Road screen needs before its first frame, in the order the scene uses them. */
export function roadCriticalUrls(ride: RideId, o: { base?: string; hd: boolean; plate: string }): string[] {
  const base = o.base ?? '/road/'; const files = rideModelFiles(ride);
  return [
    `${base}env-night-city.hdr`,
    ...files.map((f) => `${base}models/${f}`),
    ...(files.some((f) => f.endsWith('.glb') && !f.startsWith('runner/')) ? [`${base}libs/basis_transcoder.js`, `${base}libs/basis_transcoder.wasm`] : []),
    o.hd ? `${base}plates-hd/${o.plate}.webp` : `${base}plates/${o.plate}.jpg`,
  ];
}

function slowLink(): boolean {
  const c: any = typeof navigator !== 'undefined' ? (navigator as any).connection : null;
  return !!c && (!!c.saveData || /(^|-)2g$/.test(String(c.effectiveType || '')));
}

function pump() {
  while (!stopped && active < 2 && queue.length) {
    const u = queue.shift()!; active++;
    const p = fetch(u, { priority: 'low', credentials: 'same-origin' } as RequestInit)
      .then((r) => (r.ok ? r.arrayBuffer() : null)).then(() => undefined, () => undefined)
      .finally(() => { active--; pump(); });
    inflight.set(u, p);
  }
}

/** Start the warm-up once per app session (web only). */
export function prefetchRoad(ride: RideId, o: { base?: string; hd: boolean; plate: string }): void {
  if (started || typeof window === 'undefined' || typeof fetch !== 'function' || slowLink()) return;
  started = true;
  // the code chunk first (three.js + the scene): the import also parses it now instead of after the tap
  import('./scene').catch(() => {}).finally(() => { if (stopped) return; queue = roadCriticalUrls(ride, o).filter((u) => !inflight.has(u)); pump(); });
}

/** Road screen mounted: no new prefetches; the ones in flight finish. */
export function stopRoadPrefetch(): void { started = true; stopped = true; queue = []; }

/** Resolves once no prefetch of a URL starting with `prefix` is still downloading (immediately if none). */
export function prefetchSettled(prefix: string): Promise<void> {
  const ps: Promise<void>[] = []; for (const [u, p] of inflight) if (u.startsWith(prefix)) ps.push(p);
  return ps.length ? Promise.all(ps).then(() => undefined) : Promise.resolve();
}
