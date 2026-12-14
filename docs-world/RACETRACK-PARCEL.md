# Starter racetrack parcel (reserved, empty) — world-rebuild branch

The world generator leaves this parcel EMPTY for the separately-built racetrack module (its own worktree + placement config).
Nothing here is a racetrack; the world rebuild does not build racing.

| | value |
|---|---|
| Export | `RACE_PARCEL` in `src/world/geo/region.ts` (re-exported via `geo/world`) + area `race-parcel` (kind `reserved`, name "Speedway site") in `AREAS` |
| Rectangle (world m, X east / Z south, axis-aligned) | x −820 … −500, z 845 … 1045 (320 × 200 m = 64,000 m²) |
| Centre | (−660, 945) |
| District | Starter Neighborhood (no gate needed) |
| Terrain inside | natural ground, y 2.5 … 11.4 m (≈ 9 m of relief, falls toward the south coast): the track module must grade it (e.g. `addPad` in `geo/world.ts`, or its own flat deck) |
| Water inside | none (sampled every 8 m) |
| Kept out by the generator | streets / lanes (Starter street generator + estate lanes), lots, landmarks, dealers, stations, scattered trees and props |
| Perimeter streets (entrances) | Spring Street 2 / Ash Street 2 junction at (−538, 845) NE corner; Railway Street 2 at (−507, 846); Dock Lane 2 at (−499, 910) and Rust Street 3 at (−497, 982) on the east edge; Wharf Street 2 at (−665, 1046) on the south edge; Cooper Street 2 at (−825, 848) NW corner; Coast Highway passes 13 m off the SW corner (−826, 1057); Bay Boulevard (avenue) 28 m off the NW corner (−847, 837) |
| Distance from spawn | ≈ 450 m (spawn ≈ (−834, 556)) |

Names of the generated perimeter streets can change if the Starter road generator changes; the rectangle itself is fixed.
Road edges run along the parcel boundary (pavement may sit within ~5 m of the edge), so keep track fences ≥ 6 m inside.
