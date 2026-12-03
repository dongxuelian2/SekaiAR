# SekaiAR · 《ザムザ》五人 Virtual Live

面向手机微信浏览器的非商业课堂 WebAR。25時、ナイトコードで。的五名角色在同一舞台演出，使用最终人声音轨以及已经烘焙的衣裙、头发和表情动画。网页使用 Three.js 和 MindAR，所有运行时资源由同一个站点提供。

## 观演

- **入场**。微信扫入口码打开 HTTPS 网页，点击「进入演出」，允许后置摄像头并对准 A4 中央方图。首次稳定识别后，镜头从舞台俯视位沿约 3 秒的连续轨迹接近至全员正面，随后开始音乐和五人动画。如果浏览器需要再授权声音，页面显示「开启声音」。
- **AR 机位**。单指水平、垂直环绕，双指缩放和平移，摇杆或 WASD 控制前后左右。双击角色或从「角色机位」选择角色后，镜头平滑居中并随角色的位置和朝向移动。聚焦时可继续环绕、缩放。双击空白解除聚焦，点「复位」回全员正面。陀螺仪可用于丢图时控制观察方向。
- 移开识别图时保留最后稳定舞台姿态，仍可操作虚拟机位。再次识别平滑接回定位，播放进度保持连续。横竖屏自适应，点击「隐藏」进入纯净画面，点原按钮所在的右上区域或按 Escape 恢复控件。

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

使用 `dist/` 或以 `index.html` 为根的压缩包直接上传。[Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/direct-upload/) 支持 `pages.dev`， [Netlify Drop](https://docs.netlify.com/start/quickstarts/netlify-drop-quickstart/) 支持 `netlify.app`。发布包含两者使用的 `_headers`。账号持有的生产部署可获得长期默认域名，Netlify 未认领的匿名项目有时限。文件各自小于 25 MB，素材通过站点部署，公开 GitHub 仓库保存源码、构建脚本和配置。

EdgeOne 通过 [Direct Upload](https://pages.edgeone.ai/document/direct-upload) 使用包中的 `edgeone.json`。项目默认域名在大陆需要限时预览。全球可用区（不含中国大陆）可接入无需 ICP 备案的自定义域名，需现有域名的 DNS 控制权，访问走境外节点。长期入口以目标手机在大陆、关闭 VPN 的微信验收为准，需确认完整资源加载、相机权限、识别和音频，随后再生成二维码。 [EdgeOne 域名规则](https://pages.edgeone.ai/zh/document/domain-overview)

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

浏览器只加载一套舞台和角色，共用 Three.js 渲染器。MindAR 提供物理投影和标记姿态。触屏和摇杆只变换锚点下的虚拟机位层，模型间距与原始骨骼动画保持一致。在每帧以 `audio.currentTime` 采样五条动画，音轨结束后延续约 0.39 秒的静音收尾。压低移动端像素比，检测持续高帧耗时后降低绘制分辨率。MindAR 在入场时加载。重复打开使用同源 HTTP 缓存，支持 Service Worker 的浏览器还缓存 GLB 和追踪资源。浏览器以范围请求播放 MP3。

真实素材测试覆盖六个 GLB、音频范围请求、首次识别开场、横竖屏手势、角色聚焦、丢图后播放连续性和静音收尾。浏览器自动化将真实识别图送入生产 MindAR 追踪逻辑。可设置 `SEKAI_TEST_ORIGIN` 对一个实际部署地址运行同样的无代理 Chromium 检查。物理设备验收在微信内完成摄像头权限、触屏机位、全曲同步、短暂离图及再识别检查。

早期 Kivicube 交付和模型烘焙记录见 [第二阶段制作记录](docs/phase-2-finishing.md)。
