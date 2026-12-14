# rr-gfx progress (branch rr-gfx, worktree /workspace/wt-rr-gfx, from rr-runner 88daf57)

Commits: ec867bf (stage 2+3 Downtown street), 289ab80 (LOD, night grading, overpass fix, LICENSES, QA video script).
Preview (deployed 12 Dec 2026 ~2:58 PM ET): https://pricelife-preview-polish.pricelife.workers.dev/play.html?runner=1 , bundle index-56c6f88f, scene chunk scene-7b442c21 (Downtown code lives there). Add &dt=1 (or window.__dtForce) to force Downtown from the first metre; &gfx=0 turns it off.
Deploy dir: /workspace/cfdeploy-preview-rr-gfx (same flow as cfdeploy-preview-rr-runner). Build: /workspace/rr-runner/build-gfx.sh -> /workspace/world-preview-rr-gfx.

## Done
- Stage 1 audit: GFX-AUDIT.md. Stage 2: 48 CC0 tevy.dev models + 2 Poly Haven PBR sets (ASSETS.md, public/road/gfx/*.meta.json, sha256 + license checked). gltf-transform meshopt/WebP<=512 run: ~1% saving (tevy files already compact). 10.2 MB total, lazy (only fetched when a Downtown zone shows; /road/ is excluded from the PWA precache).
- Stage 3: src/road/downtown/downtown.ts, 150 m blocks streamed with the world (world.bendMat, floating base), 40 instanced kinds, ~88 draw calls, ~0.78-0.88 M tris in view (LOD: furniture/trees/cars only within 480 m). Hooks in scene.ts: create, setZone (road-city + uptown), update, setGround, dispose.
## Not done
- Stage 5 obstacles (boxes in rrRunner.tsx build(); other worker's file), character outfit (hoodie), Stage 4 rendering extras (shadows for props, PBR main road), Stage 6 GPU probe tiers, Stage 7 perf on real phone.
- Tris are too high for low-end phones: next step is an LOD2 swap / fewer glass-tower floors on Low, and hiding world.ts procedural towers behind Downtown.
- Crosswalk stripes not visible in shots (check y / z placement). Facades still read bright (tevy facade albedo).
- Det suite (qa/_rr-runner-det.mjs) NOT re-run on rr-gfx.

## 3:55 PM ET: loading screen + obstacle fixes (commit 5cc2cc7, which merges rr-runner af01038; preview index-5e7e4e82)
- The loading screen (rrRunner.tsx RunLoading + scene.runner.preload) shows real task progress over City, Streets, Sky, Downtown, Obstacles, Sports car, Helicopter and Shaders (sliced warm-up). It offers Retry/Exit on failure, with a 240 s stall guard per task.
- Cold load on throttled 4G (9 Mbps, 85 ms, SwiftShader headless): loading screen at 9.7 s, run starts at 41.5 s (preload 30.8 s), first run frame at 50.9 s, 21.7 MB, 177 requests. On Fast 3G (1.44 Mbps, 562 ms): loading screen at 33.9 s, run starts at 140.7 s (preload 105.8 s), first frame at 147.2 s. The old 60 s guard had timed out on City.
- Obstacle GLBs now load through the scene's KTX2 loader (before this they always fell back to boxes). Foot obstacles and their colliders span about 78% of the lane. The world.ts road ribbon is hidden under Downtown, which fixes the pale far band.
- Det suite: 35 PASS. 2 FAIL: "air: control hit in band", at both dt values. It fails the same way on the rr-runner preview (8178), so it comes from the flight system / legacy qaSpawn 'air'.

## 4:40 PM ET: load time (commit a531b1c, which merges rr-runner; preview index-467f94e7)
- The preload now covers only City (first frame), Streets (start-district props), Obstacles and shaders. In the background after the run starts: Downtown (8.4 MB), car and heli (pickups held until loaded), the beach props and the next-zone plates. Downtown only replaces a zone it is already loaded for; otherwise that visit keeps the procedural district (no pop-in).
- The 3D scene renders at 1 fps behind the loading screen. The run lights are compiled with the warm-up, using only the run's fog variant.
- GLBs were already meshopt + quantized + KTX2 (checked); re-compressing them gave nothing.
- Measured with qa/_rr-loadtime.mjs through qa/serve-gz.mjs (gzip like Cloudflare), 412x915 DPR2, headless software GL. Times are in-page: "run on" / first sim tick.
  - Before, 4G: run on ~37 s (preload 31.0 s); 17.3 MB / 165 files before the run; 18.0 MB / 177 files per session.
  - After, 4G: run on 17.0-17.4 s, first tick 19.9-21.2 s; 7.6 MB / 112 files before the run; 18.2 MB / 180 files per session. With no throttle: on 13.6 s, which means the rest is CPU in the software renderer.
  - After, Fast 3G: run on 56.8 s (before: first frame 147 s); 8.3 MB / 124 files.
- Shots (FORCE Downtown, 412x915, run at least 15 s): shots/gfx4/. Video: shots/gfx4/downtown-run.mp4, 54 s, captured at about 0.1 fps in software GL, so it plays like a slideshow.
- Pale asphalt is still there after darkening the albedo (asphalt-after.png). The cause is probably elsewhere (run exposure, the crossfade ground tint or lights); not resolved.

## 5:20 PM ET: asphalt root cause, background load at run start (preview index-7c26cac4)
- Pale Downtown asphalt: measured by hot-swapping lights (qa/_rr-asphalt.mjs, road found by material name dtRoad). The runner's white rim light (1.6) tripled the road luminance (83 -> 35 mean grey with it off); it is now 0.35 while Downtown is active (1.6 elsewhere). The road's env specular was the second cause: roughness 0.5 / env 0.4 turned it white, so it stays rough 0.92 / env 0.12 and the wet read comes from the coloured light pools.
- Background load starts at run start (Downtown, next plates, late props, rides). Start preload is farm-only props: 6.3 MB / 100 files before the run on 4G.
- Det suite: 37 PASS, 0 FAIL (PORT 8179, before the last merge).

## 5:45 PM ET: neon night pass (preview index-778ffa15, commit 1b7ac60 merges rr-runner)
- Crisp wet-road reflection streaks per neon sign / storefront / street lamp (strM/strC/strP/strW kinds), neon signs and storefront emissive un-tone-mapped so the bloom catches them, blob pools dimmed to 55%. Asphalt stays dark.
- qa/_rr-gfx-shots2.mjs: FORCE=1 W= H= RUNWAIT= SNAPWAIT=; the camera override now applies (the ease crawled at 0.1 fps in software GL; __roadDbg().snapCam() snaps it).
- Det suite on the merged build: 37 PASS, 0 FAIL. Shots: shots/gfx6/ (compare-before-after.png vs gfx4/after.png).
