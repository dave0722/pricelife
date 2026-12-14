# Change list vs David's master prompt (docs/MASTER-PROMPT.md), Nov 19 2026 10:45 PM ET

## What I inspected first

- **Stack:** Expo SDK 58 / React Native 0.88 / react-native-web 0.21 PWA (`App.tsx`, `src/store/game.ts` custom store, offline service worker
  via `scripts/pwa-postexport.cjs`), Android via Expo. iOS is on hold.
- **Game logic** (pure TS, unit-tested): `src/game/scoring.ts` (points, speed bonus, -25 penalty), `choices.ts` (4 options, deterministic
  distractors spaced ≥1.25x), `state.ts` (runs, save/migration, stats, practice payouts, lifetime daily points), `tiers.ts` (7 tiers,
  10 rides, mode cap), `daily.ts` (seeded shared daily; v2 = 10 questions from 2026-11-20), `challenges.ts`, `leaderboard.ts`
  (local bots), `share.ts`.
- **Screens:** Title, Home/Map, Round, Result, Summary, Journey, Challenges, Leaderboard, Profile, Settings, Character, Upgrade,
  Archive, Challenge-link landing, Legal. Bottom tab bar: Home / Journey / Challenges / Leaderboard / Settings. Profile opens
  from ≡ on Home.
- **Tests:** jest unit tests (scoring, choices, daily, state, picks, tiers, content, misc, pacing sim on the real code) and Playwright
  E2E (phone-390, Pixel 7, iPhone 14).

## Already satisfied (kept)

- Same questions for everyone on the same NY calendar day (seeded); 10 per daily (David's override); four price options;
  progress dots plus "Q n OF 10"; 10 s countdown; answer feedback; neon visual identity; Road to Riches map with glowing markers;
  consistent cartoon protagonist (4 outfits).
- Home, Daily, Practice (button on Home), Journey, Challenges, Leaderboard, Profile, Settings (bottom nav), Question and Result
  screens.
- Persistent progress (localStorage with migration), offline PWA, error boundary, and corrupted-save recovery.
- Lifetime wealth climb Broke → Trillionaire over months; 10 vehicles walk → rocket (overrides the prompt's daily reset, $700K
  tiers and yacht).

## Changes to make

1. **Scoring: closeness plus penalty (exact).**
   - percentError = |pick − actual| / actual × 100.
   - Closeness: ≤1% → 100, ≤5% → 80, ≤10% → 60, ≤20% → 40, ≤35% → 20, else 0.
   - The correct option scores 100. A wrong pick scores closeness − 25 (can be negative). A timeout scores −25.
   - The speed bonus is removed; the timer stays at 10 s.
   - Run (daily) and lifetime totals are clipped at 0. Daily max is 1,000.
2. **Distractors in varied closeness bands:** each item gets one option 5–20% off (40 or 60 closeness), one 20–35% off (20)
   and one more than 35% off (0). They are regenerated deterministically per seed, stay styled like the real price, are never
   duplicated on screen, and are shuffled.
3. **Wealth:** 1 point = $1,000 base × the tier Fortune Multiplier × combo × daily bonus. Only positive points earn. The
   multipliers are recalibrated so the climb to $1T still takes months. Practice payout limits are kept.
4. **Simulation plus outfit thresholds recalibrated** under the new scoring (targets: a strong player gets outfit 2 in ~2 weeks,
   outfit 3 in ~6 weeks and the crown in ~4 months; Trillionaire in months; every player rides all 10 vehicles).
5. **Result screen:** actual price, your pick, its % accuracy (and % off) and the points earned, with the −25 shown in pink and a
   closeness breakdown ("40 close − 25 = +15"). The Summary run log, Journey run log and share card show the same.
6. **Records:** lifetime personal best (best daily), longest streak and highest milestone (highest tier reached) are saved and
   shown on Profile and Journey.
7. **Tap targets ≥ 44 px:** small neon buttons, back/menu/settings icon buttons, toggles and the theme picker. Contrast check on
   dim text (raise `textDim` usage on dark cards where it falls below 4.5:1).
8. **Reusable components / clean errors:** keep the neon kit (`src/ui/neon/kit.tsx`, `motion.tsx`). Game actions keep returning
   typed `GameError`s that the store turns into a toast, never a crash.
9. **iPhone-safe layout:** safe-area insets on the top bar, tab bar and footers (already wired via
   `react-native-safe-area-context`). Verify on the iPhone 14 project.
10. **Tests:** update scoring/choices/picks/state/daily/pacing unit tests and the E2E specs for closeness scoring, no speed
    bonus, the new distractor bands and the records.

## Deferred (per David)

- Secure server-side scoring, accounts and friends (Firebase): later, see docs/SOCIAL-PLAN.md.
- iOS build: on hold.

## Status (Nov 19 2026, 11:30 PM ET)

| # | Change | Status | Where |
|---|---|---|---|
| 1 | Closeness scoring + -25, no speed bonus, clip at 0 | Done | `src/game/scoring.ts` (`pointsForAnswer`), `state.ts` `record()` |
| 2 | Distractors: one per band (5-20 / 20-35 / >35%) | Done (fallback never hit in the catalog x 60 seeds) | `src/game/choices.ts` |
| 3 | 1 pt = $1,000 base, multipliers 0.0025 / 0.01 / 0.05 / 0.25 / 6 / 3,300 / 3,300 (shown as $/pt) | Done | `src/game/tiers.ts` |
| 4 | Sim + outfit thresholds 11,500 / 34,000 / 96,000 daily pts | Done: strong 15 / 43 / 120 days; $1T day 129 | `tests/sim/pacing.ts`, `qa/results/pacing.txt` |
| 5 | Result: price, pick, % accuracy, "40 close − 25 = +15", pink -25, So Close! | Done; Summary log shows accuracy; share card shows "Misses cost" | `ResultScreen.tsx`, `SummaryScreen.tsx`, `share.ts` |
| 6 | Records on Profile + Journey | Done | `ProfileScreen.tsx` (`profile-records`), `JourneyScreen.tsx` |
| 7 | 44 px targets; contrast | Done: E2E check on Home / Round / Result / tabs. Dim text 7.3-10.7:1; pink 5.0:1 on cards (3.9:1 on the brightest sky, used only for large bold text) | `kit.tsx`, `components.tsx`, `qa/e2e/meta.spec.ts` |
| 8 | Reusable components, typed errors | Kept | `src/ui/neon/*` |
| 9 | Safe-area insets | Kept; iPhone 14 project passes | |
| 10 | Tests | 91 unit + 4 pacing; E2E updated | `tests/unit`, `qa/e2e` |

Not done: the Journey screen has no per-run log (the Summary screen has it), so accuracy per question appears on Summary and Result only.

## Update: typed prices, new bands, 20 s timer (David, Nov 19 11:18-11:20 PM)

| Change | Status | Where |
|---|---|---|
| Typed `$` input replaces the 4 choices (decimal keypad, live commas, SUBMIT, Enter), same in practice/archive | Done | `RoundScreen.tsx` (`PriceInput`), `store/game.ts` `guess()` |
| Timeout submits whatever is typed; empty = −25 | Done | `store/game.ts` `timeout(typed)` |
| Bands 100/80/60/40/20, >35–50% = 0, >50% / empty = −25; totals ≥ 0; max 1,000 | Done | `scoring.ts` `pointsForGuess` |
| "Right" = within 10% (combo, marks, challenges); challenge titles updated | Done | `state.ts`, `challenges.ts` |
| Result: actual, your guess, % off, points (pink −25), band ladder | Done | `ResultScreen.tsx` |
| Keyboard-safe layout (visualViewport inset, compact mode) | Done; E2E at 412×480 | `RoundScreen.tsx`, `qa/e2e/meta.spec.ts` |
| 20 s timer everywhere (bar, copy, tests) | Done | `scoring.ts` `QUESTION_SECONDS`, `TimerBar.tsx`, `ChallengeScreen.tsx` |
| Sim with a typed-error model; outfits retuned to 7,000 / 21,000 / 63,000, multipliers ×1.4 | Done: strong 14 / 40 / 119 days; $1T day 161 | `tests/sim/pacing.ts`, `player.ts`, `tiers.ts` |
| Distractor generator | Kept (unused by the UI) | `choices.ts` |

## Update: result screen (David, Nov 19 11:50 PM – Nov 20 12:22 AM)

| Change | Status | Where |
|---|---|---|
| Headline glow box removed (bloom is a radial gradient, no clipped blur box); headline text never truncates | Done | `src/ui/neon/motion.tsx` (`Slam`), `ResultScreen.tsx` |
| Headline by band: PERFECT! / SPOT ON! / SO CLOSE! / GREAT GUESS! / NOT BAD / TOO FAR / WAY OFF (pink) | Done | `scoring.ts` `gradeFor`, `gradeTone` |
| Declutter: only headline, "Actual $X · You $Y", big points, small "N% off", chest, NEXT QUESTION | Done | `ResultScreen.tsx` |
| Band ladder moved to Settings → How to play; demo-price note moved to Settings | Done | `SettingsScreen.tsx` (`how-to-play`, `scoring-table`, `price-note`) |
| Journey tier bar + outfit progress moved to the end-of-run Summary | Done | `SummaryScreen.tsx` (`Progress`, `outfit-progress`) |
| Bigger centred chest; content group vertically centred | Done | `ResultScreen.tsx` |
| 0-point (Too Far) and −25 (Way Off): closed, dimmed chest, no coin burst | Done (new art `assets/neon/chest-closed.webp`) | `ResultScreen.tsx`, `src/ui/neon/assets.ts` |
| Profile copy: "Guesses over 50% off cost 25 pts" | Done | `ProfileScreen.tsx` |
| Credits updated (Montserrat/Inter, generated neon art incl. closed chest, rembg, Real-ESRGAN) | Done | `src/legal/texts.ts` → `docs/CREDITS.md` |

## Update: outfit progression v2 (David, Nov 20 12:45 AM)

| Change | Status | Where |
|---|---|---|
| Outfits now Ripped White Tee (start) → Collared Shirt → Suit → King (cape + crown); same face; thresholds unchanged 7K / 21K / 63K daily pts | Done | `src/ui/neon/player.ts` (`OUTFIT_NAMES`), `assets/neon/avatar-1..4.webp` |
| Art pipeline: `assets-src/mockup/generated/avatars-v2.jpg` → Real-ESRGAN x4plus (`assets-src/mockup/upscaled/avatars-v2-4x.png`) → 4 panel crops at 420 px wide (opaque portraits in rounded frames, so no rembg cutout, same as v1) | Done | `scripts/make-neon-assets.py avatars` |
| Swapped everywhere the portraits appear: Profile header + Character Upgrades, Character screen, Leaderboard player row; the tier-upgrade screen (camera push-in) now shows your current outfit beside the new ride | Done | `ProfileScreen.tsx`, `CharacterScreen.tsx`, `components.tsx` `Avatar`, `UpgradeScreen.tsx` (`upgrade-outfit`) |
| Copy: "Next: Suit", Summary "Next Outfit · …", README | Done | |
| Not applicable: the home-map marker is the ride sprite and the share card is text-only, so neither shows a portrait | — | |

## Update: characters, wordmark fix (David, Nov 20 1:07–1:17 AM)

| Change | Status | Where |
|---|---|---|
| Upgrade screen shows your CURRENT outfit (e.g. Collared Shirt at Rich), never the next one; shot uses a realistic 14K-point save; E2E asserts the label | Done | `UpgradeScreen.tsx` (`upgrade-outfit`), `qa/e2e/neon-shots.spec.ts` |
| Wordmark: stray inner contour lines in P / R / E removed. The outline is now a separate layer behind the gradient fill (stroking the fill traced the font's overlapping contours); viewBox padded so the italic P / E overhang is never clipped | Done; zoom check at Pixel 7 web and Android 360×800 @3: `screenshots/neon/logo-check.png` | `src/ui/neon/kit.tsx` (`Wordmark`), `qa/e2e/logo-check.spec.ts`, `scripts/logo-check.py` |
| Main character is now Blake (blonde, blue eyes; id `classic`, the default) | Done | `src/game/characters.ts` |
| 5 selectable characters, same 4-outfit progression: Blake (King), Ruby (auburn, Queen), Dre (fade, King), Mia (black bob, Queen), Nia (afro puff, Queen). Women's labels: Ripped White Tee / Collared Blouse / Suit / Queen | Done | `characters.ts` (`outfitName`), `assets/neon/chars/<id>-1..4.webp` |
| Art pipeline: panel bounds DETECTED per sheet (Nia's sheet sits taller, y 102–620), crop 3 px inside, top-anchored at one aspect for all, Real-ESRGAN 4x (realesr-animevideov3-x4; x4plus needs ~20 min per strip on this GPU-less box), 420×594 WebP | Done | `scripts/make-neon-assets.py chars` (`panel_bounds`) |
| First launch: neon *Choose Your Character*: 3 + 2 grid of starting-tee cards, the selected character previewed below (tee → King/Queen), START MY CLIMB; persisted; never shown again | Done | `CharacterScreen.tsx` |
| Settings → Character row opens the same picker (Save returns); switching keeps stats, fortune, outfits and name | Done | `SettingsScreen.tsx` (`btn-change-character`) |
| All portrait usages follow the chosen character: Profile, Upgrade, Leaderboard, Settings, Summary labels | Done | `src/ui/neon/look.ts` (`usePlayerLook`), `components.tsx` `Avatar` |
| Older saves (6 vector characters) map to the closest painted one; unknown → Blake | Done | `characterFor()` |
| Tests: `tests/unit/characters.test.ts`; E2E first-run flow (5 cards, 3+2 grid, no overlap, ≥44 px, Queen/King preview, never shown again, Settings switch keeps progress) on phone-390 / Pixel 7 / iPhone 14 | Done | `qa/e2e/core.spec.ts` |

## Update: unnamed characters, required player name (David, Nov 20 1:59–2:00 AM)

| Change | Status | Where |
|---|---|---|
| Character names removed everywhere (picker, preview, Settings, Profile, leaderboard, share card, tests); internal ids `char1`..`char5` (older ids, incl. the named ones above, map over) | Done | `src/game/characters.ts` |
| Picker: portraits only, no subtitle or bio; preview card = START → KING/QUEEN portraits with tiny labels + your typed name, live (dim "Your name" when empty) | Done | `CharacterScreen.tsx` (`char-preview-name`) |
| "Your name" required: trimmed, 1–16 chars, letters/numbers/space/_.-, basic profanity filter (no false positives on Dickson/Hancock/Essex/Grape…); START MY CLIMB disabled until valid | Done | `validName`, `isProfane`; unit + E2E tests |
| No outfit or character name beside the face: Settings row = portrait + your name + Change; Profile header = portrait + your name; Upgrade screen portrait has no label | Done | `SettingsScreen.tsx`, `UpgradeScreen.tsx` |

(The "Blake / Ruby / Dre / Mia / Nia" names in the previous section were removed by this update.)

## Update: production-readiness pass (Nov 20, 1:27 AM brief)

| Change | Status | Where |
|---|---|---|
| Neon crash screen (error boundary) with Back to Map / Reload; global unhandled-rejection guard | Done | `src/ui/ErrorBoundary.tsx`, `App.tsx` |
| SUBMIT tap lost on short screens (iPhone 14, 360x640): leaving compact mode on blur is delayed 450 ms | Fixed | `RoundScreen.tsx` |
| E2E on 5 device projects (adds small Android 360x640 and tablet); new prod spec covering crash recovery, old saves, double-tap scoring and same-origin network | Done | `playwright.config.ts`, `qa/e2e/prod.spec.ts` |
| Web fonts are Latin-subset WOFF2 (84 KB, was ~660 KB); unused pixel fonts dropped; image pre-decoding deferred until after load. Fast-3G first load 13.5 s → 5.2 s | Done | `src/fonts.web.ts`, `scripts/make-web-fonts.sh` |
| Zoomable viewport (a11y 93 → 100); `robots.txt` (SEO 92 → 100); `/` marked no-cache in `_headers` | Done | `scripts/pwa-postexport.cjs` |
| Load test and Netlify-like local server | Done | `qa/e2e/load.spec.ts`, `qa/serve-prod.mjs` |
| TikTok re-rendered: blonde char1 tee → collared → suit → King, fixed logo, typed price, 20 s timer | Done | `marketing/tiktok-15s.mp4` |

## Update: no outfit labels under characters; 2-item TikTok (David, Nov 20 10:01–10:02 AM)

| Change | Status | Where |
|---|---|---|
| Removed every outfit/tier label near character portraits: the picker preview (START / KING / QUEEN), the Profile outfit strip (outfit names and "21K pts" lock labels), the Profile "Next: Suit" name, the tier name beside the Profile face, and the Summary "Next Outfit · Suit" name. Portraits and the player's name stay; no replacement text. | Done | `CharacterScreen.tsx`, `ProfileScreen.tsx`, `SummaryScreen.tsx` |
| E2E guard `expectNoOutfitLabels` on the picker, Settings, Profile, Upgrade and Summary screens | Done | `qa/e2e/helpers.ts`, `core.spec.ts`, `neon-shots.spec.ts` |
| TikTok re-cut: 2 items at near real time (3.5 s each: read, typed guess, reveal, points); progression walk → car → limo → rocket with no outfit labels; same end card | Done | `scripts/make-tiktok.py`, `qa/e2e/promo-capture.spec.ts` |


## Update: 6 multiple-choice prices + broke start (David, Nov 20 10:51 AM)
- Typed `$` input, keyboard inset and SUBMIT removed. Every round shows 6 price buttons (2x3, `choice-0..5`): exact price + 5
  distractors (~3–5%, 8–10%, 15–20%, 25–35%, >50% off; mixed above/below; shuffled; deterministic per daily item; distinct as
  formatted). Scoring bands unchanged (pick scored by its % off); timeout = −25. 20 s timer kept.
- Result screen: 6-answer mini grid, correct = green ✓, your pick outlined in its points colour; "Actual $X · You $Y" kept.
- Settings › How to play and the Challenge screen copy updated.
- New players start broke ($0, 0 pts, Broke, Ripped White Tee, on foot) — `newSave` was already 0; now covered by unit + E2E tests.
  Existing saves (incl. v1 exact-guess and Black-theme saves) load with progress intact (E2E).
- Pacing re-run: ~20–35% faster (see README / `qa/results/pacing.txt`). FLAGGED, thresholds untouched.
- Out of date: `marketing/tiktok-15s.mp4` (shows typing; promo-capture spec skipped), APK in `build-out/`, live Netlify (9dfbc2c).

## Update: answer-position tell fixed + pacing retuned (David, Nov 20 11:43 AM)
- `generateChoices` v2 (`src/game/choices.ts`, seed salt `pick6-v2`): a cluster of 5 log-spaced prices with independent random
  gaps + one far price beyond one end; the real price takes a random cluster slot (FAR_END_BIAS 0.4), so the cluster's shape
  never depends on where the answer is. Coverage: >=1 within 10%, >=1 10-35% off, exactly 1 >50% off (<=72% under / <=150% over),
  others 1.5-45%. Up to 2 distractors are snapped to numbers at least as round as the real price. Memoised per (price, seed).
- New `tests/unit/choices-tells.test.ts` (74 items x 150 seeds): rank ~uniform; median / tightest-pair / tightest-triple /
  geometric-mean strategies hit 18-19% (chance 16.7%; the f968f0e layout: median 25%, tightest triple 48%).
- Outfits 7K / 21K / 63K -> 9K / 27K / 82K; Comfortable+ money multipliers x0.75 (0.052 / 0.26 / 6.3 / 3465). Older saves keep
  every outfit earned under the old thresholds (`stats.outfitFloor`, set once on load). Settings > How to play lists the thresholds.
- Pacing test enforces the typed-price targets again (strong: outfit 2 day 11-17, Suit 36-48, King 105-135).
- E2E: band picks take a preference list (not every band is on every question now); a profile `data-got` attribute checks outfits;
  new prod test for the outfit floor; share-card test retries a dropped WebKit tap.

## Update: bottom buttons vs the Netlify badge; edge-swipe back (David, Nov 20 1:29 PM)
- **What the overlay is:** we don't ship it. Netlify injects it: it's the **"Powered by Netlify" badge**. The script
  `/.netlify/scripts/hud?variant=public` (with `data-account-tier="free"`) adds `iframe#nl-badge-frame`, a ~182x48 pill fixed bottom-right.
  On iPhone 14, Pixel 7 and 360x640 it covered about 3,200–3,700 px² of the Leaderboard and Settings tabs and part of Challenges
  (see `qa/live/`). Free-tier visitors can't dismiss it (`HIDEABLE = variant !== "public" || accountTier !== "free"`).
  **Netlify setting to turn it off:** Project configuration > General > **Powered by Netlify badge**. It takes effect on the next
  request, with no redeploy. If the setting is locked on the Free plan, Personal or Pro unlocks it. A CSP without `'unsafe-inline'`
  in `script-src` would also block it. That's not applied; it's David's call.
- **Bottom clearance:** in `src/ui/bottomInset.ts`, every fixed-bottom control (tab bar, Home CTAs, Title, Round choices + NEXT,
  Result, Upgrade, Challenge, footers) clears `env(safe-area-inset-bottom)` plus an 8 px margin. If a corner badge frame is visible,
  it also clears the badge's measured height (capped at 96 px; it updates when the badge opens or closes, via MutationObserver).
- **Edge-swipe back** (`src/ui/EdgeSwipeBack.tsx`, web): a drag that starts within 24 px of the app column's left edge slides the
  screen right iOS-style. The previous screen shows underneath with parallax. The swipe commits at 35% of the width or on a flick;
  otherwise it springs back. It locks direction after 8 px, so vertical scrolling and horizontal carousels are unaffected.
  It's off on Title/Home and always off in Round / Result / Upgrade / Challenge, so it can't break a timed question.
- **Browser / Android back = in-app back** (`inAppBack()` in `src/store/game.ts`). The history guard in `App.tsx` and
  BackHandler use it. A back press in a timed round is a no-op. Summary back = finish the run → Home.
- E2E: `qa/e2e/nav.spec.ts` (swipe, real touch, no swipe or back in a round, browser back, fake-badge clearance + bottom screenshots).

## Update: bigger countdown, red at 5 s (David, Nov 20 2:19 PM)
- Normal rounds (daily, practice, challenge links) keep the **20 s** clock. The countdown pill is ~19% larger
  (40x26 → 48x31 px, 13 → 15.5 px digits). At **5 s or less** it turns neon red (`#FF2D55`), with a stronger glow and a gentle
  1.08x pulse that is off with reduced motion (`src/ui/neon/timerLook.ts`, `TimerBar.tsx`).
- Fix found on the way: the timer bar never actually drained. react-native-web drops `animationKeyframes` in inline styles.
  The bar now updates its scaleX once per animation frame from the game clock. The pulse uses a `StyleSheet.create` class,
  so its keyframes are emitted. Other inline `kf()`/`loopSine()` motion in the app has the same no-op issue and is unchanged.
- Not built here: the 1v1 version (10 s red threshold) belongs to the multiplayer work on the `multiplayer` branch.
- Tests: `tests/unit/timer-look.test.ts`; `qa/e2e/timer.spec.ts` (all projects + a 1280x800 `desktop` project).

## Update: vehicles take a little longer to earn (David, Nov 20 4:49 PM)
- Mid-tier rides raised ~30% with round numbers: **Skateboard $3K → $4K**, **Moped $40K → $50K**, **Helicopter $100M → $130M**.
  Copy now reads "Next: Skateboard at $4K" / "Next: Moped scooter at $50K".
- Milestone rides stay at the Road to Riches stops so each tier still starts on that vehicle (and Home can match the level):
  Bicycle $10K (Starter), Compact car $100K (Comfortable), Sports car $1M (Rich), Stretch limo $10M (Elite),
  Private jet $1B, Rocket $1T. Outfit thresholds unchanged.
- Pacing (median of 9 seeds, `npm run sim`): skateboard days unchanged (still reached on the same day); moped +0–1 day
  (average 3→4, casual 6→7); helicopter +1–7 days (strong 23→25, average 45→48, casual 79→86, grinder 19→20).
  Milestone vehicles, outfits, and $1B / $1T days are unchanged. Table: `qa/results/pacing.txt`.
- Tests: exact thresholds in `tests/unit/daily.test.ts`; capFortuneGain helicopter case uses `TRAVEL_MODES[7].threshold`.

## Update: Home map matches Profile status (David, Nov 20 4:39 PM)
- Home ("Road to Riches"), Profile and Journey now all read **one** `playerStatus()` selector
  (`src/game/progress.ts`): fortune, wealth tier, ride, next goal, per-point rate, outfit and the header coin label.
- The map marker is the player's **current ride** (on foot = the walking figure, never a bike) plus a portrait of their
  **current outfit**, parked at their real milestone. Progress bar and "STARTER / Next: …" copy come from that same selector.
- Header coins and Profile "Total Earned" share `compactCoins` / `fortuneLabel` (`$21,850`, not `$21.9K`).
- Hydrate raises a stale `highestTierSeen` up to the current fortune's tier on old or partial saves (never lowers it),
  so "Top milestone" can no longer say Broke while the map already shows Starter.
- Map bottom padding includes the Showdown button so the marker is not hidden behind the CTA stack.
- Tests: `tests/unit/progress.test.ts`, hydrate case in `state.test.ts`; `qa/e2e/status-match.spec.ts` (fresh / mid / high,
  Home + Profile + Journey, 390 px screenshots in `screenshots/status-match/`).

## Update: every ride takes longer — slower fortune $/pt (David, Nov 20 5:05 PM)
- Raising only mid-tier unlock dollars was not enough: most day counts did not move. The mid-tier raises
  (Skateboard $4K, Moped $50K, Helicopter $130M) are **reverted**. Unlocks are again skate $3K, bike $10K,
  moped $40K, car $100K, sports $1M, limo $10M, heli $100M, jet $1B, rocket $1T, so each Road to Riches
  milestone still starts on that ride. Copy is again "Next: Skateboard at $3K".
- Fortune economy cut ~30% (nice $/pt labels). 1 point is still $1,000 base. New rates: **Broke $2.70/pt**,
  **Starter $11/pt**, **Comfortable $40/pt**, **Rich $200/pt**, **Elite $4.8K/pt**, **Billionaire / Trillionaire $2.6M/pt**
  (multipliers 0.0027 / 0.011 / 0.040 / 0.20 / 4.8 / 2600; were 0.0035 / 0.014 / 0.052 / 0.26 / 6.3 / 3465).
  Challenge rewards scale with the same multipliers. A perfect first daily guess pays $540 (was $700).
  Outfit point thresholds (9K / 27K / 82K) are unchanged, so outfit days are unchanged.
- Pacing vs the original pre-change table (v2, median of 9 seeds) for an **average** player:
  bike 2→3, moped 3→4, compact car 6→8, sports car 16→21, limo 36→48, helicopter 45→59, jet 130→172,
  rocket 307→402 (all +31–33%, bicycle +50% because 2 days rounded to 3). Skateboard stays day 1: the first
  session still clears $3K. Strong rocket 153→202. Table: `qa/results/pacing.txt`.
- Tests: `tests/unit/tiers.test.ts` published $/pt rates; first-guess $540 in `daily.test.ts`; practice earned
  in `qa/e2e/core.spec.ts`; strong rocket cap raised to 250 days in `pacing.test.ts`.
