# World rebuild: progress report (branch `world-rebuild`)
Measured with the same probe as before (`qa/world-rebuild/measure-new.ts` vs `measure-old.ts`, method in REBUILD-AUDIT.md). Raw data: `qa/world-rebuild/before.json`, `after.json`.

| District | Before strict m² | After strict m² | Ratio | After road-served m² |
|---|---:|---:|---:|---:|
| Starter | 289,408 | 877,764 | 3.03× | 796,748 |
| Suburban | 247,212 | 968,196 | 3.92× | 743,600 |
| Downtown | 222,048 | 871,044 | 3.92× | 756,448 |
| Hills (excl. airport) | 204,240 | 1,217,248 | 5.96× | 648,212 |
| Island | 151,768 | 443,492 | 2.92× | 341,052 |
| Elite | 185,644 | 732,192 | 3.94× | 445,248 |
| Airport | 20,808 | 256,424 | 12.3× | 3,960 (runways are not roads) |
| **Total** | **1,321,128** | **5,366,360** | **4.06×** | 3,735,268 |

The road network has 297 roads (291 unique names) totalling 85.0 km:
- By kind: highway 13.2 km, avenue 9.1, street 44.4, lane 18.3.
- 514 junctions, 232 of them signalled, and 97 cul-de-sacs.
- The routing graph has 723 nodes and 988 edges. It is one connected component, and every node is reachable from spawn.

Island: 39 road nodes, all reachable. The physical Crown Bridge is a highway 475 m long, with a deck up to 12.8 m and two 78 m suspension towers.

Lots: 1,243, up from 416. Starter 695, downtown 235, suburban 164, hills 66, elite 42, island 41. Starter lost frontage to the reserved racetrack parcel (docs-world/RACETRACK-PARCEL.md); island went from 12 to 41 estate plots. Lot RNG is now seeded per road frontage, so unrelated edits no longer reshuffle counts.

Gates are generated automatically at every crossing of a road and a district border: suburban 9, downtown 21, hills 8, elite 5, island 1 (the bridge). The $20B airport gate is on Airport Road.

Performance was measured with SwiftShader software GL in headless Chromium, offline. These are floor numbers for the box CPU, not device numbers:

| Profile | Load to Ready (s) | Drive fps | Draw calls | Tris | Heap MB |
|---|---:|---:|---:|---:|---:|
| Phone 390×844, low | 14.1 | 14.9 | 1,066 | 1.10M | 441 |
| iPad 820×1180, medium | 133.9 | 13.8 | 1,916 | 1.89M | 307 |
| Desktop 1280×800, medium | 84.4 | 13.5 | 2,501 | 2.39M | 307 |

Desktop at high quality timed out taking a screenshot under SwiftShader.

### Perf pass (Dec 5, 2026), same method: SwiftShader, headless Chromium, offline; still not device numbers

Drive shot (2-driving), before → after:

| Profile | Draw calls | Tris | Drive fps | Load to Ready (s) | Playable (s) |
|---|---:|---:|---:|---:|---:|
| Phone 390×844, low | 1,066 → 678 (−36%) | 1.10M → 0.69M (−37%) | 14.9 → 14.4 | 14.1 → 23.9 | 4.8 → 6.9 |
| iPad 820×1180, medium | 1,916 → 1,307 (−32%) | 1.89M → 1.47M (−22%) | 13.8 → 13.9 | 133.9 → 51.5 | 12.8 → 3.9 |
| Desktop 1280×800, medium | 2,501 → 1,495 (−40%) | 2.39M → 1.82M (−24%) | 13.5 → 15.3 | 84.4 → 65.2 | — → 6.6 |

Changes: mergeSafe replaced the six failing mergeGeometries calls; gate arches merged per district, boom models distance-shown; instancing cell 260 → 360 m; road tiles 1024 m; density factor (low 0.45 / medium 0.7) for lamps, trees, hydrants, mailboxes, hedges, parked cars, wrecks and dumpsters; low quality culls vegetation and vehicles at 0.6× distance and tall props at 1.7×; low swaps the 4,736-tri plane tree for the 1,062-tri olive tree.
Build timings: furniture 23–54 ms and lotProps 160–184 ms, so they are not the cause. The long Ready time is farModels (download plus instancing of distant models, 24–65 s under software GL). The game is playable before that. fps is capped by SwiftShader at about 13–17 on every profile, so it says nothing about devices. The area probe was re-run after the perf pass and is unchanged (decor only).
