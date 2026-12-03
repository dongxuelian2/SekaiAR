# Phase 3 — Mobile WebAR classroom concert

## Objective

Replace Kivicube as the primary classroom delivery path with a self-developed Three.js + image-tracking web application. The user confirmed that the MindAR demo opens in WeChat without VPN. Treat this as evidence of page access, not proof of camera, tracking or performance on every device. The deliverable must open by scanning a URL QR code in WeChat and recognize the existing printed Nightcord marker. Keep the Kivicube package as a fallback; no Kivicube account, paid service or scene slots are required for this path.

## Real performance inputs

Reuse the final local package at `assets/local/nightcord/samsa/finishing-secondary/`: stage and five animated GLBs, `samsa-sekai.mp3`, marker JPG and A4 PDF, placement JSON in evidence, credits and preview. Preserve all actual animation clips, geometry, materials, secondary motion, audio timing and relative positions. Do not replace with test models, remodel characters or recalculate physics. Add an explicit reproducible staging command to produce a Samsa manifest and compiled image target from the local inputs. Remove the hardcoded IDSMILE entry from the classroom path. Keep third-party binary media and generated deployment outputs outside Git; use the existing local assets for development and device testing. Preserve credits.

## Application architecture

- Build on the existing Vite/TypeScript/Three.js project. Integrate a pinned compatible MindAR image-tracking release or an equivalently tested tracker; inspect current APIs and compatibility rather than assuming shared renderer/camera ownership. Bundle runtime JS, target and tracker dependencies locally, avoiding blocked external CDN requests.
- Two modes sharing the same concert asset and audio timeline: image AR (actual camera feed, marker-anchored stage and six GLBs) and free virtual viewing (independent perspective camera). Keep the physical AR pose separate from the virtual observation transform. Clearly indicate current mode. If direct virtual orbit in AR is not physically consistent with marker tracking, switch to free viewing seamlessly rather than moving the physical stage silently.
- Start playback from a user gesture after loading, with one audio media clock; sample all five animations from that clock. Pause only on explicit user action or a documented lifecycle interruption. Temporary marker loss must not restart the song; maintain time and restore the tracked stage on reacquisition. Mode switching, focusing and gestures must preserve playback time. Explicit replay resets the whole concert.
- Use the placement manifest and correct coordinate scale, camera framing, lighting, and glTF transparency. Check mobile memory, decoding and actual render performance. Provide loading progress, helpful permission/error states, and a fallback free-view mode if tracking/camera fails.

## Required mobile interactions

- Single-finger drag: continuous azimuth/elevation orbit. Two-finger pinch: zoom; two-finger pan: move observation center. No physical phone rotation is required for free viewing. Support mouse equivalents and portrait/landscape layouts.
- Optional hideable virtual joystick for lateral/forward/back camera motion, plus opt-in gyro look with permission handling and a touch-only fallback. No conflicts with multi-touch or UI buttons.
- Double-tap a visible actor via raycasting (exclude stage and overlays; distinguish tap from drag). Move smoothly to the actor's front, frame the whole actor, and follow animated position each frame. Use the actor's stable performance-facing direction (e.g. calibrated root/hips horizontal heading), not noisy head orientation. After initial focusing, allow orbit/zoom around the actor. Double-tap blank or use reset to exit. Provide an unobtrusive current target indicator.
- Keep the UI compact and refined in a Nightcord-inspired visual style. Include clear AR/free-view switch, play/pause/replay, reset, progress and optional controls. Avoid clutter; retain touch targets and safe-area support.

## WeChat classroom delivery

- Serve through a reachable trusted HTTPS URL. Do not mistake localhost, a plain HTTP LAN IP or a self-signed untrusted certificate for a working mobile camera origin. Prefer a classroom-accessible deployment with no VPN and no paid actions. Keep media access scoped to the intended classroom/dev environment; do not commit or automatically publish third-party assets to public GitHub Pages or an unrestricted CDN. If the reachable HTTPS endpoint is not yet available, document the exact blocker and prepare the local package and deployment command.
- Generate a URL QR code for the actual reachable endpoint (not the image recognition marker). Produce a simple printable classroom sheet with QR and marker, retaining the marker's exact 180 mm printed dimensions if combining layouts. Do not invent a deployment URL or mark phone tests as passed without evidence.
- Test in WeChat on the intended phone/network: QR open, no VPN, page loads without external blocked dependencies, camera permission, image recognition, stable stage while moving phone, all five actual animated performers, synchronized complete audio, tracking loss/reacquisition, switch to free mode, gestures and every character's focus, playback continuity, performance and restart. Test camera permission failure fallback. Capture real device results where available. Desktop browser automation may supplement but cannot replace physical device checks.
- Preserve the prior complete MP4 as backup. Deliver actual code, pinned dependencies, reproducible staging/build/serve commands, real local package and concise Chinese instructions. Report remaining manual actions only when unavoidable.
