# 《ザムザ》Kivicube 课堂配置

## 导入和布局

1. 在 Kivicube 控制台创建「图像AR」空白场景。在「功能设置 → AR 设置」使用「图像检测与跟踪」，把 `nightcord-marker.jpg` 设为识别图。用 100% 比例打印 `nightcord-stage-a4.pdf`，方图实测应为 180 × 180 mm。 [控制台](https://cloud.kivicube.com/) · [快速入门](https://www.kivicube.com/docs/zh/manual/getting-started/quick-start)
2. 在「素材 → 模型 → 本地上传」逐个导入下表的六个 GLB。在「音频」导入 `samsa-sekai.mp3`。将对象加入 3D 画布，按下表设置位置。六个模型的旋转均为 `(0, 0, 0)` 度，缩放均为 `(0.018, 0.018, 0.018)`。 [素材区](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/material) · [对象设置](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/object-settings-panel)

| 模型文件 | 位置 XYZ（米） | 动画 |
| --- | --- | --- |
| `stage.glb` | `(0, 0, 0)` | 静态 |
| `ena.glb` | `(-0.04410, 0.01440, -0.00180)` | `ena_samsa` |
| `mafuyu.glb` | `(-0.02268, 0.01440, -0.02376)` | `mafuyu_samsa` |
| `kanade.glb` | `(0, 0.01440, 0.01116)` | `kanade_samsa` |
| `mizuki.glb` | `(0.02268, 0.01440, -0.02376)` | `mizuki_samsa` |
| `miku.glb` | `(0.04410, 0.01440, -0.00180)` | `miku_samsa` |

原点为识别图中心，+Y 向上，+Z 朝图片下方的 `STAGE FRONT` 箭头。若当前编辑器以宽度 W 表示识别图，表中位置乘以 W ÷ 0.18，公共缩放取 W × 0.1。俯视时台面约占识别图宽的 79%。

## 拍点与重播

1. 关闭五条模型动画和音频的「场景开始」自动播放及循环。用「扫描识别到」分别添加五条「模型动画播放」和一条「音频播放」，各播一次，延时均为 0。
2. 用「扫描识别丢失」停止同样六路。重新识别后验收六路一起从头播放。如果手机要求手势才能播音频，把六条播放动作统一改绑同一个「播放」按钮。 [交互区与触发条件](https://www.kivicube.com/docs/zh/manual/user-manual/scene-editor/interaction-settings)
3. 保存场景并从「分享」取得 Kivicube 生成的微信体验码。微信扫一扫打开「AR扫呀扫」，允许相机并按系统提示启用声音，再对准打印图。体验码负责打开场景，纸上的图负责定位舞台。绕舞台到斜侧、短暂遮挡识别图，再识别检查重播。

正式课堂前，在目标手机上测一次开场、约 1:43 和约 3:22 的音画同步、五人全程可见、斜侧跟踪和遮挡重播。使用人声录像作为投影备份。本地 Blender 与素材检查已完成，Kivicube 控制台上传、分享码和微信真机结果待实测。REMmaple 随模型附带的条款将格式转换限于图像和视频制作。课堂 AR 发布需先确认当前模型及动作的第三方托管许可。
