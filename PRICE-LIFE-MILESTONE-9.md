# PriceLife — Milestone 9: Recognizable city landmark

## Implemented
- Added a procedural illuminated gateway/sculpture assembled from a plinth, four supports, cross-members, a ring and a central light element.
- Added a dedicated instanced prop kind and metallic cyan-blue material.
- The landmark is placed in selected dense-city chunks only, using the existing city-block placement test so it avoids road corridors and park plots.
- The feature is streamed with the existing chunk system and does not alter player controls, gameplay, progression, or saved data.

## Files changed
- `src/road/world.ts`
- `PRICE-LIFE-MILESTONE-9.md`

## Validation
- Source insertion anchors were checked and the edited sections inspected.
- Archive integrity is checked after packaging.
- TypeScript compilation, Expo export, and live WebGL/device rendering remain unverified because dependencies are not installed in this environment.
