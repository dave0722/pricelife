# PriceLife — Milestone 18: Traffic spacing and flow

## Implemented
- Replaced fully random highway-traffic spawn positions with a deterministic staggered layout per lane.
- Added restrained per-vehicle spacing jitter so traffic does not form perfectly mechanical rows.
- Preserved each vehicle's independent speed, pace variation, direction, paint variant, and existing wraparound behavior.
- Kept the existing four-lane highway layout and the separation between highway traffic and the player's road.
- The spacing is established when traffic definitions are created, so it adds no per-frame collision checks, extra scene objects, or draw calls.

## Scope
- Changed `src/road/world.ts` and added this milestone note.
- No player handling, gameplay, economy, account, or save-data code was changed.

## Validation
- Source edit checked for the intended traffic definition and unchanged update/placement path.
- ZIP archive integrity checked after packaging.
- TypeScript build and live WebGL rendering have not been run; dependencies are not installed in this workspace.
