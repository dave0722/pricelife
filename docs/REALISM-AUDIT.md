# PriceLife — Next-Generation 3D Realism Audit (Phase 1)

**Date:** 2027-01-02  
**Branch:** `realism-p1` (based on `Pricelifeupgrade` @ `853a410`)  
**Scope:** Open World (`src/world/`) and shared graphics/loader pipeline (with Road to Riches `src/road/` compatibility notes)

---

## 1. Engine & Renderer Setup

- **Three.js version:** `0.187.0` (`@types/three: ^0.187.0`)
- **Renderer (`src/world/scene.ts`):**
  - Direct imperative `THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', alpha: false })`
  - **Tone mapping:** `THREE.ACESFilmicToneMapping`, base `toneMappingExposure = 0.95` (modulated by time-of-day in `applyHour()`)
  - **Output color space:** `THREE.SRGBColorSpace`
  - **Shadows:** `THREE.PCFSoftShadowMap`
  - **DPR capping:** `canvasDpr(q.dpr)` with `MOBILE_DPR_CAP = 1.5` on mobile GPUs (`isMobileGpu()`)
  - **Telemetry:** `renderer.info.autoReset = false` (manual reset per frame for accurate `calls` and `tris` reporting)
  - **Camera:** `THREE.PerspectiveCamera(58, aspect, 0.15, Math.max(4800, q.far * 2.5))` (portrait FOV widens to `68°` when `aspect < 0.75`)
  - **Fog:** Linear `THREE.Fog(color, 160, Math.max(3600, q.far * 1.8))`

---

## 2. Post-Processing Chain (`src/world/post.ts`)

Current pipeline (`createWorldPost`):
1. `HalfFloatType` `WebGLRenderTarget` with WebGL2 MSAA (`2x` on High, `4x` on Ultra, `0` when AA off)
2. `DrawPass` (renders main scene into composer buffer)
3. `UnrealBloomPass` (`strength = 0.34`, `threshold = 0.88`, `radius = 0.48`; quarter-res `bloomDiv = 4` on High, half-res `bloomDiv = 2` on Ultra)
4. `ShaderPass(WorldGradeShader)`:
   - Optional half-res depth-only prepass (`MeshDepthMaterial` into `UnsignedIntType` `DepthTexture`, max `640×480`) feeding an 8-tap interleaved-gradient-noise horizon SSAO (clamped at 160 m)
   - Optional 8-tap radial sun-shaft gather (`uSunShaft`)
   - Filmic S-curve contrast (`1.08`), saturation (`1.10–1.16`), time-of-day highlight/shadow tinting, subtle vignette (`0.12`)

**Audit Findings:**
- **Bug/Gap:** `makePost()` was gated on `q.post && gfx.bloom`, meaning disabling bloom (e.g., on Medium) completely disabled the entire post chain (losing color grading, MSAA/FXAA/SMAA, and SSAO).
- **AA gap:** No post-process FXAA or SMAA pass for devices where WebGL2 MSAA on HalfFloat targets is unavailable or expensive.
- **No selective sharpening or subtle motion blur** on Ultra.

---

## 3. Material Inventory & PBR Map Coverage (`src/world/`)

Static audit of all `new THREE.*Material(` instantiations in `src/world/` (242 total):

| Material Type | Count | Share |
|---|---:|---:|
| `MeshStandardMaterial` | 158 | 65.3% |
| `MeshBasicMaterial` | 53 | 21.9% |
| `MeshPhysicalMaterial` | 11 | 4.5% |
| `ShaderMaterial` | 7 | 2.9% |
| `PointsMaterial` | 6 | 2.5% |
| `SpriteMaterial` | 3 | 1.2% |
| `LineBasicMaterial` | 2 | 0.8% |
| `MeshLambertMaterial` | 1 | 0.4% |
| `MeshDepthMaterial` | 1 | 0.4% |

**PBR Map Coverage (single-constructor static scan across 242 materials):**
- **Albedo (`map`):** ~51 materials (21%)
- **Normal (`normalMap`):** 9 materials (3.7%)
- **Roughness (`roughnessMap`):** 2 materials (0.8%)
- **Metalness (`metalnessMap`):** 0 materials (0%)
- **Ambient Occlusion (`aoMap`):** 0 materials (0%)
- **Emissive (`emissiveMap`):** 5 materials (2.1%)
- **Flat / untextured color-only:** ~191 materials (78.9%)

**Existing PBR helpers to reuse:**
- `src/gfx/procSurface.ts` (`applyDetail()`) injects procedural micro-detail normal/roughness/albedo variation onto asphalt, foliage, and select terrain/prop surfaces.
- `src/world/cityScene.ts` uses real PBR asphalt (`map`, `normalMap`, `roughnessMap` with dry/wet switching + anti-tiling shader).
- `src/world/scene.ts` enforces a PBR sanity floor on loaded GLBs (`roughness >= 0.42` for non-metallic opaque props) to prevent plastic sheen.
- **Asset inventory (`public/`, 86 MB total):** 200 `.glb` models (largest: `supercar.glb` 1.5 MB, `traffic-signal-mast.glb` 1.3 MB, `tandem-rotor-helicopter.glb` 1.0 MB), 4 `.hdr`, 33 `.webp`, 22 `.jpg`, 8 `.png`, **0 `.ktx2`**.

---

## 4. Lighting, Shadows & Atmosphere

- **Sun:** Single `DirectionalLight` with `PCFSoftShadowMap`, single orthographic shadow frustum (`extent = 48 / 68 / 85 m`, `near = 1`, `far = 420`, `bias = -0.00035`, `normalBias = 0.035`, `shadowSkip = 1–2`). No cascaded shadow maps (CSM) yet, causing either soft/blocky shadows near the player or abrupt shadow cutoff at 48–85 m.
- **IBL & Sky (`src/world/realism.ts`, `src/world/sky.ts`):** Three Poly Haven HDRI environments (day, dusk, night) baked via `PMREMGenerator` + HDRI sky dome + Preetham `Sky` fallback + distant two-layer procedural mountain silhouette ring (`farRidge`, 1 draw call).
- **Hemisphere / Fill:** Single `HemisphereLight` modulated by time-of-day.
- **Contact Shadows:** `buildStaticContactShadows()` generates baked dark contact quads under static colliders; dynamic vehicles/boats/aircraft rely only on the directional shadow map.
- **Night Lighting:** Additive `Points` street-lamp halos + `nightLights.ts` ground light pools + emissive building windows (`buildFittedWindows`).
- **Atmosphere Gaps:** Linear fog starts at 160 m with no height/altitude attenuation; no layered volumetric/billboard cloud deck; distant horizon blending is flat during midday.

---

## 5. Water & Watercraft

- **Systems:** `src/world/waterSystem.ts` (ocean, Meadow River, pools, marina docks, wave height queries), `src/world/waterFx.ts` (mesh generation, foam/wake particles), `src/world/realism.ts` (`createPlanarWaterMirror` half-res planar reflection).
- **Gaps:**
  - Planar mirror reflection is overly mirror-like (reads like chrome/glass at steep viewing angles) and uses repetitive normal tiling.
  - Missing multi-scale Gerstner/layered normal ripples, physically based Fresnel reflectance, depth-based absorption (shallow turquoise to deep ocean navy), shoreline wave foam, underwater refraction/caustics.
  - Boat wakes are minimal; lack continuous speed- and steering-reactive V-wakes, curved turning foam trails, hull spray particles, and dark boat contact shadows on water.

---

## 6. Terrain & Shorelines

- **Systems:** `src/world/landscape.ts` + `src/world/cityScene.ts` chunked terrain with vertex colors and `applyDetail()` surface noise.
- **Gaps:**
  - Grass reads as a uniform green vertex-tinted sheet without multi-scale grass/clover/dry-patch PBR splat textures.
  - Slopes and cliffs lack triplanar or slope-blended rock strata normal/roughness maps.
  - Shorelines lack wet-sand darkening, pebble/foam transition bands, and coastal rock/driftwood scatter.
  - Minimal ground-level micro-vegetation (grass tufts, roadside shrubs, wildflowers).

---

## 7. Building Generation & Street Detail

- **Procedural Architecture (`src/world/archGen.ts`):** Generates houses, shops, and mid-rise blocks from basic box extrusions with 128–256 px procedural canvas albedo textures (`brickOld`, `siding`, `shingle`, `tarRoof`, `walkConc`) — **zero normal, roughness, or AO maps** on procedural buildings.
- **GLB Buildings & Props:** Skyscrapers, hospital, police/fire stations, ski lodge, and street furniture use instanced GLB cells (`cells[]`) with distance culling (`CULL_U.uCullBase`).
- **Gaps:**
  - Procedural buildings look boxy and flat: no beveled corners, no recessed window frames/sills, few balconies/parapets/cornices, bare rooftops (missing HVAC units, vents, antennas, access hatches), and flat entrances.
  - Street-level detail (`src/world/streetDetail.ts`) has basic lamps, benches, and hydrants, but lacks PBR sidewalk slab seams/cracks, storm drain covers, varied bollards/fences/barriers, crosswalk/lane wear, utility boxes, and district-specific props.

---

## 8. Dynamic Quality Governor (`src/world/scene.ts`)

Current frame-time governor maintains target FPS by pushing/popping discrete quality steps on a stack (`govStack`):
1. Disable planar water mirror (`10`)
2. Disable half-res SSAO (`11`)
3. Disable radial sun shafts (`12`)
4. Step DPR down by `0.25` (or `0.15` below `1.2`) to `govDprFloor` (`1`)
5. Cap pacing at 30 FPS to avoid 40–55 FPS judder (`2`)
6. Increase `shadowSkip` to 3 frames (`3`)
7. Drop shadow map to 512 px on mobile (`4`)
8. Reduce particle/dust rate to 0.4 (`5`)
9. Reduce cull multiplier to 0.75 (`6`)

**Audit Finding:** The governor works well for runtime protection, but previously had only 3 coarse underlying tiers (`optimized-high`, `high`, `ultra`), collapsed `low` and `medium` into `optimized-high`, had no `auto` GPU-probe startup tier, and did not control foliage density, reflection quality tiers, AO quality, or FXAA/SMAA independently.

---

## 9. Baseline Performance & Memory (Measured via Playwright Mobile 390×844, DPR 2x)

Measured at the same Downtown City (6th Avenue) vantage point (`x=0, z=-260, h=0.35`, 14:00 clear) on Chromium mobile (`390×844`, `deviceScaleFactor: 2`, SwiftShader WebGL):

### Per-Profile Telemetry (Same Spot)

| Profile | Effective DPR (Canvas) | Shadow Map / Dist | AO | Bloom | AA | Reflections | Foliage | Draw Calls | Triangles | Geos / Tex |
|---|---:|---|---|---|---|---|---:|---:|---:|---|
| **Auto** (→ Low on SW) | 1.0 (390×844) | Off | Off | Off | Off | Off | 45% | 1,469 | 2,271,426 | 3,321 / 271 |
| **Low** | 1.0 (390×844) | Off | Off | Off | Off | Off | 45% | 1,515 | 2,304,031 | 3,311 / 271 |
| **Medium** | 1.35 (526×1139) | 1024 / 52 m | Off | Off | FXAA | Env IBL | 72% | 1,688 | 2,767,708 | 3,337 / 277 |
| **High** | 1.5* (585×1266) | 2048 / 76 m | Half-res | 1/4-res | MSAA 2x + FXAA | Planar half | 100% | 3,638 | 5,262,104 | 3,409 / 298 |
| **Ultra** | 2.0 (780×1688) | 4096 / 110 m | High (0.75x) | 1/2-res | MSAA 4x + SMAA | Planar full | 100% | 3,937 | 5,550,108 | 3,452 / 308 |

**High DPR cap is `1.85` on desktop and capped at `MOBILE_DPR_CAP = 1.5` on mobile GPUs; Ultra explicitly lifts the mobile DPR cap up to `2.5` (clamped to device `2.0`). High/Ultra draw calls and triangles include the shadow map pass, half-res/0.75x depth SSAO pass, and planar water reflection pass. Full 2-cascade CSM is deferred to Phase 3 so it can be integrated safely alongside `procSurface.ts` / `antiTile` `onBeforeCompile` shader hooks.*

### Per-District Telemetry (High vs Mobile Medium Baseline)

| District | Medium Calls | Medium Tris | Medium Geos / Tex | Medium Heap | High Calls | High Tris | High Geos / Tex | High Heap |
|---|---:|---:|---|---:|---:|---:|---|---:|
| **Starter** | 2,756 | 2,007,178 | 4,396 / 285 | 441 MB | 5,809 | 5,121,642 | 4,886 / 353 | 459 MB |
| **Downtown** | 1,414 | 2,314,068 | 4,769 / 307 | 439 MB | 3,127 | 4,795,714 | 4,929 / 356 | 441 MB |
| **Luxury Hills** | 496 | 1,365,306 | 4,771 / 308 | 459 MB | 829 | 2,521,873 | 1,715 / 249 | 407 MB |
| **Coast / Marina** | 862 | 2,207,661 | 4,821 / 326 | 435 MB | 1,443 | 3,293,197 | 2,963 / 309 | 461 MB |

*Bottleneck callout:* Starter + High reaches 5,809 draw calls (5.12M tris) because the SSAO depth pass and planar water mirror pass re-render all visible unmerged/instanced cells in the dense central zone. Phase 8 (and Phase 3/5) should tighten shadow/mirror/SSAO culling layers so small street props skip depth-AO and planar-mirror passes.

---

## 10. Top 15 Visual Gaps (Ranked by Impact / Performance Cost) & Phase 2–8 Plan

| Rank | Visual Gap vs Spec | Impact / Cost | Target Phase |
|---:|---|---|---|
| 1 | **Water realism** — overly mirror-like planar reflection, repetitive normals, no Fresnel, depth color, shoreline foam, or caustics | Very High / Low-Med | **Phase 2** |
| 2 | **Dynamic boat wakes, foam trails & spray** — wakes not reactive to speed & steering; weak hull-water grounding | High / Low | **Phase 2** |
| 3 | **Shadow range & softness (2-cascade / near-far split)** — single small shadow frustum cuts off abruptly or looks blocky | Very High / Med | **Phase 3** |
| 4 | **Atmosphere, clouds & horizon depth** — linear fog without height falloff, no cloud layers, flat midday horizon | Very High / Low | **Phase 3** |
| 5 | **Post-processing decoupling & crispness** — bloom gate disabled grading/AA; needs clean ACES, FXAA/SMAA, subtle sharpening | High / Low | **Phase 3** |
| 6 | **Terrain PBR splatting** — uniform green grass & flat slopes; needs multi-scale grass, dirt/gravel, and cliff rock normal+roughness | Very High / Low-Med | **Phase 4** |
| 7 | **Shorelines & coastal transitions** — harsh water-to-land edge; needs wet sand, foam line, coastal boulders, and beach grass | High / Low | **Phase 4** |
| 8 | **Procedural building PBR materials** — `archGen.ts` uses 128–256 px albedo-only textures (0 normal/roughness/AO maps) | Very High / Low | **Phase 5** |
| 9 | **Building architectural geometry** — boxy extrusions need beveled corners, recessed window frames, balconies, parapets, entrances | Very High / Med | **Phase 5** |
| 10 | **Rooftop clutter & night interior window glow** — bare flat roofs; add instanced HVAC, vents, antennas, warm interior parallax/glow | High / Low | **Phase 5** |
| 11 | **Street-level environmental detail** — PBR sidewalk cracks/seams, storm drains, road wear, bollards, barriers, varied street props | High / Low-Med | **Phase 6** |
| 12 | **Ground-level foliage & vegetation variety** — add instanced grass clumps, roadside bushes, varied tree canopies with AO | Med-High / Med | **Phase 4 & 6** |
| 13 | **Vehicle, aircraft & watercraft PBR polish** — car clearcoat/metallic paint, wheel-well AO, headlight/taillight housings, aircraft/boat details | High / Low | **Phase 7** |
| 14 | **Camera polish & collision avoidance** — smoother spring follow, speed-adaptive FOV, terrain/building camera collision push-in | Med-High / Very Low | **Phase 7** |
| 15 | **Texture & mesh compression (KTX2/Basis + Draco/Meshopt)** — 0 KTX2 textures today; 86 MB `public/` can shrink VRAM & load times | High (perf) / Low | **Phase 1 (loader) & Phase 8 (assets)** |

### Phase Roadmap (Phases 2–8)
- **Phase 2:** Water shader overhaul (multi-scale normals, Fresnel, depth absorption, shoreline foam, caustics) + speed/steering-reactive boat wakes, foam trails, and spray.
- **Phase 3:** Lighting, 2-cascade shadow system, contact shadows, atmospheric height fog, cloud layers, volumetric sun scattering, and crisp post-processing.
- **Phase 4:** Terrain PBR splat blending (grass/dirt/gravel/cliff rock), shoreline wet-sand/rock transitions, and instanced micro-vegetation.
- **Phase 5:** Building geometry (bevels, recessed windows, balconies, parapets, entrances, rooftop HVAC) and PBR facade materials + night interior glow.
- **Phase 6:** Street-level detail layer across all districts (sidewalks, curbs, drains, road wear, signals, barriers, varied street furniture).
- **Phase 7:** Vehicle, aircraft, and watercraft PBR/material polish + smooth spring camera with collision avoidance.
- **Phase 8:** Asset compression pass (KTX2/Basis + Draco/Meshopt), LOD/instancing audit, and full Android / iPhone / iPad 30–60 FPS validation.
