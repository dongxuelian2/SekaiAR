# SekaiAR

An independent, unofficial augmented-reality Virtual Live player inspired by Project SEKAI. Enter a concert by scanning a card, place a persistent stage in space, and watch a real-time 3D performance from a freely moving phone camera.

## First concert

**アイディスマイル (IDSMILE) — Nightcord at 25:00.**

The first milestone is a complete game-length performance on a fixed stage, prioritizing the availability of original choreography and compatible assets. Hydrangea (ハイドレンジア) is a possible later addition.

The experience is modeled on Virtual Live rather than the edited 3DMV: one continuous stage, independent viewer pose, synchronized characters and music, and no automatic camera cuts.

## Project scope

| Component | First release target |
| --- | --- |
| Performance | One complete song with its verified cast and original choreography |
| Stage | Stable spatial placement, continuous character positions |
| Rendering | Real-time skinned 3D meshes, materials, facial animation and lighting |
| Entry | QR code or image-based concert selection |
| Viewing | Phone-controlled 6DoF pose, with desktop free-camera preview |
| Playback | Audio-master clock, loading, play/pause and restart |
| Delivery | HTTPS web app on supported Android devices |

## Architecture

```mermaid
flowchart TD
  A[Asset audit and import] --> B[Blender / conversion pipeline]
  B --> C[Concert manifest and glTF assets]
  C --> D[Live runtime]
  E[Audio clock] --> D
  F[QR entry and stage placement] --> G[Viewer pose]
  G --> H[Three.js renderer]
  D --> H
```

The initial approach is TypeScript, Vite, Three.js and WebXR. Native Virtual Live assets are preferred when complete and usable; a verified 3DMV animation set can also be adapted to a fixed stage. If web tracking or resource conversion proves unsuitable, evaluate a native Unity/AR Foundation implementation before committing to a platform change.

## Development roadmap

1. Audit IDSMILE Virtual Live resources and establish an inventory of actual available assets, formats, dependencies and usage terms.
2. Reconstruct the performance offline; inspect character tracks and stage continuity from several viewpoints.
3. Implement a desktop 3D player with synchronized playback and a free camera.
4. Add QR entry, WebXR placement, tracking-loss handling and mobile performance optimization.
5. Validate a complete run on a physical phone and prepare a reproducible classroom demonstration.

## Planned layout

```text
src/                 player, rendering, AR and UI
tools/               asset inspection and conversion
concerts/            versioned concert manifests
assets/local/         locally supplied performance resources (ignored)
public/concert-assets/ generated deployment assets (ignored)
docs/                resource audit and implementation notes
tests/               automated verification
```

## References

- [sekai-exporter](https://github.com/StarMoe-org/sekai-exporter)
- [sssekai](https://github.com/mos9527/sssekai)
- [sssekai_blender_io](https://github.com/mos9527/sssekai_blender_io)
- [Haruki-3D](https://github.com/Team-Haruki/Haruki-3D)
- [Three.js](https://threejs.org/)
- [WebXR Device API](https://immersive-web.github.io/webxr/)

These are research and integration candidates; support for the selected full concert has yet to be verified.

## Status

Project initialization. Resource availability, playback and AR support are not yet validated. Run instructions will accompany the first executable implementation.

## Assets and licensing

Project SEKAI characters, music, choreography and game assets belong to their respective rights holders. SekaiAR is an independent fan project. The repository contains original implementation code, manifests and tooling; third-party performance resources are supplied separately according to applicable permissions. Public demonstrations use assets permitted for that purpose.
