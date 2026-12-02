# Agent instructions

## Current objective: classroom AR Live

Use the completed Samsa (ザムザ) Blender performance from PR #1 as the source for a working phone AR demonstration. The current arrangement is Nightcord Hatsune Miku solo, with independent choreography and instrumental audio. This is a non-commercial classroom project. Keep the original goal of five performers as a follow-up; do not make it a prerequisite for the first end-to-end AR demo.

Read [the phase 2 implementation brief](docs/phase-2-ar.md), [Samsa workflow](docs/samsa.md), and [concert package](docs/concert-package.md) before changing code. Use the existing local Blender project and input archives instead of restarting asset discovery.

## Engineering

- Reuse the existing TypeScript/Vite/Three.js player where practical. Choose a supported image-tracking or native AR route based on actual device tests. Keep tracking, rendering, animation and audio independently testable.
- Bake evaluated bone and facial animation, including necessary constraints, into a portable format. Compare the result with the actual Blender performance, not just a synthetic fixture.
- Use an audio-derived clock, stable stage coordinate frame, and physical-device camera pose. Never substitute an edited video or orientation-only sensor for spatial tracking.
- Keep commands Linux-compatible, dependencies pinned, and setup reproducible. Use Bash/POSIX instructions where possible; document Windows-specific steps only when needed.
- Keep third-party assets, generated performance packages, credentials and recordings out of Git. Check applicable asset terms for the proposed interactive local classroom use, credit creators, and avoid unauthorized redistribution.
- Maintain the desktop free-camera preview and existing tests. Provide meaningful error messages for missing assets and unsupported devices.
- Use actual measurements for performance, synchronization and tracking stability. Do not claim hardware validation if unavailable.
- Keep README and verification notes consistent with the current concert. State concrete limitations once.

## Acceptance

See docs/phase-2-ar.md. The priority is an actual complete song on a phone, recognized from a printable Nightcord stage marker, with a stable 3D stage and physical viewpoint changes. A generic AR placeholder or a Blender-only demonstration does not complete this phase.
