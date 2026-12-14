# Visual + motion research: how PriceLife's neon look is built (Nov 19 2026)

Goal: glossy painted art plus razor-sharp neon vector UI at 3x DPR, 60 fps on mid-range phones, in an Expo / RN-web PWA,
offline, with a small first load.

## What we read (sources)

- web.dev, *Stick to compositor-only properties and manage layer count*, and *Simplify paint complexity*: only
  `transform` and `opacity` skip layout and paint. Blur and shadows are the most expensive paints. Promote only what
  animates.
- MDN `will-change`: use it sparingly; it is a last resort, not something to put everywhere.
- CodeFronts / ExodeUI notes on neon glow cost: blur cost scales with area. Build the glow once and animate only its
  opacity or scale. Never animate `box-shadow` or `filter: blur`.
- Chrome *physics-based easing* guide, Josh Comeau *Springs in native CSS*, caniuse `linear()`: spring curves can be
  sampled into CSS `linear()` (Chrome/Edge 113+, Firefox 112+, Safari 17.2+, ~94% of users). Gate the value on
  `CSS.supports` or `@supports` (a `var()` "fallback" silently fails). Never spring `opacity`, because overshoot
  flickers.
- MDN `HTMLImageElement.decode()` and css-animation.com *Image decoding and animation jank*: preloading fetches bytes but
  does not decode them. `decode()` before a screen first shows its art keeps the decode out of the first animated
  frame.
- MDN / web.dev device orientation: iOS needs `DeviceOrientationEvent.requestPermission()` from a tap. Sync updates to
  rAF, not to every event.
- React Native Skia web docs: CanvasKit WASM is ~2.9 MB gzipped, loaded async, and renders via WebGL.
- Canvas engine benchmarks (canvas-engines-comparison, benchmark-webgl-libraries, MDPI 2025 cross-device study): DOM/CSS
  is fine up to ~100 animated objects, degrades by ~500, and Pixi/WebGL wins only at thousands.

## Renderer decision

| Option | Wins | Costs | Verdict |
|---|---|---|---|
| **RN-web DOM + CSS compositor animations + SVG vectors** (current) | zero extra bytes; text/SVG rasterised by the browser at device DPR (sharp at 3x); off-main-thread transform/opacity animations; accessibility + testIDs free | glow is paint-heavy if animated wrongly | **Keep** |
| React Native Skia (CanvasKit) | one canvas, shaders, real bloom | +2.9 MB gz WASM before first frame, text re-implemented, a11y lost on web | No: our scenes have <40 animated objects |
| PixiJS / WebGL | best at 1000s of sprites | +~450 KB, second render tree, DPR + text sharpness to manage | No (same reason) |
| three.js (old build) | real 3D | heavy, soft at 3x, we already retired it | Removed |

Nothing "clearly wins" for a UI-dense game with a handful of animated sprites, so no renderer change. The burst
particles are the one place with many objects (20–36 coins). That is a single DPR-scaled `<canvas>` driven by rAF for
~1.2 s.

## Rules we adopted (and where they live)

1. **Only transform + opacity animate.** All loops are CSS keyframes via RN-web `animationKeyframes`
   (`src/ui/neon/motion.tsx`: Float, Pop, Rise, Slam, PulseRing, GlowSweep, RoadPulses, Parallax drift). Glows are
   static `box-shadow` / `text-shadow` (`src/ui/neon/glow.ts`). A "pulsing" glow is a separate pre-blurred layer whose
   **opacity** animates (`NeonButton` pulse).
2. **Springs, no linear tweens.** `SPRING.bouncy/smooth/gentle` are damped-spring curves sampled into `linear()` at
   module load, gated on `CSS.supports('animation-timing-function','linear(0, 1)')`, with cubic-bezier fallbacks.
   Opacity never uses a bouncy curve; fades use ease-out.
3. **Parallax without per-frame React.** Desktop pointer input is coalesced into one rAF that writes `translate3d`
   straight to the layer elements. Phone tilt / `deviceorientation` is not used (it made the splash jump). The map's
   sky layer moves at 0.4x scroll. Layers get `will-change: transform` only while mounted. Full-bleed scenes size
   themselves from a toolbar-stable viewport (`src/ui/viewport.ts`) so Chrome's URL bar cannot rescale the art.
4. **Road light pulses** are two gradient bands translating inside a container CSS-masked by the painted neon road
   (`map-neon.webp`, blend `screen`). The GPU moves a texture and nothing repaints.
5. **Vectors for everything that must be sharp**: wordmark, crown, icons, pedestal beam/rings, timer, cards, buttons
   are SVG/CSS, rasterised at device DPR. Painted art is upscaled 4x with Real-ESRGAN and exported at ~2x the largest
   on-screen size as WebP q90 (`scripts/make-neon-assets.py`, `scripts/make-item-hd.py`).
6. **Decode before show.** `PreloadImages` creates `Image()`s and awaits `decode()` for the next screen's art (title
   preloads the map, footer, chest and current vehicle).
7. **Reduced motion / effects tiers.** `useFx()` returns high/low/off from Settings > Effects quality, the OS/user
   reduced-motion setting, and the runtime fps monitor ("auto" drops to low under ~28 fps). "Off" removes loops, pulses,
   parallax and bursts. "Low" halves particles.
8. **Layer budget.** No global `will-change`. One canvas at most, only during a burst.

## Known limits

- iOS tilt parallax needs a permission prompt from a tap. We don't ask (it would be an extra prompt on first play), so
  iOS gets the scroll and drift parallax only.
- CSS `linear()` is missing on iOS < 17.2, which falls back to cubic-bezier (no overshoot).
- Bloom is faked with layered static shadows, not a real HDR bloom pass.
