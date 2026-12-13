# PriceLife City Run

This is a separate endless-runner mode launched from Road to Riches via **CITY RUN**. It is inspired by the behind-the-runner, three-lane endless-runner gameplay shown in the user's reference image; it is not a Temple Run clone or an ancient-temple setting.

## Scene and gameplay
- Night-time PriceLife city boulevard with procedurally generated high-frequency asphalt color/normal maps, reflective puddle surfaces, PBR glass and metallic materials, neon storefront details, high-rise blocks, lit windows, street lamps, palms, parked cars and overhead pedestrian bridges.
- Higher-resolution rendering (up to 1.75× device pixel ratio), improved shadow map quality and cinematic ACES tone mapping.
- Loads authored skinned runner body/hair and run animation assets; loads detailed parked sedan/SUV GLB assets when available; retains procedural fallbacks.
- Three lanes with swipe/keyboard/button steering, jump and slide actions.
- Collectible gold crown coins; construction crates/barriers, overhead construction beams and road gaps.
- Score, distance, lives, pause, restart and game-over states.
- Uses the existing runner model/animation assets when available and a procedural fallback otherwise.

## Route
- App route: `cityrun`
- Entry: Road to Riches side menu button labelled `CITY RUN`
- Screen source: `src/screens/CityRunScreen.tsx`

## Validation note
The visual pass above is implemented in source, but this bundle has not been built or gameplay-tested in this environment. A browser build and actual device testing are still required before release. The current 3D canvas is web-only; native Expo GL rendering has not been implemented in this screen.
