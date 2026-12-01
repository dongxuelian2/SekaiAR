# IDSMILE asset audit

## Original references

The target is the song segment of **シークレット・ディスタンス アフターライブ** (Secret Distance After Live). The official 2021 aftertalk provides an event reference. The published event index associates it with event **19**, Virtual Live **67** and song **116**. These are catalog identifiers and do not establish a verified bundle dependency list. [Official 2021 aftertalk](https://www.youtube.com/watch?v=ULHw0cIUVP8) · [Event index](https://pjsk.moe/zh-cn/events/19/)

The official 2021 3DMV credits Nightcord at 25:00 with MEIKO. The five performers in that 3DMV are Kanade Yoisaki, Mafuyu Asahina, Ena Shinonome, Mizuki Akiyama and MEIKO. The 2023 third-anniversary renewal is another cut and a separate reference. The precise original After Live costumes, slot assignments and song boundaries still require event data. [Original 3DMV](https://www.youtube.com/watch?v=QdYji4SVH3A) · [3DMV version and cast index](https://projectsekai.fandom.com/wiki/IDSMILE) · [Anniversary 3DMV](https://www.youtube.com/watch?v=XPc6HHgTuuo)

| Component | Available evidence | Required input |
| --- | --- | --- |
| Cast and costumes | Reference video and published cast credits | Authorized rigged meshes, costume assignments and texture sets for each live performer |
| Body, face and lip sync | Visible in the official reference footage | Full song body and root transforms, facial bindings, mouth curves and any authored secondary motion |
| Space and lighting | Virtual Live and 3DMV reference footage | Fixed stage geometry, material and light definitions, plus time-coded stage and light cues |
| Song | Confirmed title and performer credit | Authorized, complete game-length audio plus alignment to the motion start |
| Timeline | Event number and reference aftertalk | Song cue boundaries, script, placements, visibility tracks and dependency closure |

## Tool capabilities

These are documentation findings at the referenced revisions. No conversion of IDSMILE assets was executed.

| Tool and reviewed revision | Capabilities documented upstream | Implication for this concert |
| --- | --- | --- |
| [sekai-exporter e8b62c0](https://github.com/StarMoe-org/sekai-exporter/blob/e8b62c0dd0abbec4f1d236bd345b4a2ee3fdee36/docs/features.md) | Virtual Live script and timeline documents, CRI cue sheets, prefab model outputs and clip curves | The general Unity timeline and particle converters are unfinished at this revision. The documented animation output is a curve document, so model binding, cues, facial tracks and seekable scene assembly still need verification. |
| [sssekai c0305db](https://github.com/MetaSekaiLab/sssekai/tree/c0305db8895ed24f29a0994fd4403eec55d4937a) + [Blender importer 10caaf0](https://github.com/Hengle/sssekai_blender_io/tree/10caaf0e1c027bb7e6b8c34c404c86bf0a7d8601) | Python asset tooling and a Blender importer with character armatures, stage hierarchy and animation support, including RLA/RTVL in the add-on | A candidate for inspecting compatible source files and baking animation. Support for a packet format does not establish that this 2021 event ships those packets, or that the event package is complete. |
| [Haruki-3D 1e0abc6](https://github.com/Team-Haruki/Haruki-3D/tree/1e0abc65885a5adef8faa64925260d7f836c20e3) | Role-scoped exporter and browser runtime with costume assembly, morph channels, shading and spring bones | Mature character rendering reference. The documented CostumeShop runtime loads character previews and role motions. Concert-level track and stage coverage remain unverified. |
| [Haruki 3DMV prototype f72ba70](https://github.com/storyxy3/Haruki-3D-Exporter/blob/f72ba70f35b216b489c6d319749483644abca87f/README.md) | Stages a dependency-closed 3DMV bundle set | The staged bundles still require conversion for a browser. The example command uses a different MV and provides no evidence of IDSMILE coverage. |

## Native and 3DMV paths

No authorized performance package was available in the workspace or repository. The primary missing evidence is a complete set of native song tracks, stage dependencies and audio that can be used in an independent player. The 3DMV fallback has the same input gap. Video references alone leave the bone poses, curves and visibility behind the edited camera unknown.

With usable inputs, prefer the native song sequence and preserve its authored placement, outfits and cue timing. For an authorized 3DMV source, inspect the original 2021 take in a single global coordinate system with the source camera disabled. Check root motion and performer visibility on either side of every original cut and inspect the full sequence from front, side, back, near and above. Document any intentional editorial transforms before adapting to the fixed stage.

## Usage

Publicly viewable reference footage and open-source tool licenses do not grant permission to reuse the underlying game assets. The official guidelines describe allowed recording and publication cases and restrict certain uses of game data, including music extraction for listening. Record the provenance and actual use terms of each supplied component. Confirm that a recording's intended audience is covered by those terms. [Official usage guidelines](https://pjsekai.sega.jp/guideline/index.html)

The [concert package guide](concert-package.md) documents the reproducible workflow from authorized authored files to the player. This repository has no extracted game models, motion, soundtrack, rendered footage or source-bundle downloads.
