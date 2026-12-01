# SekaiAR

An independent desktop player for a single real-time 3D performance. A concert package supplies the fixed stage, animated cast and song. The observer controls the camera throughout playback.

## First concert

**アイディスマイル (IDSMILE) · 25時、ナイトコードで。 × MEIKO**

The first phase targets one complete Nightcord at 25:00 song. IDSMILE from the Secret Distance After Live is the initial reference. The [Nightcord asset index](docs/nightcord-assets.md) tracks candidate songs and the fixed stage imported successfully from an author-published CC0 asset. The [IDSMILE audit](docs/asset-audit.md) records the original Virtual Live investigation. Full concert playback and the multi-angle recording are pending a matched cast, choreography and audio package.

## Run locally

Use Node.js 22.14 or a newer supported LTS release and a WebGL 2 browser.

```bash
npm ci
npm run dev
```

Open the local URL printed by Vite. The page reports the expected manifest location until you supply a concert package. See the [package and validation guide](docs/concert-package.md) for the local directory layout, Blender export, preparation and production preview commands.

| Camera | Controls |
| --- | --- |
| Orbit | Drag left mouse button to rotate, drag right mouse button to pan, scroll to zoom |
| Fly | Drag to look, use W / A / S / D to move and Q / E to descend or ascend |
| First person | Drag to look and use W / A / S / D to move at the configured eye height |
| Views | Front, side, back, near and overhead switch to orbit at that viewpoint |

Play, pause, seek and restart are driven by the song's media clock. The renderer samples the stage, performer animation and lighting from that clock. Viewer pose is independent of that sampling. The `ViewerPoseSource` interface accepts world-space position and orientation for a future tracking adapter.

## Verify

```bash
npm test
npm run build
npx playwright-core install chromium
npm run test:browser
```

Set `CHROMIUM_PATH` to use an existing Chromium executable. Browser tests use a generated skinned mesh, morph track and short WAV to exercise the production bundle. See [verification results](docs/verification.md) for observed coverage.

## Repository layout

| Path | Content |
| --- | --- |
| `src/` | Manifest parsing, audio-driven animation, renderer, viewer pose and UI |
| `tools/check-concert.mjs` | Local package and GLB reference checks |
| `docs/` | Asset audit, package format and validation results |
| `assets/local/`, `public/concert-assets/`, `artifacts/` | Local inputs, development media and recordings, ignored by Git |

QR entry, mobile AR, spatial tracking and additional songs remain later milestones.

## Assets and licensing

Project SEKAI characters, music, choreography and game assets belong to their respective rights holders. SekaiAR is independent and unofficial. Supply performance resources separately under the applicable permissions. The production build contains the player code and styles. Local preview media is staged explicitly after building.
