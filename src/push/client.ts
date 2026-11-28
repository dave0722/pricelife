/**
 * Opt-in Web Push: subscribe this browser, send the endpoint+keys to the server keyed to the
 * existing anonymous device secret, and drop the subscription when the player turns reminders off.
 * Failures are silent so a missing network never blocks play. E2E builds talk only to the local
 * test server (same SUPABASE_URL guard as the rest of the app).
 */
import { Platform } from 'react-native';
import { deviceSecret } from '../showdown/api';
import { SUPABASE_URL, SUPABASE_KEY } from '../showdown/config';
import { VAPID_PUBLIC_KEY } from './config';
import { e2ePushFlag, isInAppBrowser, needsHomeScreenHint, pushSupported, type PushStatus } from './capability';
import { rpcAllowed } from '../config/preview';

export type { PushStatus };

function urlB64ToBytes(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function tzName(): string | null {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return typeof tz === 'string' && tz.length > 0 && tz.length <= 64 ? tz : null;
  } catch { return null; }
}

async function rpc(fn: string, args: Record<string, unknown>): Promise<unknown> {
  if (!rpcAllowed(fn)) throw new Error('push_rpc_preview'); // private preview: no push subscriptions
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!res.ok) throw new Error('push_rpc_' + res.status);
  const text = await res.text();
  try { return text ? JSON.parse(text) : null; } catch { return null; }
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const ready = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((r) => setTimeout(() => r(null), 4000)),
    ]);
    return ready || (await navigator.serviceWorker.getRegistration()) || null;
  } catch { return null; }
}

export async function getPushStatus(): Promise<PushStatus> {
  const forced = e2ePushFlag('pushState');
  if (forced === 'on' || forced === 'off' || forced === 'denied' || forced === 'unsupported' || forced === 'needs-homescreen' || forced === 'in-app') return forced;
  if (e2ePushFlag('pushIos') === '1') return 'needs-homescreen';
  if (e2ePushFlag('pushInApp') === '1') return 'in-app';
  if (Platform.OS !== 'web') return 'unsupported';
  if (isInAppBrowser()) return 'in-app';
  if (needsHomeScreenHint()) return 'needs-homescreen';
  if (!pushSupported()) return 'unsupported';
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'denied') return 'denied';
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? 'on' : 'off';
  } catch { return 'off'; }
}

export async function enablePush(): Promise<PushStatus> {
  if (Platform.OS !== 'web') return 'unsupported';
  if (e2ePushFlag('pushInApp') === '1' || isInAppBrowser()) return 'in-app';
  if (needsHomeScreenHint() || e2ePushFlag('pushIos') === '1') return 'needs-homescreen';
  if (!pushSupported()) return 'unsupported';
  try {
    if (typeof Notification === 'undefined') return 'unsupported';
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    if (perm !== 'granted') return perm === 'denied' ? 'denied' : 'off';
    const reg = await registration();
    if (!reg?.pushManager) return 'unsupported';
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlB64ToBytes(VAPID_PUBLIC_KEY) as BufferSource,
      });
    }
    const json = sub.toJSON();
    const endpoint = json.endpoint;
    const p256dh = json.keys?.p256dh;
    const auth = json.keys?.auth;
    if (!endpoint || !p256dh || !auth) throw new Error('incomplete_subscription');
    await rpc('push_subscribe', { p_secret: await deviceSecret(), p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_tz: tzName() });
    return 'on';
  } catch {
    return 'off';
  }
}

export async function disablePush(): Promise<void> {
  if (Platform.OS !== 'web') return;
  try {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    const endpoint = sub?.endpoint;
    if (sub) await sub.unsubscribe().catch(() => {});
    await rpc('push_unsubscribe', { p_secret: await deviceSecret(), p_endpoint: endpoint ?? null });
  } catch {
    // offline: local unsubscribe already tried; the next morning send will drop a gone endpoint
  }
}

/** Tell the server this device finished today's Daily Run or Daily Ladder, so the evening nudge is skipped. */
export async function notePushDailyPlayed(): Promise<void> {
  if (Platform.OS !== 'web') return;
  try {
    const status = await getPushStatus();
    if (status !== 'on') return;
    await rpc('push_played_daily', { p_secret: await deviceSecret() });
  } catch {}
}

/** If the browser already granted permission, store the subscription again (no prompt).
 *  Recovers devices that allowed notifications before the subscribe RPC was fixed. */
export async function syncPushIfGranted(): Promise<PushStatus> {
  if (Platform.OS !== 'web') return 'unsupported';
  if (e2ePushFlag('pushInApp') === '1' || isInAppBrowser()) return 'in-app';
  if (needsHomeScreenHint() || e2ePushFlag('pushIos') === '1') return 'needs-homescreen';
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return getPushStatus();
  } catch {
    return getPushStatus();
  }
  return enablePush();
}
