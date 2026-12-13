# PriceLife — Milestone 20: Mobile background lifecycle

## Implemented
- The Road to Riches render loop now stops scheduling animation frames while the browser document is hidden (for example, when the player switches apps or tabs).
- On return to the foreground, the loop resumes only if the scene has not been disposed.
- The simulation time accumulator and previous-frame timestamp are reset on resume, preventing a large catch-up step after background suspension.
- The visibility listener is removed during scene disposal; pending animation frames are cancelled.

## Preserved
- No changes to gameplay, driving physics, traffic, weather, audio, save formats, or player data.
- The existing frame-rate governor and graphics tiers remain in place.
- Still renders/thumbnails do not register a visibility listener or start a continuous animation loop.

## Validation
- Reviewed the lifecycle path and confirmed the listener is paired with cleanup in `dispose()`.
- Full TypeScript compilation, Expo export, browser background/foreground testing, and device battery/frame-rate measurements were not run because project dependencies are not installed in this workspace.
