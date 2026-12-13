# PriceLife Milestone 3 — Facade Detail Pass

## Scope
This milestone builds on the existing Road to Riches world renderer. It does not add a new game mode or change game state, progression, economy, questions, vehicle ownership, or save formats.

## Implemented
- Added procedural facade micro-detail to the shared instanced building shader used across the district world: recessed horizontal spandrel bands, subtle local-coordinate weathering/streaking, and occasional balcony/ledge silhouettes on non-glass facades.
- Effects are analytic shader calculations and reuse the existing instanced facade materials. They add no texture downloads, no new meshes, and no additional draw calls.
- Because the facade factory is shared by houses, mansions, towers, mid-rises and shop strips, the pass applies consistently across districts while retaining each zone's existing architecture palette and density.

## Preserved
- Existing world streaming, chunk recycling, floating origin, path bending, instancing, asset loading, vehicle/flight modes, question flow, rewards, and persistence code were not modified.

## Validation
- Source patch was inspected in place.
- `npm ci --ignore-scripts --no-audit --no-fund` did not finish within the available execution window, so TypeScript compilation, shader compilation in a real WebGL context, and browser/device playtesting are not claimed as passed.
- Next required validation: install dependencies in a normal development environment, run `npm run typecheck`, launch the Expo web build, inspect all ten zones at close and mid distance, and profile GPU frame time on target phones.
