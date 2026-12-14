# PriceLife opt-in push reminders

**Live since 2026-11-22 (~10:05 PM ET):** migration applied, secrets in Supabase Vault, `push-dispatch` deployed (verify_jwt off), cron `pricelife-push-hourly` scheduled. No test push was sent.

### Where the secrets live

Edge Function secrets could not be set from the build box (the Supabase connector has no secrets tool, and there is no CLI token). The four values are stored in **Supabase Vault** (`vault.secrets`, encrypted) under the names `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT`, `PUSH_CRON_SECRET`. The function reads them through `public.push_config()` (service_role only, migration `20261123020000_push_vault_config.sql`). If you later set real Edge Function secrets with the same names, those take priority. The cron job reads `PUSH_CRON_SECRET` from Vault at run time. A local copy of the cron secret is in `.push-cron-secret` on the build box (gitignored). To rotate: `select vault.update_secret(id, 'new value') from vault.secrets where name = '...'`.

Web Push, opt-in only. A neon pop-up appears automatically ~1.8s after the home screen loads (once the player is onboarded), or ~0.7s after a finished round on the results screen. After "Not now", it re-asks at most once every 3 days (a localStorage flag only). Already subscribed or permission-denied: never shown.

The pop-up matches the browser:

- Android / Chrome / desktop (and iPhone opened from the Home Screen, iOS 16.4+): custom "Never miss a Daily" card; **Allow** starts the real permission prompt from that tap.
- iPhone/iPad Safari, not installed: "Add PriceLife to your Home Screen" with two original CSS/SVG steps (Share, then Add to Home Screen). No copied Apple art.
- Other iPhone browsers (Chrome etc.): "Open in Safari, then add to Home Screen."
- In-app browsers (TikTok, Instagram, Facebook, Messenger, and similar): "Open in Safari/Chrome for daily reminders" with a copy-link button. No Allow button, because push cannot work there.

Settings still has a Daily reminders toggle (or the matching hint).

## What is stored

On the player device: `pricelife.push.prompt.v1` in localStorage (`dismissedAt` only) so we do not ask more than once every three days. No analytics and no PII.

On the server (private schema `push`, not readable by clients): the Web Push subscription (endpoint + p256dh/auth keys) keyed to the SHA-256 of the existing anonymous device secret, an optional time zone, and — only if they finish a Daily Run or Daily Ladder while opted in — that America/New_York date, so the evening nudge is skipped. No names, no play counts, no analytics, no PII.

The VAPID **public** key is in `src/push/config.ts`. The matching **private** key is in `.vapid-private.json` on the build box (gitignored) and must be set as a secret. Never commit or ship the private key.

## Notifications

- Morning (~10:05 AM Eastern): "Today's Daily Ladder is ready. Rank the prices before time runs out." One notification per opted-in device, not one per mode.
- Evening (~8:05 PM Eastern), only if that device has not finished today's Daily Ladder: "Today's Daily Ladder is still open — don't lose your streak."
- Tapping a notification opens today's Daily Ladder (`/?play=ladder`). If it is already done, the app opens on Home.

## Live steps (after David says OK)

1. The original schema (`supabase/migrations/20261122200000_push_subscriptions.sql`) and Vault helper are already live. Apply the follow-up (this is required for subscribe to work):
   `supabase/migrations/20261123210000_push_subscribe_definer.sql`
   It makes `public.push_subscribe` / `push_unsubscribe` / `push_played_daily` SECURITY DEFINER so anon can call them without USAGE on the private `push` schema, and it revokes client execute on the dispatch wrappers.
2. Set Edge Function secrets on project `gsbijqcjykwrrwqmeevp` (values are in `.vapid-private.json` on the build box; generate a new `PUSH_CRON_SECRET`, e.g. a long random string):
   - `VAPID_PRIVATE_KEY` — the `privateKey` field
   - `VAPID_PUBLIC_KEY` — the `publicKey` field (same as `src/push/config.ts`)
   - `VAPID_SUBJECT` — `mailto:daviddpatchen@gmail.com`
   - `PUSH_CRON_SECRET` — a new random secret (not the VAPID key)
3. Deploy the Edge Function `supabase/functions/push-dispatch` (`verify_jwt` is off; the function checks `PUSH_CRON_SECRET` or the service role key).
4. Schedule the hourly cron by running `supabase/functions/push-dispatch/schedule.sql` with `PUSH_CRON_SECRET_VALUE` replaced by the real secret. The function no-ops except at 10:00 and 20:00 America/New_York.
5. Optional one-shot test (same secret): POST `{ "kind": "morning" }` to `/functions/v1/push-dispatch`.
6. Rebuild the web app and deploy as usual. **The upload must not contain `404.html`.** Players on the installed PWA should close and reopen the game once to pick up the new service worker.


## Files

- Client: `src/push/capability.ts`, `src/push/client.ts`, `src/push/config.ts`, `src/push/PushPrompt.tsx`
- Service worker handlers: added in `scripts/pwa-postexport.cjs` (precache behavior unchanged)
- Settings toggle / iPhone hint: `src/screens/SettingsScreen.tsx`
- Privacy: `src/legal/texts.ts` (and generated `docs/PRIVACY.md`)
- Migration: `supabase/migrations/20261122200000_push_subscriptions.sql`
- Sender: `supabase/functions/push-dispatch/`
- Rotate keys: `node scripts/gen-vapid.cjs --force`, then update `src/push/config.ts` and the secrets
