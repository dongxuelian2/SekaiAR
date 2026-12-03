# Agent instructions

## Current objective

Deliver SekaiAR's five-performer Samsa (ザムザ) classroom concert through a self-developed mobile WebAR page opened by WeChat scanning a URL QR code. The user has confirmed the MindAR demo page opens in WeChat without VPN. Kivicube is now a fallback, not the primary runtime.

Read [the phase 3 brief](docs/phase-3-mobile-webar.md), [the final secondary-motion delivery](docs/secondary-motion-finishing.md), and [the previous classroom setup](docs/kivicube-samsa-setup.md).

## Working rules

- Reuse the actual final five-person GLBs, aligned SEKAI vocals, stage, marker and placement from `assets/local/nightcord/samsa/finishing-secondary/`. Keep existing choreography, geometry and baked secondary motion.
- Implement real image tracking plus an independent mobile free-view camera with touch orbit/pan/zoom, joystick, optional gyro and double-tap actor focus. All modes and camera changes share uninterrupted audio-clock animation.
- This is a non-commercial classroom assignment. Use the existing local inputs for development and testing; keep third-party media and generated asset bundles out of Git, retain attribution, and do not claim permissions have been obtained. Do not repeatedly request commercial declarations, paid services or credentials.
- Prioritize working delivery over architecture churn; pin dependencies, use Linux-compatible commands, avoid external CDN dependencies, test actual assets rather than only synthetic fixtures.
- WeChat QR access and camera operation require a reachable trusted HTTPS origin. Verify real device behavior when possible and report blockers precisely. Do not claim a published URL or successful device tests without evidence.
- Keep documentation factual and concise. Preserve prior Kivicube package and preview as backups.

## Acceptance

See docs/phase-3-mobile-webar.md. An actual five-performer live concert opens in WeChat by QR code, recognizes the printed marker and supports touch-based free viewing and role focus without restarting the song.
