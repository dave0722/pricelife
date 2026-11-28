/**
 * Anonymous player check-in. Sends a SHA-256 of the existing per-device Showdown secret (never the
 * secret itself, and never a name, IP, or other PII) to public.pl_checkin. Failures are silent so
 * a missing network never blocks play.
 */
import { Platform } from 'react-native';
import { deviceSecret } from '../showdown/api';
import { SUPABASE_URL, SUPABASE_KEY } from '../showdown/config';
import { IS_PREVIEW } from '../config/preview';

export type CheckinEvent = 'open' | 'daily_run' | 'practice' | 'showdown' | 'share';

const OPEN_DEBOUNCE_MS = 10_000;
let lastOpenAt = 0;

export async function sha256hex(s: string): Promise<string> {
  const c: any = (globalThis as any).crypto;
  const subtle = c?.subtle ?? c?.webcrypto?.subtle;
  if (!subtle) throw new Error('no_subtle');
  const buf = await subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** PWA vs browser on web; native platforms report ios / android. */
export function detectPlatform(): 'pwa' | 'browser' | 'android' | 'ios' {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  try {
    const nav: any = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav?.standalone) return 'pwa';
    const mm = (globalThis as any).matchMedia;
    if (typeof mm === 'function') {
      for (const q of ['(display-mode: standalone)', '(display-mode: fullscreen)', '(display-mode: minimal-ui)']) {
        if (mm(q)?.matches) return 'pwa';
      }
    }
  } catch {}
  return 'browser';
}

export async function deviceHash(): Promise<string> {
  return sha256hex(await deviceSecret());
}

/** Fire-and-forget. Safe to call from boot, run events, and Showdown start. */
export async function checkin(event: CheckinEvent): Promise<void> {
  if (IS_PREVIEW) return; // private preview: no analytics
  try {
    if (event === 'open') {
      const n = Date.now();
      if (n - lastOpenAt < OPEN_DEBOUNCE_MS) return;
      lastOpenAt = n;
    }
    const hash = await deviceHash();
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/pl_checkin`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device_hash: hash, p_event: event, p_platform: detectPlatform() }),
    });
  } catch {
    // offline or blocked: ignore
  }
}

/** Test-only: reset the open-event debounce. */
export function resetCheckinDebounce() { lastOpenAt = 0; }
