# Verification

## Desktop runtime

Verified on Windows 11 (build 26200), Node.js 22.14.0, npm 10.9.2 and Chrome 158.0.8127.38, using ANGLE SwiftShader for the browser test.

| Check | Result |
| --- | --- |
| `npm test` | All three cases passed: manifest and clip coverage, seekable bone and morph animation, and sampled light cues |
| `npm run build` | Type checking and production bundling passed. Vite reported one JavaScript chunk at about 607 kB, 155 kB gzip. The build contained HTML, CSS and JavaScript. |
| `npm run test:browser` | Both browser scenarios passed: missing assets produced actionable feedback, and a test package played from start to end in a WebGL 2 canvas. |
| `npm run check:concert -- artifacts/runtime-test` | The locally generated package passed manifest, file and GLB header and clip checks. |

The Chromium test verifies pause, seek to an animated pose, zero-time restoration, restart and end-of-media replay. It compares frames across orbit rotation, pan, zoom, fly movement, first-person movement and preset changes. It verifies that changes to the viewer during pause leave the audio time fixed. It also changes the camera during the uninterrupted start-to-end test run.

The fixture is generated at test time: one skinned mesh, a shape-key animation, a fixed mesh and an original 3.2-second PCM WAV. The production player requires its own concert package.

## Linux

Ubuntu WSL 2 (Linux x86_64) with Node.js 22.14.0 and npm 10.9.2 passed a clean npm ci, all three unit tests, and the production build. Browser tests ran on Windows.

## IDSMILE acceptance

The authorized original stage, performers, choreography, lighting cues and complete game audio were unavailable. Full-song visual fidelity and A/V alignment, camera-independent stage continuity, target frame rate and the full multi-angle recording remain unverified.
