# Agent instructions

## Objective

Deliver a working single-song AR Virtual Live for IDSMILE (Nightcord at 25:00). Treat the classroom demonstration as the first release. Preserve the original choreography and a continuous, fixed stage; the viewer controls the camera. Hydrangea and additional songs are deferred until the first concert works.

## Work order

1. Start with an actual asset audit. Inspect upstream documentation and available sample data, identify song and live-event identifiers from evidence, and establish whether original Virtual Live motion, cast, audio, stage and timeline are obtainable in usable formats. Record exact sources, versions, conversion results, missing dependencies and usage permissions in docs/asset-audit.md.
2. Prefer a complete native Virtual Live performance. If unavailable, inspect the original 3DMV animation tracks for spatial continuity and adapt them to a fixed stage. Verify the complete performance from multiple viewpoints. Do not invent song IDs, asset paths, cast, timing, or claims of compatibility.
3. Build a desktop free-camera player first, then integrate mobile AR. Use a single audio-derived playback clock for all animation, facial expressions and stage events. Keep camera pose independent of choreography.
4. Implement actual QR or image entry, explicit stage placement, 6DoF tracking, tracking-loss recovery, and reset. QR decoding selects the concert; it is not a world-tracking system. Once placed, the stage should remain anchored without a continuously visible card where supported.
5. Validate on physical Android hardware and record evidence. Keep a non-AR desktop preview for debugging; do not describe orientation-only fallback as 6DoF AR.

## Engineering

- Start with TypeScript, Vite, Three.js and WebXR; use Blender or documented conversion tools offline. Reassess platform choice against measured constraints.
- Keep conversion tools, concert data, rendering, playback, tracking and UI separate. Use a versioned manifest with asset references, coordinate conventions, units, animation bindings, time offsets and provenance.
- Prefer Linux-compatible, reproducible CLI workflows and pinned dependencies. Provide Bash/POSIX commands and document external requirements.
- Keep local game assets and generated restricted media outside Git. Do not commit credentials, keys, original game packages, or unlicensed third-party media. Record actual permissions and use authorized inputs for public distribution.
- Use small synthetic or appropriately licensed fixtures for tests. Missing concert assets should produce an actionable error; a fixture is not the completed concert.
- Optimize mobile loading, texture size, animation overhead and render resolution using profiling. Target sustained 30 FPS or better and audio/animation error within 50 ms where measurable.
- Verify glTF validity, manifest schema, playback seek/restart, camera independence, coordinate transforms and tracking state transitions. Test the production build and document hardware/browser used for real-device checks.
- Do not claim playback, visual fidelity, frame rate, synchronization or hardware compatibility without corresponding verification.
- Keep README aligned with actual implementation. Use concise engineering language; document concrete limitations once rather than repeating disclaimers.

## Acceptance

The first release is complete when the selected full game-length song plays with the verified original cast and choreography on a fixed, continuous 3D stage; the user can scan an entry code, place the stage, walk around it using phone tracking, and restart the performance. Desktop preview, reproducible setup and measured device validation are included.

If a required asset or capability is missing, document the blocker and evidence rather than silently replacing it with a generic dance or claiming completion.
