# PriceLife City Run — major gameplay and visual upgrade

This pass uses the user's supplied gameplay clip and target screenshot as the reference.

## What changed
- Kept City Run as a separate mode from Road to Riches.
- Added the existing authored HD `road-city.webp` plate as a distant skyline backdrop behind the realtime 3D road and objects.
- Added high-resolution PriceLife storefront signage and a branded runner back patch using generated canvas textures.
- Improved night lighting, fog, camera framing, wet-road presentation and neon storefront details.
- Reworked coin visuals into minted gold coins with a crown mark.
- Added safer obstacle waves: obstacle patterns leave clear lanes and coin trails guide the player through safe routes.
- Made crates jumpable, overhead construction gates slide-under hazards, and road gaps jump hazards.
- Added a full simulation reset so restarting resets distance, speed, lane, hazards and action timers.
- Added damage flash and camera shake on collisions.
- Added top-left pause control, clearer HUD, wallet balance and three-heart display.
- Bank collected City Run coins into the existing PriceLife wealth system once at game over or when leaving the mode.
- Fixed the `cityrun` route type so it matches the screen registration and Road menu navigation.

## Validation
- TypeScript syntax transpilation passed for the changed screen and store files.
- Full `npm run typecheck` could not run successfully because dependencies are not installed in this workspace (`react`, `react-native`, Expo packages and `expo/tsconfig.base` are unavailable). No full web build or Android device test is claimed.
- The mode still uses the web canvas renderer. Native Android/iOS WebGL rendering remains a separate required integration step.
