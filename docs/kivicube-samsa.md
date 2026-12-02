# 《ザムザ》Kivicube 课堂场景

最终人声版与精修数据见 [第二阶段交付结果](phase-2-finishing.md#课堂交付结果)。课堂导入使用 [人声版配置表](kivicube-samsa-setup.md)。下文记录原伴奏版的基线与素材来源。

## 已生成的本地素材

输出目录为 `assets/local/nightcord/samsa/kivicube/`。

| 文件 | 实测结果 |
| --- | --- |
| `stage.glb` | 2,695,760 字节，1 个网格，21,216 个三角面，3 个材质，3 张 1024 × 1024 的 PNG。Khronos glTF Validator 报告 0 个错误、0 个警告，Blender 4.5.17 重新导入并渲染成功。 |
| `samsa.mp3` | 6,801,505 字节，48 kHz 双声道，256 kb/s。FFmpeg 完整解码。MP3 容器时长 212.520 秒，源 WAV 为 212.479 秒。音乐保持原速。 |
| `nightcord-marker.jpg` | 1200 × 1200，RGB，内嵌 sRGB。下箭头为舞台正面，四个白色角标围出计划中的台面。 |
| `nightcord-stage-a4.pdf` | 单页 A4，方图为 180 × 180 mm。按 100% 比例打印，推荐使用哑光纸。 |

舞台源模型为 tevy 的 [Concert Stage v1](https://tevy.dev/models/concert-stage)，采用 CC0。伴奏是 teniwoha 在原曲发布时提供的完整版。[作者发布页](https://www.youtube.com/watch?v=q90SFMi8aUg)

原编舞为 ひかる，动作捕捉和 VMD 为 mobiusP。[动作发布](https://www.nicovideo.jp/watch/sm43034568)

## 五个角色和整曲录像

`ena.glb`、`mafuyu.glb`、`kanade.glb`、`mizuki.glb` 和 `miku.glb` 各有一条从 0 开始、约 214.83 秒的动画，包含身体、手指、衣裙、头发及表情。`Samsa-five.blend` 直接重导六个最终 GLB，内嵌贴图和音轨，可自由移动视角。`Samsa-five.mp4` 也从这六个 GLB 渲染，30 fps，沿舞台正面和两侧连续移动镜头。伴奏结束后保留约 2.35 秒无声动作收尾。

| GLB | 三角面 | 骨骼 | 形态键 | 材质 | 贴图 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 舞台 | 21,216 | 0 | 0 | 3 | 3 |
| 东云绘名 | 13,564 | 40 | 10 | 6 | 5 |
| 朝比奈真冬 | 14,163 | 39 | 10 | 6 | 5 |
| 宵崎奏 | 13,243 | 40 | 10 | 5 | 4 |
| 晓山瑞希 | 14,084 | 39 | 10 | 7 | 5 |
| 初音未来 | 45,000 | 39 | 10 | 7 | 6 |
| **合计** | **121,270** | **197** | **50** | **34** | **28** |

六个文件共 11 个网格。Khronos glTF Validator 对六个文件均报告 0 个错误和 0 个警告。模型各自小于 10 MB，贴图采用嵌入式 PNG，骨骼权重每顶点最多四个。场景骨骼接近 200 根硬上限。`export-verification.json` 保存实际导出的逐文件测量和版本检查。[模型规范](https://www.kivicube.com/docs/zh/manual/ar-asset-creation-guide/3d-model/3d-model-specifications)

回读 GLB 后逐帧评估 6,445 帧的身体关节，并每隔 37 帧与重点镜头评估实际蒙皮网格。抽样中五人没有相互穿模，也没有角色超出镜头。五人的头、手之间最近距离为 0.756 m。低位动作按实际蒙皮表面修正高度，抽样中局部低于台面最多约 9 mm，按桌面缩放约 0.17 mm。详细结果见 `playback-verification.json`。

录像为 960 × 540，时长 214.833 秒，含 6,445 个等间隔视频帧。视频和音频从 0 秒开始，均完整解码，未发现黑帧区间。用导出的 MP3 在 4、103、202 秒对照录像的 AAC，三处在 0.167 ms 的测量分辨率下都没有检出时差。详细结果见 `recording-verification.json`。

## 角色素材和动作

初音沿用 REMmaple 的 [25 时初音](https://piapro.jp/t/OIE7)。四位成员使用 The Models Resource 的三周年原比例 DAE 社区存档，由 Supermariobro16 整理，角色与原素材来自 SEGA、Colorful Palette 和 Crypton Future Media。

| 角色 | 使用的原比例模型 |
| --- | --- |
| 宵崎奏 | [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579895/) |
| 朝比奈真冬 | [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579928/) |
| 东云绘名 | [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579398/) |
| 晓山瑞希 | [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/488263/) |

三周年 DAE 的服装与头部各有蒙皮，统一到每人一副骨架。评估 Blender 源文件中的约束和骨骼变换后重定向到五人。原独舞在错列队形中加入了左右站位、前后层次、领舞前移和副歌收拢。手势在最多三帧的错位内变化，五个片段使用同一时间起点。

初音沿用源脸部形态键，在服装和头发减面。四名成员的 DAE 没有原生形态键，使用原面部网格上的局部形变重建元音、眼睑、眨眼和眉部表达，由源演出的相应曲线驱动。服装次级关节随腿部变化，长发保留近端关节。源包、动作缓存和媒体留在本地忽略目录。

## 编辑器设置

1. 在 [Kivicube 管理控制台](https://cloud.kivicube.com/)新建「图像AR」，上传 `nightcord-marker.jpg`。打印 `nightcord-stage-a4.pdf`。
2. 在「模型」用本地上传导入舞台和五个角色 GLB，在「音频」导入 `samsa.mp3`。按下表输入布局值。关闭模型动画和音频的场景开始自动播放。
3. 在「功能」中将五条动画和音频统一绑定「扫描识别到」，设为从头播放一次。把「扫描识别丢失」绑定到全部六路的停止或重置，重识别时从头播放。六条事件均无额外延时。若小程序要求点击才能放音，保持全部六路使用同一个播放按钮触发。[触发条件](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/interaction-settings)
4. 保存后在「分享」打开微信小程序体验码，用微信进入「AR扫呀扫」。按正面、斜侧、短时遮挡后重新识别的顺序检查。[快速入门](https://www.kivicube.com/docs/zh/manual/getting-started/quick-start)

### 布局值

Y 轴朝上，+Z 朝向识别图的「STAGE FRONT」箭头，原点为识别图中心。位置为米，旋转为度，缩放无单位。下表使用识别图宽 0.18 m 的桌面布局，所有对象旋转设 `(0, 0, 0)`，统一缩放 `(0.018, 0.018, 0.018)`。

| 文件 | 位置 XYZ | 绑定的动画 |
| --- | --- | --- |
| `stage.glb` | `(0, 0, 0)` | 静态 |
| `ena.glb` | `(-0.04410, 0.01440, -0.00180)` | `ena_samsa` |
| `mafuyu.glb` | `(-0.02268, 0.01440, -0.02376)` | `mafuyu_samsa` |
| `kanade.glb` | `(0, 0.01440, 0.01116)` | `kanade_samsa` |
| `mizuki.glb` | `(0.02268, 0.01440, -0.02376)` | `mizuki_samsa` |
| `miku.glb` | `(0.04410, 0.01440, -0.00180)` | `miku_samsa` |

`placement.json` 还记录原舞台单位的位置。若编辑器把识别图归一为其他宽度 W，取公共缩放 W × 0.1，并将表中位置乘以 W ÷ 0.18。俯视时舞台台面约为识别图宽的 79%，台面前缘朝下箭头。控制台要求账号登录，以上是已在 Blender 回读验证的初始布局。Kivicube 上传、手机识别和追踪状态下的同步待实测。[对象布局](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/object-settings-panel)

## 重建本地素材

从仓库根目录运行。使用 Blender 4.5.17、FFmpeg 6.1.1、Python 3.13 和 Pillow 11.1.0。识别图脚本可用 ReportLab 输出 PDF，未安装时通过 Pillow 输出 300 dpi 的 PDF。

```bash
root=assets/local/nightcord/samsa
out="$root/kivicube"
blender --background --factory-startup --python-exit-code 1 \
  --python tools/prepare-kivicube-stage.py -- \
  assets/local/nightcord/stages/tevy-concert-stage-v1-portable.glb "$out/stage.glb"
ffmpeg -n -i "$root/extracted/audio/ザムザ_inst.wav" -map 0:a:0 -map_metadata -1 \
  -c:a libmp3lame -b:a 256k -metadata 'title=Samsa (Instrumental)' -metadata 'artist=teniwoha' "$out/samsa.mp3"
python tools/make-nightcord-marker.py "$out" \
  --display-font /path/to/condensed-bold.ttf \
  --mono-font /path/to/monospace.ttf \
  --jp-font /path/to/cjk.ttf
```

本次使用 Impact、Consolas 和微软雅黑。

## 重建角色和验证整场

四个三周年 ZIP 分别解压到 `assets/local/nightcord/samsa/extracted/cast/{ena,mafuyu,kanade,mizuki}/`，保留同时包含原始 DAE 和 PNG 的目录。

使用 Blender 4.5 自带的 Collada 导入器和 NumPy。在同一份 `Samsa.blend` 上重复运行可以复用本地动作缓存。

```bash
root=assets/local/nightcord/samsa
out="$root/kivicube"
work=artifacts/nightcord/samsa
blender --background "$root/Samsa.blend" --python-exit-code 1 \
  --python tools/bake-kivicube-cast.py -- \
  --cast "$root/extracted/cast" --output "$out" --cache "$work/evaluated-samsa-motion.json"
npm install --prefix "$work/../tooling" --no-save \
  gltf-validator@2.0.0-dev.3.10
node tools/verify-kivicube-cast.mjs "$out" "$work/../tooling/node_modules/gltf-validator" \
  > "$out/export-verification.json"
blender --background --python-exit-code 1 \
  --python tools/render-kivicube-cast.py -- "$out" "$out/Samsa-five.blend" \
  --inspect "$work/final-kivicube-inspection" --silent-video "$work/samsa-five-silent.mp4" --render
```

用 FFmpeg 将生成的静音录像和 `samsa.mp3` 合并，保留完整舞蹈时长。

```bash
ffmpeg -n -i "$work/samsa-five-silent.mp4" -i "$out/samsa.mp3" \
  -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 256k \
  -af apad -shortest -movflags +faststart "$out/Samsa-five.mp4"
```
