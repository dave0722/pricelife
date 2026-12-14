# t1080u spec (condensed, from parent 12:33 PM Dec 12 2026)
"Temple Run" = the runner; "Road to Riches" = Classic RR, the quality benchmark.
Rules: inside RR's scene, reuse RR systems, preview only, no live Supabase e2e, prices only from the verified pool, mask tokens, commit per stage.
Milestones: report after stages 3, 5, 8 and 9 (or when out of time); redeploy preview at milestones.

## Stage 1 (short): audit and reuse map
audit.md section mapping each piece to RR: scene, buildings, road/sidewalk assets, character + animations, rides, camera, lighting, coins + power-ups, spawning, collision, questions, rewards, districts, HUD, controls, RR speed progression config, saves. Don't regress Classic RR.

## Stage 2: environment
Real 3D environment around the route, not only painted backdrops behind a highway. RR's own building/prop assets, instanced and streamed. Districts:
- Starter: small homes, local shops, older buildings, parks
- Suburban: larger homes, shopping, schools, parks
- Downtown: skyscrapers, hotels, construction, elevated roads, denser traffic
- Luxury Hills: mansions, winding road feel, landscaping, gates
- Island: waterfront mansions, resort, marina, coastal road
- Elite: monumental towers, plazas
Lit windows, streetlights, neon purple/blue/cyan/gold accents, brighter night that is still night. Seamless transitions, no obvious short repeating chunks; vary placement procedurally.

## Stage 3: character
RR's polished character, natural materials. REMOVE exaggerated purple glow/outline (rim subtle and neutral).
- Natural run, correct foot contact, contact shadow.
- Jump: real arc, takeoff, landing, recovery.
- REAL SLIDE: body lowers toward ground, legs tuck or extend, upper body leans back, passes under, returns to run. Real slide pose/animation, not shrinking.
- Collision capsule follows the pose.
- Smooth lane transitions.

## Stage 4: three obstacle and movement systems
Every obstacle: mode tag, dimensions, matching collider, valid spawn spot, fair reaction distance.
- FOOT (modeled): low barriers, cones, roadblocks, parked cars, potholes, fallen branches, construction equipment (jump/dodge); hanging signs, suspended barriers, overhead pipes, low beams, overhead gates with a REAL OPENING to slide under. Collider covers only solid parts.
- GROUND VEHICLE: jump/slide disabled. Steer, change lanes, brake, accelerate; existing ride speed/handling where possible. Hazards: parked cars, moving traffic, roadblocks, construction zones, cones, barriers, potholes, debris, narrow passages, closures. Never overhead slide obstacles, never impossible gaps. Colliders match vehicle footprint. Support more than one vehicle type if RR has them (car, SUV, truck).
- AIR: run/slide disabled. Climb, descend, bank, steer in real 3D. Helicopter can hover (slow and hold); plane keeps forward flight. Hazards: buildings, towers, cranes, drones, other aircraft, power lines, aerial gates/rings, bridges. Never unreachable altitudes.
- Mode switching changes controls, HUD hints, animation, obstacle generator, colliders, collectible placement, camera, speed scaling instantly. Keeps score, distance, coins, lives, question progress, round, applicable power-ups, position.

## Stage 5: speed and difficulty synced with Classic RR
Use RR's actual progression config where applicable. Smooth acceleration, no jumps, mode-specific speeds (runner != car/aircraft speed). Obstacle spacing scales to keep fair reaction time. MEASURE runner vs Classic at matched progression: speed, acceleration, time between obstacles, reaction time, distance, difficulty steps. Results in a table.

## Stage 6: question marks
Keep rebuilt "?". Confirm depth and thickness, then per-mode reachable placement (foot lanes/heights, safe driving paths, reachable flight altitudes). Random 10-30 s gaps, never inside/overlapping obstacles, never behind the player. Missed mark costs nothing.

## Stage 7: question UI and FULL pause
Everything freezes: player, vehicle, aircraft, obstacles, coins, distance, physics, timers. Then validate, feedback, apply reward, close, resume exact state incl. vehicle and altitude. Progress 1/10 to 10/10.

## Stage 8: coins and power-ups
RR coin model and effects; formations: lines, curves, lane-switch, jump arcs, trails.
Recognizable 3D power-up models: magnet, shield, multiplier, speed, second chance, plus Grip and Stabilizer for rides. Notice + remaining time in HUD.
HUD hints by mode: run (swipe, jump, slide), drive (steer, brake, gas), fly (steer, altitude).
Wrong answers follow existing RR rules, no new penalties. Obstacle hits cost lives.
Results: questions answered, correct answers, coins, score, distance, district reached, rewards.

## Stage 9: performance and acceptance tests
Pooling, instancing, LOD, streaming, cleanup; check draw calls, heap, renderer.info.
Acceptance tests for running, driving, flying, speed, questions, presentation, per David's list, phone viewport.

## Deliverables
- Before/after screenshots and runner-vs-Classic side-by-sides.
- GAMEPLAY RECORDING: mp4 under /workspace/rr-runner/video/ showing foot, then car, then air, with question pickup, pause, resume and results screen.
- Files and systems changed, test results, remaining bugs.
