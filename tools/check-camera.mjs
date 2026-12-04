import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Group, Mesh, Quaternion, Vector3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CameraDirector } from '../src/camera-director.ts';
import { buildFocusTrajectory, readFocusPosition } from '../src/focus-trajectory.ts';
import { buildFocusFraming } from '../src/focus-framing.ts';
import { bindClip } from '../src/show.ts';

const input = process.argv[2] ?? 'dist/concert-assets/samsa-r1';
const output = process.argv[3] ?? 'artifacts/camera-direction';
const manifest = JSON.parse(await readFile(join(input, 'manifest.json'), 'utf8'));
const end = manifest.motionEnd ?? manifest.duration;
const loader = new GLTFLoader();
const rate = 60;
const point = new Vector3();
const modes = ['baked', 'causal'];

async function untexturedGLB(file) {
  const source = await readFile(join(input, file));
  const length = source.readUInt32LE(12);
  const document = JSON.parse(source.subarray(20, 20 + length));
  const data = source.subarray(20 + length);
  // Keep the actual skin, vertices and morphs. Images are unnecessary for CPU projection.
  for (const { primitives } of document.meshes) {
    for (const primitive of primitives) delete primitive.material;
  }
  for (const key of ['images', 'textures', 'samplers', 'materials', 'extensionsUsed', 'extensionsRequired']) delete document[key];
  const json = Buffer.from(JSON.stringify(document));
  const paddedLength = Math.ceil(json.length / 4) * 4;
  const glb = Buffer.alloc(20 + paddedLength + data.length, 0x20);
  source.copy(glb, 0, 0, 20);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(paddedLength, 12);
  json.copy(glb, 20);
  data.copy(glb, 20 + paddedLength);
  return loader.parseAsync(glb.buffer, '');
}

const cast = await Promise.all(manifest.cast.map(async member => {
  const asset = await untexturedGLB(member.file);
  const clip = asset.animations.find(animation => animation.name === member.clip);
  const reference = asset.scene.getObjectByName(member.facingBone);
  assert.ok(reference, `${member.file} contains ${member.facingBone}`);
  const group = new Group();
  group.position.fromArray(member.position);
  group.add(asset.scene);
  const meshes = [];
  group.traverse(object => { if (object instanceof Mesh && object.visible) meshes.push(object); });
  const pose = bindClip(asset, member.clip, member.offset, end, member.name);
  const trajectory = buildFocusTrajectory(asset.scene, reference, clip, member.offset, end, group.position);
  trajectory.framing = await buildFocusFraming(group, pose, trajectory, end);
  const causal = new Float32Array(trajectory.raw.length);
  const alpha = 1 - Math.exp(-1 / (trajectory.rate * 0.40));
  causal.set(trajectory.raw.subarray(0, 2));
  for (let i = 2; i < causal.length; ++i) causal[i] = causal[i - 2] + alpha * (trajectory.raw[i] - causal[i - 2]);
  const tracks = Object.fromEntries(clip.tracks.filter(track => track.name.startsWith(`${reference.name}.`))
    .map(track => [track.name.split('.').at(-1), track.createInterpolant()]));
  return { member, trajectory, causal, tracks, group, pose, meshes };
}));

const percentile = (values, probability) => values.toSorted((a, b) => a - b)[Math.floor((values.length - 1) * probability)];
const metric = values => ({ p95: percentile(values, 0.95), max: Math.max(...values) });
const delta = (a, b) => Math.hypot(...a.map((value, i) => value - b[i]));
const rows = [['mode', 'aspect', 'zoom', 'actor', 's', 'x', 'y', 'z', 'vx', 'vy', 'vz', 'speed', 'acceleration', 'jerk', 'angularSpeed', 'actorScreenX', 'actorScreenY', 'hipYSpeed', 'hipAngularSpeed'].join(',')];
const results = [];

function projectActor(actor, seconds, camera, inset) {
  actor.pose(seconds);
  actor.group.updateMatrixWorld(true);
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const mesh of actor.meshes) {
    for (let vertex = 0; vertex < mesh.geometry.attributes.position.count; vertex++) {
      mesh.getVertexPosition(vertex, point).applyMatrix4(mesh.matrixWorld).project(camera);
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      bottom = Math.min(bottom, point.y);
      top = Math.max(top, point.y);
    }
  }
  return { height: (top - bottom) / (2 * (1 - inset)), edge: Math.max(-left, right, (inset - bottom) / (1 - inset),
    (top - inset) / (1 - inset)) };
}

for (const mode of modes) {
  const trajectories = cast.map(({ trajectory, causal }) => mode === 'causal' ? { ...trajectory, positions: causal } : trajectory);
  for (const [width, height, zoom] of [[390, 844, 1], [568, 320, 1], [844, 390, 1], [390, 844, 2.15], [844, 390, 2.15]]) {
    for (const [index, actor] of cast.entries()) {
      const director = new CameraDirector(manifest.view, trajectories);
      const inset = height > width ? 63 : 59;
      director.resize(width, height, inset);
      director.focus(index);
      director.enlarge(Math.log(zoom));
      for (let i = 0; i < 240; ++i) director.update(1 / rate, 0);
      const orientation = new Quaternion();
      let previousHipY = actor.tracks.position.evaluate(0)[1];
      let previousRotation = orientation.clone().fromArray(actor.tracks.quaternion.evaluate(0));
      let previous = director.snapshot();
      let previousAcceleration = [0, 0, 0];
      const speed = [], acceleration = [], jerk = [], rotation = [], screen = [];
      const peaks = [], fullBody = [];
      for (let frame = 1; frame <= Math.ceil(end * rate); ++frame) {
        const seconds = Math.min(end, frame / rate);
        director.update(1 / rate, seconds);
        const camera = director.snapshot();
        const derivative = camera.velocity.map((value, axis) => (value - previous.velocity[axis]) * rate);
        const speedNow = Math.hypot(...camera.velocity);
        const accelerationNow = Math.hypot(...derivative);
        const jerkNow = delta(derivative, previousAcceleration) * rate;
        const angularSpeed = Math.hypot(camera.yawRate, camera.pitchRate) * 180 / Math.PI;
        readFocusPosition(actor.trajectory, seconds, point, actor.trajectory.raw).y = manifest.view.target[1] - 0.13;
        point.project(director.camera);
        const hipY = actor.tracks.position.evaluate(Math.max(0, seconds - actor.member.offset))[1];
        orientation.fromArray(actor.tracks.quaternion.evaluate(Math.max(0, seconds - actor.member.offset)));
        const hipYSpeed = Math.abs(hipY - previousHipY) * rate;
        const hipAngularSpeed = previousRotation.angleTo(orientation) * rate * 180 / Math.PI;
        speed.push(speedNow);
        acceleration.push(accelerationNow);
        jerk.push(jerkNow);
        rotation.push(angularSpeed);
        screen.push(Math.abs(point.x));
        peaks.push({ seconds, hipYSpeed, hipAngularSpeed, speed: speedNow, angularSpeed, screenX: point.x });
        previous = camera;
        previousAcceleration = derivative;
        previousHipY = hipY;
        previousRotation.copy(orientation);
        rows.push([mode, `${width}x${height}`, zoom, actor.member.file, seconds, ...camera.position, ...camera.velocity, speedNow,
          accelerationNow, jerkNow, angularSpeed, point.x, point.y, hipYSpeed, hipAngularSpeed]
          .map(value => typeof value === 'number' ? value.toFixed(5) : value).join(','));
        if (mode === 'baked' && zoom === 1 && (frame % 8 === 0 || frame % 15 === 0)) {
          fullBody.push({ seconds, ...projectActor(actor, seconds, director.camera, inset / height) });
        }
      }
      const strongest = (field) => peaks.toSorted((a, b) => b[field] - a[field])[0];
      const framing = fullBody.length ? { samples: fullBody.length, medianHeight: percentile(fullBody.map(pose => pose.height), 0.5),
        worst: fullBody.toSorted((a, b) => b.edge - a.edge)[0], outside: fullBody.filter(pose => pose.edge > 1).length } : undefined;
      results.push({ mode, actor: actor.member.name, width, height, zoom, framing, speed: metric(speed), acceleration: metric(acceleration),
        jerk: metric(jerk), angularSpeed: metric(rotation), screenX: metric(screen), outside: screen.filter(value => value > 1).length,
        strongestVertical: strongest('hipYSpeed'), strongestTurn: strongest('hipAngularSpeed') });
      assert.ok(Math.max(...acceleration) <= 5.51, 'tracking acceleration bound');
      assert.ok(Math.max(...rotation) < 12, 'tracking angular stability');
      assert.ok(screen.every(value => value < 0.90), 'composition reference stays inside the viewport');
      if (framing) {
        assert.ok(framing.worst.edge < 1.01, `${actor.member.name} exceeds the full-body frame at ${width}×${height}`);
        if (width > height) assert.ok(framing.medianHeight >= 0.85 && framing.medianHeight <= 0.90,
          `${actor.member.name} should fill 85–90% of the usable landscape height`);
      }
    }
  }
}

function exercise(fps) {
  const director = new CameraDirector(manifest.view, cast.map(actor => actor.trajectory));
  director.resize(390, 844);
  const samples = [];
  for (let i = 0; i < 8 * fps; i++) {
    const time = i / fps;
    if (i === fps) director.look(0.20, 0.046);
    if (i === 2 * fps) director.enlarge(0.35);
    if (i === 3 * fps) director.focus(0);
    if (i === 4 * fps) director.focus(4);
    if (i === 5 * fps) director.focus(2);
    director.update(1 / fps, time + 66, time >= 1 && time < 2 ? 0.58 : 0, time >= 1 && time < 2 ? -0.72 : 0);
    if (i % fps === fps - 1) samples.push(director.snapshot());
  }
  return samples;
}

const baseline = exercise(120);
const frameRate = [20, 30, 60, 90].map(fps => {
  const samples = exercise(fps);
  const position = Math.max(...samples.map((frame, i) => delta(frame.position, baseline[i].position)));
  const angle = Math.max(...samples.map((frame, i) => Math.abs(frame.yaw - baseline[i].yaw)));
  assert.ok(position < 0.03 && angle < 0.005, 'camera must be consistent across supported frame rates');
  assert.ok(Math.hypot(...samples[2].velocity) < 0.01 && Math.abs(samples[1].yawRate) < 0.01, 'release must settle');
  return { fps, position, angle };
});

await mkdir(output, { recursive: true });
await writeFile(join(output, 'camera-curves.csv'), rows.join('\n') + '\n');
const comparison = Object.fromEntries(modes.map(mode => {
  const runs = results.filter(run => run.mode === mode);
  return [mode, Object.fromEntries(['speed', 'acceleration', 'jerk', 'angularSpeed', 'screenX'].map(key =>
    [key, { worstP95: Math.max(...runs.map(run => run[key].p95)), peak: Math.max(...runs.map(run => run[key].max)) }]))];
}));
await writeFile(join(output, 'camera-report.json'), JSON.stringify({ end, rate, frameRate, comparison, results }, null, 2) + '\n');
console.log(JSON.stringify({ end, frameRate, comparison, framing: results.filter(run => run.framing).map(({ actor, width, height, framing }) =>
  ({ actor, width, height, ...framing })) }, null, 2));
