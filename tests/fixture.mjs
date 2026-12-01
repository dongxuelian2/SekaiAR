import {
  AnimationClip, Bone, BoxGeometry, BufferAttribute, Group, Mesh, MeshBasicMaterial,
  NumberKeyframeTrack, Skeleton, SkinnedMesh, VectorKeyframeTrack,
} from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

export const duration = 3.2;
const manifest = {
  version: 1,
  title: 'Rendering test',
  credit: 'Synthetic test data',
  coordinates: 'gltf-y-up-meters',
  provenance: { source: 'Generated in tests/fixture.mjs', terms: 'Original test data' },
  duration,
  audio: 'test.wav',
  stage: { file: 'stage.glb' },
  cast: [{ name: 'Skinned box', file: 'motion.glb', clip: 'take' }],
  view: { target: [0, 1, 0], distance: 6, eyeHeight: 1.65 },
};

async function glb(scene, animations = []) {
  // The Three.js exporter uses FileReader for its final Blob serialization.
  globalThis.FileReader ??= class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(result => {
        this.result = result;
        this.onloadend();
      });
    }
  };
  return Buffer.from(await new GLTFExporter().parseAsync(scene, { binary: true, animations }));
}

function wav() {
  const rate = 16000;
  const samples = Math.round(duration * rate);
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24);
  bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(samples * 2, 40);
  for (let frame = 0; frame < samples; frame++) {
    bytes.writeInt16LE(Math.round(250 * Math.sin(2 * Math.PI * 440 * frame / rate)), 44 + frame * 2);
  }
  return bytes;
}

export async function createFixture() {
  const stage = new Group();
  const floor = new Mesh(new BoxGeometry(8, 0.2, 6), new MeshBasicMaterial({ color: 0x302850 }));
  floor.position.y = -0.1;
  stage.add(floor);

  const motion = new Group();
  const geometry = new BoxGeometry(0.7, 1.5, 0.4);
  const count = geometry.attributes.position.count;
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint16Array(count * 4), 4));
  const weights = new Float32Array(count * 4);
  for (let index = 0; index < count; index++) weights[index * 4] = 1;
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  const morph = geometry.attributes.position.clone();
  for (let index = 0; index < count; index++) morph.setX(index, morph.getX(index) * 1.8);
  geometry.morphAttributes.position = [morph];

  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial({ color: 0xf09ce5 }));
  mesh.name = 'TestMesh';
  const bone = new Bone();
  bone.name = 'Motion';
  mesh.add(bone);
  mesh.bind(new Skeleton([bone]));
  mesh.position.y = 0.78;
  motion.add(mesh);

  const clip = new AnimationClip('take', duration, [
    new VectorKeyframeTrack('Motion.position', [0, 1.6, duration], [0, 0, 0, 1.4, 0, 0, -1.4, 0, 0]),
    new NumberKeyframeTrack('TestMesh.morphTargetInfluences', [0, 1.6, duration], [0, 1, 0]),
  ]);

  return new Map([
    ['manifest.json', Buffer.from(JSON.stringify(manifest))],
    ['stage.glb', await glb(stage)],
    ['motion.glb', await glb(motion, [clip])],
    ['test.wav', wav()],
  ]);
}
