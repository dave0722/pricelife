/**
 * PriceLife daily reminder sender. Invoked by pg_cron (see schedule.sql) or a manual POST.
 * Secrets (never in the repo): VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY, VAPID_SUBJECT, PUSH_CRON_SECRET.
 *   Read from Edge Function env secrets if set; otherwise from Supabase Vault through the
 *   service-role-only RPC public.push_config() (migration 20261123020000_push_vault_config.sql).
 * Auto-provided: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * POST body optional: { "kind": "morning" | "evening" | "auto" }
 * auto (default): send morning at 10:00 America/New_York, evening at 20:00, otherwise no-op.
 */
import { sendWebPush } from './webpush.ts';

const MORNING = {
  title: 'PriceLife',
  body: "Today's Daily Ladder is ready. Rank the prices before time runs out.",
  url: './?play=ladder',
};
const EVENING = {
  title: 'PriceLife',
  body: "Today's Daily Ladder is still open — don't lose your streak.",
  url: './?play=ladder',
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
}

type Config = { VAPID_PRIVATE_KEY?: string; VAPID_PUBLIC_KEY?: string; VAPID_SUBJECT?: string; PUSH_CRON_SECRET?: string };
let cached: { at: number; cfg: Config } | null = null;

async function loadConfig(): Promise<Config> {
  const env: Config = {
    VAPID_PRIVATE_KEY: Deno.env.get('VAPID_PRIVATE_KEY') || undefined,
    VAPID_PUBLIC_KEY: Deno.env.get('VAPID_PUBLIC_KEY') || undefined,
    VAPID_SUBJECT: Deno.env.get('VAPID_SUBJECT') || undefined,
    PUSH_CRON_SECRET: Deno.env.get('PUSH_CRON_SECRET') || undefined,
  };
  if (env.VAPID_PRIVATE_KEY && env.VAPID_PUBLIC_KEY && env.PUSH_CRON_SECRET) return env;
  if (cached && Date.now() - cached.at < 5 * 60_000) return { ...cached.cfg, ...stripEmpty(env) };
  let vault: Config = {};
  try { vault = (await rpc<Config>('push_config', {})) || {}; } catch { vault = {}; }
  cached = { at: Date.now(), cfg: vault };
  return { ...vault, ...stripEmpty(env) };
}

function stripEmpty(c: Config): Config {
  return Object.fromEntries(Object.entries(c).filter(([, v]) => !!v)) as Config;
}

function authorized(req: Request, cfg: Config): boolean {
  const auth = req.headers.get('Authorization') || '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const secret = cfg.PUSH_CRON_SECRET || '';
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const headerSecret = req.headers.get('x-push-secret') || '';
  if (secret && (token === secret || headerSecret === secret)) return true;
  if (service && token === service) return true;
  return false;
}

function nyHour(now = new Date()): { hour: number; day: string } {
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit' });
  const parts = Object.fromEntries(fmt.formatToParts(now).filter((p) => p.type !== 'literal').map((p) => [p.type, p.value]));
  return { hour: Number(parts.hour), day: `${parts.year}-${parts.month}-${parts.day}` };
}

function resolveKind(requested: string | undefined): 'morning' | 'evening' | 'skip' | 'bad' {
  if (!requested || requested === 'auto') {
    const { hour } = nyHour();
    if (hour === 10) return 'morning';
    if (hour === 20) return 'evening';
    return 'skip';
  }
  if (requested === 'morning' || requested === 'evening') return requested;
  return 'bad';
}

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
  const url = Deno.env.get('SUPABASE_URL') || '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${text.slice(0, 400)}`);
  return data as T;
}

type Due = { day: string; kind: string; subscriptions: { endpoint: string; p256dh: string; auth: string }[] };

Deno.serve(async (req) => {
  if (req.method === 'GET' && new URL(req.url).searchParams.get('health') === '1') {
    return json({ ok: true });
  }
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const cfg = await loadConfig();
  if (!authorized(req, cfg)) return json({ error: 'unauthorized' }, 401);

  const vapidPublic = cfg.VAPID_PUBLIC_KEY || '';
  const vapidPrivate = cfg.VAPID_PRIVATE_KEY || '';
  const subject = cfg.VAPID_SUBJECT || 'mailto:daviddpatchen@gmail.com';
  if (!vapidPublic || !vapidPrivate) return json({ error: 'missing_vapid' }, 500);

  let body: { kind?: string } = {};
  try { if (req.headers.get('content-type')?.includes('json')) body = await req.json(); } catch { body = {}; }
  const kind = resolveKind(body.kind);
  if (kind === 'bad') return json({ error: 'bad_kind' }, 400);
  if (kind === 'skip') return json({ ok: true, skipped: true, ...nyHour() });

  const begin = await rpc<{ status: string; day: string; kind: string }>('push_dispatch_begin', { p_kind: kind });
  if (begin.status === 'done' || begin.status === 'busy') return json({ ok: true, ...begin });

  const payload = kind === 'morning' ? MORNING : EVENING;
  const vapid = { publicKey: vapidPublic, privateKey: vapidPrivate, subject };
  let sent = 0, gone = 0, failed = 0, after: string | null = null;
  const page = 200;

  for (let i = 0; i < 50; i++) {
    const due = await rpc<Due>('push_due', { p_kind: kind, p_after: after, p_limit: page });
    const list = due.subscriptions || [];
    if (!list.length) break;
    const results = await Promise.allSettled(list.map(async (sub) => {
      const r = await sendWebPush(sub, payload, vapid);
      if (r.gone) {
        await rpc('push_gone', { p_endpoint: sub.endpoint }).catch(() => {});
        return 'gone' as const;
      }
      if (r.status >= 200 && r.status < 300) return 'sent' as const;
      return 'failed' as const;
    }));
    for (const r of results) {
      if (r.status !== 'fulfilled') { failed++; continue; }
      if (r.value === 'sent') sent++;
      else if (r.value === 'gone') gone++;
      else failed++;
    }
    after = list[list.length - 1].endpoint;
    if (list.length < page) break;
  }

  await rpc('push_dispatch_finish', { p_kind: kind, p_sent: sent, p_gone: gone, p_failed: failed });
  return json({ ok: true, kind, sent, gone, failed, day: begin.day });
});
