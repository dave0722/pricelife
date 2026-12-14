# RR graphics audit (rr-gfx, 12 Dec 2026, branch rr-gfx from rr-runner 88daf57)

## Renderer / pipeline (src/road/scene.ts, post.ts, quality.ts)
- three ^0.187 (r187). WebGLRenderer, MSAA per tier, high-performance, pixel ratio capped per tier (1.25 / 1.5 / 2 / 2.5).
- ACESFilmicToneMapping, exposure 1.12 (runner x1.18), outputColorSpace SRGB. GOOD.
- Environment: Poly Haven 'Shanghai Bund' 1k HDR via PMREM (scene.environment) for reflections. GOOD.
- Post (Medium+): EffectComposer + UnrealBloomPass (threshold ~0.98, quarter-res below Ultra) + grade/vignette. Only HDR >1.0 pixels bloom (selective by value). GOOD.
- Shadows: PCF directional shadow for the ride only (High 1024 / Ultra 2048); blob shadow on Low/Medium. World props cast none. PARTIAL.
- Fog: THREE.Fog 60-1500 m graded to each plate's horizon colour. GOOD.
- Tiers low/medium/high/ultra from deviceMemory/cores/saveData + runtime governor (fxQ, DPR, post). GOOD; no start-up GPU frame-time probe.
- Camera: PerspectiveCamera 44 deg, runner portrait FOV widened (horizontal tan 0.4), chase rig, 0.9 lateral follow.
- Loading: GLTFLoader + KTX2Loader (basis transcoder) + MeshoptDecoder; glTF lazy after the first frame.

## Scene graph
- Background: painted plates (project-owned) as a full-screen layer; the 3D world draws over it.
- World (src/road/world.ts): streamed 150 m chunks x 12 slots over +/-420 m, floating origin, flat road space bent onto the path in the vertex shader (bend/bendRigid). One InstancedMesh per prop part.
  - Ground + road ribbon (lane paint shader): procedural shader, no textures.
  - Buildings (house, mansion, tower, towerT/S, mid6/10, strip): procedural boxes + facade shader with hashed lit windows. PLACEHOLDER-grade up close.
  - Palms, lo trees, lamps, poles, fences, docks, overpass, gantries, holo billboards, highway cars: procedural primitives.
  - CC0 tevy.dev glTF: olive/pine trees, boats, peds, some street props (public/road/world). GOOD.
- Rides: tevy.dev CC0 PBR vehicles (public/road/models) with head/tail-light emissive handling. GOOD.
- Character: Quaternius Universal Base Character (CC0, 65-bone UE rig) + Universal Animation Library clips; procedural jump tuck and baseball-slide layer; foot IK (ik.ts). GOOD rig; outfit basic.
- Runner items (src/runner/rrRunner.tsx build()): obstacles are primitive BoxGeometry (barrier, legs, posts, bar, block + stripe, car body/cab/wheels, drone parts). PLACEHOLDER - the main gap. Coins / ? mark / power-ups: procedural, acceptable.

## Perf (earlier sessions; headless SwiftShader, NOT a phone)
- World ~12-40 draw calls; heap flat ~67-70 MB after the ride-switch leak fix. Real-device fps never measured.

## Gaps vs the concept image
1. No real buildings / storefronts / furniture on the runner's street -> Downtown done in src/road/downtown (this branch).
2. Obstacles are boxes -> Stage 5, lives in rrRunner.tsx build() (other worker's file). NOT DONE.
3. Main road is a flat shader, no PBR asphalt (Downtown cross streets use Poly Haven asphalt_02).
4. No prop shadows; Downtown adds additive light-pool decals under lamps.
5. No GPU frame-time probe at start.