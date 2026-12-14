# Road to Riches — mockup prototype (not shipped)

Static three.js page that renders the 9 mockup screens. Nothing here is wired into the app, Supabase or the deploy.

Preview: from the repo root (with `node_modules` present or symlinked), run
`python3 -m http.server 8765 --bind 127.0.0.1` and open
`http://127.0.0.1:8765/prototype/road-riches/?s=1` (s=1..9; click or keys 1–9 to switch; `&still=1` freezes; `&low=1` low-power).
Screenshots: `node prototype/road-riches/shoot.mjs` (blocks every non-localhost request, incl. Supabase; service workers blocked).

All numbers on screen are EXAMPLE DATA. The item (Gaming Console, $550 average) is a real PriceLife item; the guess, rarity %, cash, upgrades and distances are samples.

## v2 (realism pass) — what's in this folder
- `index.html` / `main.js` / `scene.js` / `style.css`: v2. The v1 procedural version is preserved in `v1/` (open `/prototype/road-riches/v1/`).
- Rendering: painted background plates (same AI-painted pipeline as PriceLife's home map art, styled from `assets/neon/map-bg.webp`) + a live three.js layer on top: real glTF car with PBR clearcoat paint, chrome rims, glass, HDRI image-based lighting (Poly Haven `shanghai_bund`), contact shadow, bloom taillights + wet-road light streaks, 3D gold crown, 3D PBR coins, light trails, showroom turntable. UI restyled to the home page's navy-glass cards, cyan neon borders and cyan headline treatment.
- Screenshots: `node shoot.mjs` (all network blocked except 127.0.0.1; Supabase blocked).

## Assets / licenses (v2)
- `assets/plates/*.jpg` — generated for PriceLife (project-owned art, same as home map art), reference-styled from `assets/neon/map-bg.webp`.
- `assets/3d/shanghai_bund_1k.hdr` — Poly Haven, CC0.
- REMOVED Nov 25 2026: `assets/3d/ferrari.glb`, `ferrari_ao.png` — "Ferrari 458 Italia" by vicent091036 (Sketchfab, redistributed in the three.js examples repo). PROTOTYPE ONLY: original Sketchfab page is now disabled so the license can't be re-verified, and it is a real trademarked car (badge visible). Replace before shipping (see gaps).
- three.js DRACO decoder from `node_modules/three` (MIT).

## Assets / licenses
- 3D world (road, palms, lamps, coins, skyline, mountains, arch, sign, flags, fireworks, waterfall, sky): procedural, written for this project.
- Car: PriceLife's own sports-car art (`assets/neon/road-sports-rear.webp`, `assets-src/neon/mode-sports-hi.png`), recoloured purple. Project-owned (see ASSETS.md).
- Mansion: `assets-src/moon-mansion-cutout.png`, project-owned PriceLife art.
- Icons (coin, crown, fire, gear, car, trophy, gem, moneybag, hourglass, sparkles, star, castle): Microsoft Fluent Emoji 3D, MIT.
- Console image: `assets/items-v3/gen_gaming_console.webp`, project-owned item art.
- Fonts: Montserrat + Inter, SIL OFL.
- Library: three.js (MIT), already a dependency.


## Status (Nov 25 2026)
The real game is now in the app: `src/screens/RoadScreen.tsx`, `src/road/*`, assets in `public/road/` (licenses: `public/road/LICENSES.md`). This v2 mockup no longer renders its car (the Ferrari was removed for licensing).
