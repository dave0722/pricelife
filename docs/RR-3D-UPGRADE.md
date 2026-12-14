# Road to Riches 3D upgrade (branch `rr-3d`, from prod 3d4906b)

David's premium-3D spec, Nov 30 2026. Free tech only; preview first; gameplay, scoring, pace60 and saves untouched.

## Stage 1 audit (Nov 30, 10:40 PM ET)

* **Stack:** three.js 0.187 (WebGL2) inside Expo 58 / React Native Web. One renderer per Road screen
  (`src/road/scene.ts`, a single ~1.9k-line `createRoadScene`), one `requestAnimationFrame` loop, delta time with a fixed
  60 Hz gameplay sim and interpolation (from the Nov 28 perf pass), frame-time governor (resolution -> shadow -> 30 fps
  -> post), shader warm-up per ride. Dev HUD exists (`?perf=1` on preview builds only).
* **Look:** painted night "plates" (2D art per zone) as the sky/backdrop, a streamed 3D world under it (`world.ts`:
  12 chunks x 150 m, instanced props, floating origin, analytic terrain/water shader), PBR rides lit by a Poly Haven
  CC0 HDRI through PMREM, Neutral tone mapping, post (half-float MSAA target, UnrealBloom at half res, grade, vignette)
  on Medium and up, ride-only shadow map on High/Ultra, fog.
* **Rides:** 20 CC0 tevy.dev glTFs (2k-76k triangles; limo 134 meshes) + a procedural Chinook. Motion is kinematic:
  rides follow a fixed road path with steer-to-lane, wheel spin = speed / radius, lean/roll, rotors spin. No physics
  engine; the gameplay (coin lanes, gates, drive clock) is tuned to this deterministic motion.
* **Measured (SwiftShader, 412x915 @ 2.625x, synthetic drive, per frame incl. post):** Low 117-192 draw calls /
  500-540k triangles; Medium 133-203 / 500-547k at dpr 2; High 184-251 / 528-585k at dpr 2 (climbs to 2.5).
  The box has no GPU, so absolute fps is not measurable here; CPU sim is 0.7-1.6 ms a frame on every ride.
* **Biggest problems / stutter causes:**
  1. GPU fill: High ran up to 2.5x pixel ratio with 4x MSAA half-float post, a half-res 5-mip bloom and a
     multisampled canvas on top (two MSAA buffers a frame). Medium ran at 2x. Phones are fill-bound.
  2. Triangles: the detailed glTF props (pine ~1.9k, olive ~1.1k, shops, hydrants, pedestrians) were placed out to
     800-1000 m on every tier - about 40% of all triangles, mostly far under the fog.
  3. React: the question clock re-rendered the whole 96 KB RoadScreen 5x a second while the 3D drew under it.
  4. Per ride: rider rides (walk/skate/bikes) pay an IK solve + 65-bone skinned rider every frame; limo/sports have
     100+ meshes (draw calls); High redraws the ride's shadow map every frame. Earlier hitches (shader compiles on
     first appearance, governor resizes mid-drive) were already fixed on Nov 28.

## Stage 2a: frame rate first (commit below)

* Pixel-ratio caps: Medium 2 -> 1.5, High 2.5 -> 2 (opens at 1.75), Ultra 3 -> 2.5. Governor floors lowered.
* High MSAA 4x -> 2x; bloom at quarter resolution below Ultra (tighter radius so the glow stays restrained).
* No MSAA on the canvas when the frame goes through post (the post target already has it).
* Tiered detail distance for the glTF props (Low 260 m, Medium 420, High 620, Ultra 1000); beyond it, procedural
  low-poly pines / olives (~30 triangles, one draw call each) keep the forests going to the fog.
* Question countdown moved into its own component (only the ring re-renders).
* ACES filmic tone mapping (exposure 1.12); painted plates keep their colours (their shader skips tone mapping).
* Dev HUD (`?perf=1`, preview builds only): + objects drawn, texture memory estimate, load time; sim labelled physics.
