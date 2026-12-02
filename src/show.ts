import { AmbientLight, AnimationMixer, Light, LoopOnce, Mesh, Scene } from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { checkClipDuration, durationTolerance, parseManifest, sampleLight } from './manifest.ts';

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

function loadModel(loader: GLTFLoader, url: URL) {
  return loader.loadAsync(url.href).catch((error: unknown) => {
    throw new Error(`无法读取模型 ${url.pathname}`, { cause: error });
  });
}

export function bindClip(asset: GLTF, clipName: string, offset: number, duration: number, label: string) {
  const clips = asset.animations.filter(clip => clip.name === clipName);
  if (clips.length !== 1 || clips[0].tracks.length === 0) {
    throw new Error(`${label} 需要唯一且非空的动画 ${clipName}`);
  }
  const clip = clips[0];
  checkClipDuration(clip.duration, offset, duration, label);
  const mixer = new AnimationMixer(asset.scene);
  const action = mixer.clipAction(clip).setLoop(LoopOnce, 1).play();
  action.paused = true;
  return (seconds: number) => {
    // A paused action retains its assigned time when the mixer applies the pose.
    action.time = Math.max(0, Math.min(seconds - offset, clip.duration));
    mixer.update(0);
  };
}

export async function loadShow(url: URL, audio: HTMLAudioElement) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`找不到演出清单（HTTP ${response.status}）`);
  const data = await response.json().catch(() => {
    throw new Error('找不到有效的演出清单');
  });
  const manifest = parseManifest(data);
  const loader = new GLTFLoader();
  const [stage, cast] = await Promise.all([
    loadModel(loader, new URL(manifest.stage.file, url)),
    Promise.all(manifest.cast.map(member => loadModel(loader, new URL(member.file, url)))),
    loadAudio(audio, new URL(manifest.audio, url)),
  ]);
  if (!Number.isFinite(audio.duration) || Math.abs(audio.duration - manifest.duration) > durationTolerance) {
    throw new Error(`音频长 ${audio.duration.toFixed(3)} 秒，与清单的 ${manifest.duration} 秒不符`);
  }

  const scene = new Scene();
  scene.add(stage.scene, ...cast.map(asset => asset.scene));
  if (manifest.ambient > 0) scene.add(new AmbientLight(0xffffff, manifest.ambient));

  const poses = cast.map((asset, index) => {
    const member = manifest.cast[index];
    return bindClip(asset, member.clip, member.offset, manifest.duration, member.name);
  });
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

  scene.traverse(object => {
    if (object instanceof Mesh) {
      object.castShadow = true;
      object.receiveShadow = true;
    }
  });

  return {
    scene,
    manifest,
    sample(seconds: number) {
      for (const pose of poses) pose(seconds);
      for (const { light, keys } of lighting) light.intensity = sampleLight(keys, seconds);
    },
  };
}
