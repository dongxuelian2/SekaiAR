# Phase 2 — Samsa AR Live

## Deliverable

A non-commercial classroom demonstration: open the phone app/page, point its camera at a printable Nightcord-themed stage marker, and see a fixed miniature stage with the actual Samsa 3D performance from PR #1. Move the phone to inspect the stage from different angles while the song and dance continue. The existing solo is the minimum viable cast; additional members and vocal audio are optional after the core demo succeeds.

## 1. Convert the existing performance

- Start from the local `assets/local/nightcord/samsa/Samsa.blend` and documented inputs. Preserve the existing motion, facial animation, model appearance, stage and audio. No new asset search unless a specific required input is missing or its terms preclude this use.
- Implement a reproducible Blender export/bake script for evaluated bone transforms, constraints, root motion and shape keys; handle any secondary motion actually present in the source. Export a portable stage and actor package (GLB preferred), with embedded compatible textures and a generated manifest.
- Resolve Blender Z-up to glTF Y-up and stage scale/origin in one place. Check skinned meshes, materials, motion continuity, lip/face tracks and key poses against the original scene.
- Resolve the current audio/motion duration mismatch explicitly: the instrumental is 212.479 s while the last video frame is at approximately 214.8 s. Preserve source timing; if padding the audio for the silent tail, document it and measure the output. Do not stretch the song.
- Use a Samsa package path instead of hard-coded IDSMILE metadata. Load and play the actual full concert in the existing desktop browser player before integrating AR.

## 2. Printable stage marker and AR

- Create a printable A4 stage card with the Nightcord identity/mark (use an authorized logo supplied locally or an original Nightcord-inspired design), asymmetric feature-rich tracking artwork and a clearly defined stage footprint/front. Provide the actual image target and printable file. The artwork is the placement target, not merely a URL QR code. A separate QR may open the app.
- Prefer image-target pose tracking (e.g. MindAR) for an immediately usable tabletop demonstration. Evaluate WebXR world tracking or native AR if the target hardware supports reliable persistent anchoring after the card leaves view. Do not assume the two camera systems can run concurrently.
- Automatically place the stage at the detected target with a calibrated physical size. Keep camera image visible outside the rendered stage. Stage and actors share the same transform; camera changes never alter choreography. No forced camera cuts.
- Preload resources; provide a single clear user gesture to enable camera/audio as required by mobile browser policies, then start on successful target acquisition. Prevent repeated triggering; provide restart and a minimal tracking status. Define and test tracking-loss behavior. If using marker-only tracking, make the visibility requirement explicit and avoid claiming off-marker persistence.
- Prioritize an attractive, legible tabletop result and stable pose over extra menus. Use the current stage or a simplified compatible stage if mobile profiling requires it.

## 3. Device delivery and validation

- Run the real concert from the intended phone over HTTPS or another supported secure context. Provide reproducible LAN/HTTPS instructions. Keep local third-party assets out of public deployments unless their use and distribution terms permit it; record credits.
- Test from front, side, close and overhead viewpoints, at realistic lighting and angles. Verify full playback, stable relative placement, tracking recovery, reset, and audio/animation alignment. Target 30 FPS on the test phone; report measured frame rate and device/browser, not just desktop FPS.
- Retain desktop free-camera mode, production build and automated tests. Add conversion and marker transform checks with suitable fixtures.
- Deliver a complete real-device screen recording showing scan, stage appearance, ongoing performance and viewpoint changes; include a full-song run result and the local recording path. If no physical phone is available, provide exact launch/test steps and explicitly identify the untested portions.

## Priority

1. Actual Samsa package plays end to end in the browser.
2. The actual stage and actor appear after scanning the marker on a phone.
3. Reliable tracking, audio synchronization, performance and presentation.
4. More actors and vocal audio only after the above is working.

Keep this phase focused on a usable demonstration rather than another general-purpose player or additional research documentation.