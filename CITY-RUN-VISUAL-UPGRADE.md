# City Run visual upgrade

## Reference target
A cinematic, third-person, night-city endless runner: modern urban street, wet reflective asphalt, realistic human runner, neon storefronts, street furniture, collectible PriceLife crown coins and a clean mobile HUD. This is a gameplay style reference, not a Temple Run/temple setting.

## Implemented in this pass
- High-resolution WebGL renderer with mobile-aware pixel-ratio cap, ACES tone mapping and higher-resolution soft shadows.
- Runtime asphalt color texture with fine aggregate/grain and subtle crack variation, plus a generated normal map.
- Reflective clearcoat puddle patches to break up the road surface and catch lighting.
- More physically based glass, metallic and coin materials.
- Layered storefront glass, neon sign face and trim details.
- Authored GLB parked vehicles (sedan/SUV) loaded asynchronously, with graceful fallback to existing low-poly street vehicles if those assets cannot load.
- Existing skinned runner model, hair attachment and run animation are retained, with the procedural character as fallback.
- Existing swipe, lane, jump, slide, collectible and obstacle gameplay retained.

## Important release requirements still outstanding
- This screen currently creates its renderer from an HTML canvas and is web-only. Native Android/iOS needs an Expo GL-backed renderer and device-specific testing.
- No local browser build, TypeScript check, visual regression, or phone performance test could be completed in this environment because npm dependencies are not installed and the offline npm cache is incomplete.
- A screenshot-level photorealistic result cannot be guaranteed from procedural geometry alone. The next art-production pass should replace the remaining procedural buildings, palm trees, street props, barriers and coins with licensed high-quality PBR/GLB assets and tune them on the target Android device.
- The current visual upgrade uses assets already included in this PriceLife repository; no external copyrighted game assets were copied.
