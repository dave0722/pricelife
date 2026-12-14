# RR Runner progress (branch rr-runner, worktree /workspace/wt-rr-runner, base c75337e)

Re-read /workspace/rr-runner/SPEC.md and AUDIT.md first. Decisions 2026-12-12: pay early-ended runs via lb_road_submit (flag RUNNER_CONFIG.payIncomplete, no completion bonus on that path); fixed district order; npm ci done (real tsc + jest now).

| Stage | Status | Notes |
|---|---|---|
| 1 Audit | DONE | AUDIT.md |
| 2 Shared core | DONE | src/runner/engine.ts; tests/unit/runnerEngine.test.ts (jest green) |
| 3 Route | DONE | src/runner/route.ts; order Starter>Suburban>Downtown>Hills>Crown Bridge>Island>(transit: bridge + Hills connector 1.4 km)>Elite; 25.1 km; qa/rr-runner/route.json; tests/unit/runnerRoute.test.ts green |
| 4 On foot | PLAYABLE ON PREVIEW | src/runner/useWorldRunner.tsx in the World scene (scene ticker drives the World's own stepFoot). Headless (SwiftShader, 10 fps, 240 s wall = 49 s active): start in Starter at the garage, auto-run 9.2 m/s, lane change, jump (y 10.44 -> 10.83 in one run; one run's 250 ms sample missed it at 10 fps), 27 coins collected, 0 hits with the dodge bot, 2 question marks collected + answered, heading identical after resume. Slide = hitbox only (no crouch animation). World HUD hidden during a run. |
| 5 Ground vehicle | NOT STARTED | |
| 6 Aircraft | NOT STARTED | |
| 7 Spawning | core rules in engine.ts; foot only wired | |
| 8 Coins/qmarks/power-ups/lives | WIRED (foot); coins + qmarks verified headless; hits/lives/power-ups/game over UNVERIFIED in-browser (lives logic unit-tested) | |
| 9 Question UI | WIRED, verified headless (shots/question.png) | 4 options = real price + 3 generateChoices distractors, ROAD_POOL_ITEMS, no repeats, scene.setPaused freezes exact state |
| 10 Results + payout | WIRED, UNVERIFIED | src/runner/payout.ts -> lb_road_submit (preview: write RPCs blocked by rpcAllowed, shows "Preview: not booked") |
| 11-13 | NOT STARTED | Classic toggle: Classic RR menu unchanged; new RUN button next to WORLD. |

## Known bugs
- Runner speed was ~3.5 m/s at the two question pickups (expected 9-10): it slows somewhere (corners / steering toward the lane point?). Investigate.
- Full jest: 12 suites fail, the SAME failures on base c75337e (pre-existing, e.g. state.test 'a perfect daily run scores 700'); runner suites green.
- Headless FPS 10 on SwiftShader low quality: not representative; real-device perf UNVERIFIED.

## Preview
- https://pricelife-preview-polish.pricelife.workers.dev/play.html?runner=1 (preview-only autostart) or Road to Riches menu > RUN.
- Deployed from /workspace/world-preview-rr-runner via /workspace/cfdeploy-preview-rr-runner (session/upload/PUT through user-cloudflare). This replaced the AdSense preview build on that Worker (same content pages included).
- Local e2e: node qa/serve.mjs /workspace/world-preview-rr-runner 8177 & PORT=8177 node qa/_runner-e2e.mjs (network to anything but 127.0.0.1 is aborted).

## 2026-12-12 10:30 session (commit 9870b4a, preview redeployed: index-34bf88d1)
- Speed bug: street traffic shoved the runner (World physics traffic colliders). Fix: scene.setRunner(true) skips traffic colliders for the on-foot runner. Browser run: min speed 9.24 m/s after 3 s (was ~3.5 near question pickups).
- Jump: input held 0.18 s of game time (fires on the first grounded physics step at any FPS). Browser (10 fps): rise 0.71 m and 0.79 m; one intermediate build with a ground-gate gave 0.09 m, removed.
- Slide: crouch pose via scene.setRunner(on, crouch) (root squashed 48% + lean); hitbox 0.8 m. shots/slide.png.
- Swept collisions: obstacle hits use the along-route span travelled this frame; coins/power-ups/qmarks use point-to-path distance (low FPS no longer skips them).
- Browser test qa/_runner-states.mjs (mock backend): every power-up collected (magnet, mult, speed, shield, second); Shield absorbed a hit; Second Chance saved the fatal hit; lives 3->0; GAME OVER results screen with all stats (shots/results-gameover.png, life-lost.png, powerups.png); Wealth earned "No questions answered" for a 0-question run; Retry starts a fresh round with a new run id (no re-booking of the old run). No page errors.
- Not covered by browser tests: Stabilizer / Grip power-ups (vehicle/air only; they don't spawn on foot), payout booking (preview blocks write RPCs), completion after 10 questions in the browser.
- Stage 5 (vehicles), 6 (aircraft), 11-13, district screenshots, measured in-play district times, AdSense re-check: NOT STARTED.
- Stage 5 notes for next session: the keyboard capture in useWorldRunner must release WASD/arrows when scene.pose().mode === 'drive'; world-ui is display:none during a run, so the driving stick/brake/lift controls must be re-shown in vehicle mode (or the runner view must render them); vehicle pickups along the route must use a BORROW-only vehicle (never owned) via scene.setVehicle + enterVehicle; use scene.dims() for the MoverShape.

## 2026-12-12 11:00 session: PIVOT - the runner is Road to Riches' own mode (David: "a road to riches upgrade, not an open world upgrade")
- Commits: addfbae (Stage 5 WIP scene hooks in World, parked), remove RUN button, then the RR runner commits on top.
- NEW src/runner/rrRunner.tsx: 3-lane endless runner INSIDE RR's scene (src/road/scene.ts): RR's painted district plates, lighting, chase camera, rigged on-foot runner (its foot-solved run cycle), RR's gold coin mesh/material (scene.runner.coinLook), RR HUD pieces (Pill, Hearts, Glass, BigButton, Headline passed in from RoadScreen: no duplicates).
  - Road-space model: items live at distance d along RR's path + lane x (-2.6/0/+2.6 m); scene.runner.point() places them on this frame's path.
  - Shared core: engine.ts round (lives, power-ups, 10-30 s question timer, 10 questions, finale), payout.ts (lb_road_submit, payIncomplete flag). Questions: src/runner/questions.ts (ROAD_POOL_ITEMS + generateChoices; real prices only).
  - Question mark: real "?" (TubeGeometry along the hook curve + sphere dot), emissive neon purple + additive halo sprite + 10 motes; ~1 m tall; faces the camera with a slow sway; bob 0.12 m.
  - Pickup order: collect pop (0.35 s, invulnerable) -> "PRICE CHECK!" notice -> scene.runner.freeze(true) (dt = 0: position, lane, speed, jump arc and run-cycle frame held) -> RR-style panel (QUESTION n OF 10 dots, WHAT DOES THIS COST?, item image + name, 4 USD choices 2x2, CORRECT!/NOT QUITE + real price) -> 1.5 s -> unfreeze with 1.2 s grace. A missed mark passes (markMissed, no life).
  - Spawns: 58 m ahead (>= 4 s reaction at top speed); one lane always free; nothing within 7-9 m of another obstacle/mark; coin trails skip obstacles (arc over jump barriers).
  - Swept collision along the road (previous..current distance) with the real lane x and jump height; slide hitbox 1.0 m vs bar at 1.08 m.
  - Districts: RR's ZONES in order, 280 m each, scene.setZone (RR's own dip transition) + next plate preloaded.
  - Pooled item meshes per kind; one kit per run, disposed on stop.
- scene.ts: scene.runner {on, pose(x, y, crouch), freeze, dist, point, yaw, layer, camera, coinLook, rideDims}; tick runs before either draw path.
- RoadScreen: PLAY starts the runner (new run); "CLASSIC ROAD TO RICHES" link under it = the unchanged Classic flow (also the fallback when 3D fails); RESUME of a saved Classic run still resumes Classic. RR's own view/speed effect yields while the runner runs; road-ui hidden during a run.
- World: RUN button removed; World runner prototype only with preview ?worldrunner=1. Open World behaves as before.
- Preview (index-21160ad0): https://pricelife-preview-polish.pricelife.workers.dev/play.html?runner=1 (autostart) or Road to Riches > PLAY.
- Vehicles/aircraft inside RR: RR's scene already has every ride (walk .. rocket) with ride models, lateral steer (coinSteerX), aircraft altitude bands (setClimb / AIR_BANDS) and a flight camera. Feasible: lanes for ground rides via the same runner.pose x; aircraft = 3 lanes x altitude bands via setClimb; no Open World physics needed. Jump/slide don't apply to cars (swap to lane-only + ramps). NOT BUILT yet.


### Verification (headless Chrome, SwiftShader, 390x844, ?roadtier=low; mocked backend; ~2-4 real fps, runner clock 10 fps-capped dt)
- VERIFIED: runner starts in RR's scene; lanes -2.6/0/+2.6; jump peak 1.26 m; slide; question mark pickup opens the RR-style panel; road frozen while open (distance + lane unchanged over 1.5 s); resumes same lane/x/speed (8.33 -> 8.34 m/s) and moves again; 5/5 scripted coins; all 5 power-ups activate; Shield absorbs a hit; lives drop; 10/10 questions -> ROAD COMPLETE results (Wealth: "Preview: not booked", preview blocks write RPCs); 9 zone transitions (zones 1..9) with screenshots; heap 71.7 MB -> 67.9 MB over a 20 s game-time run (items pooled: 10 pooled, 9 live); no page errors.
- FOUND + FIXED: a jump over a barrier could register a hit on the frame AFTER the barrier (end-of-frame y on the way down, 0.75 vs 0.78). Fix in rebuilt preview (index-8baa0d47); the re-test of jump/slide clearance in the browser is UNVERIFIED (harness polling at 2 fps missed the press window).
- UNVERIFIED: real iPhone/Android FPS and touch feel; payout booking; question-mark close-up screenshot (QA placed it outside the frame).

## Session 12 Dec 2026: polish + vehicles milestone
- Question header now sits below the pause/district row (paddingTop top+92).
- Zone-4 barrier over the runner was a passed obstacle still drawn between runner and camera. Passed items are now released at a < -(hl+1.2), and spawns are clamped to MIN_AHEAD = 10 m (a spawn asked for at 2 m lands at 10.0 m).
- Fixed-step clock: runner.manual / runner.step. All 15 foot jump/slide/lane cases pass at dt 1/60, 1/30 and 1/10; air cases pass. The car lane-change case fails in the full det run because of test residue; a clean diagnostic shows no hit.
- Vehicles: car (sports) and heli are borrowed from the RR ride ladder stock look. The round carries across modes (foot, ground, heli).
- Going back to foot after a ride works in real time. Zone shots are re-taken in real time (qa/_rr-zones-rt.mjs) because shots taken under the manual clock dropped the runner.
- Heap 75.2 -> 77.3 MB over 60 s of game time. Headless fps is not representative.
- AdSense re-check passed: 23 pages, 0 broken links, ads.txt OK.
- Known: a collected-coin pop can pass close to the camera (zone 7 shot). Real-device fps and touch are UNVERIFIED.

## Session 12 Dec 2026 follow-ups
- Coin flight is now in screen space: each frame the collected coin is placed on the camera ray through its screen position, at the distance from the camera it had when collected (at least 6 m), moving to the counter at NDC (-0.78, 0.93). Measured distance stays about 9.2-9.9 m.
- Car lane-change flake: the test was wrong. setRide() restarts the natural obstacle schedule, so natural blocks could spawn in the lane the car dodged into. The det test now turns natural spawns off again after each ride change and keeps the ride from expiring. All 23 det cases pass.
- Obstacles that reach the runner while he is invulnerable are removed on contact instead of passing through him. A real hit shows a "HIT!" notice plus the red border. Note: one edit briefly commented out the hit code; it was fixed before the build that was tested and deployed.
- Runner glow: during the runner only, the plate shader adds a warm lift to bright pixels (windows, lamps, neon). No extra draw call. Classic RR is unchanged (uniform 0).
- Observed, not fixed: the runner is not drawn while he is in a side lane (x = +/-2.6). This also happens on the previous commit 831448c / e04bd88, so it is not from these changes.

## Session 12 Dec 2026: side-lane disappearance fix
- Root cause: the scene's view was 'menu', not 'chase'. RoadScreen's view effect ran after the runner's start (autostart / same commit) and set 'menu', so RR's menu orbit camera (slow sin() swing, up to ~2.7 m sideways and ~18 deg yaw) ran during the run; the camera did not follow the lane and the runner left the frame (NDC x about 1.6 at lane +1). Not frustum culling, clip planes or near plane (probe: clippingPlanes 0, near 0.1, ride visible).
- Fix: the runner tick re-asserts scene view 'chase' (RS.view() check), so the run always owns the camera. Verified through the autostart and through a real PLAY click.
- QA: runner.probe() / S.qa.probe() (ride world pos, camera, NDC); qa/_rr-lanes.mjs (3 lanes x foot/car/heli), qa/_rr-playclick.mjs.
- Measured NDC x of the ride: foot -0.34/-0.17/0.13, car 0.17/0.26/0.04, heli -0.14/0.07/0.10 (L/C/R). Det suite 23/23 PASS.

## Heap check (12 Dec 2026, 12:30 PM)
Chrome with --js-flags=--expose-gc, GC forced before every sample, ?perf=1 for renderer.info. Fixed-step clock, 270 s of game time, 10 ride switches, 7 questions answered.
- Before the fix (240 s): geometries 231 -> 356, textures 123 -> 167, heap 60.3 -> 71.9 MB. Each ride switch leaked: merged car geometry, skeleton bone textures, per-build material clones, and the procedural helicopter rebuilt its geometry every time.
- Fix (src/road/scene.ts): releaseRide() on the replaced ride disposes merged geometry, skeleton bone textures and materials cloned for that ride (shared textures and source geometry kept, goldG kept). The helicopter is built once and cloned.
- After the fix (270 s): heap 60.2 -> 67.9 (first car load) then 67.3-70.3, ending 69.1 MB. Geometries 231 -> about 301-317 depending on the ride, flat after warm-up. Textures 123 -> 134-137, flat. 14 repeated switches: geometries on foot 286-300, no trend.
- Verdict: there was a real leak on ride switches; it is fixed. The JS heap is flat after the first ride loads.
- Det suite: 21/23 then on rerun; the air control-hit timeouts also happen on the previous build (22/23 there), so they are a harness flake.

## SPEC-v3 session (12 Dec 2026, 1:00 PM ET), commit c76f8b7, preview index-9edf5508
Stage 2 (environment): checked, no new code. In the runner's chase framing RR's streamed world (src/road/world.ts, public/road/world props) is already on: groundWorld=true, 150 m chunks over +/-420 m, and each district uses its WORLD_ZONES profile. Starter = backroads/road-town (farm, poles, barns), Suburban = suburbs (houses, mailboxes, parked cars), Downtown = uptown/road-city (towers up to 190 m, lamps), Luxury Hills = checkpoint/mansion-menu (mansions, fences, lakes), Island = coast/island (palms, docks, boats), Elite = riches. Plate glow from the earlier session gives the lit windows and lamps.
Not done yet: spec-only dressing (construction cranes, estate gates, extra neon signage).
Stage 3 (character): done.
- Natural materials, runner only (natU uniform; Classic RR unchanged): no magenta/cyan rim outline, no neon piping or sole glow, a charcoal jacket instead of purple, grey soles, and a neutral fill/rim light instead of blue/purple.
- Real slide: a procedural baseball slide layered on the jog clip. The body leans back about 60 deg from the hips, hips drop to about 0.3 m, the lead leg goes out in front, the trail leg folds under, and the run clip fades toward idle. No more Y-squash on foot. Slide hitbox top is 1.0 m (head at about 0.7-0.8 m).
- Jump: knee tuck plus arms up, on the existing gravity arc. Landing: a knee bend instead of a squash.
- QA: qa/_rr-pose.mjs (fixed clock). Shots: shots/s3/trio.png (chase: run/slide/jump), shots/s3/trio-side.png (side view).
- Det suite: 22/23 PASS. One fail, "air: climb over band-0 block" at dt 0.1, is in the air harness that also flaked before; foot and car cases all pass.
Stage 4: not started this session.

## 12 Dec 2026, 1:10-1:50 PM ET: Stage 3 fixes + Stage 4 (commits 8455cae, 449391f; preview index-c5d793e4)
- trio.png purple: the chase shots came from the first Stage 3 build (glow removed, jacket and soles not recoloured yet); trio-side.png came from the second build. Nothing tints him from behind. Re-shot: shots/s3/trio.png (charcoal jacket, white soles).
- Roadside density, runner only: world.setRoadside(1) while the runner is on, 0 off. Estate and beach zones add +5 mansions (20-150 m, facing the road), +12 palms (16.5-70 m) and +60% houses (24-110 m), all within each instance pool. Classic RR: roadside 0 keeps the same counts and the same random sequence. No crane or gate assets exist in public/road/world, so none were added. Shots: shots/s3b/roadside-before-after.png (Mansion and Island, before/after), shots/s3b/after-zone-*.png.
- Air flake proof: the Stage 3 diff in src/runner is one visual line (slideK passed to RS.pose). The old harness passed on c76f8b7~1 (pressed at 12.93 m) and failed on c76f8b7 (pressed at 12.31 m). The press gap moves between runs, and at dt 0.1 the climb needs 5 steps (0.5 s at ~17 m/s, about 8.5 m), so a 14 m reaction gap was marginal. Harness fix: air climb pressed at 22 m. With the fix, both builds pass 23/23.
- Stage 4: MODE_SYS (foot / ground / air): reaction distance 58 / 95 / 125 m, base spacing 16 / 30 / 36 m, obstacle sets jump+slide+block / traffic car+block / cargo drone. Traffic car: 1.9 x 1.45 x 4.3 m, collider hw 0.95, hl 2.15, tail lights toward the runner. Cargo drone: orange, 4 spinning rotors, nav lights, strobe, slung crate; collider hw 2.4, -1.2..+0.85 m around its band. Mode-specific hint on the first 40 m and for 3 s after each ride switch. Shots: shots/s4/stage4-montage.png, mode-*.png, obstacles-*.png.
- Det (27 cases): one run 23/27 with a stall (from 'car: lane change past block' on, the runner tick stopped advancing and later cases timed out; timeouts now count as FAIL). The next run had no stall, 26/27. Open: 'car: lane change past traffic car' at dt 0.1 registered a hit at 3.78 m although x was 2.8 afterwards. Neither is root-caused yet. A standalone repro (qa/_rr-carstall.mjs, 4 car hits) did not stall.

## 12 Dec 2026, 1:25-2:00 PM ET: Stage 4 fixes + Stage 5 (commits d835d34 + stage 5)
- Det stall root cause, from a QA __runLog of runner on/freeze calls: a second freeze(true) came from the question-open path. Answering the det's question re-arms the engine's question timer (nextQAt = active + gap). A natural ? mark then spawned in the car section, the runner took it, and the road froze for a question nobody answered. Harness bug, not a game bug: reset() keeps nextQAt disarmed and clears marks, the answer step re-disarms it, and until() waits on obstacles only. After the fix: 27/27 twice in parallel, plus 27/27 on the Stage 5 speed build.
- False hit 3.78 m from the traffic car: the hit log showed x = 0 at the hit, so no lane change had happened yet. It came from the same run state (natural ? mark, question path). It has not come back in 3 runs since the harness fix, but the exact sequence was not traced step by step.
- Heli occlusion: runner-only chase angle 0.36 rad (was 0.13) and a smaller heli in frame (58% of the width, was 92%). Centre-lane drones show above the heli: shots/s4/heli-after.png.
- Stage 5 speeds. Classic paces (road.ts / coins.ts, stock Power): walk and sports cruise 40.0 m/s, heli stream 60 m/s (air = 1.5x ground), drive 56 / 84 m/s. Classic's m/s is a backdrop pace with no lanes to dodge, so the runner keeps its own scale and Classic's ratios: foot 1x, ground 1.45x, air 1.45 x 1.5 = 2.18x on the 8.2 -> 13.5 m/s ramp (~6 min). Speed eases to the target (~1.3 s to 90%), so there is no jump on a ride switch.
- Measured (qa/_rr-speed.mjs, fixed clock): foot 8.20, 8.86, 9.52, ... 13.49 m/s at 0..360 s, linear. Car at 360 s: 14.5 -> 17.1 -> 18.6 -> 19.4 -> 19.57 m/s over 2 s. Heli: 21.2 -> 25.4 -> 27.7 -> 29.1 -> 29.36 m/s. Trace: shots/s5/speed-trace.json.
- Reaction distance = max(m, v x 6-7 s). Rows are spaced in time (gap seconds x speed), getting denser with play, floor 0.75x. Fix: a row blocked by a coin row / mark no longer skips a whole gap (it retries 4 m on). Measured foot rows: 3.78 s apart early, 2.21 s late (31.7 / 29.7 m). Car 3.3-3.7 s, heli 2.3-2.9 s (already at the floor at 6+ min).
- Side by side: shots/s5/classic-vs-runner.png (Classic RR question/drive screen vs runner foot, car, heli).

## 12 Dec 2026, 1:35-2:15 PM ET: Stages 5 check, 6, 7, 8
- Det on the final row-spacing build: 27/27. Fresh early ride runs (qa/_rr-speed-early.mjs, first 2 min): car rows 4.63 s -> 4.26 s apart (56 -> 60 m, 12.2 -> 14.4 m/s); heli rows 4.19 -> 4.10 s (76 -> 88 m, 18.3 -> 21.7 m/s). The tightening is slow early, by design (0.0025 s per s of play).
- Stage 6 (fa0cd77): chunkier 3D ? (tube 0.105 m, was 0.062; Classic's default unchanged). In the air, marks are 2.1x and placed in any lane x band (bands -1/0/1 seen). Obstacle rows keep 12 m clear of a mark, and no coins go inside a mark. Scan (qa/_rr-qmarks.mjs, 120 s per mode): foot 9 marks, car 9, heli 9; closest same-lane obstacle 9.0 / 14.9 / 34.6 m; coin overlaps 0. Shots: shots/s6/qmarks.png.
- Stage 7 (fffd55d): the question and the pause menu hold everything. Two frames 2 s apart had 0 changed pixels on foot and heli, for the game area during a question and the full screen while paused. Distance / lane / speed were identical. Both resume (D advanced afterwards). Fixed: P / Escape did not resume from the pause menu (the key was swallowed while paused). Shots: shots/s7/*-q-a/b.png, *-q-feedback.png, *-pause-a/b.png.
- Stage 8: procedural 3D power-up models replace the flat icons: magnet (red U, silver tips), shield (extruded crest), 2x coins (two gold coins), speed (extruded bolt), second chance (extruded heart), stabilizer (gyroscope rings), grip (tyre + hub). They turn gently so the depth shows. Pickups in the air are 2x. Coin formations: line / zigzag (switches lane halfway) / jump arc (foot). HUD countdown bars and the pickup notice already existed (shown in hud-countdowns.png). Shots: shots/s8/stage8-montage.png, powers-foot-zoom.png, powers-heli.png.

## Steering: 5x speed + full-width lanes (commit 4b298ef, preview bundle index-29847db1)
- SPEED_K = 5: foot 41 -> 67.5 m/s over 360 s; car x1.45 (97.9), heli x2.175 (146.8). Spacings time-based (coins 0.32 s, rows gapT, powers/rides/qmark clear in seconds); spawn-ahead capped 1250 m (path table reaches 1360 m). ZONE_LEN x5 so districts last as long in time. Jump/slide unchanged (time-based).
- Lanes from road geometry (world.ts shader edges at +-12.5 m, one shader for every district): RUN_LANES = { foot: 7, ground: 7, air: 5 } -> 3.57 m / 5 m. Road paints dashes on the runner's lane boundaries while the runner is on.
- Fix: items crossed within one large step were culled before the swept test (missed hits at dt 0.1 / 5x speed).
- Camera: portrait runner FOV widened (horizontal tan 0.4), high chase, 0.9 lateral follow.
- Tests: det 37/37 (incl. 10 edge-lane cases + clamp), _rr-speed foot/sports/heli curves.

## SPEC-v4 (scoped, t1083u steer): question screen, HUD, recorder
- RR's real question screen: Classic's JSX extracted unchanged into RoadQuestionPanel (RoadScreen.tsx); Classic and the runner both render it. Runner HUD while open: wealth, hearts, Classic QuestionTimer, pause (pauses the question clock via qPausedLeftMs).
- Question data/scoring: a private copy of the save runs a real practice Road run (game/state.ts startRun/startQuestion/submitGuess/timeoutQuestion/nextQuestion): same deck, prices, range (priceHint), validation, timer, scoring. Never saved. Way-off / timeout costs a life (Classic rule). questions.ts (4-choice) removed.
- Payout unchanged: lb_road_submit(run, items, typed picks, 'walk', coins). QA mock (preview-only hook __rrSubmitMock) checks the server's argument rules + item table: 10/10 items valid, picks valid.
- Freeze/resume verified: D, x, y, lane, v, lives, coins, active timer, item positions identical over 1 s of steps + 1.5 s real time; resumes moving.
- HUD: wealth, hearts, Q n/10, pause, district, ride timer, distance, score, coins, power-ups with timers.
- Camera: runner foot framing closer; double yellow hidden while the runner is on.
- qa/_rr-record.mjs fixed (Playwright ffmpeg was missing; autopilot made lane-count/speed aware; keypad answer); outputs video/rr-runner-gameplay.mp4.
