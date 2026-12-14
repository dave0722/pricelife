# PriceLife QA report: production-readiness pass

Date: 2026-11-20, America/New_York (ET). App code is at commit `14a2144`; later commits change only docs, marketing and screenshots.
Build box: Linux with **no GPU** (Chromium uses SwiftShader on the CPU) and no KVM for the Android emulator.

**Nothing has been deployed or posted, and no accounts were created.**

## Update v4: bigger countdown, red at <= 5 s (Nov 20 2026, ~2:41 PM ET)
| Suite | Result |
|---|---|
| TypeScript | clean |
| Jest (`SIM_SEEDS=9 npx jest`, `qa/results/jest-timer.log`) | **111 / 111 passed** (13 suites, incl. the new `timer-look`) |
| E2E, 5 devices + 1280x800 desktop (`qa/results/e2e-timer-6-projects.log`) | 182 passed, 6 failed, 19 skipped. 5 failures were web-smoke with the :8090 production server down (I stopped it while restarting the E2E server). The sixth was a phone-390 core run flake under jest load. |
| Rerun of those (`qa/results/e2e-timer-rerun.log`, web-smoke + core perfect run on all 5 devices) | **10 / 10 passed** |
| `timer.spec.ts` alone, all 6 projects, 2 repeats | 36 / 36 passed |

Screenshots at ~15 s and ~4 s: `screenshots/timer/<project>-{15s,4s}.png` (iphone-14, android-small, pixel-7, phone-390, tablet, desktop).

## Update v3: Netlify badge clearance + edge-swipe / browser back (Nov 20 2026, ~2:15 PM ET)
- **Overlay:** Netlify injects it; it is not in our build. It is the free-plan **"Powered by Netlify" badge**: `iframe#nl-badge-frame` from
  `/.netlify/scripts/hud?variant=public`, a ~182x48 pill at the bottom right. Live probe (`qa/live/probe.mjs`, screenshots `qa/live/*.png`,
  data `qa/live/probe-live.json`) found it covering the Settings and Leaderboard tabs (~3,200–3,700 px²) and part of Challenges on
  iPhone 14, Pixel 7 and 360x640. **To remove it, use the Netlify setting:** Project configuration > General > Powered by Netlify badge.
  If that is locked on Free, Personal or Pro unlocks it.
- **App fix:** bottom clearance = safe-area inset + 8 px margin, plus the badge height while a badge frame is visible.
  Edge-swipe back on non-root screens. Browser and Android back go to in-app back. Both are disabled in a timed round.

| Suite | Result |
|---|---|
| TypeScript | clean |
| Jest (`SIM_SEEDS=9 npx jest`, `qa/results/jest-nav.log`) | **108 / 108 passed** (12 suites) |
| E2E, 5 devices (`SMOKE=1 npx playwright test`, `qa/results/e2e-nav-5-devices.log`) | **170 passed, 0 failed, 19 skipped** in 8.2 min (incl. new `nav.spec.ts` on every device) |
| Swipe tests repeated 3x on tablet / Pixel 7 / iPhone 14 | 15 passed, 3 skipped (CDP touch is Chromium-only) |

Bottom screenshots: `screenshots/bottom/<device>-{round,result}[-badge].png` for phone-390, pixel-7, iphone-14, android-small (360x640), tablet.

## Update v2: answer pattern fixed + pacing retuned (Nov 20 2026, ~12:50 PM ET)
| Suite | Result |
|---|---|
| TypeScript | clean |
| Jest (`SIM_SEEDS=9 npx jest`, `qa/results/jest-v2.log`) | **108 / 108 passed** (12 suites, incl. the new `choices-tells` and the enforced pacing targets) |
| E2E run 1, 5 devices (`qa/results/e2e-v2-5-devices.log`) | 144 passed, 2 failed, 18 skipped. Tablet "round" test asserted options on both sides of the price, which is now wrong by design (fixed). iPhone 14 share-card tap dropped under load, the same flake as before (the test now retries the tap). |
| E2E run 2, 5 devices (`qa/results/e2e-v2-5-devices-final.log`) | **146 passed, 0 failed, 18 skipped** in 7.3 min |
| Screenshots (neon-shots + typed-shots at 412 and 360) | passed |

Rank distribution and strategies: `tests/unit/choices-tells.test.ts` (11,100 sets). Pacing: `qa/results/pacing.txt`.

## Update: 6 multiple-choice prices + broke start (Nov 20 2026, ~11:40 AM ET)
| Suite | Result |
|---|---|
| TypeScript | clean |
| Jest (`SIM_SEEDS=9 npx jest`, `qa/results/jest-6choice.log`) | **101 / 101 passed** |
| E2E full, 5 devices, run 1 (`qa/results/e2e-6choice-5-devices.log`) | 140 passed, 1 failed (iPhone 14 "exact pick at 18 s": WebKit under full parallel load drifted past 20 s + 750 ms grace → test moved to 17 s), 18 skipped |
| E2E iPhone 14 alone after the fix (`e2e-6choice-iphone14-rerun.log`) | 23 passed, 1 skipped |
| E2E full, 5 devices, run 2 (`e2e-6choice-5-devices-final.log`) | 140 passed, 1 failed (iPhone 14 share-card clipboard fallback, `share-text` not shown; unrelated to choices; passes 3/3 when re-run alone, so load flake), 18 skipped |
| Screenshot specs (neon-shots + typed-shots at 390/412 and 360) | passed |

Pacing is about 20–35% faster with 6 choices. That is FLAGGED and the thresholds are unchanged (`qa/results/pacing.txt`).
The TikTok (`marketing/tiktok-15s.mp4`) is OUT OF DATE because it shows typing. The APK in `build-out/` predates this change, and the live Netlify build (9dfbc2c) still uses typed prices.

## Test totals
| Suite | Result |
|---|---|
| TypeScript (`tsc --noEmit`) | clean |
| Jest unit tests | **101 / 101 passed** |
| Playwright E2E, full run on 5 device projects (`SMOKE=1`, `qa/results/e2e-full-5-devices.log`) | **136 passed, 0 failed, 18 skipped** in 7.0 min |
| Regression after the web-font change (core + daily + prod + web-smoke, phone-390 + iPhone 14) | 48 / 48 passed |
| Screenshot specs (neon-shots at 390 and 360) | passed |

**Device projects:**
- desktop phone-390 (Chromium)
- Pixel 7 (Chromium, 412x915 @2.625)
- iPhone 14 (WebKit)
- small Android (360x640 @2)
- tablet (Galaxy Tab S4)

The 18 skips are opt-in specs: perf, video, promo and screenshot capture, which run separately.

## Readiness checklist (David, 1:27 AM)
| Item | Verdict | Evidence / notes |
|---|---|---|
| **(a) E2E on 5 viewports** | **PASS** | 136/0/18. The run covers the items below. Midnight rollover (incl. the DST fall-back day) runs on phone-390 plus unit tests, not on every device. |
| (a) First-run flow | PASS | Choose Your Character, 3+2 grid, name required, profanity filter |
| (a) Daily, practice, archive, challenges | PASS | |
| (a) Settings: character switch keeps progress | PASS | |
| (a) Offline reload via the SW cache | PASS | web-smoke |
| (a) Mid-run refresh | PASS | resumes the same question with the clock intact |
| (a) No double-scoring | PASS | double-tap + Enter records 1 guess |
| (a) Midnight-ET rollover | PASS | `daily-reset.spec`, unit tests |
| (a) Old saves | PASS | v1 and Black-build mid-run saves load, plus the legacy key migration |
| (b) Netlify hosting | **PASS (config only)** | `_headers` / `_redirects` / `robots.txt` are verified on the local Netlify-like server (`qa/serve-prod.mjs`). Not tested on a real Netlify deploy (no deploy by instruction). |
| (b) Cache headers | PASS (local) | `_headers`: `/_expo/*` and `/assets/*` are `max-age=31536000, immutable`; `sw.js`, `index.html` and the manifest are `no-cache` |
| (b) SPA redirect | PASS (local) | `_redirects`: `/* /index.html 200` |
| (b) No dev calls | PASS | no localhost/ngrok/tunnel strings in the bundle; the network spec checks that all requests stay on the app's origin |
| (c) Bundle / asset weight | **PARTIAL** | |
| (c) Images and fonts | PASS | all art is WebP. Fonts are now Latin-subset WOFF2 (84 KB, was ~660 KB of TTF incl. two unused pixel fonts). |
| (c) Image loading | PASS | image pre-decoding is deferred until after `load` |
| (c) Title-screen transfer | PASS | 1.3 MB → **0.47 MB** |
| (c) First load at Fast 3G + 4x CPU | **FAIL vs the < 3 s target** | (`qa/results/load.json`) — before → after: Fast 3G **13.5 → 5.2 s**; Slow 4G **6.8 → 3.6 s**; 4G **2.3 → 1.5 s**. The remaining floor is the single 386 KB-gzip JS bundle (RN-web + Reanimated + SVG). Hitting < 3 s on Fast 3G needs route code-splitting or an inline HTML splash. Repeat visits load from the service worker. |
| (c) Lighthouse 12 (mobile, simulated Slow 4G, 4x CPU; 5 runs) | — | Lighthouse 12 no longer has a PWA category. PWA installability is checked by web-smoke: manifest, SW and offline. |
| (c) Performance | **66–78, median 67** | FCP 1.4–3.5 s, LCP 4.1–6.0 s, TBT 110–240 ms, CLS 0.01 |
| (c) Accessibility | 100 | after the zoomable viewport fix; was 93 |
| (c) Best practices | 100 | |
| (c) SEO | 100 | after adding `robots.txt` |
| (d) Error handling | **PASS** | |
| (d) Error boundary | PASS | Neon "Oops! Something glitched." screen with Back to Map / Reload; progress kept (E2E) |
| (d) Unhandled rejections | PASS | a global guard logs them as warnings |
| (d) Console errors | PASS | none in the E2E runs |
| (e) Legal / content | **PASS** | |
| (e) Privacy, Terms, Credits | PASS | Privacy, Terms and Credits are in-app and in `docs/` |
| (e) Demo-price disclaimer | PASS | in How to play and the footer |
| (e) Brand names | PASS | item names have no trademarked brands (grep) |
| (e) Store name check | not done | "PriceLife" has not been checked for name or trademark clearance |
| (f) Build artifacts | **PASS** | `/workspace/pricelife-web.zip` from `dist-web`; signed release APKs in `build-out/`, built from the same app code. See Artifacts. |

## Performance (neon build, Pixel 7 viewport, CPU throttled 4x, SwiftShader; `qa/results/perf-road.json`)
**Overall: 1721 frames, 48.7 fps, p50 16.7 ms, p95 33.3 ms.**

| Scene | fps | p50 | p95 | > 32 ms frames |
|---|---|---|---|---|
| round (timer ring, idle road) | 49.7 | 16.7 | 16.8 | 15 |
| travel (road moving) | 51.6 | 16.7 | 33.2 | 41 |
| result → next | 54.1 | 16.7 | 16.8 | 6 |
| summary reveal | 43.3 | 16.7 | 49.9 | 56 |

- On this GPU-less box at 4x throttle, steady 60 fps is **not met**. Median frames are on budget; the long frames come from CSS blur/glow compositing on software GL.
- Tap → result is 308–321 ms; tap latency is 88–101 ms.
- A real-phone check is still needed.

## Pacing (`qa/results/pacing.txt`, real game code, median of 9 seeds)
| Player | Outfits (Collared / Suit / King) | $1B | $1T | All 10 rides |
|---|---|---|---|---|
| strong (9% off, daily + 3 practice) | day 14 / 40 / 119 | 70 | 161 | yes |
| average (20%, daily + 1) | 24 / 70 / 210 | 178 | 412 | yes |
| casual (20%, daily only, 5 days/wk) | 34 / 99 / 295 | 315 | 725 | yes |
| grinder (6%, daily + 15) | 11 / 33 / 97 | 50 | 115 | yes |

## Not production-ready, or unverified
1. Fast-3G first load is 5.2 s against the 3 s target. It needs code-splitting or an HTML splash.
2. Lighthouse performance is about 67, mostly from JS parse at 4x CPU.
3. 60 fps at 4x throttle is not met on this box. It needs a real-device measurement.
4. There is no backend, so leaderboards are local or simulated. Saves live only in localStorage: no cross-device sync, and clearing site data loses progress.
5. Not tested on a real Netlify deploy, on real phones, or with a screen reader. The APK was not re-run on the emulator for this build.
6. The name filter is a basic list. There is no server moderation, but names are only shown locally and on share cards.

## Artifacts
- **Web build:** `dist-web/`, zip at `/workspace/pricelife-web.zip`
- **Android:** `build-out/pricelife-1.0.0-*-release.apk`
- **Results:** `qa/results/`, including:
  - `e2e-full-5-devices.log`
  - `load.json`
  - `lighthouse-run1..5.report.{html,json}`
  - `perf-road.json`
  - `pacing.txt`
