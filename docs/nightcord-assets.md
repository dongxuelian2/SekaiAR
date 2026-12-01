# Nightcord at 25:00 performance assets

This follow-up considers any Nightcord at 25:00 song with an obtainable complete performance. The fixed stage below has been downloaded, converted, validated and imported. A matched cast, complete original choreography and playable Nightcord audio with suitable terms remain outstanding.

## Verified fixed stage

[tevy Concert Stage, v1 LOD0](https://tevy.dev/models/concert-stage) is a CC0 static set with a 16 × 10 m deck and stage trusses. Both the author's source and the converted GLB are local under `assets/local/nightcord/stages/`.

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| `tevy-concert-stage-v1.glb` | 1,406,172 | `9ea5cbb4c0d51f316931eef7646b10818a2f9d6f2970d8c3369b306b68332157` |
| `tevy-concert-stage-v1-png.glb` | 2,391,456 | `bb39b8669c573d379aed514ae119281e1e4ac55e17cd4c78277b2cf25538d58c` |
| `tevy-concert-stage-v1-portable.glb` | 3,454,176 | `734b58526b8adad0ff69250b4e9452244642cb826500d4c5bdfe4bee448e59c7` |

The source requires KTX2, meshopt compression and mesh quantization. The repository tool expands the compressed buffer views and converts all three 2048 × 2048 textures to embedded PNG. The second pass dequantizes the vertex attributes. This pass was necessary after Godot rejected the intermediate GLB's required `KHR_mesh_quantization` extension.

Godot 4.7.2 headless successfully imported the portable output and generated a scene with 25 mesh instances, 46,122 triangles, 3 materials and 3 textures. Khronos glTF Validator reported 0 errors and 24 warnings about tangent generation for normal mapping. The check covered the stage scene and textures. Shot framing, lighting and animation depend on a complete concert.

[Source](https://tevy.dev/models/concert-stage) · [glTF Transform dequantize](https://gltf-transform.dev/modules/functions/functions/dequantize) · [Khronos validator](https://github.com/KhronosGroup/glTF-Validator)

### Reproduce the stage conversion

Run from the repository root with Node.js 22.14 on a fresh local asset directory.

```bash
npm ci
stage=assets/local/nightcord/stages
mkdir -p "$stage"
curl -fL 'https://tevy.dev/models/concert-stage/v1/lod0.glb' -o "$stage/tevy-concert-stage-v1.glb"
node tools/prepare-tevy-stage.mjs \
  "$stage/tevy-concert-stage-v1.glb" "$stage/tevy-concert-stage-v1-png.glb"

npm install --prefix artifacts/nightcord/tooling --no-save --no-audit \
  @gltf-transform/core@4.5.0 @gltf-transform/extensions@4.5.0 \
  @gltf-transform/functions@4.5.0 gltf-validator@2.0.0-dev.3.10
(
  cd artifacts/nightcord/tooling
  node --input-type=module <<'JS'
import { access, readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import validator from 'gltf-validator';

const stage = '../../../assets/local/nightcord/stages';
const output = stage + '/tevy-concert-stage-v1-portable.glb';
if (await access(output).then(() => true, () => false)) throw new Error('Output already exists');
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const document = await io.read(stage + '/tevy-concert-stage-v1-png.glb');
await document.transform(dequantize());
await io.write(output, document);
const report = await validator.validateBytes(new Uint8Array(await readFile(output)));
console.log({ errors: report.issues.numErrors, warnings: report.issues.numWarnings });
process.exitCode = Number(report.issues.numErrors > 0);
JS
)
```

## Song candidates

| Song | Asset evidence | Remaining gap |
| --- | --- | --- |
| ザムザ (Samsa) | Official game-size 3DMV, plus mobiusP's downloadable optical motion capture of ひかる's independent choreography | Official group motion and the matching licensed Nightcord cut. [Official 3DMV](https://www.youtube.com/watch?v=N9PnTzC20D0) · [Choreographer's performance](https://www.youtube.com/watch?v=GsBRKHNicnw) · [Motion archive](https://bowlroll.net/file/309776) |
| フォニイ (Phony) | 2025 official 3DMV and an earlier MMD motion by 粉ふきスティック used in a fan performance with Mafuyu and Ena | The existing fan track predates the official 3DMV. The original group motion and corresponding playable audio are unverified. [Official 3DMV](https://www.youtube.com/watch?v=afQcg8qOESQ) · [Earlier motion release](https://www.nicovideo.jp/watch/sm39222794) |
| ロウワー (Lower) | Published Nightcord single and 午前's duet VMD crediting 鷹文 and なよは | The duet uses its credited independent choreography. The playable Nightcord cut for a matched performance remains outstanding. [SEGA release](https://www.sega.jp/topics/detail/230412_1/) · [Duet distribution](https://www.nicovideo.jp/watch/sm41027665) |
| 愛して愛して愛して | Bilibili release description credits the game animation and an MMD conversion. It reserves rights to SEGA/Craft Egg and expressly forbids public display. | The post does not grant production and display permission for the original motion. [Distribution description](https://www.bilibili.com/video/BV1qU4y1q727/) |
| アイディスマイル, 熱異常, ヴィラン | YouTube MMD examples credit game motion, private distribution, or third-party converters. | No verified license for the original choreography surfaced on these routes. [IDSMILE example](https://www.youtube.com/watch?v=L-MFtF7Y_DI) · [Heat Abnormal example](https://www.youtube.com/watch?v=mBhxfSbu0XY) · [Villain example](https://www.youtube.com/watch?v=TvK_M1yPBxg) |

Searches also covered ビターチョコデコレーション, トリコロージュ, 悔やむと書いてミライ and ノンブレス・オブリージュ. GitHub and Hugging Face searches surfaced tooling, metadata and unrelated datasets. DeviantArt, Bilibili and English MMD forum searches surfaced conversion and attribution references. Japanese MMD community searches via NicoNico and BowlRoll yielded author-made motions and character candidates. The identified fan choreographies cannot establish the game's original steps.

## Character candidates

| Publisher | Roles and format | Acquisition and terms |
| --- | --- | --- |
| つなまよ | Ena and Mafuyu, BowlRoll ZIPs | Ena's author page and download button loaded in Chrome. Windows browser control stopped when it could not verify the active URL, before receiving the archive. Mafuyu has a separate author listing. Package terms and local import remain unverified. [Ena](https://bowlroll.net/file/261078) · [Mafuyu](https://bowlroll.net/file/262990) |
| とりけら | Mizuki, MMD | The author publishes Japanese rules and a keyed download. The author prohibits redistribution and limits use to non-commercial work. Import and exact proposed use still require the readme. [Author's rules](https://tori-kera.blogspot.com/2021/06/mmd.html) |
| 雪矢 | Kanade, fan-made MMD | The author describes making the model from scratch and distributes it on a limited basis. An eligible local archive remains outstanding. [Author's note](https://note.com/aquarius_yky8322/n/nf752f75814a2) · [Limited distribution post](https://www.nicovideo.jp/watch/sm40441199) |
| REMmaple | Nightcord Miku, fan-made MMD ZIP | Piapro lists non-commercial use and attribution under the applicable PCL. Its download requires login. BowlRoll lists a download key. No model bytes were acquired. [Piapro release](https://piapro.jp/t/OIE7) · [BowlRoll release](https://bowlroll.net/file/323856) |
| xephiloth | Nightcord Miku, VRoid VRM ZIP | The published free download returned the BOOTH login page. The author allows individual use and forbids broadcast, re-upload and commercial use. [BOOTH release](https://booth.pm/ja/items/3112706) |

A downloaded album or a streamed MV establishes a music source, with separate terms governing use in an interactive scene and a recording. The current workspace has no verified combination of cast models, original complete choreography and compatible audio. No performance playback or multi-angle video was produced in this pass. [Project SEKAI guidelines](https://pjsekai.sega.jp/guideline/index.html)
