# 《ザムザ》Kivicube 课堂场景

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

## 角色素材

现有 Blender 工程使用 REMmaple 的 [25 时初音](https://piapro.jp/t/OIE7)。四位成员采用现成的原比例模型。

| 角色 | 原比例候选文件 |
| --- | --- |
| 宵崎奏 | [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579895/) |
| 朝比奈真冬 | [つなまよ PMX](https://bowlroll.net/file/262990) · [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579928/) |
| 东云绘名 | [つなまよ PMX](https://bowlroll.net/file/261078) · [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/579398/) |
| 晓山瑞希 | [NF PMX](https://bowlroll.net/file/340910) · [三周年版](https://models.spriters-resource.com/mobile/hatsunemikucolorfulstage/asset/488263/) |

三周年套装来自 The Models Resource 的社区存档，待检视 DAE 骨骼、面部变形和贴图。BowlRoll 绘名下载在浏览器报告 `ERR_BLOCKED_BY_CLIENT`，The Models Resource 显示 Cloudflare 安全验证。四个角色源包均未落盘。

## 编辑器设置

1. 在 [Kivicube 管理控制台](https://cloud.kivicube.com/)新建「图像AR」，上传 `nightcord-marker.jpg`。打印 `nightcord-stage-a4.pdf`。
2. 在「模型」用本地上传导入舞台和最终角色 GLB，在「音频」导入 `samsa.mp3`。关闭模型动画和音频的场景开始自动播放。
3. 在「功能」中将五条动画和音频统一绑定「扫描识别到」，设为从头播放一次。在「扫描识别丢失」时停止六路，重识别时同时重启。用小程序实测重识别和同步。[触发条件](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/interaction-settings)
4. 保存后在「分享」打开微信小程序体验码，用微信进入「AR扫呀扫」。按正面、斜侧、短时遮挡后重新识别的顺序检查。[快速入门](https://www.kivicube.com/docs/zh/manual/getting-started/quick-start)

角色 GLB、摆位数据以及编辑器和手机实测仍待完成。舞台台面高 0.80 m，整体相对识别图的缩放须在编辑器实测。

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
