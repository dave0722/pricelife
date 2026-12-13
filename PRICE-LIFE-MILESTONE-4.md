# PriceLife — Milestone 4: City intersection signals

## Implemented
- Added a procedural, instanced three-aspect traffic signal prop for the Town and City roadside-life zones.
- Each signal has a dark metal post/housing and separate red, amber, and green emissive lenses.
- Four signals are placed around the two cross-street positions in each streamed chunk, outside the drivable road and aligned with the existing city street rhythm.
- Signals use the existing world bending/material pipeline and instancing system; they do not create per-signal scene objects or dynamic light sources.

## Preserved
- No changes to question flow, scoring, currency, vehicles, handling, progression, or save data.
- Existing world streaming, floating-origin behavior, and zone definitions remain in place.

## Validation
- Source archive integrity is checked after packaging.
- `npm run typecheck` could not complete because the installed `node_modules` tree is incomplete: TypeScript reports missing type packages and `expo/tsconfig.base`.
- `npm run build:web` could not start because the Expo CLI executable is absent (`expo: not found`).
- The signal geometry and materials have not been verified in a running WebGL session or on a physical device.
