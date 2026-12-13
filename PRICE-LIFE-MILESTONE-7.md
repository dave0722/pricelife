# PriceLife — Milestone 7: Street surfaces and pedestrian crossings

## Implemented
- Added raised curb lips along both sides of the sidewalk in town/city chunks. The curb geometry is subdivided along the road direction so it follows the existing road-bend deformation.
- Added zebra-crossing stripes at the two existing streamed town/city cross-streets per chunk. Each intersection has a crossing on both sides of the cross street, with 16 instanced stripes per crossing.
- Added tactile warning pads at the curb-ramp ends of the crossings.
- All additions use the existing instanced-prop/chunk regeneration system; no gameplay, save schema, player handling, or route logic was changed.

## Files changed
- `src/road/world.ts`
- `PRICE-LIFE-MILESTONE-7.md`

## Validation
- Source edits were checked for insertion anchors and reviewed in place.
- ZIP integrity is checked after packaging.
- TypeScript, Expo web export, and live WebGL rendering are not claimed as verified: dependencies have not been successfully installed in this environment.
