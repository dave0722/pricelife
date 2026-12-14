# PriceLife World — audit + prioritized plan (Stage 1)

Branch `pricelife-world` (worktree `/workspace/wt-world`), based on `fdce80c` (close-enough-pay line, contains prod `4e523b7`).
Status: **first playable milestone built, preview-only** (entry button + route only exist when `EXPO_PUBLIC_PREVIEW=1`).
Prod is untouched; the district migration is **pending, not applied** (`supabase/pending/`).

## 1. Audit of the existing project

| Area | What exists today | Keep / change |
|---|---|---|
| App shell | Expo/React Native app exported to a web PWA (`scripts/pwa-postexport.cjs` precache), screen routing in `App.tsx` (`useGame().screen`), Title → Mini Games → Road to Riches (RR) | Keep. World is a new `world` screen, nothing else rerouted. First-run (plain link → RR questions) and returning → Title flows untouched. |
| Price game | questions, scoring, pace60 earning, caps, wealth (`src/store/game.ts`, `src/wealth/*`) | Untouched. World reads wealth, never writes it. |
| RR 3D (`src/road/*`, ~5.5k lines) | three r187, one rAF loop, fixed 60 Hz sim, ACES + sRGB, PMREM sky IBL, KTX2/meshopt GLBs, post (bloom+grade), governor (dpr → shadows → 30 fps → post), perfmon `?perf=1` | Keep as the "drive" mode of the price game. World reuses its loaders/post/vendor KTX2. |
| Server | Supabase RPCs `public.lb_*` → security-definer functions; device secret → `leaderboard.me`; rate limit `check_rate`; `road_buy` ledger rows for owned assets | World adds a separate `world` schema with the same pattern. |
| Accounts/leaderboards | anonymous device secret + optional name; no PII | Untouched. |

### Stutter causes (from `qa/perf-audit.md` + this audit)
1. **GPU-bound world, not JS**: ~1.0M triangles / 87 calls per RR frame (pine 186k, olive 102k instanced ×96, shops 52k, terrain 51k) + half-float 4×MSAA post + per-frame shadow map on High. JS sim is 0.2–0.6 ms.
2. **Old dpr governor** oscillated 16/33 ms frames and climbed dpr on GPU-bound phones (fixed in RR stage 3; World uses a simple step-down-only adaptive dpr).
3. **Shader compiles on first appearance** (SUV swap: +15 programs, 1.5 s frame). World now `compileAsync`s the town after load and each new car before the garage swap.
4. **Resize / castShadow toggles** reallocating post buffers and recompiling every material.
5. **Per-frame allocations + React re-renders** (ped buffers, `put()` arrays, 100 ms RoadScreen re-render, per-coin store emit/save) — fixed in RR; World HUD is throttled to ~6.7 Hz and the loop allocates nothing.
6. **Rider rides**: per-frame IK + 65-bone skinned rider + full `updateMatrixWorld`.
7. Remaining risk: real-device numbers are **unverified** (box has no GPU; SwiftShader only).

## 2. What Stage 1 shipped (preview)
* `src/world/*`: districts config, 12 vehicles, 120 Hz fixed-step arcade physics with interpolation, street layout + colliders, scene (one loop, ACES/sRGB/IBL HDR, texel-snapped follow shadow on High only, Low/Med/High), server client.
* Starter Neighborhood: 6 streets, ~60 CC0 houses facing the street, driveways, mailboxes, trees, hedges, lamps, hydrants, poles, stop signs, traffic light, bus stop, benches, garage at spawn, corner shop + diner, distant downtown skyline. **No traffic anywhere.**
* District 2 **Suburban Heights** visible behind a stone gate with booms + a force-field; gate panel (name, required, yours, remaining, % progress, unlock); unlock = boom animation + gold ring/light pulse (not fireworks) + chime + banner; garage (12 cars, 2 per district) + map.
* `supabase/pending/20261203150000_world_districts.sql` + pglite test (17/17).

## 3. Net worth + thresholds
**Net Worth = spendable wealth + Σ value of owned eligible assets** (currently: `road_buy` ledger rows = RR rides/upgrades bought, valued at what was paid). **Lifetime earnings are tracked separately and never added**, so a coin is counted once: when spent on an asset it moves from spendable to asset value.

Thresholds (configurable in `src/world/districts.ts` *and* the `world.districts` table — server is authoritative):

| District | Required net worth | Strong daily player (median day) | Average | Casual | 5 min every other day |
|---|---|---|---|---|---|
| Starter Neighborhood | 0 | d0 | d0 | d0 | d0 |
| Suburban Heights | $100K | d1 | d3 | d10 | d11 |
| Downtown City | $5M | d4 | d7 | d26 | d37 |
| Luxury Hills | $300M | ~d7 | ~d9 | ~d51 | ~d77 |
| Billionaire Island | $20B | ~d24 | ~d32 | ~d185 | ~d280 |
| Elite International District | $1T | d64 | d99 | d538 | d791 |

Source: `tests/sim/pacing.ts` (the real pace60 + caps model), report in `/workspace/world-proof/district-pacing.txt`. David's example ladder (1B endgame) would be done by ~day 10 for a strong player, so the steps follow the game's existing wealth tiers (Comfortable 5M / Wealthy 300M / Billionaire / Trillionaire). Live board (read-only): 14 of 114 players already ≥ $100K, so District 2 is reachable on day 1 for engaged players.

## 4. Server-side unlocks (no client bypass)
`lb_world_unlock(secret, district)` recomputes net worth from the server's own wealth + `road_buy` rows, enforces order (previous district first), rate-limits 60/h, inserts a permanent row in `world.unlocks` (RLS on, no policies → only the definer can write). Client only renders what the server returns. Until David approves applying the migration, `WORLD_SERVER_READY=false`: prod shows "opens soon", preview builds do a local demo unlock (preview builds never write).

## 5. Prioritized plan (next stages)
| # | Stage | Why / notes |
|---|---|---|
| P0 | **Apply migration** (David's approval) → flip `WORLD_SERVER_READY`, smoke test on preview worker | Gate becomes real; zero client change otherwise. |
| P0 | Real-device perf pass (Android mid + iPhone): perfmon HUD for World, tune Low/Med/High, governor parity with RR | Box has no GPU; current FPS numbers are SwiftShader. |
| P1 | Ship entry point in prod (Mini Games "PriceLife World" button, i18n done) behind a remote flag | After P0. |
| P1 | Downtown City build (5M) — reuse office/pencil/apartment towers already fetched, streetlights, plaza | Skyline already placed at z≈-1200. |
| P1 | KTX2/meshopt-compress the 13 MB of world GLBs (gltf-transform), LODs for houses/trees | ~3–4 MB target; lazy load per district. |
| P2 | On-foot mode: reuse RR rider rig (walk) to leave the car, enter garage/shop | |
| P2 | Owned property: buy a house per district → counts in net worth (asset row), shows on your lot | Same ledger pattern as `road_buy`. |
| P2 | Price-game kiosks in the world (open the existing question flow; pace60 + caps unchanged) | Earning stays only through the price game. |
| P3 | Luxury Hills (300M), Billionaire Island (20B, causeway), Elite International District (1T) | |
| P3 | Day/night cycle tied to device clock; weather | |
| P3 | Ghost multiplayer: other players' cars as read-only ghosts (no PII; name + car only), via Supabase Realtime presence | No traffic on the player's road stays true: ghosts are non-colliding and off your lane. |
| P4 | Missions / collectibles; photo mode; achievements | |

## 6. Hard rules kept
No change to price game/questions/scoring/wealth/leaderboards/accounts; Title-first for returning players and plain-link → RR questions for new devices unchanged; neon default theme unchanged; no traffic; pace60 + caps unchanged; no fireworks (unlock uses a ring/light pulse); language follows phone (all World strings in 6 locales); no tracking/PII; `ADSENSE_ENABLED` still false; migration pglite-only.
