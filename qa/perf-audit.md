# Road to Riches: frame-stability audit and fixes (branch `perf`, from `visual` 93f822c)

Measured Nov 28, 2026. The headless box has no GPU: SwiftShader draws at about 1 fps, so the CPU numbers come from NORENDER runs (renderer.render is stubbed out; the game logic, sim and scene updates still run) on the low tier, capped at 30 fps. These runs can't show GPU cost. Real-device numbers are still **unverified**.

## Diagnosis

* **The world is GPU-bound, and the cost is the same for every ride.** The layer-0 pass draws about 1.0M triangles in 87 calls. Pine 186k + olive 102k (96 instances each), shops 52k, terrain 51k, hydrants 21k, 12 pedestrian kinds at 1.8k each, bikes 10k. On top of that: half-float 4x MSAA post, bloom, and a shadow map redrawn every frame on High. Auto picks High on most Androids (8 cores / 8 GB): 60 fps target, dpr 2.5. The JS sim is only 0.2–0.6 ms per frame on every ride.
* **The old governor caused the judder.** Its floor was 28.5 fps, so 40–55 fps (frames alternating 16 and 33 ms) never stepped down. It raised dpr based on CPU frame time (< 13 ms), so GPU-bound phones climbed to the highest resolution. Each downgrade itself caused a hitch: toggling castShadow recompiled every shader, and resize reallocated the post buffers.
* **Rider rides** (walk, kick, skate, longboard, bike, roadbike, moped, sportbike). Every frame they run an IK solve, a full updateMatrixWorld, a 65-bone skinned rider and the debug rig object. Their cameras sit low and close, so they have the most optic flow at 56 m/s. Uneven frames show most here (skateboard).
* **Ride models are not the bottleneck** (2k–76k triangles). The limo has 134 meshes / 65 materials and sports has 106 meshes, which means more draw calls but nothing that dominates.
* **Switching rides compiled shaders on first appearance.** In a rendered run, the SUV added 15 programs on its first switch, with a 1566 ms worst frame.
* **View transitions:** setView called resize, which reassigned the canvas size, resized the post buffers and drew an extra frame.
* **Per-frame waste:**
  * placePeds rebuilt 12 buffers with string keys.
  * put() allocated an array on every write.
  * stepPhase allocated arrays.
  * React re-rendered the whole RoadScreen every 100 ms (driveLeft).
  * Each coin triggered a store emit and a save.
* **Heli bob at speed.** City zones have a gantry every 150 m (10.5 m clearance underneath). The 7.6 m cruise plus the heli's height didn't fit under it, so an additive floor lifted the aircraft to about 19.6 m. Between arches it rose and sank: sd 0.11–0.14 m, peak-to-peak 0.3–0.4 m.

## Changes by stage

1. **Stage 1 (e5574b4):**
   * resize() returns early when the size and dpr are unchanged.
   * castShadow is constant and the shadow map updates only when shadows are really on, so no recompiles.
   * Pedestrian placement and put() no longer allocate per frame.
   * Instances behind the camera are skipped.
   * The world rebases 4x less often.
   * stepPhase is allocation-free.
   * The drive HUD updates at 4 Hz and only re-renders when the value changes.
   * Coin credits are batched (1 s, flushed at the end, on pagehide and on unmount).
2. **Stage 2 (a8b5ee1):**
   * Fixed 60 Hz gameplay sim (accumulator) for climb, steer, coin pickup and the drive clock.
   * Steer and height are interpolated for the ride and the camera.
   * There is still one rAF loop.
3. **Stage 3 (b5ae1e8):**
   * New governor, judged on missed vsyncs (frame > 1.45× target):
     * Step down in this order: dpr −0.25 down to a floor (1.5 High / 1.25 Medium / 1 Low), then shadows off, then a 30 fps cap, then post quality 0.5.
     * Step up in reverse, after 8 clean windows, with a backoff.
     * Resolution changes wait until the drive ends.
   * High opens at dpr 2 (it used to open at 2.5).
   * Warm-up: initTexture plus compileAsync for each ride before it is shown, and once for every mid-drive effect.
4. **QA tooling:** perfmon.ts and the ?perf=1 HUD on preview builds; `window.__roadPerf` (summary, long frames, breakdown).
5. **Steering changes:**
   * Air coin bands set to 6/18/38 ft, and gantry runs merged into level stretches (7b26f50).
   * Chinook (1f981bd).
   * Bike pedal speed (f9a9737).
   * Lateral-first air coins (ab430de).
   * The AGL readout moves in 1 ft steps (65b1489).

## Before / after per ride (CPU, NORENDER, low tier, 30 fps cap, 4 s synthetic drive)

| ride | tris (model) | switch load ms B→A | switch programs B→A (A = warm-up, off-drive) | drive p50/p95/p99 ms B | A | long>50 B→A | sim avg/p99 ms B | A | programs mid-drive B→A |
|---|---|---|---|---|---|---|---|---|---|
| walk | 15621 | 9→20 | 0→0 | 133.4/266.7/266.7 | 33.4/233.4/950 | 11→8 | 0.63/0.8 | 0.58/0.9 | 0→0 |
| kick | 20895 | 78→88 | 0→8 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.5/1 | 0.47/0.7 | 0→0 |
| skate | 22397 | 58→51 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.37/0.7 | 0.4/0.7 | 0→0 |
| longboard | 23045 | 53→54 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.36/0.7 | 0.39/0.7 | 0→0 |
| bike | 28451 | 81→73 | 0→2 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.39/0.7 | 0.45/0.7 | 0→0 |
| roadbike | 31679 | 58→67 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.43/0.8 | 0.47/0.7 | 0→0 |
| moped | 27635 | 58→65 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.38/0.7 | 0.45/0.7 | 0→0 |
| sportbike | 35969 | 75→97 | 0→4 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.41/0.7 | 0.42/0.7 | 0→0 |
| suv | 60226 | 41→83 | 0→22 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.36/0.6 | 0.4/0.6 | 0→0 |
| muscle | 29756 | 20→40 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.37/0.6 | 0.4/0.7 | 0→0 |
| egt | 50256 | 44→65 | 0→2 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.33/0.6 | 0.3/0.5 | 0→0 |
| sports | 60253 | 57→103 | 0→22 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.32/0.6 | 0.37/0.6 | 0→0 |
| limo | 75921 | 46→68 | 0→6 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.37/0.7 | 0.43/0.7 | 0→0 |
| gwagon | 39037 | 40→57 | 0→2 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.38/0.8 | 0.34/0.6 | 0→0 |
| heli | 1928 | 52→23 | 0→2 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.41/0.7 | 0.21/0.5 | 0→0 |
| propplane | 31563 | 32→65 | 0→14 | 33.3/33.4/33.5 | 33.3/33.4/33.4 | 0→0 | 0.42/0.9 | 0.41/0.7 | 0→0 |
| fighter | 28894 | 71→99 | 0→6 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.44/0.8 | 0.62/1.1 | 0→0 |
| jet | 38069 | 37→57 | 0→2 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 1→0 | 0.35/0.7 | 0.37/0.7 | 0→0 |
| spaceplane | 6968 | 70→78 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.18/0.5 | 0.16/0.4 | 0→0 |
| rocket | 15174 | 70→81 | 0→0 | 33.3/33.4/33.4 | 33.3/33.4/33.4 | 0→0 | 0.18/0.5 | 0.18/0.5 | 0→0 |

Notes on the table:
* Allocations and GC show 0 in both runs because performance.memory isn't available in headless. Allocations were removed by reading the code instead.
* Walk loads first, so its long frames are cold-start load in both runs.
* The after "switch programs" count is the warm-up compiling on the ride switch, before the drive starts. That is where the compile cost belongs: no ride compiled a program mid-drive in either run.
* The CPU frame stays pinned at the 30 fps cap in both runs. The wins that matter (GPU load from resolution and shadows, no recompiles, no hitches from the governor) need a real device to measure.

## Heli altitude (qa/heli-bob.mjs, sd / peak-to-peak of root y)

| ride / zone | before | after |
|---|---|---|
| heli, road-city, drive and x1.5 | 19.6 m, sd 0.11–0.14, p2p 0.3–0.4 | 5.5 m, sd 0, p2p 0 |
| heli, coast | 7.6 m, sd 0 | 5.5 m, sd 0 |
| jet, road-city | 19.6 m, sd 0.11–0.14, p2p 0.3–0.4 | 17.8–17.9 m, sd 0, p2p 0 |
| jet, coast | 7.6 m, sd 0 | 5.5 m, sd 0–0.044 |

## Air coins (tests/unit/airCoinStats.test.ts, 60 seeds)

| | ground | air before | air after |
|---|---|---|---|
| coins per drive | 27.6 | 35.4 | 35.8 |
| rows that move laterally | 79.6% | 87.5% | 87.6% |
| average lateral move | 3.38 m (1.06 half-widths) | 5.33 m (1.11) | 5.36 m (1.12) |
| rows that change height | 0 | 10.2% | 6.7% |
| average height change | 0 | 5.09 m | 4.81 m |
| coins in the mid band | n/a | 67.4% | 81.5% |
