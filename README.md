# SekaiAR · 《ザムザ》五人 Virtual Live

面向手机微信浏览器的非商业课堂 WebAR。25時、ナイトコードで。的五名角色在同一舞台演出，使用最终人声音轨以及已经烘焙的衣裙、头发和表情动画。网页使用 Three.js 和 MindAR，所有运行时资源由同一个站点提供。

## 观演

- **图像 AR**。微信扫入口码打开 HTTPS 网页，选择「图像 AR」并允许后置摄像头，再对准 A4 纸的中央方图。移动手机以改变相对舞台的机位，单指绕识别图垂直轴旋转，双指捏合缩放并移动舞台。丢图短暂保留末次姿态后显示扫描提示，再次识别后回到当前演出进度。
- **自由观演**。无需摄像头。单指拖动环绕，双指缩放与平移。显示摇杆后可沿机位方向前后左右移动。可启用方向传感器，或双击角色、从「角色机位」菜单选择角色进入平滑跟拍。跟拍时可环绕和缩放，双击空白退出，「复位」回全员正面。桌面也支持 WASD 平移。
- 播放、暂停、拖动进度和重播在两种模式通用。移动机位、丢图、再识别和切换模式保持同一个播放时钟。横竖屏自适应，可隐藏控制栏。全屏按钮由当前浏览器权限决定。

## 运行和构建

需要 Node.js `22.14+` 或 `24+`，编译识别图和运行浏览器测试需要 Chromium。通过 `CHROMIUM_PATH` 可指定其可执行文件。MindAR 的浏览器发行包锁定为 `1.2.5`，安装时可以跳过 Node 原生构建脚本。

```sh
npm ci --ignore-scripts
npm run prepare:concert
npm run dev
```

正式演出使用本机目录 `assets/local/nightcord/samsa/finishing-secondary/`。保留其 `upload/` 和 `evidence/` 结构。准备脚本校验八个原始文件的 SHA-256，从 `placement.json` 取五人布局与动画名称，并在本地 Chromium 中把原始 JPG 编译成 `.mind`。编译结果以内容和 MindAR 版本为键缓存。识别图按 180 × 180 mm 布置，舞台朝向印刷图下方的箭头。

```sh
npm test
npm run build:concert
npm run test:browser
npm run serve:concert
```

`npm run build` 生成可公开的代码构建，`npm run build:concert` 另外将本地演出文件装入 `dist/concert-assets/samsa-r1/`，加入部署配置及 Service Worker。两类构建都会重建 `dist/`。演出资源、构建产物和证书保存在 Git 忽略目录内。素材署名见最终成品目录下 `preview/Credits.md`。

设置 `SEKAI_FULL_PLAYBACK=1` 再运行 `npm run test:browser`，会加跑约 3 分 35 秒的原速整曲测试。

## 部署和 A4 打印

### 免费 HTTPS

可使用腾讯云 [EdgeOne Makers 直接上传](https://pages.edgeone.ai/document/direct-upload) 的免费额度。先为项目启用课堂访问限制，并验证限制覆盖静态素材路径，再上传 `dist/` 的内容或以 `index.html` 为根的压缩包。每个演出文件均小于 25 MB。演出包通过站点单独交付，公开 GitHub 仓库只接收源码、构建脚本和配置。

使用负责人账号和在大陆可访问的稳定 HTTPS 域名。EdgeOne 默认预览地址在大陆节点下有有效期，区域配置也可能导致大陆来源返回 401。部署后用目标手机的大陆网络、关闭 VPN 的微信验证页面、资源下载与摄像头，再为该地址制版。[免费配额](https://pages.edgeone.ai/document/limits-and-quotas) · [大陆访问与预览限制](https://pages.edgeone.ai/document/error-codes)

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

浏览器只加载一套舞台和角色，共用 Three.js 渲染器。在每帧以 `audio.currentTime` 采样五条动画，音轨结束后延续约 0.39 秒的静音收尾。压低移动端像素比，检测持续高帧耗时后降低绘制分辨率。MindAR 模块在首次请求 AR 时加载，追踪丢失仍持续采样演出。重复打开使用同源 HTTP 缓存，支持 Service Worker 的浏览器还缓存 GLB 和追踪资源。浏览器以范围请求播放 MP3。

真实素材测试覆盖六个 GLB、五人加载、音频进度、开场和中后段采样、静音收尾、横竖屏手势、角色聚焦和局域网 HTTP 范围响应。浏览器自动化将真实识别图送入生产 MindAR 追踪逻辑，验证识别、丢失与重新识别，以及 AR 和自由观演切换期间音频没有暂停或重新定位。物理设备验收在微信内完成摄像头权限、从正面移到斜侧、触屏机位、全曲同步和短暂离图检查。MindAR 以可见图像提供位姿，丢图后保持演出进度，重新捕捉时更新舞台定位。

早期 Kivicube 交付和模型烘焙记录见 [第二阶段制作记录](docs/phase-2-finishing.md)。
