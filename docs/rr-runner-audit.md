# Road to Riches Runner — Stage 1 audit (2026-12-12, branch rr-runner @ c75337e)

## What exists (reuse targets)
- **Classic Road to Riches**: src/screens/RoadScreen.tsx (1149 lines) + src/road/* (scene.ts 1971, world.ts 967, coins.ts 725, road.ts 487). Typed-price questions, 3 lives (ROAD_LIVES), drive phase with coins between questions, garage upgrades. Keep as the "Classic" fallback.
- **World**: src/world/* + src/world/geo/* — one continuous mainland + Billionaire Island. 297 roads (highway/avenue/street/lane/drive) with decks (bridge, elevated expressway, Ridge Tunnel), NODES/EDGES graph, A* in src/world/route.ts. WORLD_EXTENT x -1900..1800, z -2250..1500; ceiling 560 m.
  - Road length per district (measured): starter 21.5 km, suburban 15.7 km, downtown 20.9 km, hills 12.1 km, island 6.1 km, elite 7.8 km. Graph nodes: 254/154/159/64/39/39.
  - Crown Bridge (x -760, z -1000..-1395, deck 14 m) is the only island link, so Island -> Elite returns over the bridge through Luxury Hills (real geography; no teleport).
- **Character**: src/world/character.ts (state machine IDLE..DRIVING, rig + outfit shader) and src/world/runner.ts (CC0 Quaternius runner, idle/jog/sprint/driving clips; no jump/slide clip in pack).
- **Physics**: src/world/physics.ts — stepCar / stepFoot fixed STEP 1/120, colliders (box/obb/circle with minY/maxY), WALK 9.2, SPRINT 14.4, JUMP_VY 5.4, GRAVITY 18, MoverBox per vehicle. src/world/flight.ts — stepFlight with HELI_TUNE / PLANE_TUNE, isVtol, ground/ceiling clamps.
- **Vehicles**: src/world/vehicles.ts WORLD_VEHICLES (RR rides + new), BORROW_ONLY, dims in src/world/footprints.ts (per-model collision size).
- **Scene**: src/world/scene.ts createWorldScene (quality low/medium/high/ultra, terrain chunks with LOD, traffic, POIs). Quality tiers in src/road/quality.ts.
- **Economy / server**: lb_road_submit(run, items, picks, ride, coins) -> road.submit (supabase/migrations/20261201120000_road_progress.sql): run-id anti-replay (wealth_events ref), 1..10 distinct items validated against showdown.items (pool 'price', active), too_fast check, band_points scoring server-side from the pick vs the real price, practice daily pay factor (0.5 first 3 runs, 0.15 after), right_bonus multiplier, coins clamped to road.max_coins(ride) and valued server-side. lb_road_progress books partial progress.
- **Payout rules client copy**: src/game/payouts.ts (bonus pot, rightBonusMult), tiers.ts earningsFor / capFortuneGain.

## Payout mapping decision (no new SQL needed)
The runner's 4-choice answer is submitted as the pick value to the existing lb_road_submit: the correct option = exact price = full band points; a wrong option scores whatever band its distance earns (usually 0). So the server scores, caps, de-duplicates and records in wealth_events exactly like Classic RR. David's $1,000 / correct and $5,000 completion become the existing per-tier rate + right-bonus (5 right = 2x, 10 right = 3x); configurable in one place (src/runner/config.ts, TODO). Runner coins go through p_coins (clamped server-side). No live DB change.

## Gaps / risks found
- No local node_modules on this box (dangling symlinks); jest/tsc not runnable without npm install (large Expo tree). Route verified with an esbuild bundle probe instead (/workspace/rr-runner/tools/probe2.ts).
- Runner pack has no jump/slide clips: jump = vertical hop (as World does); slide needs a pose blend (TODO stage 4).

## t1080u Stage 1: audit and reuse map (Dec 12 2026)
Current runner = src/runner/rrRunner.tsx inside RR's scene (src/road/scene.ts) through the scene.runner hooks.

| Piece | RR source to reuse | Runner today | Gap for t1080u |
|---|---|---|---|
| Scene | src/road/scene.ts (three.js, painted plates + live shading, tier caps) | uses it, runner layer on top | keep; add 3D surroundings |
| Buildings / props | src/road/world.ts: streamed instanced 3D world (houses, mansions, towers, lamps, palms, trees, boats; lit windows), public/road/world/*.glb (storefront-module, village-shop, bus-stop, parked sedan/SUV, bench, hydrant, lifeguard tower...) | not used: runner shows painted plates only | Stage 2: turn on world.ts for the ground runner, add district variety |
| Road / sidewalk | world.ts road ribbon; plates' painted road | plate road | Stage 2 |
| Character + animations | RR rigged runner (public/road/models/runner, run/sprint/idle clips, foot IK) | used; slide = tilt.scale squash | Stage 3: real slide pose, remove purple rim/outline |
| Rides | vehicles.ts (sports/supercar, SUV, muscle, EGT, limo, heli = proc chinook, planes) | borrowed sports + heli | Stage 4: more vehicle types, brake/accelerate, air climb |
| Camera | chase camera follows lane (camSx); the run re-asserts 'chase' | done | air camera for altitude |
| Lighting | HDRI, rim/fill lights, plate glow | exposure +1.18, cyan rim, runGlow plate lift | Stage 3 neutral rim |
| Coins / power-ups | RR coin geometry/materials (coinLook), coins.ts | RR coins, canvas-icon power-ups | Stage 8: 3D power-up models, formations |
| Spawning | runner road-space spawner, MIN_AHEAD 10 m | lanes, air 3x3 | Stage 4 mode tags, Stage 5 spacing |
| Collision | swept road-space test | done | capsule follows pose |
| Questions | questions.ts from ROAD_POOL_ITEMS + generateChoices; engine.ts round | done | Stage 6/7 |
| Rewards | payout.ts -> lb_road_submit only | done (preview blocks writes) | unchanged |
| Districts | ZONES in road.ts (10 plates) | 280 m per zone | map to the 6 spec districts |
| HUD | RR Glass/Hearts/Pill | reused | mode hints, results fields |
| Controls | keyboard + multitouch swipes | done | drive brake/gas, air altitude |
| Speed progression | road.ts cruiseMps / streamMps, engine levels, RUSH | runner V0 8.2 -> VMAX 13.5 | Stage 5 measure vs Classic |
| Saves | local rrRunnerBest; server via lb_road_submit | done | unchanged |

Classic RR: the runner only runs when started from PLAY / ?runner=1; scene changes are gated on runOn (releaseRide runs for any ride swap, which also helps Classic's garage swaps).
