# Phase 2 — Five-performer Kivicube AR Live

## Target

A non-commercial classroom assignment using the confirmed platform Kivicube (AR扫呀扫). WeChat scans the published scene experience code; the phone then recognizes a printable Nightcord stage image and displays the five animated 3D characters on a fixed miniature stage. The observer moves the phone to change viewpoint. Do not develop a custom WebXR, MindAR or mini-program implementation.

## 1. Assemble the full cast

- Reuse PR #1's local Samsa.blend, Nightcord Miku, Samsa VMD, stage and audio. Obtain Kanade Yoisaki, Mafuyu Asahina, Ena Shinonome and Mizuki Akiyama models, prioritizing local archives and author-distributed non-commercial-compatible resources listed in docs/nightcord-assets.md.
- Retarget the complete choreography to each model, validate bone/IK mapping, hands, face and root motion. The existing motion is Hikaru's solo choreography, not official group choreography. Adapt it into a coherent five-person formation with appropriate spacing and deliberately authored offsets or formation changes if needed; do not claim official group motion. Check collisions, stage bounds and visual continuity throughout the song.
- Keep the entire song and stable stage. Prefer a compatible vocal track if available; the existing full instrumental is an acceptable baseline. Preserve timing and handle the known 212.479 s audio / approximately 214.8 s motion tail explicitly without stretching.
- The assignment is non-commercial and educational; do not solicit commercial-use declarations or repeated confirmation. Check the actual model/motion terms for interactive use and upload to a third-party platform, choose compatible alternatives where needed, and credit creators.

## 2. Export Kivicube-ready resources

- Produce separate self-contained GLB files for the five actors and stage, plus a single MP3 audio file. Prefer one complete synchronized animation clip per actor with common start and duration; include a scene placement table with consistent origin, scale, rotation and units. A combined GLB may be tested only if it fits the limits and works reliably.
- Bake evaluated deformation, constraints, root motion and supported morph tracks. Reduce rigs using weight remapping and evaluated-transform baking; verify key poses and full motion against Blender after reduction. Retain recognizable appearance.
- Official [model specifications](https://www.kivicube.com/docs/zh/manual/ar-asset-creation-guide/3d-model/3d-model-specifications): base account 30 MB/model (aim <=10 MB); <=100 bones/model and <=200 bones/scene (aim <=40 per actor including any parent bones); <=50,000 triangles/model and <=200,000 triangles/scene including the stage; <=10 meshes/model and <=50/scene; <=50 morphs/model and <=100/scene; <=40 materials and <=40 textures/scene; <=40 animation clips/scene. Aim for lower totals and 30 fps animation. Account for actual skin joint counts, not just deform-bone names. Verify the current platform specifications before export.
- Use unique ASCII names, no animated root bone (use an unanimated parent where needed), positive scales, <=4 bone influences per vertex, compatible PBR/unlit materials, embedded PNG/JPEG textures (<=2048), and no unsupported KHR_texture_basisu. Simplify stage and textures as needed to meet the aggregate budget. Validate the exported GLBs, count actual geometry/joints/morphs/materials and inspect full playback.
- MP3 should fit the base account's 10 MB audio limit; provide a measured resource budget report. Keep all third-party models, audio and derived assets in ignored local output directories, not Git.

## 3. Marker and platform setup

- Deliver a feature-rich asymmetric Nightcord-themed stage marker PNG/JPEG (<=5 MB) and an A4 print-ready version, with clear front and stage footprint. Use an available authorized logo or an original themed design. The recognition image is separate from the Kivicube-generated experience code.
- Create an image AR scene in Kivicube, import actual assets and position the stage and five actors according to the placement table. Use the platform's image pose tracking, not orientation-only camera control.
- Configure all five animation clips and the single audio track to begin from the same recognition event, not independently timed scene-load shortcuts. Define consistent tracking-loss/reacquisition behavior; verify start, stop, replay and synchronization on the mini-program. If auto playback requires a user gesture, provide the minimal start control. If tracking requires the marker to remain visible, say so.
- Consult [quick start](https://www.kivicube.com/docs/zh/manual/getting-started/quick-start), [trigger settings](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/interaction-settings) and [pricing](https://www.kivicube.com/pricing/). Stay within the existing/free account tier. No purchase or commercial declarations.
- Where platform account access is unavailable, produce the actual tested import-ready package, a short Chinese step-by-step scene setup guide with exact filenames and transforms, and identify the remaining account steps. Do not fabricate a published experience code or platform test.

## 4. Verify and deliver

- Full five-person Blender playback and multi-angle recording; verify the actual exported 3D assets in a local viewer, full song, no major deformation or collision failures.
- Output the five actor GLBs, stage GLB, MP3, marker, print-ready artwork, placement/configuration instructions and credits in a single organized local delivery directory. Provide actual filenames, sizes and measured complexity.
- Where possible publish the classroom scene and test with WeChat AR扫呀扫 on a real phone; record scan, five performers appearing, continuous playback and physical viewpoint changes. Report measured phone performance and sync. Do not claim verification for tests that could not run.
- Preserve PR #1's runtime, but custom WebAR is outside this phase. Prioritize the actual platform submission over further framework development.
