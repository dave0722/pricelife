# PriceLife — Milestone 14: Rain puddle ripples

## Changes
- Added a fixed pool of camera-relative horizontal ripple rings while the existing rain cycle is active.
- Ripples expand and fade, then recycle at new positions; their motion is coupled to ground speed for a subtle sense of travel.
- Uses one instanced-by-buffer `LineSegments` object (8 rings on low tier, 18 otherwise) and updates its existing position buffer in place.
- Ripples are hidden with rain outside ground travel and are not created in menus or garage views.

## Preserved
- Existing Road to Riches gameplay, weather cycle, rain streaks, vehicle handling, traffic, district streaming, and save formats.

## Validation
- Source patch inspected and ZIP archive integrity checked.
- TypeScript compilation and live WebGL/device rendering are not verified in this environment; project dependencies are not installed.
