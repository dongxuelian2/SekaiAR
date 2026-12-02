# Phase 2 finishing pass — vocals, visual refinement, classroom delivery

Keep the existing five original-proportion characters, choreography, stage, and Kivicube target. This is a non-commercial classroom assignment. Do not replace the cast with stylized placeholders or develop custom AR infrastructure.

## 1. Complete vocal audio

- Prefer the full 3:33 SEKAI version of Samsa by Nightcord at 25:00 × KAITO ([official release](https://karent.jp/webnews/1200), [official MV](https://www.youtube.com/watch?v=cchy8Tl5Oa8)). The 3:32 original by teniwoha feat. Hatsune Miku ([release](https://www.youtube.com/watch?v=q90SFMi8aUg)) is the alternative. Use a legitimately accessible local audio source suitable for the intended use; if a local file is needed, specify exactly which one. Do not mistake the shortened game cut or an instrumental for the full vocal track.
- Compare audio landmarks against the existing 212.479 s instrumental at the beginning, middle and end using suitable spectral/onset matching, inspect any arrangement differences and correct offset or animation timing if necessary. Preserve song pitch and tempo. Do not claim alignment solely from equal durations.
- Retain the instrumental as a separate local fallback. Export a single vocal MP3 <= the current 6,801,505-byte audio budget, with the correct initial offset and silent tail if needed. Keep five actors' start times synchronized. Improve vocal mouth timing where feasible.
- Note that the official group recording features KAITO, not Miku; preserve the user-selected Miku model. Update the preview recording, packed Blender file, setup guide and credits to reflect the actual chosen track.

## 2. Refine the current five models without increasing size

- First record exact existing byte sizes for each GLB and overall package, triangle counts, joint counts and baseline renders from the actual GLBs; retain a local rollback copy.
- Do not enlarge the physical stage/character scale or each delivered GLB's byte size. Do not increase scene totals beyond the current 121,270 triangles, 197 joints, 50 morph targets, 34 materials and 28 textures; if a quality improvement requires a tradeoff, redistribute within these budgets and report it. Preserve individual platform limits.
- Inspect the original DAE and PMX meshes versus the optimized GLBs. Prioritize faces, eyes, hair silhouettes, hand shapes, costume outlines, normals, UVs, alpha handling, skin weights and visible self-intersections. Improve existing geometry/materials rather than inventing replacements. Reallocate geometry or texture resolution away from low-visibility surfaces where useful. Avoid unsupported shader extensions; verify appearance in portable glTF PBR/unlit materials supported by Kivicube.
- Improve facial morphs, wrist/shoulder/knee deformation and clothing/hair motion if inspection reveals defects. Preserve all 6,445 frames and common timing; animation key reduction is acceptable only when measured pose and face errors remain visually negligible.
- Compare before/after actual GLB renders at matching camera poses and times: front, side, close-up of all five faces, and difficult dance poses. Provide contact sheets and a short quality/budget comparison. Keep improvements only when visibly beneficial and non-regressive. Re-run the actual GLB validation, collision sampling and full-song render.

## 3. Prepare final classroom package

- Make a clean local upload directory containing only the final stage, five GLBs, single vocal MP3, exact recognition image, A4 printable marker, and a concise Chinese setup sheet with transforms, trigger names and animation names. Separate preview, source project, credits and validation files from upload inputs. Add final byte-size/complexity report and hashes.
- Provide a simple classroom sequence: enter the shared experience code in WeChat, grant camera/audio permission, point at the printed marker, observe five performers from different angles, restart. Distinguish the platform-generated experience code from the printed image target. Do not invent an experience code before the scene is published.
- When the actual account is available, test upload of all assets, image recognition, audio/animation start, tracking-loss/reacquisition, performance, and playback on the intended phone. Verify the platform supports the configured triggers and transforms rather than assuming editor behavior. Preserve the marker and existing free-tier constraints; do not purchase anything.
- Provide final vocal preview video as a classroom backup, and a short screen recording of the real mini-program demonstration if hardware is available. Document any remaining manual steps or blockers.

Do not claim that assets, audio or hardware tests have been completed until they actually have. Update the existing PR documentation with measured results and final local filenames.
