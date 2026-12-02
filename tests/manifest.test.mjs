import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AnimationClip, Group, NumberKeyframeTrack, VectorKeyframeTrack,
} from 'three';
import { checkClipDuration, parseManifest, sampleLight } from '../src/manifest.ts';
import { bindClip } from '../src/show.ts';

const data = {
  version: 1,
  title: 'Test data',
  credit: 'Test',
  coordinates: 'gltf-y-up-meters',
  provenance: { source: 'Generated', terms: 'Original test data' },
  duration: 90,
  audio: 'tracks/test.wav',
  stage: { file: 'stage.glb' },
  cast: [{ name: 'Animation test', file: 'test.glb', clip: 'take' }],
  view: { target: [0, 1, 0], distance: 7, eyeHeight: 1.65 },
};

test('manifest requires complete package references and ordered light cues', () => {
  assert.equal(parseManifest(data).cast[0].offset, 0);
  for (const audio of ['../game.ogg', '//example.com/game.ogg', 'bad%2Ffile.wav', 'video.mp4']) {
    assert.throws(() => parseManifest({ ...data, audio }), /audio/);
  }
  assert.throws(() => parseManifest({ ...data, cast: [] }), /cast/);
  assert.throws(() => parseManifest({
    ...data,
    lights: [{ name: 'test', keys: [[10, 2], [10, 4]] }],
  }), /递增/);
  assert.throws(() => checkClipDuration(89.9, 0, 90, 'Test'), /至少需要/);
  checkClipDuration(70, 20, 90, 'Test');
});

test('one sample can seek skeletal and morph tracks to the end and back without wrapping', () => {
  const root = new Group();
  root.name = 'Root';
  root.morphTargetInfluences = [0];
  const clip = new AnimationClip('take', 90, [
    new VectorKeyframeTrack('Root.position', [0, 90], [0, 0, 0, 90, 0, 0]),
    new NumberKeyframeTrack('Root.morphTargetInfluences', [0, 90], [0, 1]),
  ]);
  const sample = bindClip({ scene: root, animations: [clip] }, 'take', 0, 90, 'Test');
  for (const seconds of [0, 45, 90, 10, 0]) {
    sample(seconds);
    assert.equal(root.position.x, seconds);
    assert.equal(root.morphTargetInfluences[0], seconds / 90);
  }
});

test('light intensity can be sampled in any order', () => {
  const keys = [[5, 0], [10, 2], [20, 1]];
  assert.deepEqual([0, 7.5, 25, 15, 10].map(time => sampleLight(keys, time)), [0, 1, 1, 1.5, 2]);
});
