/**
 * PriceLife World network layer (t940u).
 *  - NetProfile: fast / moderate / slow / unstable, picked from navigator.connection (+ saveData, deviceMemory) and
 *    re-judged from what the downloads actually do (measured throughput, failure rate).
 *  - Fetcher: priority queue with a per-profile concurrency cap, STALL timeouts (a slow-but-moving download is never
 *    killed, a dead one is), controlled retries with backoff + jitter, a memo of permanently failed URLs (never
 *    re-requested in a loop), and byte / failure counters for the report.
 *  - assetUrl(): every World asset URL carries ?v=<content hash of /world + runner assets> so the service worker and
 *    the HTTP cache can keep them forever without ever serving stale art.
 */
import { isIosWeb } from '../ui/iosWeb';

export type NetName = 'fast' | 'moderate' | 'slow' | 'unstable';
export interface NetProfile {
  name: NetName;
  /** parallel downloads */ concurrency: number;
  /** abort a request that receives no bytes for this long (ms) */ stallMs: number;
  /** first-byte (headers) timeout (ms) */ headMs: number;
  retries: number; backoffMs: number;
  /** highest graphics tier picked automatically */ maxQuality: 'low' | 'medium' | 'high' | 'ultra';
  /** props farther than this from the spawn load only after the player can move (m) */ nearRadius: number;
  /** traffic + pedestrians share of the tier's budget while loading, ramped to 1 afterwards */ trafficStartDelayMs: number;
}
export const PROFILES: Record<NetName, NetProfile> = {
  fast: { name: 'fast', concurrency: 8, stallMs: 12000, headMs: 15000, retries: 2, backoffMs: 400, maxQuality: 'ultra', nearRadius: 260, trafficStartDelayMs: 0 },
  moderate: { name: 'moderate', concurrency: 5, stallMs: 15000, headMs: 20000, retries: 3, backoffMs: 700, maxQuality: 'high', nearRadius: 200, trafficStartDelayMs: 1500 },
  slow: { name: 'slow', concurrency: 3, stallMs: 25000, headMs: 30000, retries: 3, backoffMs: 1500, maxQuality: 'low', nearRadius: 140, trafficStartDelayMs: 6000 },
  unstable: { name: 'unstable', concurrency: 2, stallMs: 15000, headMs: 20000, retries: 5, backoffMs: 1200, maxQuality: 'medium', nearRadius: 140, trafficStartDelayMs: 5000 },
};

export function detectProfile(): NetProfile {
  try {
    const n: any = (globalThis as any).navigator; const c = n?.connection;
    // iOS Safari: no Network Information API. Cap Auto graphics at medium (High is 2× DPR, 2048 shadows, post, 60 fps).
    if (!c) return isIosWeb() ? { ...PROFILES.moderate, maxQuality: 'medium' } : PROFILES.moderate;
    const t = String(c.effectiveType ?? ''); const dl = Number(c.downlink ?? 0), rtt = Number(c.rtt ?? 0);
    if (c.saveData || t === 'slow-2g' || t === '2g' || (dl > 0 && dl < 0.7)) return PROFILES.slow;
    if (t === '3g' || rtt > 600 || (dl > 0 && dl < 2)) return PROFILES.slow;
    if (t === '4g' && dl >= 5 && rtt < 200) return PROFILES.fast;
    return PROFILES.moderate;
  } catch { return PROFILES.moderate; }
}

declare const process: { env: Record<string, string | undefined> };
export const WORLD_V: string = (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_WORLD_V) || 'dev';
export function assetUrl(u: string): string { return /^(\/world\/|\/road\/)/.test(u) && !u.includes('?') ? `${u}?v=${WORLD_V}` : u; }

export interface NetStats { profile: NetName; bytes: number; requests: number; retried: number; failed: string[]; mbps: number; inflight: number; queued: number }
export interface Fetcher {
  get(url: string, prio?: number): Promise<ArrayBuffer>;
  stats(): NetStats;
  profile(): NetProfile;
  /** forget the failed-URL memo (user pressed retry) */ resetFailed(): void;
  setProfile(p: NetProfile): void;
}

export function createFetcher(initial: NetProfile): Fetcher {
  let prof = initial; let inflight = 0; let bytes = 0, requests = 0, retried = 0; let tFirst = 0, tLast = 0;
  const failed = new Map<string, string>(); const q: { prio: number; seq: number; run: () => void }[] = []; let seq = 0;
  const pump = () => { while (inflight < prof.concurrency && q.length) { q.sort((a, b) => a.prio - b.prio || a.seq - b.seq); q.shift()!.run(); } };
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function once(url: string): Promise<ArrayBuffer> {
    const ac = new AbortController(); let t: any = setTimeout(() => ac.abort(), prof.headMs); if (!tFirst) tFirst = performance.now();
    try {
      const r = await fetch(url, { signal: ac.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const total = Number(r.headers.get('content-length') ?? 0); const chunks: Uint8Array[] = []; let got = 0;
      if (r.body && (r.body as any).getReader) {
        const rd = r.body.getReader();
        for (;;) { clearTimeout(t); t = setTimeout(() => ac.abort(), prof.stallMs); const { done, value } = await rd.read(); if (done) break; chunks.push(value!); got += value!.length; }
        const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
        if (total && got < total) throw new Error('truncated');
        bytes += got; tLast = performance.now(); return out.buffer;
      }
      const b = await r.arrayBuffer(); bytes += b.byteLength; tLast = performance.now(); return b;
    } finally { clearTimeout(t); }
  }
  async function job(url: string): Promise<ArrayBuffer> {
    let err: any;
    for (let a = 0; a <= prof.retries; a++) {
      try { requests++; return await once(url); } catch (e: any) { err = e; if (a < prof.retries) { retried++; await sleep(prof.backoffMs * 2 ** a * (0.7 + Math.random() * 0.6)); } }
    }
    failed.set(url, String(err?.message ?? err)); throw err;
  }
  const api: Fetcher = {
    get(url, prio = 5) {
      const f = failed.get(url); if (f) return Promise.reject(new Error(`skipped (failed earlier: ${f})`));
      return new Promise<ArrayBuffer>((res, rej) => { q.push({ prio, seq: seq++, run: () => { inflight++; job(url).then(res, rej).finally(() => { inflight--;
        // adaptive: a link that turns out slower than its label is demoted for the rest of the session
        const mbps = tLast - tFirst > 4000 && bytes > 200_000 ? (bytes * 8) / ((tLast - tFirst) * 1000) : 0; if (mbps && mbps < 1.2 && prof.name !== 'slow') prof = PROFILES.slow; else if (failed.size >= 3 && requests > 0 && failed.size / requests > 0.2 && prof.name !== 'unstable') prof = PROFILES.unstable;
        pump(); }); } }); pump(); });
    },
    stats: () => ({ profile: prof.name, bytes, requests, retried, failed: [...failed.keys()], mbps: tLast > tFirst ? (bytes * 8) / ((tLast - tFirst) * 1000) : 0, inflight, queued: q.length }),
    profile: () => prof, resetFailed: () => failed.clear(), setProfile: (p) => { prof = p; },
  };
  return api;
}
