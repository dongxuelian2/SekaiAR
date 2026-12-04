import { Matrix4, PropertyBinding, Vector3, type AnimationClip, type Interpolant, type KeyframeTrack, type Object3D } from 'three';
import type { FocusFraming } from './focus-framing.ts';

const rate = 12;
const sigma = 0.38;
const radius = Math.ceil(3 * sigma * rate);
const weights = Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - radius) / (sigma * rate)) ** 2));

export interface FocusTrajectory {
  raw: Float32Array;
  positions: Float32Array;
  rate: number;
  framing?: FocusFraming;
}

export function buildFocusTrajectory(root: Object3D, reference: Object3D, clip: AnimationClip,
  offset: number, end: number, placement: Vector3): FocusTrajectory {
  const chain: Object3D[] = [];
  for (let node: Object3D | null = reference; node; node = node.parent) {
    chain.unshift(node);
    if (node === root) break;
  }
  // Current cast assets have a static armature and one authored hips translation track.
  // Include animated parents for assets where the whole formation is moved on a parent.
  const nodes = chain.map(node => ({ position: node.position.clone(), rotation: node.quaternion.clone(), scale: node.scale.clone(),
    tracks: clip.tracks.flatMap(track => {
      const path = PropertyBinding.parseTrackName(track.name);
      if (path.nodeName !== node.name && path.nodeName !== node.uuid) return [];
      if (node === reference && path.propertyName !== 'position') return [];
      switch (path.propertyName) {
        case 'position': case 'quaternion': case 'scale':
          // Three exposes this factory at runtime on all supported KeyframeTracks.
          return [{ property: path.propertyName, interpolant: (track as KeyframeTrack & {
            createInterpolant(): Interpolant;
          }).createInterpolant() }];
        default: return [];
      }
    }),
  }));
  const size = Math.ceil(end * rate) + 1;
  const raw = new Float32Array(size * 2);
  const positions = new Float32Array(raw.length);
  const world = new Matrix4();
  const local = new Matrix4();
  const point = new Vector3();
  for (let index = 0; index < size; ++index) {
    const time = Math.max(0, Math.min(clip.duration, index / rate - offset));
    world.identity();
    for (const node of nodes) {
      for (const { property, interpolant } of node.tracks) {
        const value = interpolant.evaluate(time);
        if (property === 'quaternion') node.rotation.fromArray(value);
        else (property === 'position' ? node.position : node.scale).fromArray(value);
      }
      world.multiply(local.compose(node.position, node.rotation, node.scale));
    }
    point.setFromMatrixPosition(world).add(placement);
    raw[index * 2] = point.x;
    raw[index * 2 + 1] = point.z;
  }
  const weightSum = weights.reduce((sum, value) => sum + value, 0);
  for (let index = 0; index < size; ++index) {
    let x = 0;
    let z = 0;
    for (let j = 0; j < weights.length; ++j) {
      const sample = Math.max(0, Math.min(size - 1, index + j - radius)) * 2;
      x += raw[sample] * weights[j];
      z += raw[sample + 1] * weights[j];
    }
    positions[index * 2] = x / weightSum;
    positions[index * 2 + 1] = z / weightSum;
  }
  return { raw, positions, rate };
}

export function readFocusPosition(trajectory: FocusTrajectory, seconds: number, target: Vector3,
  samples = trajectory.positions) {
  const index = Math.max(0, Math.min(samples.length / 2 - 1, seconds * trajectory.rate));
  const from = Math.floor(index) * 2;
  const to = Math.min(samples.length - 2, from + 2);
  const fraction = index % 1;
  return target.set(samples[from] + (samples[to] - samples[from]) * fraction, 0,
    samples[from + 1] + (samples[to + 1] - samples[from + 1]) * fraction);
}
