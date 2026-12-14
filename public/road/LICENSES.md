# Road to Riches assets: sources and licenses

Every asset here is free to use commercially. Nothing was purchased.

| File | What | Source | License |
|---|---|---|---|
| `models/business-jet.glb` | Business Jet | tevy.dev, https://tevy.dev/models/business-jet (v1) | CC0-1.0 (public domain) |
| `models/casual-walker.glb` | Casual Walker (rigged 56-bone human, LOD0 ~28k triangles; the default character on foot and the rider on every board / bike) | tevy.dev, https://tevy.dev/models/casual-walker (v1) | CC0-1.0 (public domain) |
| `models/city-bicycle.glb` | City Bicycle | tevy.dev, https://tevy.dev/models/city-bicycle (v1) | CC0-1.0 (public domain) |
| `models/family-sedan.glb` | Family Sedan | tevy.dev, https://tevy.dev/models/family-sedan (v1) | CC0-1.0 (public domain) |
| `models/launch-rocket.glb` | Two-Stage Launch Rocket | tevy.dev, https://tevy.dev/models/launch-rocket (v1) | CC0-1.0 (public domain) |
| `models/light-helicopter.glb` | Light Helicopter | tevy.dev, https://tevy.dev/models/light-helicopter (v1) | CC0-1.0 (public domain) |
| `models/motor-scooter.glb` | Motor Scooter | tevy.dev, https://tevy.dev/models/motor-scooter (v1) | CC0-1.0 (public domain) |
| `models/street-skateboard.glb` | Street Skateboard | tevy.dev, https://tevy.dev/models/street-skateboard (v1) | CC0-1.0 (public domain) |
| `models/supercar.glb` | Mid-Engine Supercar | tevy.dev, https://tevy.dev/models/supercar (v2) | CC0-1.0 (public domain) |
| `models/suv.glb` | Mid-Size SUV | tevy.dev, https://tevy.dev/models/suv (v1) | CC0-1.0 (public domain) |
| `models/electric-kick-scooter.glb` | Electric Kick Scooter (Broke bonus ride) | tevy.dev, https://tevy.dev/models/electric-kick-scooter (v1) | CC0-1.0 (public domain) |
| `models/pintail-longboard.glb` | Pintail Longboard (Starter bonus ride) | tevy.dev, https://tevy.dev/models/pintail-longboard (v1) | CC0-1.0 (public domain) |
| `models/road-bicycle.glb` | Road Bicycle (Getting By bonus ride) | tevy.dev, https://tevy.dev/models/road-bicycle (v1) | CC0-1.0 (public domain) |
| `models/sport-motorcycle.glb` | Sport Motorcycle (Comfortable bonus ride) | tevy.dev, https://tevy.dev/models/sport-motorcycle (v1) | CC0-1.0 (public domain) |
| `models/muscle-car.glb` | Muscle Car (Rich bonus ride) | tevy.dev, https://tevy.dev/models/muscle-car (v1) | CC0-1.0 (public domain) |
| `models/electric-gt.glb` | Electric Grand Tourer (Wealthy bonus ride) | tevy.dev, https://tevy.dev/models/electric-gt (v1) | CC0-1.0 (public domain) |
| `models/offroad-4x4.glb` | Boxy two-door off-roader, unbranded (Elite extra ride: "Luxury 4x4", G-wagon-style look-alike, no logos) | tevy.dev, https://tevy.dev/models/offroad-4x4 (v1, LOD1) | CC0-1.0 (public domain) |
| `models/light-aircraft.glb` | High-wing single-engine light aircraft, unbranded (Billionaire extra ride: "Personal plane") | tevy.dev, https://tevy.dev/models/light-aircraft (v1, LOD1) | CC0-1.0 (public domain) |
| `models/stealth-fighter.glb` | Original stealth fighter jet, unbranded (Mogul main ride: "Fighter jet") | tevy.dev, https://tevy.dev/models/stealth-fighter (v1, LOD1) | CC0-1.0 (public domain) |
| `models/spaceplane.glb` | Winged Spaceplane (Trillionaire bonus ride) | tevy.dev, https://tevy.dev/models/spaceplane (v1) | CC0-1.0 (public domain) |
| `env-night-city.hdr` | Night city HDRI (lighting / reflections only, never shown) | Poly Haven "Shanghai Bund" 1k, https://polyhaven.com/a/shanghai_bund | CC0 1.0 |
| `plates/*.jpg` | Painted night-road backgrounds (10 zones) | Generated for PriceLife in this project (same pipeline as the home map art) | Project-owned |
| `plates-hd/*.webp` | The same 10 plates upscaled 2x to 1800x3200 (WebP q88) | Upscaled on the build box with Real-ESRGAN ncnn-vulkan v0.2.5.0, model `realesr-animevideov3` x2 (github.com/xinntao/Real-ESRGAN) | Project-owned output; tool + model BSD-3-Clause |
| (checkpoint, riches plates, Nov 28 2026 8:59 PM) | Painted fireworks removed from the sky, including the residual cliff-side burst on riches and faint arch-top sparks on checkpoint (cloned/fitted night sky, cliff and waterfall left intact); other 8 plates had none at full resolution (JPEG and HD WebP) | Edited on the build box from the project-owned plates | Project-owned |
| `libs/basis_transcoder.{js,wasm}` | KTX2 texture transcoder | three.js r187 `examples/jsm/libs/basis` (Binomial Basis Universal) | Apache-2.0 (three.js wrapper MIT) |
| `src/road/vendor/KTX2Loader.js` | KTX2 loader (import.meta removed for Metro) | three.js r187 | MIT |

UI icons on the road screens are the app's existing Microsoft Fluent Emoji 3D set (`assets/ui`, MIT). Fonts: Montserrat + Inter (SIL OFL).
The v2 mockup's Ferrari 458 model (unverifiable license, real trademark) was removed from the repo; the sports car is tevy's unbranded CC0 "Mid-Engine Supercar".
The limo is tevy's CC0 Family Sedan stretched in code; riders on the skateboard / bicycle / scooter are tevy's CC0 Casual Walker posed in code.

Bonus rides (Nov 25 2026): each file above was downloaded from tevy.dev with its metadata (`models/*.meta.json`, which states `"license": "CC0-1.0"`) and checked against the published sha256.
Live scenery effects (clouds, waterfalls, water, light flicker, lamps, contrails) are procedural shader / sprite code written for this project: no third-party art.

### The 3D world below the flying rides (Nov 25 2026, `src/road/world.ts`)
| File | What | Source | License |
|---|---|---|---|
| `world/tree-olive.glb` | Olive tree (broadleaf trees in every green zone) | tevy.dev, https://tevy.dev/models/olive-tree (LOD2, 1,062 tris) | CC0-1.0 (public domain) |
| `world/tree-pine.glb` | Scots pine (backroads / town / estates) | tevy.dev, https://tevy.dev/models/scots-pine (LOD2, 1,942 tris) | CC0-1.0 (public domain) |
| `world/speedboat.glb` | Speedboat (coast, island and lake water) | tevy.dev, https://tevy.dev/models/speedboat (LOD2, 3,261 tris) | CC0-1.0 (public domain) |
| `world/sailing-yacht.glb` | Sailing yacht (coast, island and lake water) | tevy.dev, https://tevy.dev/models/sailing-yacht (LOD2, 5,455 tris) | CC0-1.0 (public domain) |

Each was downloaded from tevy.dev with its metadata (`world/*.meta.json`: source, license, sha256, triangle count) and checked against the published sha256.
Palms, houses, mansions (with lit pools), towers, street lamps, the ground (fields, lots, town lights, sea, islands, lakes), the neon road ribbon, and the lit windows are procedural geometry / shader code written for this project: no third-party art. tevy has no palm or mansion model, so those are procedural.


### The runner and the sky (Nov 25 2026, `src/road/world.ts`, `src/road/scene.ts`, `src/road/sky.ts`)
| File | What | Source | License |
|---|---|---|---|

| `models/runner/body.gltf` + `body.bin` + `body-*.webp`, `eye-*.webp` | The on-foot runner and every rider: Superhero_Male_FullBody base character (sculpted body, hands, face, eyes, 65-bone UE rig) | Quaternius "Universal Base Characters" [Standard], https://quaternius.com (https://quaternius.itch.io/universal-base-characters) | CC0 1.0 (public domain; pack License_Standard.txt) |
| `models/runner/hair.gltf` + `hair.bin` + `hair-*.webp` | "Simple Parted" hairstyle rigged to the head bone (tinted blond in code to match the app's default character, char1) | Quaternius "Universal Base Characters" [Standard], Hairstyles | CC0 1.0 (public domain) |
| `models/runner/anims.glb` | Idle_Loop, Jog_Fwd_Loop, Sprint_Loop, Driving_Loop, Sitting_Idle_Loop on the same rig | Quaternius "Universal Animation Library" [Standard] (UAL1_Standard.glb), https://quaternius.itch.io/universal-animation-library | CC0 1.0 (public domain; pack License.txt) |

The runner files are the packs' files unchanged in geometry, rig and kept clips: textures resized and re-encoded as WebP (2048 colour / 1024 normal and roughness), unused clips and the preview mannequin mesh stripped from the animation GLB (`scripts/glbstrip.py`). The PriceLife outfit (jacket, jeans, sneakers), blond hair tint and blue eyes are shader code in `src/road/scene.ts` (the free base body has no clothes).
The sky dome (sunset gradient, sun glow, clouds, stars, distant mountains / islands, city skyline), the water shader, island terrain and beaches, utility poles, fences, docks, and lane markings are procedural code written for this project: no third-party art.


### Roadside life and pedestrians (Nov 25 2026, `src/road/world.ts`; David 6:44 PM)
| File | What | Source | Triangles (LOD2) | License |
|---|---|---|---|---|
| `world/mailbox.glb` | Rural Mailbox | tevy.dev, https://tevy.dev/models/mailbox | 48 | CC0-1.0 (public domain) |
| `world/bus-stop.glb` | Rural Bus Stop | tevy.dev, https://tevy.dev/models/bus-stop | 237 | CC0-1.0 (public domain) |
| `world/oak-plank-bench.glb` | Oak Plank Bench | tevy.dev, https://tevy.dev/models/oak-plank-bench | 84 | CC0-1.0 (public domain) |
| `world/storefront-module.glb` | Storefront Base Module | tevy.dev, https://tevy.dev/models/storefront-module | 350 | CC0-1.0 (public domain) |
| `world/village-shop.glb` | Village Grocery Shop | tevy.dev, https://tevy.dev/models/village-shop | 954 | CC0-1.0 (public domain) |
| `world/lifeguard-tower.glb` | Lifeguard Tower | tevy.dev, https://tevy.dev/models/lifeguard-tower | 1528 | CC0-1.0 (public domain) |
| `world/beach-umbrella.glb` | Beach Umbrella | tevy.dev, https://tevy.dev/models/beach-umbrella | 261 | CC0-1.0 (public domain) |
| `world/sun-lounger.glb` | Sun Lounger | tevy.dev, https://tevy.dev/models/sun-lounger | 1396 | CC0-1.0 (public domain) |
| `world/hay-barn.glb` | Old Hay Barn | tevy.dev, https://tevy.dev/models/hay-barn | 836 | CC0-1.0 (public domain) |
| `world/grain-silos.glb` | Grain Silo Set | tevy.dev, https://tevy.dev/models/grain-silos | 3616 | CC0-1.0 (public domain) |
| `world/square-straw-bale.glb` | Square Straw Bale | tevy.dev, https://tevy.dev/models/square-straw-bale | 20 | CC0-1.0 (public domain) |
| `world/scarecrow.glb` | Scarecrow | tevy.dev, https://tevy.dev/models/scarecrow | 328 | CC0-1.0 (public domain) |
| `world/windmill.glb` | Tower Windmill | tevy.dev, https://tevy.dev/models/windmill | 2458 | CC0-1.0 (public domain) |
| `world/parked-family-sedan.glb` | Family Sedan | tevy.dev, https://tevy.dev/models/family-sedan | 5632 | CC0-1.0 (public domain) |
| `world/parked-suv.glb` | Mid-Size SUV | tevy.dev, https://tevy.dev/models/suv | 3581 | CC0-1.0 (public domain) |
| `world/step-through-shopping-bicycle.glb` | Step-Through Shopping Bicycle | tevy.dev, https://tevy.dev/models/step-through-shopping-bicycle | 526 | CC0-1.0 (public domain) |
| `world/fire-hydrant.glb` | Fire Hydrant | tevy.dev, https://tevy.dev/models/fire-hydrant | 894 | CC0-1.0 (public domain) |
| `world/casual-walker.glb` | Casual Walker | tevy.dev, https://tevy.dev/models/casual-walker | 1799 | CC0-1.0 (public domain) |
| `world/dog-walker.glb` | Dog Walker | tevy.dev, https://tevy.dev/models/dog-walker | 1800 | CC0-1.0 (public domain) |
| `world/hiker.glb` | Hiker | tevy.dev, https://tevy.dev/models/hiker | 1800 | CC0-1.0 (public domain) |
| `world/surfboard.glb` | Surfboard | tevy.dev, https://tevy.dev/models/surfboard | 560 | CC0-1.0 (public domain) |
| `world/farm-tractor.glb` | Farm Tractor | tevy.dev, https://tevy.dev/models/farm-tractor | 7368 | CC0-1.0 (public domain) |

Each was downloaded from tevy.dev (LOD2) with its metadata (`world/*.meta.json`: source, license, sha256, triangle count); every sha256 matched the published one. The pedestrians' walk cycles are baked into 4 static poses in code (no runtime skinning). Sidewalks, kerbs, driveways, backyard pools and lot fences are procedural code written for this project. The 3D mile-marker signs and cloud gates (`src/road/markers.ts`) are procedural code + canvas text: no third-party art.


### Downtown street (rr-gfx, Dec 12 2026, src/road/downtown/downtown.ts, gfx/)
| File | Asset | Source | License | Tris | Size |
|---|---|---|---|---|---|
| billboard-tower.glb | Highway Billboard | https://tevy.dev/models/billboard-tower (v2, LOD2) | CC0-1.0 | 2462 | 105 KB |
| black-steel-street-bollard.glb | Black Steel Street Bollard | https://tevy.dev/models/black-steel-street-bollard (v1, LOD1) | CC0-1.0 | 238 | 67 KB |
| blue-wooden-sawhorse-barrier.glb | Blue Wooden Sawhorse Barrier | https://tevy.dev/models/blue-wooden-sawhorse-barrier (v1, LOD1) | CC0-1.0 | 712 | 236 KB |
| city-bus.glb | Low-Floor City Bus | https://tevy.dev/models/city-bus (v1, LOD2) | CC0-1.0 | 4036 | 61 KB |
| city-sidewalk-guard-fence-12-m.glb | City Sidewalk With Guard Fence | https://tevy.dev/models/city-sidewalk-guard-fence-12-m (v1, LOD1) | CC0-1.0 | 160 | 43 KB |
| city-street-lamp.glb | City Street Lamp | https://tevy.dev/models/city-street-lamp (v1, LOD1) | CC0-1.0 | 1858 | 277 KB |
| city-taxi.glb | City Taxi | https://tevy.dev/models/city-taxi (v1, LOD2) | CC0-1.0 | 4215 | 64 KB |
| concrete-block-barricade.glb | Concrete Block Barricade | https://tevy.dev/models/concrete-block-barricade (v1, LOD1) | CC0-1.0 | 233 | 140 KB |
| concrete-overpass.glb | Highway Overpass | https://tevy.dev/models/concrete-overpass (v1, LOD1) | CC0-1.0 | 1312 | 192 KB |
| concrete-planter.glb | Concrete Planter | https://tevy.dev/models/concrete-planter (v1, LOD2) | CC0-1.0 | 324 | 105 KB |
| corner-shop-block.glb | Corner Shop Block | https://tevy.dev/models/corner-shop-block (v2, LOD2) | CC0-1.0 | 438 | 579 KB |
| delivery-van.glb | High-Roof Delivery Van | https://tevy.dev/models/delivery-van (v1, LOD2) | CC0-1.0 | 3253 | 51 KB |
| excavator.glb | Tracked Excavator | https://tevy.dev/models/excavator (v1, LOD2) | CC0-1.0 | 6014 | 223 KB |
| fallen-log.glb | Fallen Spruce Log | https://tevy.dev/models/fallen-log (v1, LOD1) | CC0-1.0 | 2500 | 441 KB |
| fire-hydrant.glb | Fire Hydrant | https://tevy.dev/models/fire-hydrant (v1, LOD2) | CC0-1.0 | 894 | 78 KB |
| glass-tower-crown.glb | Glass Tower Crown | https://tevy.dev/models/glass-tower-crown (v1, LOD1) | CC0-1.0 | 3032 | 130 KB |
| glass-tower-lobby-floor.glb | Glass Tower Lobby Floor | https://tevy.dev/models/glass-tower-lobby-floor (v1, LOD1) | CC0-1.0 | 3276 | 106 KB |
| glass-tower-office-floor.glb | Glass Tower Office Floor | https://tevy.dev/models/glass-tower-office-floor (v1, LOD1) | CC0-1.0 | 704 | 63 KB |
| holo-blade-sign.glb | Hologram Blade Sign | https://tevy.dev/models/holo-blade-sign (v1, LOD1) | CC0-1.0 | 186 | 80 KB |
| korean-apartment-tower.glb | Korean Apartment Tower | https://tevy.dev/models/korean-apartment-tower (v1, LOD2) | CC0-1.0 | 1928 | 567 KB |
| mixed-tenant-block.glb | Mixed Tenant Block | https://tevy.dev/models/mixed-tenant-block (v1, LOD2) | CC0-1.0 | 976 | 599 KB |
| neon-alley-bar-front-tin.glb | Neon Alley Bar Front with Tin Upper Floor | https://tevy.dev/models/neon-alley-bar-front-tin (v1, LOD1) | CC0-1.0 | 2448 | 478 KB |
| newsstand-kiosk.glb | Newsstand Kiosk | https://tevy.dev/models/newsstand-kiosk (v1, LOD2) | CC0-1.0 | 1520 | 125 KB |
| office-tower.glb | Office Tower | https://tevy.dev/models/office-tower (v2, LOD2) | CC0-1.0 | 1212 | 415 KB |
| park-bench.glb | Park Bench | https://tevy.dev/models/park-bench (v1, LOD2) | CC0-1.0 | 728 | 90 KB |
| parking-garage.glb | Multi-Storey Car Park | https://tevy.dev/models/parking-garage (v2, LOD2) | CC0-1.0 | 1233 | 317 KB |
| pencil-building.glb | Pencil Building | https://tevy.dev/models/pencil-building (v1, LOD2) | CC0-1.0 | 2337 | 599 KB |
| plane-tree.glb | Plane Tree | https://tevy.dev/models/plane-tree (v1, LOD2) | CC0-1.0 | 4736 | 544 KB |
| police-car.glb | Police Patrol Car | https://tevy.dev/models/police-car (v1, LOD2) | CC0-1.0 | 5517 | 79 KB |
| potted-houseplant.glb | Potted Houseplant | https://tevy.dev/models/potted-houseplant (v1, LOD2) | CC0-1.0 | 1096 | 100 KB |
| power-pylon.glb | High-Voltage Pylon | https://tevy.dev/models/power-pylon (v2, LOD2) | CC0-1.0 | 2780 | 93 KB |
| quad-rotor-recon-drone.glb | Quad-Rotor Recon Drone | https://tevy.dev/models/quad-rotor-recon-drone (v1, LOD2) | CC0-1.0 | 2412 | 141 KB |
| road-barrier.glb | Forest Track Barrier | https://tevy.dev/models/road-barrier (v1, LOD1) | CC0-1.0 | 474 | 185 KB |
| road-roller.glb | Road Roller | https://tevy.dev/models/road-roller (v1, LOD2) | CC0-1.0 | 3712 | 174 KB |
| roof-water-tower.glb | Rooftop Water Tower | https://tevy.dev/models/roof-water-tower (v2, LOD2) | CC0-1.0 | 670 | 57 KB |
| rooftop-sign-frame.glb | Rooftop Sign Frame | https://tevy.dev/models/rooftop-sign-frame (v2, LOD2) | CC0-1.0 | 1902 | 68 KB |
| scaffolding-ground-bay.glb | Scaffolding Ground Bay | https://tevy.dev/models/scaffolding-ground-bay (v1, LOD1) | CC0-1.0 | 892 | 147 KB |
| skyscraper-kit.glb | Skyscraper Kit | https://tevy.dev/models/skyscraper-kit (v2, LOD2) | CC0-1.0 | 939 | 426 KB |
| steam-pipe-run.glb | Steam Pipe Run | https://tevy.dev/models/steam-pipe-run (v1, LOD2) | CC0-1.0 | 864 | 49 KB |
| storefront-module.glb | Storefront Base Module | https://tevy.dev/models/storefront-module (v2, LOD1) | CC0-1.0 | 1128 | 111 KB |
| suv.glb | Mid-Size SUV | https://tevy.dev/models/suv (v1, LOD2) | CC0-1.0 | 3581 | 55 KB |
| temporary-mesh-fence-panel.glb | Temporary Mesh Fence Panel | https://tevy.dev/models/temporary-mesh-fence-panel (v1, LOD1) | CC0-1.0 | 542 | 119 KB |
| tower-crane.glb | Tower Crane | https://tevy.dev/models/tower-crane (v2, LOD2) | CC0-1.0 | 8986 | 230 KB |
| traffic-barrel.glb | Traffic Barrel | https://tevy.dev/models/traffic-barrel (v1, LOD2) | CC0-1.0 | 4128 | 339 KB |
| traffic-cone.glb | Traffic Cone | https://tevy.dev/models/traffic-cone (v1, LOD1) | CC0-1.0 | 775 | 158 KB |
| traffic-signal-mast.glb | Traffic Signal Mast Arm | https://tevy.dev/models/traffic-signal-mast (v1, LOD2) | CC0-1.0 | 826 | 221 KB |
| vertical-sign-tower-led.glb | Stacked LED Edge Sign | https://tevy.dev/models/vertical-sign-tower-led (v1, LOD1) | CC0-1.0 | 1292 | 97 KB |
| vertical-sign-tower-tall.glb | Tall Stacked Tenant Sign | https://tevy.dev/models/vertical-sign-tower-tall (v1, LOD1) | CC0-1.0 | 860 | 106 KB |
| gfx/tex/cp_*.webp | Concrete Pavement (sidewalks) | https://polyhaven.com/a/concrete_pavement (1k, resized 512 WebP) | CC0 1.0 | - | 74 KB |
| gfx/tex/as_*.webp | Asphalt 02 (cross streets) | https://polyhaven.com/a/asphalt_02 (1k, resized 512 WebP) | CC0 1.0 | - | 125 KB |
