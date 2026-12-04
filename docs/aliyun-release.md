# 阿里云课堂站点更新

生产入口使用既有 ECS、Nginx 和 Let's Encrypt IP 证书。课堂入口的扫码路径及 Cookie 权限沿用已生成的二维码。演出图片、MindAR 目标和 180 mm 印刷尺寸与正式演出同源保留。

## 构建与发布

```sh
npm test
npm run build:concert
SEKAI_FULL_PLAYBACK=1 npm run test:browser
node --experimental-strip-types tools/check-camera.mjs
node tools/package-camera-release.mjs
```

将生成的 `artifacts/camera-direction/aliyun-patch/` 传到现有 ECS 的私有目录，在服务器用 `sudo bash /path/to/aliyun-patch/aliyun-release.sh /path/to/aliyun-patch` 发布。脚本确认线上演出资源与候选包逐文件一致，复制已有发布目录并安装新版入口、哈希资源和 Service Worker。脚本备份上一份 Nginx 配置，原子替换站点配置并重新加载服务。重载后短暂重试 HTTPS 探针，等待新工作进程接管。若配置测试失败，或探针重试后仍无法校对新版响应及 MP3 范围请求，自动恢复上一版本。

保留发布输出中的 `Rollback configuration` 路径。需要手动回滚时，将该文件复制到 `/etc/nginx/sites-available/sekaiar.rollback`，在同一目录用 `mv -Tf` 原子恢复为 `sekaiar`，再执行 `nginx -t && systemctl reload nginx`。

## 验收

- 通过原二维码路径打开，确认 HTTPS 正常及新版入口、指纹资源和 Service Worker 响应。课堂 Cookie 和入口令牌留在现有站点权限范围内。
- 检查全套 GLB、识别图及 `.mind`，并确认 MP3 的 `bytes=8192-9215` 返回 `206` 与 1024 字节。旧页面关闭后从原入口重进，验证进入同一新版。
- 使用目标手机微信、关闭 VPN 后完成整曲观演。验证入场时的相机及方向授权，检查拒绝方向权限后的触屏观演、平视到俯视、五人全身聚焦、横竖屏、声音及重识别。区分桌面自动化与真机记录。
