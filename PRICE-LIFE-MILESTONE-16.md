# PriceLife — Milestone 16: District-specific weather

## Changes
- Added a compact weather profile for each existing district: backroads, town, suburbs, coast, uptown, city, checkpoint, mansion menu, island, and riches.
- District profiles scale rain intensity and wind drift and select a restrained rain tint that fits the local environment.
- Connected the profile to the existing camera-relative rain and puddle-ripple pools.
- Connected district rain intensity to the existing wet-asphalt uniform, so road wetness matches the weather in the active district.
- Kept the existing deterministic weather envelope and fixed particle buffers; no new meshes, textures, timers, or per-frame allocations were introduced.

## Preserved
- Road to Riches gameplay, vehicles, handling, traffic, zone streaming, save data, and the existing rain/wet-road systems.

## Validation
- Reviewed the source changes and checked the generated ZIP archive with `unzip -t`.
- TypeScript compilation and live WebGL/device rendering remain unverified because project dependencies are not installed in this workspace.
