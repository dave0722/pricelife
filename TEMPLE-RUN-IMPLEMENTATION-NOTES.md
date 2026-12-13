# PriceLife Temple Run mode — implementation notes

## What is included
- A separate `Temple Run` entry point from the existing Road to Riches screen. Road to Riches remains its own game mode.
- Three-lane endless-runner scene built with Three.js: ancient temple corridor, jungle scenery, repeating stone floor, torches, temple arches, obstacles, pits, gates and coin pickups.
- Lane steering, jump and slide actions; swipe gestures and keyboard controls on web; on-screen controls; pause, restart and run-over states.
- Score, distance, coin and life HUD; obstacle damage and coin collection feedback.
- A procedural character fallback plus asynchronous loading of the project's existing CC0 Quaternius skinned character and animation assets. The game falls back to the procedural runner if the GLTF files fail to load.
- Haptic feedback calls for coin pickup and damage (where the platform supports Expo Haptics).

## Start / build
1. Install dependencies from the project root with `npm ci`.
2. Run `npm run web` for the web development build.
3. Run `npm run build:web` for a static web export.
4. Open the existing Road to Riches screen and choose **TEMPLE RUN**.

## Asset licensing
The runner body, hair and animation assets already present in `public/road/models/runner/` are attributed in `runner.meta.json` to Quaternius and marked CC0-1.0. The project keeps that attribution metadata.

## Important validation status
This source bundle has not been successfully compiled or device-tested in this environment. Dependency installation could not complete because the package registry was unreachable/timed out; TypeScript validation therefore could not run (the local dependency tree was incomplete). The WebGL gameplay path is implemented for web. Native iOS/Android rendering is not wired into this screen yet; native currently displays an explanatory notice rather than claiming to run the 3D scene. Treat this as an integrated development build, not a certified production release.

## Remaining release gates
- Complete `npm ci`, `npm run typecheck`, and `npm run build:web` in a network-enabled environment.
- Play-test on desktop and mobile browsers; tune model scale/orientation and difficulty after seeing the actual rendered character and scene.
- Add a native `expo-gl` rendering adapter and test on physical iOS/Android devices if native Temple Run gameplay is required.
- Add final production art/audio, persistent reward accounting and accessibility/performance QA before public release.
