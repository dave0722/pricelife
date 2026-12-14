# World polish (t1029u) — Starter first, then every district

Branch `world-polish` (from world-rebuild 8e1db79, merged world-rebuild 2cd458e = Speedway at the parcel).
Preview only: Worker `pricelife-preview-polish` (IS_PREVIEW build, `?unlockAll=1` preview-only). Prod untouched.

## What was actually wrong (and the fix)
| Symptom (David's shots near Tanner Street 4) | Cause | Fix |
|---|---|---|
| Dark round asphalt pads at crossings, signal poles standing in the road | every junction was a disc of radius R*1.2+1 drawn over the ribbons; poles at R+1.5 | `geo/junctionGeo.ts`: real junction surfaces (road-end ring + kerb-return fillets), corner pavements with kerb faces, ribbons cut at the tangent points; mast-arm signals on the corner pavement, heads over the lanes; stop signs at 3+-way unsignalled junctions |
| Huge dark cracked asphalt, near-black lawns | sparse_grass detail map had a linear mean of ~0.05 (multiplied the vertex colours to black); one lined canvas texture for all roads | neutral CC0 detail maps (lawn / asphalt / pavement, Poly Haven), world-space UVs, anti-tiling shader, per-road wear tone, separate painted markings (double yellow, lane dashes, edge lines on arterials only), continental crosswalks + stop bars |
| White patches on lawns | 3.2x3.5 m untextured planes as driveways | draped concrete driveways from kerb to garage, following the graded ground |
| Raised slabs / brown blank blocks under houses | `found` foundation boxes on almost every lot + terrain poking through lot slabs | lot grading in `terrainY` (each lot's level, blended outward; foundations kept only on hills/island podiums) |
| Bent streetlight arm over the pavement | lamps 1.2 m behind the road edge | pole at the kerb, arm over the outer lane |
| Starter houses looked unfinished | graffiti, plywood, bare walls | plinths, eaves + gutters + downpipes, framed glazed windows with sills on all sides, door frames, front walks, tidy fences (boarded house keeps its ground-floor boards) |
| Night: floodlit discs / no pools | 19 m pools at +0.03 m (now hidden under the raised road) | pools above the road/pavement tops, 15–18 m, softer |

## Mobile (phone, Low, SwiftShader in headless Chromium — NOT device fps)
`qa/world-rebuild/shots.mjs <port> <out> phone low`, two runs each; base = world-rebuild 2cd458e.
| | before calls | before tris | after calls | after tris |
|---|---|---|---|---|
| spawn | 506–677 | 634k–670k | 652–653 | 647k–666k |
| driving | 725–727 | 720.5k | 702–703 | 716.4k |
| map | 725 | 679k–712k | 702 | 676k–708k |
Traffic cars make ±30k tris of run-to-run noise. Load 24–27 s and heap 290–326 MB both sides. Low quality keeps budget via
`lite`: no off-deck pavement skirts, coarser kerb returns, no window heads, 3-row driveways; road vertices on straight runs are merged (≤4 cm).

## Not done / limits
- GLB models (brown warehouse, corner shop, etc.) unchanged; downtown/elite/island procedural towers only gained cheaper window panes.
- Suburban/elite lots still carry their lawn slab (they sit flush on the graded ground now).
- `tests/unit/world.test.ts` kei-van unlock assertion fails on world-rebuild 2cd458e too (pre-existing, not touched).

## t1030u follow-up: "road surface missing" near Tanner Street 4 / Barrel Street 2
- Cause (also present on world-rebuild 2cd458e, not introduced by polish): `terrainY` blended *every* road segment inside the carve radius in list
  order, so on a sloped road the last-listed segment (up to ~15 m along the road) set the ground height. The lawn ended up to ~0.3 m above the
  asphalt, burying road, kerbs and parked cars (taxi "on the grass", sidewalk "ending", markings poking out). Fix: each road contributes through its
  nearest segment only (`geo/world.ts`; legacy blend kept while lots/places are laid out so lot layout stays 1242 lots identical).
  Scan (`qa/world-polish/roadbury.ts`, samples along every ground road, outside junctions): 51,571 of 92,784 samples (275 roads) off by >5 cm -> 2,204 (150 roads; roads crossing/overlapping other roads).
- 100 roads simply stopped in the open (no junction, cul-de-sac, gate or deck). They now end in a kerbed concrete cap (`cityScene.ts`, `qa/world-polish/deadends.ts`); the road layout itself is unchanged (these are still stubs).
- Parked cars (`qa/world-polish/parked.mjs` + `parkedcheck.ts`): 5 of 192 sat where the ground did not meet the road; parking now skips such spots.
