export type Vector3 = [number, number, number];

export interface AnimatedModel {
  file: string;
  clip: string;
  offset: number;
}

export interface LightTrack {
  name: string;
  keys: [time: number, intensity: number][];
}

export interface Manifest {
  version: 1;
  title: string;
  credit: string;
  coordinates: 'gltf-y-up-meters';
  provenance: { source: string; terms: string };
  duration: number;
  motionEnd?: number;
  audio: string;
  stage: { file: string; animation?: Omit<AnimatedModel, 'file'> };
  cast: (AnimatedModel & { name: string; position?: Vector3; facingBone?: string })[];
  view: { target: Vector3; distance: number; eyeHeight: number };
  ambient: number;
  lights: LightTrack[];
  tracking?: { target: string; marker: string; width: number };
}

export const durationTolerance = 0.05;

function object(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${field} 应为对象`);
  }
  return value as Record<string, unknown>;
}

function string(value: unknown, field: string): string {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} 不能为空`);
  return value;
}

function number(value: unknown, field: string, min = -Infinity): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min) {
    throw new Error(`${field} 应为不小于 ${min} 的有限数值`);
  }
  return value;
}

function file(value: unknown, field: string, extension: RegExp): string {
  const path = string(value, field);
  const parts = path.split('/');
  if (!parts.every(part => /^[\p{L}\p{N}_. -]+$/u.test(part) && part !== '.' && part !== '..') ||
      !extension.test(path)) {
    throw new Error(`${field} 应为包内相对路径且使用受支持的文件格式`);
  }
  return path;
}

function animation(value: Record<string, unknown>, field: string, duration: number) {
  const clip = string(value.clip, `${field}.clip`);
  const offset = number(value.offset ?? 0, `${field}.offset`);
  if (offset >= duration) throw new Error(`${field}.offset 超出演出时长`);
  return { clip, offset };
}

export function parseManifest(input: unknown): Manifest {
  const data = object(input, 'manifest');
  if (data.version !== 1) throw new Error('需要 version 1 演出清单');
  if (data.coordinates !== 'gltf-y-up-meters') throw new Error('需要 glTF Y 轴向上、米制坐标');

  const duration = number(data.duration, 'duration', 0.1);
  const motionEnd = data.motionEnd === undefined ? undefined : number(data.motionEnd, 'motionEnd', duration);
  if (motionEnd && motionEnd - duration > 1) throw new Error('末尾静音动作不能超过一秒');
  const provenance = object(data.provenance, 'provenance');
  const view = object(data.view, 'view');
  const stage = object(data.stage, 'stage');
  const model = /\.glb$/i;
  const target = view.target;
  if (!Array.isArray(target) || target.length !== 3) throw new Error('view.target 需要三个坐标');
  if (!Array.isArray(data.cast) || data.cast.length === 0) throw new Error('cast 至少需要一个演员');
  const lights = data.lights ?? [];
  if (!Array.isArray(lights)) throw new Error('lights 应为数组');
  const lightNames = new Set<string>();
  const tracking = data.tracking === undefined ? undefined : object(data.tracking, 'tracking');

  return {
    version: 1,
    title: string(data.title, 'title'),
    credit: string(data.credit, 'credit'),
    coordinates: data.coordinates,
    provenance: {
      source: string(provenance.source, 'provenance.source'),
      terms: string(provenance.terms, 'provenance.terms'),
    },
    duration,
    motionEnd,
    audio: file(data.audio, 'audio', /\.(mp3|ogg|wav|m4a|flac)$/i),
    stage: {
      file: file(stage.file, 'stage.file', model),
      animation: stage.animation === undefined
        ? undefined
        : animation(object(stage.animation, 'stage.animation'), 'stage.animation', duration),
    },
    cast: data.cast.map((value, index) => {
      const field = `cast[${index}]`;
      const member = object(value, field);
      const position = member.position;
      if (position !== undefined && (!Array.isArray(position) || position.length !== 3)) {
        throw new Error(`${field}.position 需要三个坐标`);
      }
      return {
        name: string(member.name, `${field}.name`),
        file: file(member.file, `${field}.file`, model),
        ...animation(member, field, duration),
        position: position?.map((value, axis) => number(value, `${field}.position[${axis}]`)) as Vector3 | undefined,
        facingBone: member.facingBone === undefined ? undefined : string(member.facingBone, `${field}.facingBone`),
      };
    }),
    view: {
      target: [
        number(target[0], 'view.target[0]'),
        number(target[1], 'view.target[1]'),
        number(target[2], 'view.target[2]'),
      ],
      distance: number(view.distance, 'view.distance', 0.25),
      eyeHeight: number(view.eyeHeight, 'view.eyeHeight', 0.25),
    },
    ambient: number(data.ambient ?? 0, 'ambient', 0),
    tracking: tracking && {
      target: file(tracking.target, 'tracking.target', /\.mind$/i),
      marker: file(tracking.marker, 'tracking.marker', /\.(jpg|png)$/i),
      width: number(tracking.width, 'tracking.width', 0.01),
    },
    lights: lights.map((value, index) => {
      const field = `lights[${index}]`;
      const light = object(value, field);
      const name = string(light.name, `${field}.name`);
      if (lightNames.has(name)) throw new Error(`灯光时间轴重复使用名称 ${name}`);
      lightNames.add(name);
      if (!Array.isArray(light.keys) || light.keys.length === 0) throw new Error(`${field}.keys 不能为空`);
      let previous = -1;
      const keys = light.keys.map((key, index): [number, number] => {
        if (!Array.isArray(key) || key.length !== 2) throw new Error(`${field}.keys[${index}] 需包含时间和强度`);
        const time = number(key[0], `${field}.keys[${index}] 时间`, 0);
        if (time <= previous || time > duration) throw new Error(`${field}.keys 时间须递增且在演出范围内`);
        previous = time;
        return [time, number(key[1], `${field}.keys[${index}] 强度`, 0)];
      });
      return { name, keys };
    }),
  };
}

export function checkClipDuration(clipDuration: number, offset: number, duration: number, name: string) {
  const required = duration - offset;
  if (!Number.isFinite(clipDuration) || clipDuration <= 0 || clipDuration + durationTolerance < required) {
    throw new Error(`${name} 的动画长 ${clipDuration.toFixed(3)} 秒，至少需要 ${required.toFixed(3)} 秒`);
  }
}

export function sampleLight(keys: LightTrack['keys'], seconds: number): number {
  if (seconds <= keys[0][0]) return keys[0][1];
  let low = 0;
  let high = keys.length - 1;
  if (seconds >= keys[high][0]) return keys[high][1];
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (keys[middle][0] > seconds) high = middle;
    else low = middle;
  }
  const [start, startValue] = keys[low];
  const [end, endValue] = keys[high];
  return startValue + (endValue - startValue) * (seconds - start) / (end - start);
}
