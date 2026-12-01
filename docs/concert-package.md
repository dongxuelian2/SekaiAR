# Concert package

The player reads `concert-assets/idsmile/manifest.json` from the same origin. Keep source files, the resulting package and recordings in the ignored directories below.

```text
assets/local/idsmile/
  manifest.json
  audio/
  models/
public/concert-assets/idsmile/   # development staging
dist/concert-assets/idsmile/     # explicitly staged local production preview
artifacts/                     # local verification outputs and recordings
```

## Prepare the source

1. In the source project, confirm matching performer rigs, costumes, textures and exact song cues. Use one fixed-stage origin and preserve each performer's world placement and root motion. Resolve handedness and unit conversion in the authoring tool once.
2. For Blender, set the scene to meters and align the stage front to glTF +Z. Use one scene or collection per export. Assign each performer a named action with the full song baked onto its rig, including root motion and any face, mouth, hair and cloth animation intended for playback. Store facial pose curves as bone transforms or mesh shape keys. Bake constraints and any simulations whose results the browser must reproduce. For deterministic seeking, preserve motion as keyframes across the entire interval.
3. Export stage and each performer as separate self-contained **glTF Binary (.glb)** files. In Blender's glTF exporter use **+Y Up**, **Animations**, and animation sampling. Include skins, morph targets and punctual lights as applicable. Export a single unambiguous named clip per actor. Key both ends and treat the first exported key as clip time zero. Exclude the source camera from the export. The player uses a separate camera even if the GLB includes one.
4. Keep standard glTF materials and embedded textures or bake the compatible material channels. GLB files using special game shaders, particle systems or live cloth simulations need an offline representation. Core glTF, punctual lights and baked transform/weight animation are supported. Packages that rely on external buffers, texture files or extra decoders need conversion before use.
5. Use the authorized game-length audio in a browser-supported format. Confirm seconds and offset from the actual decoded song and baked clips. An authoring copy can be encoded as PCM to remove uncertainty from encoder padding.

```bash
ffmpeg -i "$AUTHORIZED_AUDIO" -vn -c:a pcm_s16le assets/local/idsmile/audio/song.wav
ffprobe -v error -show_entries format=duration -of default=nw=1:nk=1 \
  assets/local/idsmile/audio/song.wav
```

Run the Khronos validator locally against each GLB when exporting. [Khronos glTF Validator](https://github.com/KhronosGroup/glTF-Validator)

## Manifest version 1

| Field | Definition |
| --- | --- |
| `version`, `coordinates` | `1` and `"gltf-y-up-meters"` |
| `title`, `credit` | Displayed title and performer credit |
| `provenance.source`, `provenance.terms` | Source/version and permitted use of the package |
| `duration`, `audio` | Intended duration in seconds and package-relative audio path |
| `stage.file` | GLB with fixed stage geometry and compatible lights |
| `stage.animation` | Optional `clip` and `offset` for baked, seekable stage effects |
| `cast[]` | One entry per performer with `name`, GLB `file`, named `clip`, optional `offset` |
| `view` | World-space `target`, initial viewing `distance`, absolute `eyeHeight`, all in meters |
| `ambient` | Optional ambient light intensity, default zero |
| `lights[]` | Optional stage light `name` and ordered `keys` pairs of `[seconds, intensity]`. End values hold outside the range. |

Clip time is song time minus `offset`. An offset defaults to zero. A positive offset holds the first pose until the clip starts. A negative offset skips initial clip time. Each selected clip must span the remaining song. Use unique names for keyed stage lights. The player rejects a decoded audio duration or animation coverage discrepancy beyond 50 ms.

## Check and run

```bash
npm ci
npm run check:concert -- assets/local/idsmile
mkdir -p public/concert-assets/idsmile
cp -R assets/local/idsmile/. public/concert-assets/idsmile/
npm run dev
```

The check verifies package-local files, GLB headers, self-contained buffers and textures, clip names and declared duration. The browser checks actual decoded audio duration, loaded animation duration and named light bindings.

For production preview, the build excludes development media. Stage the package explicitly after building and use the printed loopback URL.

```bash
npm run build
mkdir -p dist/concert-assets/idsmile
cp -R assets/local/idsmile/. dist/concert-assets/idsmile/
npm run preview
```

## Full-performance verification and recording

Run the production preview from song start through the end without jumping through the timeline. Switch between front, side, back, close and overhead while the audio continues. Check all performers for mesh and costume issues, discontinuities at original cuts, drift, occlusion, and facial and lip alignment. Repeat at several seek points and replay from the end. Log the browser, GPU, resolution, timing and visible defects.

For the delivery recording, capture the browser viewport and its audio on the authorized machine. Start recording before pressing Play and stop after the player reaches the end. Switch through several preset and manually controlled views during one unbroken run. Save locally under `artifacts/` and play the saved file to verify full duration and audio before any authorized distribution.
