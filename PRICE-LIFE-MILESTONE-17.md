# PriceLife — Milestone 17: Reflective roadside delineators

## Implemented
- Added a compact roadside delineator post with a dark polymer body, weighted base, and bright reflective band.
- Added an instanced two-part prop so all posts share the same per-chunk placements and rendering path.
- Distributed posts on both sides of the road with tighter spacing in city/town/suburban districts and sparser placement in beach and rural districts.
- Kept posts outside the sidewalk/drive corridor and rejected water/highway footprints using the existing land test.
- Kept intersection approaches clear around the existing town/city crosswalks and signals.

## Scope
- Changed `src/road/world.ts` and added this milestone note.
- No gameplay, vehicle handling, economy, account, or save-data code was changed.

## Validation
- Source-level placement and instancing paths inspected.
- Build/typecheck and live WebGL rendering have not been run in this environment; dependency installation is not available here.
