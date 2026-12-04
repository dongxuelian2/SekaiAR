# SekaiAR · 《ザムザ》Virtual Live

以《世界计划》25時、ナイトコードで。为主题的五人移动端 AR 演出，使用 Three.js 与 MindAR 实现实时三维渲染、图像识别和自由观演。

## 体验演出

<p align="center">
  <img src="docs/images/samsa-webar-a4.png" alt="SekaiAR Samsa 五人舞台：微信入口二维码及 AR 识别图" width="640">
</p>

[下载 A4 打印原稿（PDF）](docs/images/samsa-webar-a4.pdf)，按实际大小 100% 打印，中央识别图边长 180 mm。使用微信扫描右上角二维码，进入演出后允许摄像头并对准识别图。

首次识别后，镜头从俯视平滑切换至正面，随后自动开演。建议横屏观演。

| 操作 | 效果 |
| --- | --- |
| 转动、倾斜手机 | 调整观察视角 |
| 左下拖动 | 浮动摇杆，改变观演站位 |
| 右侧拖动 | 调整视线，支持平视至俯视 |
| 双指开合 | 缩放镜头 |
| 双击角色 | 平滑切换至单人全身机位 |
| 双击空白 | 退出角色聚焦 |
| 角色菜单 → 全员机位 | 恢复全景 |

## 技术特点

- 五名角色的完整舞蹈、人声、表情及烘焙衣发动画，由统一音频时间轴驱动。
- 单一 WebAR 场景，支持图像识别、开场运镜和丢图后连续播放。
- 120 Hz 独立摄像机控制，预计算角色走位及全身构图包络，实现平滑跟拍。
- 移动端自适应渲染、同源资源缓存与 HTTPS 部署。

## 开发

```bash
npm ci --ignore-scripts
npm run prepare:concert
npm run dev
```

完整演出需准备本地素材。运行环境、构建与测试见 [开发指南](docs/build-and-run.md)，摄像机设计见 [镜头与交互](docs/camera-direction.md)，发布与回滚见 [部署说明](docs/aliyun-release.md)。

本项目为非官方、非商业课堂作品。原作、角色、音乐、模型和编舞归各自权利人所有，素材制作及署名记录见 [演出制作记录](docs/phase-2-finishing.md)。
