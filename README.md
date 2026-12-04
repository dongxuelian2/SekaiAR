# SekaiAR · 《ザムザ》五人 Virtual Live

面向手机微信浏览器的非商业课堂 WebAR。25時、ナイトコードで。的五名角色在同一舞台演出，使用最终人声音轨以及已经烘焙的衣裙、头发和表情动画。网页使用 Three.js 和 MindAR，所有运行时资源由同一个站点提供。

## 观演

1. 微信扫原入口二维码。点「进入演出」，允许相机，并在浏览器询问时允许访问方向传感器。对准 A4 中央方图，首次识别后约 2.6 秒从俯视移动到全员正面，随后开始播放。若页面提示「开启声音」，再点一次。
2. 转动或倾斜手机即可调整视角。方向传感器不可用或未授权时，可直接用触屏。左下拖动改变站位，右侧拖动转向，上下拖动在舞台平视至约 88° 俯视之间切换。两手可同时操作，双指开合可缩放。桌面可用 WASD、鼠标拖动和滚轮。
3. 双击角色，或从「角色机位」选人。镜头先对准角色，再连续推进到全身机位。横屏通常能获得更紧的全身构图，窄竖屏遇到展开的动作时镜头会留出更多空间。捏合保留聚焦，拖动视线可手动取景。
4. 双击空白或点「退出聚焦」可保留当前机位。从角色菜单选「全员机位」回到全员正面。丢图时演出继续。点「隐藏」收起控件，点右上「显示」恢复。

## 运行和构建

需要 Node.js `22.14+` 或 `24+`，编译识别图和运行浏览器测试需要 Chromium。通过 `CHROMIUM_PATH` 可指定其可执行文件。MindAR 的浏览器发行包锁定为 `1.2.5`，安装时可以跳过 Node 原生构建脚本。

```sh
npm ci --ignore-scripts
npm run prepare:concert
npm run dev
```

正式演出使用本机目录 `assets/local/nightcord/samsa/finishing-secondary/`。保留其 `upload/` 和 `evidence/` 结构。准备脚本校验八个原始文件的 SHA-256，从 `placement.json` 取五人布局与动画名称，从本地便携版 tevy 舞台提取底部台面，并在本地 Chromium 中把原始 JPG 编译成 `.mind`。编译结果以内容和 MindAR 版本为键缓存。识别图按 180 × 180 mm 布置，舞台朝向印刷图下方的箭头。

```sh
npm test
npm run build:concert
npm run test:browser
npm run serve:concert
```

`npm run build` 生成可公开的代码构建，`npm run build:concert` 另外将本地演出文件装入 `dist/concert-assets/samsa-r1/`，加入部署配置及 Service Worker。两类构建都会重建 `dist/`。演出资源、构建产物和证书保存在 Git 忽略目录内。素材署名见最终成品目录下 `preview/Credits.md`。

设置 `SEKAI_FULL_PLAYBACK=1` 再运行 `npm run test:browser`，会加跑约 3 分 35 秒的原速整曲测试。

## 部署和 A4 打印

### 现有阿里云 HTTPS

课堂继续使用已有 HTTPS 入口、二维码和 180 mm 识别图。更新时使用现有 ECS 上的 Nginx，候选包通过资源校验后切换站点目录。镜头版本使用新的 Service Worker 缓存命名空间，已打开的旧页面可重新进入以加载新版。发布、验证和回滚步骤见 [阿里云更新说明](docs/aliyun-release.md)。

### 课堂局域网 HTTPS

可用同一 Wi-Fi 上的电脑直接托管 `dist/`。准备带 LAN 地址或域名 SAN 的 TLS 证书及密钥，然后运行下列服务。服务支持 MP3 范围请求。HTTPS 证书需由目标手机信任，同一 Wi-Fi 还需允许设备间访问。电脑本机可使用默认的 `http://127.0.0.1:4173/` 调试。

```sh
npm run serve:concert -- --host 192.168.1.20 --port 8443 --cert ./artifacts/lan-tls/lan.pem --key ./artifacts/lan-tls/lan.key
```

### 生成扫入口和识别图同页的打印稿

使用 Python 和 `reportlab`，传入已验证的 HTTPS 地址与本机中文字体。局域网版本可加 `--lan`，在页面上标明同一 Wi-Fi 及证书要求。按 A4、实际大小 100% 打印；扫码入口负责打开网页，中央 180 mm 方图用于 MindAR 定位。

```sh
python tools/make-classroom-a4.py https://YOUR-VERIFIED-HOST/ artifacts/Samsa-WebAR-A4.pdf --font /path/to/cjk.ttf
```

## 同步、性能和验收

单一 AR 场景使用一套舞台、角色和渲染器。MindAR 提供识别姿态，虚拟镜头单独控制观演构图。全场由 `audio.currentTime` 驱动五条动画，音轨结束后续播约 0.39 秒的静音收尾。渲染器在入场前预热，播放时按帧耗时调整绘制分辨率。浏览器以范围请求读取 MP3。

真实素材回归涵盖五人全程跟拍、复合手势、横竖屏、首次识别和重新识别。测量方法、帧率误差和曲线见 [镜头与交互设计](docs/camera-direction.md)。物理设备验收在微信内完成摄像头权限、触屏机位、全曲同步、短暂离图及再识别检查。

早期 Kivicube 交付和模型烘焙记录见 [第二阶段制作记录](docs/phase-2-finishing.md)。
