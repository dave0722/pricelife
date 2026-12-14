# GFX diagnosis: why Downtown looks basic (t1102u)

I read the code and assets on branch rr-gfx (after merging rr-runner/rr-items, a29d5a5) and parsed every GLB header with qa/_glbstat.py.
Runtime: headless Chrome with SwiftShader software GL. This is not a phone.

## Answers to the audit questions
- **Mostly primitives?** No for Downtown props and buildings: about 30 GLB kinds from public/road/gfx, all CC0 tevy.dev models. Yes for the ground: the road, sidewalks, curbs, dashes, zebra crossings, light pools and streaks are planes and boxes (downtown.ts addKind walk/curb/road/dash/zebra/pool/str*). The curb is a flat-colour box with no texture. Outside Downtown, world.ts builds 48 primitive geometries (the procedural world). airObstacles.ts has 17.
- **GLBs imported and loaded?** downtown.ts loadModels() loads every entry in MODELS from gfx/<name>.glb through GLTFLoader with meshopt and KTX2. Earlier runs logged no 404s and no loader errors. One exception: the obstacle GLBs fell back to boxes until the shared KTX2 loader was added (fixed in stage 5).
- **Wrong scale?** No. Models are fitted by bounding box, and meta dimensions match (office-tower 46.6 x 70.9 x 29.3 m).
- **Textures missing, low-res or stretched?** All are present as KTX2/basisu. Building facades are a single atlas per model at the lowest LOD. The window emissive map is boosted to emissiveIntensity 2.2 (downtown.ts line ~150, material 'dtwin'), which gives the uniform glowing grid of squares.
- **PBR materials?** Mostly correct: metal/rough from the GLB, and road/sidewalk with diffuse, normal and rough maps. But road envMapIntensity is 0.12 and roughness 0.92 (this was the pale-asphalt fix), so the road can't reflect anything. The "wet" look comes from additive streak decals.
- **Renderer:**
  - outputColorSpace is SRGB. ACES tone mapping, exposure 1.12, times 1.18 during the run.
  - Shadows: PCF with autoUpdate off. The map is 1024 on high and 2048 on ultra; there are no shadows on medium or low.
  - FOV is 44 in the garage. In the runner, runFov() widens it up to 80 on portrait.
  - Camera far plane is 1500. Fog is linear, 100 to 2000.
  - Bloom is UnrealBloom at threshold 0.98, so only non-tone-mapped emissives bloom.
  - There is no SSAO/GTAO and no aoMap.
- **Mobile profile (src/road/quality.ts TIER_CONFIG):**
  - low: no post, no shadows, maxDpr 1.25
  - medium: no shadows
  - high: shadow 1024
  - ultra: shadow 2048
  - lowTier (deviceMemory <= 3, cores <= 4, or saveData) also forces shadows off.
  - Note: every earlier QA shot used TIER=medium (the qa/_rr-gfx-shots2.mjs default), so no shot ever showed shadows.
- **Fallback placeholder geometry?** Not in Downtown when it is ready. The procedural world fallback exists only if Downtown isn't loaded. The question item is a procedural hook and dot in rrRunner.tsx (owned by rr-runner).
- **Same small set repeated?** Yes. About 8 building models tile every block through instancing (layBlock).

## The five biggest reasons
1. **Buildings ship at the LOWEST LOD.** public/road/gfx/*.glb are tevy.dev lod2 files (see each *.meta.json "lod": 2):

   | Model | Shipped (lod2) | lod0 |
   |---|---|---|
   | office-tower | 1,212 tris | 55,936 |
   | korean-apartment-tower | 1,928 | 62,948 |
   | pencil-building | 2,337 | 25,028 |
   | skyscraper-kit | 939 | 18,236 |
   | mixed-tenant-block | 976 | 18,963 |
   | corner-shop-block | 438 | 13,121 |
   | parking-garage | 1,233 | 15,056 |

   Facades are boxes with painted windows. Loader: src/road/downtown/downtown.ts loadModels().
2. **A small model set repeated, with boosted window emissive.** downtown.ts MODELS plus layBlock instancing repeat about 8 buildings. The 'dtwin' material has emissiveIntensity 2.2, so every window is the same glowing square.
3. **No grounding.**
   - Only the player's ride casts shadows: setShadowExtent(dim.len) in src/road/scene.ts (~line 450, called ~1331) fits the shadow camera to the vehicle.
   - Shadows are off entirely on medium and low (quality.ts).
   - There is no AO pass and no aoMap.
   - Buildings, lamps, cars and obstacles therefore look pasted on.
4. **Night lighting is faked, not lit.**
   - Lamps and signs are emissive meshes, and "light pools" are additive decals (downtown.ts pool/str kinds).
   - No real light sources, beyond the hemisphere fill plus a rim and directional light (scene.ts runRim/runFill).
   - The env map is at intensity 0.8.
   - The road's env reflection is clamped to 0.12, so it can't mirror anything.
5. **Camera.**
   - runFov() (scene.ts ~1381, RUN_CAM.thH 0.4) widens the FOV up to 80 degrees on portrait.
   - The chase is high (RUN_CAM.foot h 4.3, pitch 0.34).
   - The result is wide-angle distortion, a small runner and small buildings.
   - Linear purple fog (100 to 2000 m) flattens depth.

## Fix status
- **#1 Fixed:** see below.
- **#2 to #5 not fixed yet:**
  - #2: more model variety. Needs new source buildings (Kenney or Quaternius city kits, or Sketchfab once accounts exist).
  - #3: shadow extent covering nearby props, plus SSAO or baked AO.
  - #4: a few real point/spot lights near the camera, plus SSR-like reflections.
  - #5: a narrower FOV and a lower camera. A prototype was drafted but not shipped.

### What the fix for #1 does
- High and Ultra now load lod1 or lod0 of the same CC0 models from public/road/gfx-hd/ (8.2 MB, background load).
- Balanced and Performance keep lod2.
- Change: downtown.ts HD_SET plus the opts.hd flag (scene.ts createDowntown call).

## Round 2 status (t1102u, 12 Dec ~8 PM ET)
- #1 LOD: FIXED with distance LOD. Blocks starting within 220 m use lod0/lod1 ('@hd' kinds from public/road/gfx-hd); farther blocks use lod2 of the same model. High-tier Downtown went from 2.69M to 1.30M triangles (downtown.stats, SwiftShader).
- #2 Variety: PARTLY FIXED. Added 13 more distinct tevy CC0 buildings and shops (apartment-block, hospital, police and fire stations, 3 neon-alley fronts, izakaya, noodle shop, general store, karaoke, glass-tower plant and terrace floors), 4 more parked-car models and bus stops. Window shader now leaves about 62% of windows unlit and about 24% dim warm, with rare cool screens; no magenta windows. Remaining problem: the lod2 versions of the small shop fronts are about 40-triangle impostors, so gfx/ ships lod1 for those.
- #3 Grounding: NOT FIXED. Architecture limit: the ride renders in its own layer pass (RIDE_LAYER, scene.ts ~1937) and the shadow is a catcher plane fitted to the vehicle. The world materials use a curved-world vertex bend (world.bendMat), so world shadow maps need a matching customDepthMaterial with the same bend, plus receiveShadow on the bent materials. Proposed fix: a bendMat-aware depth material, a shadow camera around the player area (about 60 m), castShadow on near Downtown instanced kinds (High only), plus N8AO/GTAO on High.
- #4 Lighting: road envMapIntensity raised from 0.12 to 0.3 (the pale cause was the rim light, now snapped in Downtown). No pooled real point/spot lights yet.
- #5 Camera: foot camera at FOV 58, horizon about 42%. Fog is still linear (no exponential/height fog yet).

## Round 3 status (t1102u)
- Heli: real GLB (tevy tandem-rotor-helicopter) with spinning front_rotor/rear_rotor nodes, glazing and nav lights.
- Obstacles: road-barrier rows, cone/barrel lines, construction fence plus barrels, 6 car models. Colliders unchanged (obstacleWidth / rrRunner hw).
- Night facades: albedo x0.16, roughness >= 0.82, envMapIntensity 0.45 on matte cladding.
- Balanced/Performance: far city reduced to 900/700 m ahead (from 1300 m) and near radius 320 m (from 480 m). High keeps 1300 m. HD radius is 160 m.
- Character: the rig is a CC0 base humanoid ("Superhero" mesh with UAL-style clips Idle_Loop/Jog_Fwd_Loop/Sprint_Loop/Driving_Loop), with a procedural 'tailor' outfit shader. That is why it looks like a smooth bodysuit. The tevy casual-walker (grey hoodie) uses a different 55-bone skeleton (hips/spine/... vs root/pelvis/spine_01...), so the clips would need retargeting (SkeletonUtils.retargetClip with a bone map). Not done.
- Shadows/AO: not done (see the round-2 note on the bend-aware depth material).
