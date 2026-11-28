# PriceLife — Guess the Price. Build Your Fortune.

A free, offline-first, **web-first** price-guessing game (installable PWA; Android via Expo, iOS on hold) built with Expo SDK 58,
React Native 0.88 / react-native-web 0.21 and react-native-svg. **Neon theme** (default): glossy painted art (ESRGAN-upscaled, ≥3x DPR)
plus neon SVG/CSS vectors, transform/opacity-only CSS motion with spring easing, reduced-motion aware. Design notes:
`docs/VISUAL-RESEARCH.md`, spec `assets-src/mockup/NEON-SPEC.md`.

No ads, no in-app purchases, no account, no backend, and no data collection. Friends/leaderboard sync is planned
(`docs/SOCIAL-PLAN.md`, seams in `src/social/index.ts`) but not built.

## Navigation and hosting notes
- **Back:** swipe right from the left edge on any non-root screen (iOS-style slide), or use the browser / Android back button.
  Both are disabled during a timed round and its result.
- **Netlify badge:** a public Free-plan Netlify site gets an injected "Powered by Netlify" pill (`iframe#nl-badge-frame`) in the
  bottom-right corner. The app measures it and lifts its bottom buttons above it. To remove it, go to Netlify: Project configuration >
  General > Powered by Netlify badge. If that's locked on Free, a Personal or Pro plan unlocks it.

## Gameplay
- **Daily Run (#N, numbered from 2026-11-01 = #1):** the same items for everyone on a New York calendar day; **10 questions**
  (4 easy / 3 medium / 3 hard) from 2026-11-20 (content v2); earlier dailies keep their 7 items (v1). **20-second clock** per
  question (survives reloads), one official attempt per day, earnings ×2, resets at midnight America/New_York.
- **Pick the price — 6 choices (David, Nov 20 10:51 AM; layout v2 11:43 AM):** every question (daily, practice, archive) shows
  the item name, a short description and a 2x3 grid of 6 price buttons (≥48 px tall, fits 320x568 / 360x640 without scrolling).
  One is the exact price. The options are a cluster of 5 log-spaced prices (random gaps) plus one far price (>50% off); the
  exact price goes in a random cluster slot, so its rank among the sorted prices is ~uniform and median / tightest-cluster
  guessing hits ~chance (`tests/unit/choices-tells.test.ts`). Coverage: some within 10%, some 10–35% off, exactly one >50% off;
  never duplicated as formatted; deterministic per daily item (`src/game/choices.ts`). No pick before the 20 s clock ends = −25.
  The result screen shows all 6 with the correct one (green, ✓) and your pick highlighted, plus "Actual $X · You $Y".
- **Broke start:** a new player starts with $0, 0 points, Broke tier, Ripped White Tee, on foot. Existing saves keep progress.
- **Scoring (`src/game/scoring.ts`, `pointsForGuess`):** percentError = |guess − actual| / actual × 100.
  - 0–1% = 100, >1–5% = 80, >5–10% = 60, >10–20% = 40, >20–35% = 20, >35–50% = 0, >50% off, empty or timeout = −25.
  - No speed bonus. Daily max 1,000. Run and lifetime totals never go below 0 (a penalty is clipped at the run total).
  - A guess within 10% counts as "right" (combo, share-card 🟩, challenges, accuracy stat).
  - The result screen shows the actual price, your guess, % off / % accurate, the points (−25 in pink) and a band ladder with
    your band lit. Grades: Bullseye! (≤1%), Correct! / Hot Streak! / On Fire! (≤10%), So Close! (≤35%), Way Off!, Time's Up!
- **Wealth:** 1 point = $1,000 base × the tier's multiplier (shown as $/pt: Broke $2.70, Starter $11, Comfortable $40, Rich $200,
  Elite $4.8K, Billionaire/Trillionaire $2.6M) × combo (×1 … ×2) × daily ×2. Only positive points pay; penalties never take
  fortune away. Practice pays half, and only its first 3 runs per NY day pay at all. Rates were cut ~30% on Nov 20 so every
  ride takes longer; outfit point thresholds are unchanged.
- **Road to Riches (lifetime):** Broke → Starter $10K → Comfortable $100K → Rich $1M → Elite $10M → Billionaire $1B →
  Trillionaire $1T, riding 10 vehicles: on foot → skateboard → bicycle → moped → compact car → sports car → stretch limo →
  helicopter → private jet → rocket. One gain lifts you at most one ride, so everyone rides all 10.
- **Characters:** first launch shows *Choose Your Character*: 5 unnamed portraits (ids `char1`–`char5`, `char1` is the default) and a required **Your name** field (1–16 characters, basic profanity filter). Your name is your identity on Profile, Leaderboard, Settings and the share card. Switch character or edit your name any time in Settings; progress is shared, so switching never resets anything.
- **Outfits** (Ripped White Tee → Collared Shirt / Collared Blouse → Suit → King / Queen, with cape and crown) unlock only from lifetime **Daily Run** points: 9,000 / 27,000 / 82,000 (raised from 7K / 21K / 63K on Nov 20; outfits a save had already earned are kept, `stats.outfitFloor`).
- **Pacing** (`npm run sim`, real game code, 6-choice model: the player picks the option nearest their estimate; median of 9
  seeds; table in `qa/results/pacing.txt`). Outfit thresholds stay 9K / 27K / 82K (outfit days unchanged). Fortune $/pt rates
  were cut ~30% on Nov 20 so every ride, including milestone vehicles, takes longer:

  | Player | Outfit 2 / 3 / 4 | Billionaire | Trillionaire (rocket) |
  |---|---|---|---|
  | strong (median 9% off, daily + 3 practice) | day 14 / 41 / 123 | day 87 | day 202 |
  | average (median 20% off, daily + 1 practice) | day 18 / 52 / 159 | day 172 | day 402 |
  | casual (median 20% off, daily only, 5 days a week) | day 23 / 76 / 222 | day 304 | day 707 |
  | grinder (median 6% off, daily + 15 practice) | day 12 / 36 / 110 | day 69 | day 162 |

- **Records:** best daily, longest streak and highest milestone are saved and shown on Profile and Journey.
- **Share card** (spoiler-free; Web Share → clipboard → on-screen text): 🟩 within 10% / 🟥 not / ⬛ no guess, points / max,
  points lost to penalties, and a challenge link.
- **Challenge a friend:** `?c=2026-11-19&s=480&n=Dave` (client-side only; future/malformed links rejected, names sanitized,
  scores clamped). **Archive** of every past daily. **Practice** from Home (10 questions, never deals today's daily early).
- **Daily challenges** (3 per day), day streaks, an offline leaderboard against 30 seeded rivals (`social().leaderboard`), and
  4 outfits on a consistent protagonist.
- **Settings** (bottom nav): theme (Neon default), sound, haptics, reduced motion, effects quality, reset, privacy, terms, credits.

## Run it
```bash
npm install
npx expo start            # press a (Android), i (iOS, needs a Mac), w (web)
npm test                  # 80 unit tests (Jest)
npm run typecheck
npm run build:e2e && npm run e2e    # 26 Playwright E2E tests (+ screenshot spec) against the web build
npm run build:web         # production PWA in dist-web/ (serve: npm run serve:web)
```

Android release APK/AAB (local, free): see docs/GO-LIVE.md. Signing uses `plugins/withReleaseSigning.js` and a local upload key that is never committed.

## Layout
| Path | What |
|---|---|
| `src/game/` | Pure, unit-tested logic: scoring, tiers, NY time/daily reset, seeded daily deck, streaks, challenges, leaderboard, save state |
| `src/store/` | App store (useSyncExternalStore), debounced AsyncStorage save, navigation |
| `src/screens/` | 14 screens (incl. Archive and Challenge landing) |
| `src/ui/neon/` | Neon kit (buttons, cards, top bar, progress), motion (springs, parallax, road pulses, coin burst), painted assets |
| `src/ui/` | Theme tokens, shared components, sound/haptics (legacy pixel/3D renderers kept for the other themes) |
| `src/social/` | Auth / friends / score-publisher seams (local stubs only) |
| `tests/sim/` | Pacing simulation on the real game code |
| `tests/unit/` | Jest |
| `qa/e2e/` | Playwright specs (phone-390, Pixel 7, iPhone 14). `qa/QA-REPORT.md` has the results |
| `docs/` | GO-LIVE (costs/steps), PRIVACY, TERMS, STORE-LISTING, AGE-RATING, price verification sheet |
| `screenshots/` | Neon screens (`screenshots/neon/`), `neon-combined.png`, `run.mp4` |
| `ASSETS.md` | Asset sources and licenses |

All prices are **demo data** (approximate, unverified), labeled as such in the app.
