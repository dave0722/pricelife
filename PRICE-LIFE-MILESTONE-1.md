# PriceLife — Milestone 1: Maximum Hybrid Rendering Foundation

## Scope
This milestone starts the requested maximum-graphics / hybrid visual direction in the existing Road to Riches renderer. It deliberately preserves the existing game architecture, question flow, player progression, stored save schema, district IDs, vehicles, and gameplay systems.

## Source audit findings
- App/runtime: Expo + React Native Web; Three.js 0.187; React Three Fiber is also present in dependencies.
- Main Road to Riches renderer: `src/road/scene.ts`.
- Streamed procedural open world and district configuration: `src/road/world.ts` (`WORLD_ZONES`).
- Rendering quality tiers and adaptive-device hints: `src/road/quality.ts`.
- Road gameplay screen and renderer lifecycle: `src/screens/RoadScreen.tsx`.
- Player settings and persisted state defaults: `src/game/state.ts`.
- Existing world already includes instanced procedural architecture, shader-generated building facades/windows, roadside GLB props, water/terrain shaders, traffic props, ACES tone mapping, HDR environment loading, shadows, and a runtime performance governor.

## Implemented in this milestone
1. New-player graphics default is now `ultra` (existing saved settings are not overwritten; persisted user choices remain intact).
2. Ultra detail distance increased from 1,000 m to 1,250 m.
3. High detail distance increased from 620 m to 720 m.
4. Ultra uses soft PCF shadows; other tiers retain PCF shadows.
5. Ultra gets a slightly more controlled ACES exposure to protect highlights and preserve the hybrid night palette.
6. Added a restrained cool directional fill to complement the warm key light and magenta/cyan accents; Ultra receives the stronger fill.
7. Ultra retains the existing 2.5 maximum device-pixel ratio, 4x post MSAA configuration, 2,048 shadow map, and half-resolution bloom configuration.

## Preservation
- No save schema or save migration changed.
- Existing saved graphics choices are not forcibly replaced.
- No district IDs or game modes were renamed or removed.
- No player progression, currency, inventory, questions, or rewards were edited.

## Validation status
- Source edits were inspected after modification.
- Dependency installation (`npm ci --ignore-scripts --no-audit --no-fund`) timed out in this environment; TypeScript and production export could therefore not be run.
- No browser/device gameplay test or visual screenshot comparison has been completed. Treat this as a first implementation milestone, not a fully verified release.

## Next milestone
Build and run the project in a dependency-complete environment, capture a baseline screenshot/metrics for each district, then implement and verify the Downtown asset/material vertical slice (real licensed GLB assets, physically based material maps, street-level set dressing, traffic and collision/performance profiling) before rolling the reusable environment kit across the other districts.

## Milestone 2 — Ultra rendering fidelity pass
- Corrected the Ultra renderer startup path so it actually honours the configured device-pixel-ratio cap (up to the tier cap, further bounded by the browser's devicePixelRatio). High retains its conservative 1.75x startup behavior.
- Kept the existing runtime performance governor in place so sustained frame-rate drops can still lower rendering cost.
- Added subtle longitudinal tire-polish, finer asphalt aggregate variation, and faint repeating pavement seams to the near-field road shader. These are analytic shader details and add no texture downloads or draw calls.
- No save data, player progression, question flow, district IDs, vehicle definitions, or control mappings changed.

## Milestone 2 validation
- Static source diff reviewed; edit points are within existing renderer and road fragment shader.
- Full TypeScript/build and browser/device validation remain pending because dependencies are not installed in this environment. Do not treat the project as release-verified.
