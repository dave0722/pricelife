# PriceLife Speedway on the rebuilt world (t1025u)

The speedway is a self-contained module: `src/world/trackSite.ts` (where it stands), `src/world/track.ts` (circuit + facility
layouts in LOCAL metres, `trackPad()`, `trackReserve()`), `trackColliders.ts`, `trackScene.ts`, `raceSim.ts`, `raceRig.ts`,
`raceConfig.ts`, `raceRecords.ts`, `raceAudio.ts`, `src/screens/worldRace.tsx`. Nothing in it depends on the street grid.

## Sites
| id | world | origin (x, z) | layout | lap |
|---|---|---|---|---|
| `eastside` (default today) | current `pricelife-world` | (354, 0) | full circuit, pits west of the main straight, gate at the 2nd Street dead end | ~940 m |
| `parcel` | `world-rebuild` (new Starter) | (-638, 959) | inside the reserved **Speedway site** `RACE_PARCEL` (x -820..-500, z 845..1045, `docs-world/RACETRACK-PARCEL.md` on world-rebuild): main straight west past two grandstands, west hairpin, north straight + tip hairpin, east hairpin, infield pits; kiosk + parking + gate off the **Wharf Street 2** dead end (south edge) | ~640 m |

Parcel rules met: every wall >= 6 m inside the parcel (unit test), no lots / roads / water on the ribbon, ground graded to one
level by `trackPad()` (6.5 m; natural 2.5..11.4, Wharf Street end 4.9 m, so the drive-in is a short ramp).

## Integration steps when world-rebuild merges (coordinated by the parent; not done on world-rebuild by the race worktree)
1. `src/world/trackSite.ts`: `TRACK_SITE_DEFAULT = 'parcel'`.
2. `src/world/geo/places.ts` (end of file):
   ```ts
   import { trackPad, trackReserve } from '../track';
   { const pad = trackPad(); if (pad) addPad(pad); for (const o of trackReserve()) reserve(o); }
   ```
   (`track.ts` imports only `trackSite.ts`, so there is no import cycle.)
3. Merge conflicts to expect: `src/world/layout.ts` (take world-rebuild's; its `buildLots` replaces the legacy `inTrackSite`
   filter), `src/world/scene.ts` `WorldPoi.kind` (take world-rebuild's line and add `| 'race' | 'kiosk'`).
4. Verify: `bun qa/world-race-rebuild/check.ts` (0 blocked cells, 0 walls within 6 m of the parcel edge, track graded) and
   `npx jest tests/unit/worldSpeedway.test.ts`.

Done and checked in a throw-away detached worktree of world-rebuild 8e1db79 (`/workspace/wt-race-on-rebuild`, never pushed):
kiosk (-702, 1019), gate (-665, 1037) 7 m off Wharf Street 2, start line (-638, 978), ~480 m from the spawn garage.


## Daily cap, AI, and damage (t1026u)
- Race prizes count toward the same 600 World-points/day cap as hunts and deliveries. Dollars convert with the inverse of
  `payFor` / `world.book`: points = round(prize / (1000 × the price game's $/point at current wealth × the World 25% rate)).
  If a prize would exceed the remaining cap, only the dollars for the points left are paid and the results card shows
  "Daily World earning limit reached" plus the amount paid. Anti-farm tiers and the 40/hour limit stay. The pending RPC
  `lb_world_race_claim` records those points on `world_race` rows (`world.day_points` includes them). Preview uses the
  local ledger the same way. Nothing is applied to the live database until this pending migration is approved.
- There is no Easy / Normal / Hard picker. Every format, including Championship, uses one default AI pace (the former
  Easy profile, never labelled in the UI). Championship still unlocks with a Circuit podium. Prizes are unchanged.
  Older records that stored a difficulty still load; the label is no longer shown.
- From sign-up through the results card, crashes and collisions on the Speedway do not change vehicle damage or
  condition. Damage elsewhere in World is unchanged.
