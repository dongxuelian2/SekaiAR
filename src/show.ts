import { AmbientLight, AnimationMixer, DirectionalLight, Group, Light, LoopOnce, Scene } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { checkClipDuration, durationTolerance, parseManifest, sampleLight } from './manifest.ts';
import { buildFocusTrajectory } from './focus-trajectory.ts';
import { buildFocusFraming } from './focus-framing.ts';

function loadAudio(audio: HTMLAudioElement, url: URL): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      audio.removeEventListener('loadedmetadata', onLoad);
      audio.removeEventListener('error', onError);
    };
    const onLoad = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error(`无法读取音频 ${url.pathname}`));
    };
    audio.addEventListener('loadedmetadata', onLoad);
    audio.addEventListener('error', onError);
    audio.src = url.href;
    audio.load();
  });
}

function loadModel(loader: GLTFLoader, url: URL, progress: (loaded: number, total: number) => void) {
  return loader.loadAsync(url.href, event => progress(event.loaded, event.total)).catch((error: unknown) => {
    throw new Error(`无法读取模型 ${url.pathname}`, { cause: error });
  });
}

function selectClip(asset: GLTF, clipName: string, offset: number, duration: number, label: string) {
  const clips = asset.animations.filter(clip => clip.name === clipName);
  if (clips.length !== 1 || clips[0].tracks.length === 0) {
    throw new Error(`${label} 需要唯一且非空的动画 ${clipName}`);
  }
  checkClipDuration(clips[0].duration, offset, duration, label);
  return clips[0];
}

export function bindClip(asset: GLTF, clipName: string, offset: number, duration: number, label: string) {
  return bindPose(asset.scene, selectClip(asset, clipName, offset, duration, label), offset);
}

function bindPose(scene: GLTF['scene'], clip: GLTF['animations'][number], offset: number) {
  const mixer = new AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.paused = true;
  return (seconds: number) => {
    // A paused action retains its assigned time when the mixer applies the pose.
    action.time = Math.max(0, Math.min(seconds - offset, clip.duration));
    mixer.update(0);
  };
}

export async function loadShow(url: URL, audio: HTMLAudioElement, progress = (_fraction: number) => {}) {
  const response = await fetch(url, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`找不到演出清单（HTTP ${response.status}）`);
  const data = await response.json().catch(() => {
    throw new Error('找不到有效的演出清单');
  });
  const manifest = parseManifest(data);
  const loader = new GLTFLoader();
  const loads = Array.from({ length: manifest.cast.length + 2 }, () => 0);
  function update(index: number, fraction: number) {
    loads[index] = Math.max(loads[index], fraction);
    progress(loads.reduce((sum, value) => sum + value, 0) / loads.length);
  }
  async function model(file: string, index: number) {
    const asset = await loadModel(loader, new URL(file, url), (loaded, total) => {
      if (total > 0) update(index, Math.min(0.95, loaded / total));
    });
    update(index, 1);
    return asset;
  }
  const [stage, cast] = await Promise.all([
    model(manifest.stage.file, 0),
    Promise.all(manifest.cast.map((member, index) => model(member.file, index + 1))),
    loadAudio(audio, new URL(manifest.audio, url)).then(() => update(loads.length - 1, 1)),
  ]);
  if (!Number.isFinite(audio.duration) || Math.abs(audio.duration - manifest.duration) > durationTolerance) {
    throw new Error(`音频长 ${audio.duration.toFixed(3)} 秒，与清单的 ${manifest.duration} 秒不符`);
  }

  const scene = new Scene();
  const performance = new Group();
  performance.add(stage.scene);
  scene.add(performance);
  if (manifest.ambient > 0) scene.add(new AmbientLight(0xffffff, manifest.ambient));
  if (manifest.tracking) {
    const key = new DirectionalLight(0xffe7fa, 1.65);
    key.position.set(3, 8, 7);
    const fill = new DirectionalLight(0xb7b6ff, 0.85);
    fill.position.set(-5, 5, -3);
    scene.add(key, fill);
  }

  const actors = await Promise.all(cast.map(async (asset, index) => {
    const member = manifest.cast[index];
    const group = new Group();
    if (member.position) group.position.fromArray(member.position);
    group.add(asset.scene);
    performance.add(group);
    const facing = member.facingBone ? group.getObjectByName(member.facingBone) : group;
    if (!facing) throw new Error(`${member.name} 缺少机位骨骼 ${member.facingBone}`);
    const end = manifest.motionEnd ?? manifest.duration;
    const clip = selectClip(asset, member.clip, member.offset, end, member.name);
    const trajectory = buildFocusTrajectory(asset.scene, facing === group ? asset.scene : facing, clip, member.offset, end, group.position);
    const pose = bindPose(asset.scene, clip, member.offset);
    trajectory.framing = await buildFocusFraming(group, pose, trajectory, end);
    return { group, name: member.name, trajectory, pose };
  }));

  const poses = actors.map(actor => actor.pose);
  const stageAnimation = manifest.stage.animation;
  if (stageAnimation) {
    poses.push(bindClip(stage, stageAnimation.clip, stageAnimation.offset, manifest.duration, '舞台'));
  }

  const lights = new Map<string, Light[]>();
  stage.scene.traverse(object => {
    if (!(object instanceof Light)) return;
    const named = lights.get(object.name) ?? [];
    named.push(object);
    lights.set(object.name, named);
    if (object.shadow) {
      object.castShadow = true;
      object.shadow.bias = -0.0003;
      object.shadow.normalBias = 0.02;
    }
  });
  const lighting = manifest.lights.map(track => {
    const named = lights.get(track.name);
    if (named?.length !== 1) throw new Error(`舞台中应有唯一名为 ${track.name} 的灯`);
    return { light: named[0], keys: track.keys };
  });

  return {
    scene,
    performance,
    actors,
    manifest,
    sample(seconds: number) {
      for (const pose of poses) pose(seconds);
      for (const { light, keys } of lighting) light.intensity = sampleLight(keys, seconds);
    },
  };
}
