# Final secondary-motion pass — skirts and hair

The user observed serious skirt/body clipping and unnatural hair standing upright in the current preview. Treat this as a targeted visual defect in the existing finished five-person package, not a request to rebuild characters or change platforms. Preserve the aligned SEKAI vocal track, choreography, marker, scale and original-proportion models. Use the latest `assets/local/nightcord/samsa/finishing/` package as the baseline and keep a rollback copy.

## Offline simulation, existing runtime budget

- Replace the procedural secondary-motion approximation in `tools/bake-kivicube-cast.py` with a world-space, gravity-aware, damped constrained simulation for the existing skirt and hair bones. The current skirt rule uses thigh-derived sector tilt; non-Miku hair uses sinusoidal tilt. Neither is sufficient to prevent self-penetration or enforce gravity.
- Use the evaluated animated body pose and head/hip motion as kinematic drivers. Simulate bone-tail particles or short chains with rest-length and bend constraints, inertia, damping, and world-down gravity (Blender -Z); collision proxies can be capsules/ellipsoids attached to thighs, pelvis, torso, shoulders, and head. Initialize with a settled pose and use fixed substeps (e.g. 4–8 per 30 fps output frame, tune empirically). Apply constraint projection and reconstruct continuous joint rotations. Avoid discontinuities, artificial upward hair flips, excessive oscillation or clipping. Allow natural inertial lift during quick motion; do not simply force hair vertical.
- For skirts, use four sector bones and appropriate skin weights first, with per-sector collision-driven deformation against both moving thighs. Prioritize actual surface clearance rather than angle-only heuristics. For long hair, use available proximal/distal joints and preserve distinct hair masses. Improve vertex weights locally as needed. If the existing rig is too coarse, redistribute joints within the same total budget only when the improvement is demonstrated; do not sacrifice important facial or body motion without evidence.
- Bake the result into ordinary glTF skeletal animation; do not export cloth caches, per-frame vertex meshes, real-time physics code, or additional clips. Keep the current 197-joint aggregate target, 121,270 triangles, 50 morph targets, 34 materials and 28 textures as upper bounds, preserve each GLB's latest byte budget, and keep 30 fps / 6,445 output frames. Optimize redundant keys only with measured visual error bounds. If the exact budget prevents a satisfactory result, report the tradeoff rather than silently exceeding it.

## Verification must include intra-character collisions

- Measure baseline and final self-intersections in the actual reimported GLBs: skirt versus thighs/hips, hair versus shoulders/torso/head. Identify corresponding mesh regions (exclude intended attachment and contact areas); use proxy checks throughout the timeline and region-aware mesh intersection or signed-clearance checks on problematic frames and neighborhoods. Track duration and severity of visible penetration, not just inter-character distances.
- Inspect high kicks, knee lifts, crouches, turns, rapid head rotations and the actual worst frames. Compare before/after front, side and rear views plus closeups of cloth and hair at identical poses. Check hair's world-space direction, continuity and settling during low-motion sections. Use short before/after motion clips to expose temporal defects.
- Re-run existing full-song validation and actual GLB standard/size checks; preserve the prior vocal alignment. Regenerate the final five GLBs, preview, delivery ZIP, hashes and reports. Do not claim zero clipping unless supported by the checks; identify residual limitations of the four-sector skirt and reduced hair rigs.
- Keep work focused on the reported visual defects. Offline compute and engineering effort are acceptable; no extra AR runtime simulation or new platform dependencies.

## 实现与交付

离线解算从已有 GLB 读取五人的逐帧身体动作。以臀部和头部驱动已有裙摆与发束骨骼，在世界坐标中先预稳定，再以 120 Hz 积分重力、惯性和速度阻尼。移动的大腿和小腿使用胶囊，骨盆、躯干、颈和头使用椭球，肩部胶囊跟随上臂。碰撞约束使用移动部位的蒙皮表面采样。裙摆限制四个扇区的翻起角度和相邻扇区的角度差，长发保留现有链节与长度约束。绘名、瑞希、奏及初音的部分发根权重平滑过渡到头骨，发尾继续由原有发束骨骼驱动。

最终 GLB 继续使用原有的一条动画与标准旋转通道，以 30 fps 重建 6,445 帧。原有身体编舞和表情曲线的 GLB 数据逐字节一致，拓扑、贴图、材质和法线一致。六个 GLB 由 34,250,424 字节减至 33,265,284 字节，单个 GLB 均在原预算内。场景仍为 197 根骨骼、121,270 个三角面、50 个形态键、34 个材质、28 张贴图和 5 条动画，六个 GLB 均通过 Khronos 校验，零错误、零警告。二级运动关键帧由 193,358 减至 105,163，逐角色下降。初音发辫的两节骨骼叠加后，关键帧化在蒙皮采样点上的位移误差 P95 为 6.07 mm，最大为 19.98 mm，换算到 0.018 的桌面舞台缩放约为 0.11 mm 和 0.36 mm。各角色的实测值见 `evidence/secondary-bake.json`。

上一版 `assets/local/nightcord/samsa/finishing/` 保留为回滚基线。新版见 `assets/local/nightcord/samsa/finishing-secondary/`。上传用 `Samsa-Kivicube-SEKAI.zip` 为 31,996,849 字节，包含舞台、五个角色、原对齐人声、A4 识别图及设置表等十个文件。舞台、人声、识别图、打印稿、设置表及布局均逐字节匹配基线。整曲录像、内嵌人声的 Blender 工程和伴奏备份见 `preview/`。前后对照、SHA-256 和验证记录见 `evidence/`。Kivicube 和手机端实际运行数据待实测。

### 同角色碰撞与长发方向

每位角色以每组 168 个同位置的蒙皮采样点扫过 6,445 帧，统计相对同一角色碰撞代理的侵入深度。另将前后 GLB 导回 Blender，在每个角色的可疑帧、相邻帧和固定复查帧做分区三角面相交核查，共 535 个角色帧。两版使用相同区域掩码，扣除腰口、发根等连接区。频次和受影响三角面面积使用场景原比例。

| 检查 | 优化前 | 优化后 |
| --- | ---: | ---: |
| 裙摆超过 5 mm 的代理采样点帧 | 132,559 | 28,200 |
| 裙摆与腿或骨盆网格相交的抽检角色帧 | 443 | 388 |
| 头发超过 5 mm 的代理采样点帧 | 817,289 | 536,962 |
| 头发与肩或躯干网格相交的抽检角色帧 | 498 | 435 |
| 头发与头部网格相交的抽检角色帧 | 100 | 17 |

奏与初音的长发方向使用同一套绑定参考轴。超过水平面约 11.5° 的骨骼帧合计由 1,495 降至 0，快速转身仍有惯性抬升。正面、侧面和后侧共六段同步对照见 `evidence/comparison/secondary-motion-before-after.mp4`。第 5,334 帧和第 5,331 帧分别覆盖奏与初音基线长发最明显的直立姿态。

深蹲、极端抬膝和甩头时仍有局部穿模。真冬的裙腿相交抽检帧从 77 增至 85，初音的发辫与头部有 7 个相交抽检帧。肩或躯干相交的抽检帧减少，受影响发束三角面总面积增加约 2.2%。完整逐角色数据、问题帧和最深侵入见 `evidence/self-collision.json`。

### 整曲回读

`preview/Samsa-five-SEKAI.mp4` 为 960 × 540、30 fps、6,445 帧和 214.833 秒。新录像声画从 0 秒同步开始，完整解码、逐帧时间戳和黑帧检查通过。人声音轨复查的 14 处拍点均未检出偏移，测量分辨率约 0.167 ms。Blender 工程内嵌 28 张图和与上传音轨哈希一致的 MP3。GLB 整曲回读未检出角色间网格相交或镜头越界。单元测试、生产构建和 Chrome 播放测试通过。

### 本地复现

使用 Blender 4.5.17、含 NumPy 与 Pillow 的 Python、FFmpeg/FFprobe、Node 和本地 Khronos glTF Validator。保留上传目录中的十个文件，编辑器布局索引放在 `evidence/`。

```bash
root=assets/local/nightcord/samsa
base="$root/finishing"
out="$root/finishing-secondary"
work=artifacts/nightcord/samsa/secondary-motion
mkdir -p "$work/previous" "$work/rebaked" "$out/upload" "$out/preview" "$out/evidence"
cp "$base/upload/"* "$work/previous/"
cp "$base/evidence/placement.json" "$work/previous/"
python tools/bake-samsa-secondary.py "$work/previous" "$work/rebaked" "$out/evidence/secondary-bake.json"
cp "$base/upload/"* "$out/upload/"
cp "$work/rebaked/"*.glb "$out/upload/"
cp "$base/evidence/"{placement,audio-alignment,marker-print-check}.json "$out/evidence/"
cp "$base/preview/"{Credits.md,samsa-instrumental.mp3} "$out/preview/"
cp "$out/upload/samsa-sekai.mp3" "$work/rebaked/"
node tools/verify-kivicube-cast.mjs "$work/rebaked" artifacts/nightcord/tooling/node_modules/gltf-validator \
  > "$out/evidence/export-verification.json"
python tools/package-samsa-secondary.py "$base" "$out"
blender --background --python-exit-code 1 --python tools/check-samsa-secondary.py -- \
  "$work/previous" "$work/rebaked" "$out/evidence/self-collision.json"
blender --background --python-exit-code 1 --python tools/render-kivicube-cast.py -- \
  "$work/rebaked" "$out/preview/Samsa-five-SEKAI.blend" --inspect "$out/evidence/playback"
blender --background "$out/preview/Samsa-five-SEKAI.blend" --python-exit-code 1 \
  --python tools/render-samsa-recording.py -- "$work/final-segments" --samples 4
python tools/finalize-samsa-recording.py "$work/final-segments" "$out/upload/samsa-sekai.mp3" \
  "$out/preview/Samsa-five-SEKAI.mp4" --resolution 960 540
mv "$out/preview/recording-verification.json" "$out/evidence/recording-verification.json"
```

同机位回放由 `tools/render-samsa-secondary-comparison.py` 渲染，再由 `tools/join-samsa-secondary-comparison.py` 拼接。两个命令均读取 `evidence/comparison/shots.json` 同一份镜头配置。正面、侧面和后侧镜头各自固定位置和光照，用相同的起止帧播放前后 GLB。

```bash
shots="$out/evidence/comparison/shots.json"
blender --background --python-exit-code 1 --python tools/render-samsa-secondary-comparison.py -- \
  "$work/previous" "$work/rebaked" "$shots" "$work/final-shots"
python tools/join-samsa-secondary-comparison.py "$work/final-shots" "$shots" "$out/evidence/comparison"
```
