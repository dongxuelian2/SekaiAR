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

Use Blender 4.5 LTS, 7-Zip with CP932 ZIP support, and FFmpeg. Download the versioned MMD Tools extension ZIP from its [official release page](https://github.com/MMD-Blender/blender_mmd_tools/releases/tag/v4.5.14). Place the ZIP inputs in `assets/local/nightcord/samsa/incoming/`. Put the portable fixed stage in `assets/local/nightcord/stages/` using the stage conversion commands above.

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

Open `Samsa.blend` in Blender and select **Samsa - Free view**. Use Space to play and pause, Shift-Left to return to frame 1, and the timeline to seek. Drag with the middle mouse button to orbit, Shift-middle mouse to pan, and scroll to zoom. The five preset cameras in **Samsa - Multi-angle** have their own sequenced cuts. Frame 1 is time zero in both scenes at 30 fps.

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

The requested render range includes the VMD's last frame at 214.8 seconds. FFmpeg pads the motion's final seconds with silence and leaves the music at its original speed. Keep the credits in any use where the applicable terms require them.

## Verification

- Blender 4.5.17 LTS on Windows imported all 25 stage meshes and rendered the fixed set from the front, left, side, back and overhead in Eevee. The physical deck measures approximately 16.1 × 10.05 m and its surface is 1.60 m high.
- The actual VMD contains 196,759 bone keys through VMD frame 6444 and 2,996 morph keys through frame 6310. A normalized name comparison with the original PMX matches 196,661 bone keys and 2,967 morph keys. This check measures name coverage.
- FFprobe measured the actual WAV at 212.479 seconds, 48 kHz, stereo, 24-bit PCM. Blender imported it at frame 1 with audio synchronization, reported the last soundtrack frame as 6374 and packed the WAV. Evaluation at each separate recording marker selected its assigned camera.
- An eight-frame render of the fixed set verified Blender's MP4 output and FFmpeg's attachment of the actual soundtrack.
- End-to-end model and VMD import, evaluated poses and expressions, full playback, and the recording are pending the local MMD Tools extension.
