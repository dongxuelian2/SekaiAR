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

## 课堂交付结果

裙摆和头发重新烘焙后的课堂包、同机位动态对照和自身碰撞检测见 [二级运动精修](secondary-motion-finishing.md)。

工作目录为 `assets/local/nightcord/samsa/finishing/`。上传用 `upload/` 和 `Samsa-Kivicube-SEKAI.zip` 包含舞台、五个角色、单轨 MP3、识别图、A4 打印稿和中文配置表。模型渲染对比、SHA-256、复杂度和验证记录见 `evidence/`。录像、伴奏备份和打包的 Blender 工程见 `preview/`。基线六个 GLB 和原素材包备份在 `artifacts/nightcord/samsa/finishing-baseline/`。

### 人声和同步

音源是 Project SEKAI 官方发布在 niconico 的 25時、ナイトコードで。 × KAITO 完整 MV 音轨。原 AAC 解码为 218.143 秒。用 850–2,500 Hz 带通波形，在动作时间轴第 2 至 208 秒取 14 个三秒窗口，与原 212.479 秒伴奏做互相关。14 处匹配都落在同一个 +3.740333 秒偏移。去掉 MV 片头后，224 kb/s、48 kHz 双声道 MP3 解码约 214.402 秒，文件 6,005,111 字节。复测 14 处的偏移均为零，测量采样间隔 0.167 ms。音源原速原调，结尾和原有收舞留在同一时间轴上。 [官方 MV](https://www.nicovideo.jp/watch/so44064038) · [发行信息](https://karent.jp/webnews/1200)

角色动画沿用 ひかる的独舞改编和 mobiusP 动捕，五人从 0 秒同步开始。五副骨骼、原有唇形和其他表情曲线保留。这次测量覆盖编舞与伴奏拍点及封装后的声轨位置。25 时各演唱者的逐句口型未另行重制，KAITO 的声部由所选录音呈现，舞台上保留原选初音模型。完整测量见 `evidence/audio-alignment.json`。

### 同机位精修和预算

四个三周年角色把高细节源导出的法线按逐三角形位置和 UV 匹配回写，覆盖脸、头发、手臂和服装。初音匹配面部原法线，身体使用已有的移动端拓扑。调低发丝和布料的自发光填充，使亮暗层次可读，同时保留眼睛亮度和半透明睫毛。角色材质使用 glTF 核心 PBR。原始位置、拓扑、UV、贴图、蒙皮权重、骨骼和形态键数据的二进制对比一致。舞台、识别图、A4 打印稿与基线逐字节一致。布局缩放仍为 0.018，识别图印刷宽度仍为 180 mm。

| GLB | 基线字节 | 精修字节 | 三角面 | 骨骼 |
| --- | ---: | ---: | ---: | ---: |
| `stage.glb` | 2,695,760 | 2,695,760 | 21,216 | 0 |
| `ena.glb` | 5,419,936 | 5,419,084 | 13,564 | 40 |
| `mafuyu.glb` | 5,485,964 | 5,485,112 | 14,163 | 39 |
| `kanade.glb` | 5,476,652 | 5,475,936 | 13,243 | 40 |
| `mizuki.glb` | 5,273,884 | 5,272,948 | 14,084 | 39 |
| `miku.glb` | 9,902,576 | 9,901,584 | 45,000 | 39 |
| **合计** | **34,254,772** | **34,250,424** | **121,270** | **197** |

场景合计 11 个网格、50 个形态键、34 个材质、28 张贴图和 5 条动画。六个 GLB 均通过 Khronos 校验，零错误、零警告。上传 ZIP 为 33,088,830 字节，上一版为 34,113,645 字节。完整报告见 `evidence/export-verification.json`、`evidence/package-check.json` 和 `evidence/upload-sha256.txt`。 [Kivicube 模型规范](https://www.kivicube.com/docs/zh/manual/ar-asset-creation-guide/3d-model/3d-model-specifications)

同一机位、帧和光照下，五张脸和四组全身舞姿的对比见 `evidence/comparison/`。两张汇总图为 `five-face-contact-sheet.jpg` 和 `stage-and-poses-contact-sheet.jpg`，左侧为基线，右侧为精修。实际 GLB 回读评估 6,445 帧关节。每 37 帧及重点镜头检查网格，未检出角色间相交或镜头越界。不同角色的头或手最小间距约 0.756 m。最深局部入台约为原场景 9.4 mm，桌面缩放下约 0.17 mm。见 `evidence/playback/playback.json`。

### 课堂播放和配置

- `preview/Samsa-five-SEKAI.mp4` 从六个精修 GLB 重新渲染，960 × 540，30 fps，共 6,445 帧和 214.833 秒。声画均从 0 秒开始，逐帧时间戳和整段解码通过，未检出 0.10 秒及以上的黑段。用最终 AAC 再与伴奏对齐，14 个窗口均未检出偏移。见 `evidence/recording-verification.json` 和 `evidence/recording-beat-preservation.json`。
- `preview/Samsa-five-SEKAI.blend` 内嵌校验过的实际人声 MP3 与角色贴图，从第 1 帧共用音频时钟。
- `preview/Samsa-five-SEKAI-original-detail.mp4` 将已完成的原细节五人画面与新的人声合成，用作 2560 × 1440 课堂投影备份。214.833 秒与 6,445 帧均经过完整解码、时间戳和黑帧检查。音轨在 4、53、103、153、202 和 210 秒与上传 MP3 比较，未检出时差，整轨解码波形相关系数为 0.999641。见 `evidence/original-detail-recording-verification.json`。
- 实际上传 PDF 回读为单页 A4。在 110 dpi 展示图中测得识别图边长约 180 mm，扫描方图与舞台正面箭头可见。见 `evidence/marker-print-check.json`。现有桌面预览的 `npm test`、`npm run build` 和以系统 Chrome 运行的 `npm run test:browser` 均通过。
- 课堂配置使用 [中文设置表](kivicube-samsa-setup.md)。当前验证在本地完成。Kivicube 实际上传、体验码和微信设备上的识别、表现及六路同步待实测。REMmaple 配套说明将格式转换限于图像和视频，mobiusP 的动作包禁止动作数据再配布。确认现有模型与动画的第三方托管许可后，再发布可扫码的 AR 场景。 [初音发布及条款](https://piapro.jp/t/OIE7) · [动作发布](https://www.nicovideo.jp/watch/sm43034568)

### 复现命令

在仓库根目录执行。使用 Blender 4.5.17、FFmpeg/FFprobe、Node 和带 NumPy 的 Python。读取已备份的基线和使用 `bake-kivicube-cast.py --high-detail` 生成的本地法线参考。识别图和打印稿沿用基线。

```bash
root=assets/local/nightcord/samsa
work=artifacts/nightcord/samsa
base="$work/finishing-baseline"
ref="$root/kivicube-quality-check"
out="$root/finishing"
mkdir -p "$out/upload" "$out/preview" "$out/evidence"
# 如需重建法线参考，先生成本地高细节导出。
blender --background "$root/Samsa.blend" --python-exit-code 1 \
  --python tools/bake-kivicube-cast.py -- --high-detail --cast "$root/extracted/cast" \
  --output "$ref" --cache "$work/evaluated-samsa-motion.json"
python tools/refine-samsa-glb.py "$base" "$ref" "$out/upload" > "$out/evidence/model-refinement.json"
python tools/align-samsa-audio.py "$root/extracted/audio/ザムザ_inst.wav" \
  "$root/incoming/samsa-sekai-full.mp4" "$out/upload/samsa-sekai.mp3" "$out/evidence/audio-alignment.json"
node tools/verify-kivicube-cast.mjs "$out/upload" "$work/../tooling/node_modules/gltf-validator" \
  > "$out/evidence/export-verification.json"
blender --background --python-exit-code 1 --python tools/compare-samsa-glb.py -- \
  "$base" "$out/upload" "$out/evidence/comparison"
```

更新临时布局的音频索引，然后从精修 GLB 回读并用同一音轨封装成录像。

```bash
python - "$out/upload/placement.json" "$out/evidence/audio-alignment.json" <<'PY'
import json
import sys
from pathlib import Path

placement, alignment = map(Path, sys.argv[1:])
layout = json.loads(placement.read_text(encoding="utf-8"))
reference = json.loads(alignment.read_text(encoding="utf-8"))
layout.update(audio="samsa-sekai.mp3", audioCutSeconds=reference["alignedDecodedSeconds"])
placement.write_text(json.dumps(layout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
PY
blender --background --python-exit-code 1 --python tools/render-kivicube-cast.py -- \
  "$out/upload" "$out/preview/Samsa-five-SEKAI.blend" \
  --silent-video "$work/samsa-five-finished-silent.mp4" --render
python tools/finalize-samsa-recording.py "$work/samsa-five-finished-silent.mp4" \
  "$out/upload/samsa-sekai.mp3" "$out/preview/Samsa-five-SEKAI.mp4"
mv "$out/preview/recording-verification.json" "$out/evidence/recording-verification.json"
mv "$out/upload/placement.json" "$out/evidence/placement.json"
cp "$base/nightcord-marker.jpg" "$base/nightcord-stage-a4.pdf" "$out/upload/"
cp docs/kivicube-samsa-setup.md "$out/upload/Kivicube-setup.md"
```
