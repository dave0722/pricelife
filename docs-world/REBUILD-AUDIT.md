# World rebuild — Stage 1 audit (branch `world-rebuild`, from `pricelife-world` 381b11d)

## Files that generate the current world
| System | File(s) | Notes |
|---|---|---|
| Scene architecture | `src/world/scene.ts` (1,098 lines) | one renderer, one rAF loop, fixed 120 Hz physics + interpolation, ACES/sRGB/IBL, post, Low/Med/High/Ultra. Builds lots, colliders, stations, airport, city, instancing, traffic, cars, player. |
| World generation (geography, roads, lots, colliders) | `src/world/layout.ts` (533 lines) | **the root of the grid**, see below |
| Terrain + roads + bridge/tunnel/freeway/gates meshes | `src/world/cityScene.ts` | one terrain lattice (5/10 m) over x -480..480, z -2160..600, road spans per axis-aligned street |
| Outer landscape + ocean | `src/world/landscape.ts` | 40 m ring + ocean plane around the 960 m wide city strip |
| Building library | `archSpec.ts`, `archGen.ts`, `footprints.ts` | procedural per-district house/tower types (`proc-st-*`, `proc-sb-*`, `proc-dt-*`, `proc-lx-*`, `proc-is-*`, `proc-el-*`) + CC0 GLBs |
| District config / thresholds / net worth | `src/world/districts.ts`, `bounds.ts`, `boundaryShape.ts` | thresholds 0 / $1M / $500M / $5B / $75B / $1T (match `supabase/pending/20261203170000_world_district_prices_pace6mo.sql`) |
| Collision + physics | `src/world/physics.ts` (box / circle / OBB colliders, grid index), `flight.ts` | no slope limit; ground follows `surfaceY` |
| GPS | `src/world/route.ts` | graph built from axis-aligned STREETS + 4 curves + switchback chain; A* |
| Map + minimap | `src/world/mapDraw.ts`, `src/screens/WorldMap.tsx` | already rendered FROM the world (terrainY, STREETS, lots); so the map is grid-shaped because the world is |
| Activities | `spots.ts` (hunt/delivery points on E-W streets), `hunts.ts`, `deliveries.ts`, `src/screens/worldActivities.ts` | contract points / min_seconds derive from spot distances (server copy in pending SQL) |
| Traffic / pedestrians | `src/world/traffic.ts` | lanes only on axis-aligned STREETS |
| Airport | `layout.ts` AIRPORT/RUNWAY/APRON, `airport.ts` (fence + $20B gate) | one runway, 130 x 232 m |
| Stations | `stations.ts` | 3 starter buildings |
| Saved state | localStorage: `pricelife.world.resume.v2` / `pose.v1` (position), `damage.v2`, `extras.v1`, `job.v1`, `economy.*`; server: `world.unlocks`, ledger (pending SQL) | positions are in world coordinates and must be migrated when geography changes |
| Wealth | `districts.ts netWorthOf` (spendable + owned asset value) + server `world.net_worth` | untouched by the rebuild |
| Mobile controls | `src/screens/WorldHud.tsx`, `WorldScreen.tsx` | iPad centred HUD column shipped in d5b4c5c |
| Streaming | `scene.ts` instancing: props in 260 m cells, distance culled. Terrain + roads are ONE mesh built up front | no terrain/road chunking |

## Why it still looks like a square grid (root cause, not the map)
1. **The road type cannot curve.** `Street = { axis: 'x' | 'z', at, from, to }` in `layout.ts`: every street is a straight axis-aligned line. All consumers (terrain carving, crossings, lots, traffic lanes, GPS graph, map, spots) branch on `s.axis`, so nothing but N-S / E-W roads can exist. The 4 `CURVES` + 1 switchback are bolted on beside it.
2. **One repeated loop builds every district.** `buildStreets()` pushes, for *every* district band, the same N-S avenues at x = -240 / -120 / 120 plus the three global spines (x = -350 / 0 / 240), and 2-3 E-W streets at ~120 m spacing. Result: the same ~120 m square block everywhere.
3. **Districts are horizontal bands of one rectangle.** `BOUNDARIES` are z-lines across the full width x -420..420 (`districtAt` = which band z is in, ±a 4 m wobble); `WORLD_EXTENT` is an 840 x 2,300 m rectangle with box colliders on all 4 edges. Districts are stacked in a single vertical line.
4. **Lots are placed only by walking those streets** (`buildLots` loops `STREETS` × side with a fixed setback, rotation = multiple of 90°), so buildings repeat the grid.
5. The coastline wobble (`natY`) only moves the sea *outward* from the rectangle, so the land still reads as a strip.

## Current playable land area (measured, before)
Method (`qa/world-rebuild/measure-core.ts`, run by `bun qa/world-rebuild/measure-old.ts`): raster 2 m cells over the playable extent; a cell is passable if it is land (`isWater` false), not inside a static ground-level solid (lots, landmarks, stations, airport fence/booth, rails, pillars; gates treated as open), and ground slope ≤ 30°; flood fill from spawn with ≤ 1.2 m height step between neighbours; credited to `districtAt`, airport rectangle separately. *Road-served* = reachable and ≤ 60 m from a road centreline.

| District | Strict playable (m²) | No slope cap (m²) | Road-served (m²) | Target ≥ 2× strict |
|---|---:|---:|---:|---:|
| Starter Neighborhood | 289,408 | 289,408 | 276,068 | 578,816 |
| Suburban Heights | 247,212 | 258,852 | 240,464 | 494,424 |
| Downtown City | 222,048 | 235,208 | 220,568 | 444,096 |
| Luxury Hills (excl. airport) | 204,240 | 235,188 | 184,540 | 408,480 |
| Billionaire Island | 151,768 | 175,636 | 145,932 | 303,536 |
| Elite International | 185,644 | 201,568 | 184,828 | 371,288 |
| Private Airport | 20,808 | 21,412 | 11,656 | 41,616 |
| **Total** | **1,321,128** | 1,417,272 | 1,264,056 | 2,642,256 |
Raw output: `qa/world-rebuild/before.json` (1,553 colliders, 416 lots).

## Must be preserved
Thresholds and server unlock RPC (`world.unlocks`, permanent), net-worth formula, ledger/economy (contract points + min_seconds, hunt item ids), the 32 vehicles (20 RR + 2 per tier) and ownership, borrowed-never-owned, damage/extras/job saves, `?unlockAll` preview-only, gates per district + the $20B airport gate, no-traffic-on-RR rule (World has traffic).
