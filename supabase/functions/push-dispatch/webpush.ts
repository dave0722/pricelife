/**
 * Minimal Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) using only Web Crypto.
 * Works in Supabase Edge Functions (Deno) and in Node 18+ tests.
 */
export function b64urlDecode(s: string): Uint8Array {
  const pad = '='.repeat((4 - (s.length % 4)) % 4);
  const b64 = (s + pad).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function b64urlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function originOf(url: string): string {
  const u = new URL(url);
  return u.origin;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

function te(s: string): Uint8Array {
  return new TextEncoder().encode(s);
}

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

async function hkdf(ikm: Uint8Array, salt: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const prk = await hmacSha256(salt, ikm);
  const t = await hmacSha256(prk, concat(info, new Uint8Array([1])));
  return t.slice(0, length);
}

export function vapidJwk(publicKeyB64: string, privateKeyB64: string): JsonWebKey {
  const pub = b64urlDecode(publicKeyB64);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('bad_vapid_public');
  return {
    kty: 'EC',
    crv: 'P-256',
    x: b64urlEncode(pub.slice(1, 33)),
    y: b64urlEncode(pub.slice(33, 65)),
    d: privateKeyB64.replace(/=+$/g, ''),
  };
}

export async function vapidJwt(endpoint: string, subject: string, publicKeyB64: string, privateKeyB64: string, nowSec = Math.floor(Date.now() / 1000)): Promise<string> {
  const header = b64urlEncode(te(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64urlEncode(te(JSON.stringify({
    aud: originOf(endpoint),
    exp: nowSec + 12 * 60 * 60,
    sub: subject,
  })));
  const signingInput = te(header + '.' + payload);
  const jwk = vapidJwk(publicKeyB64, privateKeyB64);
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, signingInput));
  return header + '.' + payload + '.' + b64urlEncode(sig);
}

export async function encryptPayload(plaintext: Uint8Array, p256dh: string, auth: string, recordSize = 4096): Promise<Uint8Array> {
  const userPub = b64urlDecode(p256dh);
  const userAuth = b64urlDecode(auth);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const localPub = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const userKey = await crypto.subtle.importKey('raw', userPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: userKey }, local.privateKey, 256));

  const ikm = await hkdf(shared, userAuth, concat(te('WebPush: info\0'), userPub, localPub), 32);
  const cek = await hkdf(ikm, salt, te('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(ikm, salt, te('Content-Encoding: nonce\0'), 12);

  // One record: body + delimiter 0x02 (no padding).
  const body = concat(plaintext, new Uint8Array([2]));
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, body));

  const header = new Uint8Array(16 + 4 + 1 + localPub.length);
  header.set(salt, 0);
  header[16] = (recordSize >> 24) & 0xff;
  header[17] = (recordSize >> 16) & 0xff;
  header[18] = (recordSize >> 8) & 0xff;
  header[19] = recordSize & 0xff;
  header[20] = localPub.length;
  header.set(localPub, 21);
  return concat(header, ct);
}

export type PushKeys = { endpoint: string; p256dh: string; auth: string };

export async function sendWebPush(
  sub: PushKeys,
  payload: { title: string; body: string; url?: string },
  vapid: { publicKey: string; privateKey: string; subject: string },
): Promise<{ status: number; gone: boolean }> {
  const jwt = await vapidJwt(sub.endpoint, vapid.subject, vapid.publicKey, vapid.privateKey);
  const body = await encryptPayload(te(JSON.stringify({ title: payload.title, body: payload.body, url: payload.url || './' })), sub.p256dh, sub.auth);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: `vapid t=${jwt},k=${vapid.publicKey}`,
      'Crypto-Key': `p256ecdsa=${vapid.publicKey}`,
      TTL: '86400',
      Urgency: 'normal',
      'Content-Type': 'application/octet-stream',
      'Content-Encoding': 'aes128gcm',
    },
    body,
  });
  const gone = res.status === 404 || res.status === 410;
  return { status: res.status, gone };
}
