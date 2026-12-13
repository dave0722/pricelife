# PriceLife — Milestone 15: Weather-responsive wet asphalt

## Changes
- Connected the existing deterministic rain envelope to the 3D road shader through a single `wetness` uniform.
- Added eased wetness response so the surface transitions smoothly into and out of rain instead of remaining equally glossy in every condition.
- Scaled puddle darkening, sky reflection, neon spill, and streetlamp reflection streaks with wetness.
- Preserved a restrained baseline night sheen when dry, while making active rain visibly increase the road's reflective response.
- Kept the effect analytic in the existing road shader: no new textures, meshes, draw calls, or per-frame allocations.

## Preserved
- Existing Road to Riches gameplay, vehicle handling, traffic, weather particles and puddle-ripple pool, district streaming, and save formats.

## Validation
- Source patch inspected and ZIP archive integrity checked.
- TypeScript compilation and live WebGL/device rendering are not verified in this environment.
