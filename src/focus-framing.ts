import { MathUtils, Mesh, Vector3, type Object3D } from 'three';
import { readFocusPosition, type FocusTrajectory } from './focus-trajectory.ts';

const sampleRate = 16;
const stride = 5;
const directions = [
  [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  [1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1],
  [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1],
];

export interface FocusFraming {
  center: number;
  lateral: number;
  height: number;
  near: LensProfile;
  far: LensProfile;
}

interface LensProfile {
  distance: number;
  body: number;
  /** Horizontal and vertical projection slopes, then the nearest depth offset. */
  envelope: Float32Array;
}

function representativeVertices(mesh: Mesh) {
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes;
  const groups = new Map<number, { scores: number[]; indices: number[] }>();
  const point = new Vector3();
  for (let index = 0; index < position.count; index++) {
    let bone = 0;
    if (skinIndex && skinWeight) {
      let strongest = 0;
      for (let joint = 1; joint < 4; joint++) {
        if (skinWeight.getComponent(index, joint) > skinWeight.getComponent(index, strongest)) strongest = joint;
      }
      bone = skinIndex.getComponent(index, strongest);
    }
    let group = groups.get(bone);
    if (!group) {
      group = { scores: directions.map(() => -Infinity), indices: [] };
      groups.set(bone, group);
    }
    point.fromBufferAttribute(position, index);
    for (const [axis, [x, y, z]] of directions.entries()) {
      const score = x * point.x + y * point.y + z * point.z;
      if (score <= group.scores[axis]) continue;
      group.scores[axis] = score;
      group.indices[axis] = index;
    }
  }
  return [...new Set([...groups.values()].flatMap(group => group.indices))];
}

export async function buildFocusFraming(group: Object3D, pose: (seconds: number) => void, trajectory: FocusTrajectory, end: number): Promise<FocusFraming> {
  const meshes: { mesh: Mesh; vertices: number[] }[] = [];
  group.traverse(object => {
    if (object instanceof Mesh && object.visible && object.geometry.attributes.position?.count) {
      meshes.push({ mesh: object, vertices: representativeVertices(object) });
    }
  });
  if (!meshes.length) throw new Error('演员模型缺少可用于全身构图的网格');

  const center = new Vector3();
  const point = new Vector3();
  function sample(seconds: number, vertex: (point: Vector3) => void) {
    pose(seconds);
    group.updateMatrixWorld(true);
    readFocusPosition(trajectory, seconds, center);
    for (const { mesh, vertices } of meshes) {
      for (const index of vertices) vertex(mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld));
    }
  }

  const heights: number[] = [], middles: number[] = [], lateral: number[] = [];
  for (let index = 0; index < 48; index++) {
    let bottom = Infinity, top = -Infinity, left = Infinity, right = -Infinity;
    sample(end * index / 47, point => {
      bottom = Math.min(bottom, point.y);
      top = Math.max(top, point.y);
      left = Math.min(left, point.x - center.x);
      right = Math.max(right, point.x - center.x);
    });
    heights.push(top - bottom);
    middles.push((top + bottom) / 2);
    lateral.push((left + right) / 2);
  }
  const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
  const height = median(heights);
  const middle = median(middles);
  const centerX = median(lateral);
  const size = Math.ceil(end * sampleRate) + 1;
  const profiles = [1.74, 2.19].map(scale => ({ distance: Math.max(0.6, height * scale), samples: new Float32Array(size * stride) }));
  let workStarted = performance.now();
  for (let frame = 0; frame < size; frame++) {
    const from = frame * stride;
    sample(Math.min(end, frame / sampleRate), point => {
      const x = point.x - center.x - centerX;
      const y = point.y - middle;
      const z = point.z - center.z;
      for (const { distance, samples } of profiles) {
        const depth = Math.max(0.25, distance - z);
        samples[from] = Math.max(samples[from], -x / depth);
        samples[from + 1] = Math.max(samples[from + 1], x / depth);
        samples[from + 2] = Math.max(samples[from + 2], -y / depth);
        samples[from + 3] = Math.max(samples[from + 3], y / depth);
        samples[from + 4] = Math.max(samples[from + 4], z);
      }
    });
    if (performance.now() - workStarted > 12) {
      await new Promise(resolve => setTimeout(resolve, 0));
      workStarted = performance.now();
    }
  }
  pose(0);

  const [near, far] = profiles.map(({ distance, samples }) => {
    const body = median(Array.from({ length: size }, (_, frame) => (samples[frame * stride + 2] + samples[frame * stride + 3]) / 2));
    const envelope = new Float32Array(samples.length);
    // Earlier samples leave time to widen before fast reaches and jumps. Aim stays at a fixed body height.
    for (let frame = 0; frame < size; frame++) {
      for (let axis = 0; axis < stride; axis++) {
        let extent = 0;
        for (let near = Math.max(0, frame - 3); near <= Math.min(size - 1, frame + 9); near++) {
          const falloff = axis < 2 ? 0.007 : axis < 4 ? 0.003 : 0.026;
          extent = Math.max(extent, samples[near * stride + axis] - Math.max(0, Math.abs(near - frame) - 3) * falloff);
        }
        envelope[frame * stride + axis] = extent;
      }
    }
    return { distance, body, envelope };
  });
  return { center: middle, lateral: centerX, height, near, far };
}

export function framingDistance(framing: FocusFraming, aspect: number) {
  const blend = MathUtils.smoothstep(aspect, 0.46, 1.75);
  return MathUtils.lerp(framing.far.distance, framing.near.distance, blend);
}

export function focusTangent(framing: FocusFraming, seconds: number, distance: number, aspect: number,
  offsetX: number, offsetZ: number, usableHeight: number) {
  const { near, far } = framing;
  const blend = MathUtils.clamp((distance - near.distance) / (far.distance - near.distance), 0, 1);
  const index = MathUtils.clamp(seconds * sampleRate, 0, near.envelope.length / stride - 1);
  const from = Math.floor(index) * stride;
  const to = Math.min(near.envelope.length - stride, from + stride);
  const slope = (axis: number) => {
    const at = (envelope: Float32Array) => MathUtils.lerp(envelope[from + axis], envelope[to + axis], index % 1);
    return MathUtils.lerp(at(near.envelope), at(far.envelope), blend);
  };
  const nearest = Math.max(0.35, distance - slope(4));
  const scale = nearest / Math.max(0.3, nearest - offsetZ);
  const lateral = offsetX / nearest;
  const width = Math.max(slope(0) - lateral, slope(1) + lateral);
  return scale * Math.max(MathUtils.lerp(near.body, far.body, blend) / (usableHeight * 0.89),
    (Math.max(slope(2), slope(3)) + 0.015) / (usableHeight * 0.96), (width + 0.018) / (aspect * 0.95));
}
