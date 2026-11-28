import * as fs from 'fs';
import * as path from 'path';
import { isIosWeb, isInAppBrowser, isIosSafari, isStandalonePwa, needsHomeScreenHint, preferredBrowserName, promptKind, pushApiPresent, pushSupported } from '../../src/push/capability';
import { PROMPT_STORAGE_KEY, REASK_MS, markPromptDismissed, shouldOfferPrompt } from '../../src/push/promptState';
import { VAPID_PUBLIC_KEY, PUSH_MORNING, PUSH_EVENING } from '../../src/push/config';
import { originOf, vapidJwk, vapidJwt, b64urlDecode, b64urlEncode } from '../../supabase/functions/push-dispatch/webpush';
import { LAST_UPDATED, PRIVACY } from '../../src/legal/texts';

const root = path.join(__dirname, '../..');

beforeEach(() => {
  delete (globalThis as any).navigator;
  delete (globalThis as any).matchMedia;
  delete (globalThis as any).window;
  delete (globalThis as any).Notification;
  delete (globalThis as any).PushManager;
});

function nav(partial: Record<string, unknown>) {
  (globalThis as any).window = globalThis;
  (globalThis as any).navigator = { userAgent: '', platform: 'Win32', maxTouchPoints: 0, ...partial };
}

test('VAPID public key is a 65-byte uncompressed P-256 point and is not the private key', () => {
  const pub = b64urlDecode(VAPID_PUBLIC_KEY);
  expect(pub.length).toBe(65);
  expect(pub[0]).toBe(4);
  const secretPath = path.join(root, '.vapid-private.json');
  if (fs.existsSync(secretPath)) {
    const secret = JSON.parse(fs.readFileSync(secretPath, 'utf8'));
    expect(secret.publicKey).toBe(VAPID_PUBLIC_KEY);
    expect(secret.privateKey).not.toBe(VAPID_PUBLIC_KEY);
    expect(b64urlDecode(secret.privateKey).length).toBe(32);
  }
  const src = fs.readFileSync(path.join(root, 'src/push/config.ts'), 'utf8');
  expect(src).not.toMatch(/privateKey/);
});

test('isIosWeb / standalone / needsHomeScreenHint / pushSupported', () => {
  expect(isIosWeb()).toBe(false);
  nav({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)' });
  expect(isIosWeb()).toBe(true);
  expect(isStandalonePwa()).toBe(false);
  expect(needsHomeScreenHint()).toBe(true);
  expect(pushSupported()).toBe(false);

  (globalThis as any).navigator.standalone = true;
  expect(isStandalonePwa()).toBe(true);
  expect(needsHomeScreenHint()).toBe(false);

  nav({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 5 });
  expect(isIosWeb()).toBe(true);
  expect(needsHomeScreenHint()).toBe(true);

  nav({ userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120' });
  expect(isIosWeb()).toBe(false);
  expect(needsHomeScreenHint()).toBe(false);
  expect(pushApiPresent()).toBe(false);
  (globalThis as any).PushManager = function PushManager() {};
  (globalThis as any).Notification = function Notification() {};
  (globalThis as any).navigator.serviceWorker = {};
  expect(pushApiPresent()).toBe(true);
  expect(pushSupported()).toBe(true);
});

test('vapidJwt is ES256, aud is the endpoint origin, exp is ~12h', async () => {
  const secretPath = path.join(root, '.vapid-private.json');
  if (!fs.existsSync(secretPath)) return;
  const secret = JSON.parse(fs.readFileSync(secretPath, 'utf8'));
  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc';
  const now = 1_700_000_000;
  const jwt = await vapidJwt(endpoint, secret.subject, secret.publicKey, secret.privateKey, now);
  const [h, p, s] = jwt.split('.');
  const header = JSON.parse(Buffer.from(h, 'base64url').toString());
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
  expect(payload.aud).toBe('https://fcm.googleapis.com');
  expect(payload.exp).toBe(now + 12 * 3600);
  expect(payload.sub).toBe('mailto:daviddpatchen@gmail.com');
  expect(b64urlDecode(s).length).toBe(64);
  expect(originOf(endpoint)).toBe('https://fcm.googleapis.com');
  const jwk = vapidJwk(secret.publicKey, secret.privateKey);
  expect(jwk.kty).toBe('EC');
  expect(jwk.crv).toBe('P-256');
  expect(jwk.d).toBe(secret.privateKey);
});

test('morning and evening copy stay spoiler-free (no prices or answers)', () => {
  expect(PUSH_MORNING.body.toLowerCase()).not.toMatch(/\$|price is|answer/);
  expect(PUSH_EVENING.body.toLowerCase()).toMatch(/streak|still open/);
});

test('morning push is Ladder-only, one payload, and opens the Ladder', () => {
  expect(PUSH_MORNING.title).toBe('PriceLife');
  expect(PUSH_MORNING.body).toBe("Today's Daily Ladder is ready. Rank the prices before time runs out.");
  expect(PUSH_MORNING.body).not.toMatch(/Daily Run/i);
  expect(PUSH_MORNING.url).toBe('./?play=ladder');
  expect(PUSH_EVENING.body).toMatch(/Daily Ladder/);
  expect(PUSH_EVENING.body).not.toMatch(/Daily Run/i);
  expect(PUSH_EVENING.url).toBe('./?play=ladder');
});

test('privacy policy documents opt-in push and how to turn it off', () => {
  expect(LAST_UPDATED).toBe('November 22, 2026');
  expect(PRIVACY).toMatch(/Web Push subscription/);
  expect(PRIVACY).toMatch(/Daily reminders/);
  expect(PRIVACY).toMatch(/last_daily_day|that date on the subscription/i);
  const md = fs.readFileSync(path.join(root, 'docs/PRIVACY.md'), 'utf8');
  expect(md).toMatch(/Web Push subscription/);
  expect(md).toContain('Settings → Daily reminders');
});

test('migration is private (RLS, no anon table grants) and exposes only the client RPCs to anon', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261122200000_push_subscriptions.sql'), 'utf8');
  expect(sql).toMatch(/create schema if not exists push/);
  expect(sql).toMatch(/enable row level security/);
  expect(sql).toMatch(/revoke all on all tables in schema push from public, anon, authenticated/);
  expect(sql).toMatch(/create function public\.push_subscribe/);
  expect(sql).toMatch(/create function public\.push_unsubscribe/);
  expect(sql).toMatch(/create function public\.push_played_daily/);
  // service-only helpers are not granted to anon
  const anonGrant = sql.split('grant execute on function')[1];
  expect(sql).toMatch(/grant execute on function\s+[\s\S]*public\.push_subscribe[\s\S]*to anon, authenticated/);
  expect(sql).toMatch(/grant execute on function\s+[\s\S]*public\.push_due[\s\S]*to service_role/);
  const clientGrants = sql.slice(sql.lastIndexOf('grant execute on function\n  public.push_subscribe'));
  expect(clientGrants).toMatch(/push_subscribe/);
  expect(clientGrants).toMatch(/push_unsubscribe/);
  expect(clientGrants).toMatch(/push_played_daily/);
  expect(clientGrants.split('to anon')[0]).not.toMatch(/push_due/);
  expect(clientGrants.split('to anon')[0]).not.toMatch(/push_gone/);
  expect(sql).toMatch(/extensions\.digest\(p_secret, 'sha256'\)/);
  expect(sql).toMatch(/Do NOT apply until David says OK/);
});

test('generated service worker keeps precache and adds push + notificationclick', () => {
  const src = fs.readFileSync(path.join(root, 'scripts/pwa-postexport.cjs'), 'utf8');
  expect(src).toMatch(/addEventListener\('push'/);
  expect(src).toMatch(/addEventListener\('notificationclick'/);
  expect(src).toMatch(/self\.clients\.openWindow/);
  expect(src).toMatch(/caches\.open\(CACHE\)/);
  expect(src).toMatch(/!f\.endsWith\('metadata\.json'\) && (!f\.startsWith\('\/road\/'\) && )?!\['\/sw\.js', '\/404\.html'/);
  expect(src).toMatch(/Do not enable auto ads|404\.html/);
});

test('Settings and App mount the prompt / toggle, dismiss is localStorage-only, reset unsubscribes', () => {
  const settings = fs.readFileSync(path.join(root, 'src/screens/SettingsScreen.tsx'), 'utf8');
  expect(settings).toMatch(/PushSettingsRow/);
  const row = fs.readFileSync(path.join(root, 'src/push/PushPrompt.tsx'), 'utf8');
  expect(row).toMatch(/toggle-push/);
  expect(row).toMatch(/Daily reminders/);
  expect(row).toMatch(/Never miss a Daily/);
  expect(row).toMatch(/Get a daily reminder when the new Daily Ladder drops/);
  expect(row).toMatch(/Open in \{browser\} for daily reminders/);
  expect(row).toMatch(/ShareGlyph/);
  expect(row).toMatch(/AddGlyph/);
  expect(row).not.toMatch(/App Store|apple.com|SF Symbols/i);
  expect(row).toMatch(/shouldOfferPrompt/);
  expect(row).toMatch(/markPromptDismissed/);
  expect(row).toMatch(/syncPushIfGranted/);
  const app = fs.readFileSync(path.join(root, 'App.tsx'), 'utf8');
  expect(app).toMatch(/<PushPrompt \/>/);
  const store = fs.readFileSync(path.join(root, 'src/store/game.ts'), 'utf8');
  expect(store).toMatch(/disablePush\(\)/);
  expect(store).toMatch(/notePushDailyPlayed\(\)/);
  const ads = fs.readFileSync(path.join(root, 'src/revenue/ads.ts'), 'utf8');
  expect(ads).toMatch(/export const ADSENSE_ENABLED = false/);
});

test('b64url roundtrip', () => {
  const u = new Uint8Array([0, 1, 2, 250, 255]);
  expect(Array.from(b64urlDecode(b64urlEncode(u)))).toEqual(Array.from(u));
});


test('in-app browsers, iOS Safari tab, standalone, and Chrome map to the right prompt', () => {
  nav({ userAgent: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/157.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/586.0.0.52.53;IABMV/1;]' });
  expect(isInAppBrowser()).toBe(true);
  expect(promptKind()).toBe('inapp');
  expect(preferredBrowserName()).toBe('Chrome');
  expect(pushSupported()).toBe(false);

  nav({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 305.0.0' });
  expect(isIosWeb()).toBe(true);
  expect(isInAppBrowser()).toBe(true);
  expect(isIosSafari()).toBe(false);
  expect(promptKind()).toBe('inapp');
  expect(preferredBrowserName()).toBe('Safari');
  expect(needsHomeScreenHint()).toBe(false);

  nav({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  expect(isIosSafari()).toBe(true);
  expect(isInAppBrowser()).toBe(false);
  expect(needsHomeScreenHint()).toBe(true);
  expect(promptKind()).toBe('homescreen');

  (globalThis as any).navigator.standalone = true;
  (globalThis as any).PushManager = function PushManager() {};
  (globalThis as any).Notification = function Notification() {};
  (globalThis as any).navigator.serviceWorker = {};
  expect(isStandalonePwa()).toBe(true);
  expect(needsHomeScreenHint()).toBe(false);
  expect(promptKind()).toBe('allow');
  expect(pushSupported()).toBe(true);

  nav({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0.0.0 Mobile/15E148 Safari/604.1' });
  expect(isIosSafari()).toBe(false);
  expect(isInAppBrowser()).toBe(false);
  expect(promptKind()).toBe('open-safari');

  nav({ userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36' });
  (globalThis as any).PushManager = function PushManager() {};
  (globalThis as any).Notification = function Notification() {};
  (globalThis as any).navigator.serviceWorker = {};
  expect(isInAppBrowser()).toBe(false);
  expect(promptKind()).toBe('allow');
  expect(pushSupported()).toBe(true);

  nav({ userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7 Build/TP1A) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36 TikTok 33.0.0' });
  expect(isInAppBrowser()).toBe(true);
  expect(promptKind()).toBe('inapp');
});

test('Not now is localStorage-only and re-asks after three days', () => {
  const mem: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => (k in mem ? mem[k] : null),
    setItem: (k: string, v: string) => { mem[k] = String(v); },
    removeItem: (k: string) => { delete mem[k]; },
    clear: () => { for (const k of Object.keys(mem)) delete mem[k]; },
  };
  const t0 = 1_700_000_000_000;
  expect(shouldOfferPrompt(t0)).toBe(true);
  markPromptDismissed(t0);
  expect(JSON.parse(mem[PROMPT_STORAGE_KEY])).toEqual({ dismissedAt: t0 });
  expect(shouldOfferPrompt(t0 + 1000)).toBe(false);
  expect(shouldOfferPrompt(t0 + REASK_MS - 1)).toBe(false);
  expect(shouldOfferPrompt(t0 + REASK_MS)).toBe(true);
  expect(REASK_MS).toBe(3 * 24 * 60 * 60 * 1000);
  // no other keys, no PII
  expect(Object.keys(mem)).toEqual([PROMPT_STORAGE_KEY]);
});

test('subscribe wrappers are made SECURITY DEFINER and dispatch RPCs are revoked from anon', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/migrations/20261123210000_push_subscribe_definer.sql'), 'utf8');
  expect(sql).toMatch(/Do NOT apply until David says OK/);
  expect(sql).toMatch(/alter function public\.push_subscribe\(text, text, text, text, text\) security definer/);
  expect(sql).toMatch(/alter function public\.push_unsubscribe\(text, text\) security definer/);
  expect(sql).toMatch(/alter function public\.push_played_daily\(text\) security definer/);
  expect(sql).toMatch(/set search_path = ''/);
  expect(sql).toMatch(/revoke all on function[\s\S]*public\.push_due[\s\S]*from public, anon, authenticated/);
  expect(sql).toMatch(/grant execute on function[\s\S]*public\.push_subscribe[\s\S]*to anon, authenticated/);
  expect(sql).toMatch(/grant execute on function[\s\S]*public\.push_due[\s\S]*to service_role/);
});
