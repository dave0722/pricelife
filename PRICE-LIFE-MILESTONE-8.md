# PriceLife — Milestone 8: Nighttime street atmosphere

## Implemented
- Added a small emissive glass element to each existing street-lamp fixture, positioned at the lamp head to make the source of the warm road-light pools visually legible.
- Added a procedural shop-fascia assembly (panel, upper canopy edge, and side rails) for the existing town/city storefront placements.
- Storefront fascias use a restrained cool emissive material to complement the existing warm street lamps and PriceLife neon palette.
- Both additions use the existing instanced prop and streamed-chunk regeneration pipeline; no per-frame light objects, texture downloads, gameplay changes, or save-schema changes were introduced.

## Files changed
- `src/road/world.ts`
- `PRICE-LIFE-MILESTONE-8.md`

## Validation
- Source insertion anchors were checked before editing and the resulting sections were inspected.
- ZIP integrity is checked after packaging.
- TypeScript compilation, Expo export, and live WebGL/device rendering remain unverified because dependencies are not installed in this environment.
