# PriceLife Temple Run — 3D implementation

This branch adds a standalone Three.js 3D endless-runner mode alongside the existing Road to Riches mode.

## 3D scene
- Perspective camera, ACES tone mapping, fog, hemisphere/directional/point lighting.
- Shadow-enabled temple track with lane markings, neon edge rails, ancient stone pillars, lintels, torches, jungle trunks/canopies and distant ruins.
- Procedural third-person runner assembled from shaded 3D meshes with animated arm/leg swing, lane transitions, jump arc and slide pose.
- 3D coin rings, crates, fire gates and pit hazards, with scrolling world motion and increasing run speed.
- Swipe steering and on-screen lane/jump/slide controls; score, distance, coin and life HUD; pause/restart/game-over flow.

## Existing game preservation
- Road to Riches remains registered as its existing `road` route.
- Temple Run is a separate `templerun` route and can be opened from the Road to Riches menu.
- This mode does not change the existing PriceLife game store or saved-game schema.

## Honest limitations / next production pass
This is an original Temple Run-inspired 3D runner foundation, not a recreation of Temple Run's proprietary assets or code. The character is procedurally assembled from primitive meshes rather than a detailed skinned GLB character; the environment uses procedural geometry rather than high-resolution authored environment assets. Persistent coin rewards, audio, haptics, mobile-native GL rendering, advanced animation blending, level streaming, QA and performance tuning still need implementation. WebGL is currently enabled for the web build; native mobile rendering is not wired in this screen.

## Validation
The ZIP integrity is checked. A full TypeScript check, Expo export, browser playtest and Android/iOS device test have not been completed here. Before deployment run:
- `npm ci`
- `npm run typecheck`
- `npm run build:web`
- Verify the `templerun` route on desktop and mobile browsers.
