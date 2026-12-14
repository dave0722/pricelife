# Save codes (profile-fix, not applied / not deployed)

David, Nov 22 2026 (9:27–9:28 PM): a real player had to create a new leaderboard name after already creating one. There is no Google sign-in. A short no-account save code moves the nickname and progress to another device.

## What players see

- Settings → **Your save code** (10 characters, shown as `XXXXX-XXXXX`, Copy, optional New code).
- Settings and the title screen → **Restore from code**.
- After Reset Progress on the same browser, a **Welcome back** prefill of the existing nickname (identity only — it does not undo the reset). A written-down save code can still restore the old progress if they choose Restore.

## What the server stores

Migration file only: `supabase/migrations/20261123010000_save_codes.sql`.

- `leaderboard.device_keys`: more than one device secret can be the same player.
- `leaderboard.save_codes`: SHA-256 of the code, plus a progress snapshot. The plaintext code is returned once when it is created and is cached on that device only.
- Alphabet: 32 characters (`23456789ABCDEFGHJKLMNPQRSTUVWXYZ`), 10 chars (~50 bits). Rate limits: 8 new codes / day, 5 failed restores / hour / device, 8 failed restores / hour / code, 8 successful restores / day, max 8 devices per player.
- Restore uses official server wealth. If that player has no wealth row yet, the snapshot fortune is seeded through `plausible_wealth` (same clamp as `lb_wealth_seed`). Already-seeded wealth is never overwritten.

No email, no Google, no IP stored for these rates (keyed by hashes of the device secret or the code).

## Live steps (needs your OK — this branch does not do them)

1. Review and **apply** `20261123010000_save_codes.sql` to the live Supabase project when you are ready.
2. **Deploy** the `profile-fix` web build so the Settings UI and the www→apex redirect go live together. Applying the migration without a deploy leaves old clients unchanged; deploying without the migration makes issue/restore fail until the SQL is applied.
3. If www still does not 301 (Cloudflare Workers Static Assets may ignore `_redirects`), add a Cloudflare Redirect Rule: `www.pricelife.app` → `https://pricelife.app/${path}` (301), preserving query and hash. The built `index.html` also has an early JS redirect as a fallback.
4. Do not set new secrets for this feature.

## Why a player had to remake a name

`www.pricelife.app`, `pricelife.app`, `*.workers.dev`, leftover `pricelife.netlify.app` share links, and an iPhone Safari tab vs a Home Screen PWA are different browser origins. Each one mints a new device secret and shows the first-run character picker. Reusing the old name was marked `taken` (or a short name became `fallback_short`) because first-run did not check uniqueness and allowed 1-character / reserved names like “You”.
