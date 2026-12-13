# PriceLife — Milestone 13: Dynamic weather layer

## Changes
- Added a camera-relative rain streak layer with a fixed pool of line segments (132 on normal tiers, 54 on low tier).
- Added a slow deterministic weather cycle that transitions from dry conditions to light/heavier showers and back.
- Rain is active only during ground travel; it is hidden in menus, garages, thumbnails, and flight.
- Recycles streak positions in-place and updates one buffer attribute, avoiding per-frame object allocation and scene-object creation.

## Preserved
- Road to Riches gameplay, player controls, vehicle handling, traffic routes, district generation, progression, and save-data formats.
- Existing world streaming and graphics quality tiers.

## Validation
- Source patch applied to the Milestone 12 project and inspected.
- ZIP archive integrity checked after packaging.
- TypeScript compilation and live WebGL/device rendering have not been verified in this workspace; dependencies are not installed.
