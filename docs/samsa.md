# Samsa in Blender

The local video-production scene uses REMmaple's independently modeled Nightcord Hatsune Miku, ひかる's complete solo choreography captured by mobiusP, and teniwoha's published instrumental. The fixed set is tevy's Concert Stage v1. This arrangement has one performer and uses the full 3:32 instrumental.

## Inputs and credits

| Local filename | Source and use |
| --- | --- |
| `REM式プロセカ風初音ミクN25.zip` | Modeling by REMmaple. Character design by CFM, SEGA and Colorful Palette. The bundled readme permits non-commercial video production in Blender with attribution. Keep the archived model and the working file local. Read `REM's READme N25.pdf` and the [Piapro release](https://piapro.jp/t/OIE7) before use. |
| `ザムザ.zip` | Choreography and performance by ひかる. Motion capture and VMD by mobiusP. The bundled `readme.txt` permits non-commercial use with compatible software and prohibits redistribution of motion data. It asks users to keep camera angles appropriate for the costume. [Motion archive](https://bowlroll.net/file/309776) · [Author's distribution post](https://www.nicovideo.jp/watch/sm43034568) |
| `tenioha-samsa-inst.zip` | Complete instrumental by teniwoha from the download folder linked in the original release. The local archive name is for identification. [Original release](https://www.youtube.com/watch?v=q90SFMi8aUg) · [Composer's instrumental folder](https://www.dropbox.com/sh/b36hutwkjst2wlj/AAChFdBAgBHaUhddVG6vCT7Ba?dl=0) |
| `tevy-concert-stage-v1-portable.glb` | Concert Stage v1 by tevy, CC0, with embedded PNG textures. [Stage source](https://tevy.dev/models/concert-stage) · [Conversion commands](nightcord-assets.md#reproduce-the-stage-conversion) |

Keep third-party inputs, `.blend` files with packed resources, and the video in ignored local directories.

| Archive | SHA-256 |
| --- | --- |
| `REM式プロセカ風初音ミクN25.zip` | `4c6595c3621efffe85db9fec1075a05ac685e9dbdae20fa4ab50b37fa528b536` |
| `ザムザ.zip` | `2ccec397bc90f70386dced2a267667d00daea50bdad3559b16cf68fdfcd34c85` |
| `tenioha-samsa-inst.zip` | `2e88858914838c6e6834836371c952eea204c9531b5b3c2d40e11de7c0745b10` |
| `mmd_tools-v4.5.14-bl4.2.zip` | `ed3b78184ae9862be0df04e2e147803d011ad067edd8c31029c92fb719e19a6f` |

## Local preparation

Use Blender 4.5.17 LTS, 7-Zip with CP932 ZIP support, and FFmpeg. Download the versioned MMD Tools extension ZIP from its [official release page](https://github.com/MMD-Blender/blender_mmd_tools/releases/tag/v4.5.14). Place the ZIP inputs in `assets/local/nightcord/samsa/incoming/`. Put the portable fixed stage in `assets/local/nightcord/stages/` using the stage conversion commands above.

Run these commands from the repository root with UTF-8 paths. Depending on the 7-Zip installation, use `7z` or `7zz`.

```bash
samsa=assets/local/nightcord/samsa
incoming="$samsa/incoming"
stage=assets/local/nightcord/stages/tevy-concert-stage-v1-portable.glb
mkdir -p "$samsa/extracted" "$samsa/render"

7zz x -mcp=932 "-o$samsa/extracted/model" "$incoming/REM式プロセカ風初音ミクN25.zip"
7zz x -mcp=932 "-o$samsa/extracted/motion" "$incoming/ザムザ.zip"
7zz x -mcp=932 "-o$samsa/extracted/audio" "$incoming/tenioha-samsa-inst.zip"

export BLENDER_USER_RESOURCES="$PWD/artifacts/nightcord/samsa/blender-user"
blender --command extension install-file -r user_default -e \
  "$PWD/$incoming/mmd_tools-v4.5.14-bl4.2.zip"
```

The extraction commands preserve the model's texture directories. Use the `ザムザ.vmd` under `extracted/motion/` and `ザムザ_inst.wav` under `extracted/audio/`. Build the local scene with Blender's Python runtime.

```bash
blender --background --factory-startup --python-exit-code 1 \
  --python tools/build-samsa.py -- \
  --stage "$stage" \
  --model "$samsa/extracted/model/REM式プロセカ風初音ミクN25.pmx" \
  --motion "$samsa/extracted/motion/ザムザ.vmd" \
  --audio "$samsa/extracted/audio/ザムザ_inst.wav" \
  --output "$samsa/Samsa.blend" \
  --demo-output "$samsa/render/Samsa-silent.mp4"
```

Open `Samsa.blend` in Blender and select **Samsa - Free view**. Use Space to play and pause and Shift-Left to return to frame 1. Choose **View → Frame Scene Range** from the timeline to show the full range for seeking. Drag with the middle mouse button to orbit, Shift-middle mouse to pan, and scroll to zoom. The five preset cameras in **Samsa - Multi-angle** have their own sequenced cuts. Frame 1 is time zero in both scenes at 30 fps. MMD Tools is needed to build the project. The saved project packs the soundtrack and textures for playback.

### Recording

Run the following command to render the multi-angle scene in the background.

```bash
blender --background "$samsa/Samsa.blend" \
  --scene 'Samsa - Multi-angle' --render-anim

ffmpeg -n -i "$samsa/render/Samsa-silent.mp4" \
  -i "$samsa/extracted/audio/ザムザ_inst.wav" \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k \
  -af apad -shortest -movflags +faststart \
  "$samsa/render/Samsa-multi-angle.mp4"

ffprobe -v error -show_entries stream=codec_type,duration,nb_frames,width,height \
  -show_entries format=duration "$samsa/render/Samsa-multi-angle.mp4"
```

The render includes the VMD's last frame at 214.8 seconds. FFmpeg pads the motion's final seconds with silence and leaves the music at its original speed. Keep the credits in any use where the applicable terms require them.

The local outputs are `assets/local/nightcord/samsa/Samsa.blend` and `assets/local/nightcord/samsa/render/Samsa-multi-angle.mp4`. The recording uses five camera positions in eight shots. The companion `Samsa-credits.txt` records the creators and source links.

## Verification

- Blender 4.5.17 LTS on Windows imported all 25 stage meshes and rendered the fixed set from the front, left, side, back and overhead in Eevee. The physical deck measures approximately 16.1 × 10.05 m and its surface is 1.60 m high.
- MMD Tools 4.5.14 imported the PMX and VMD into a saved Blender project with body animation through frame 6445 and shape-key animation through frame 6311. The source VMD has 196,759 bone keys and 2,996 morph keys. The normalized name comparison matched 196,661 bone keys and 2,967 morph keys. Missing channels reported by the importer have one key each, with three hair channels that have two keys each.
- Evaluated all 6,445 frames in Blender. The tracked head, neck, wrists and ankles stayed inside the active recording shot and rays from the camera to these landmarks cleared the stage geometry. A separate check projected the full skinned mesh on 440 frames, including every cut, and found no vertices outside their shots. The body's center moved at most 0.063 m between adjacent frames. Eyelid and vowel shape keys changed during the performance.
- FFprobe measured the WAV at 212.479 seconds, 48 kHz, stereo, 24-bit PCM. The packed Blender strip starts at frame 1 with audio synchronization and covers frames 1–6374. The uncut viewport retained an independently selected camera throughout the full frame evaluation.
- On Windows, Blender's material-preview viewport played through the full timeline and looped while retaining the observer's view. Tested rotation, side and top views, panning and zooming during playback, then paused, sought to frame 4283 and returned to frame 1.
- A clean Blender 4.5.17 profile without MMD Tools reopened the packed project and evaluated the same bone transforms and shape-key values at 11 representative frames.
- The 1280 × 720 H.264 recording contains 6,445 consecutive frame timestamps at 30 fps and runs for 214.833 seconds. Both video and stereo AAC start at zero. Both streams decoded end to end, and the black-frame interval detector found none. Reviewed an actual rendered frame from each of the eight shots.
- The published WAV and decoded AAC had zero measured lag at 4, 103 and 202 seconds at 0.333 ms measurement resolution. Waveform correlation exceeded 0.9995 at each point. The motion and soundtrack retained their original timing, including the silent motion tail after the full 212.479-second instrumental.
