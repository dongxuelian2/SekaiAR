import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const [directory, validatorPath = 'gltf-validator'] = process.argv.slice(2);
if (!directory) throw new Error('Supply a delivery directory and an optional validator module path.');
const require = createRequire(import.meta.url);
const validator = require(validatorPath === 'gltf-validator' ? validatorPath : resolve(validatorPath));
const manifest = JSON.parse(await readFile(join(directory, 'placement.json'), 'utf8'));
const expected = new Set(['stage.glb', 'ena.glb', 'mafuyu.glb', 'kanade.glb', 'mizuki.glb', 'miku.glb']);
if (manifest.models.length !== expected.size || manifest.models.some(model => !expected.delete(model.file))) {
  throw new Error('Expected the stage and five distinct cast models in placement.json.');
}
const errors = [];
const caps = {
  model: { bytes: 30_000_000, meshes: 10, triangles: 50_000, joints: 100, morphs: 50, materials: 10, textures: 10, clips: 10 },
  scene: { meshes: 50, triangles: 200_000, joints: 200, morphs: 100, materials: 40, textures: 40, clips: 40 },
};
const blocked = new Set(['KHR_texture_basisu', 'EXT_texture_webp', 'KHR_animation_pointer',
  'KHR_materials_variants', 'KHR_node_visibility']);

function enforce(stats, budget, label) {
  for (const [metric, limit] of Object.entries(budget)) {
    if (stats[metric] > limit) errors.push(label + ' exceeds the ' + metric + ' limit of ' + limit);
  }
}

function glbJson(bytes) {
  if (bytes.length < 28 || bytes.readUInt32LE(0) !== 0x46546c67 ||
      bytes.readUInt32LE(4) !== 2 || bytes.readUInt32LE(8) !== bytes.length ||
      bytes.readUInt32LE(16) !== 0x4e4f534a) throw new Error('Invalid GLB 2 container header.');
  return JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
}

function animationChecks(gltf, model, joints) {
  const clips = gltf.animations ?? [];
  if (clips.length !== (model.clip ? 1 : 0)) {
    errors.push(model.file + ' has an incorrect number of animations.');
    return null;
  }
  if (!model.clip) return null;
  const [clip] = clips;
  const childJoints = new Set([...joints].flatMap(index => gltf.nodes[index].children ?? []));
  const roots = new Set([...joints].filter(joint => !childJoints.has(joint)));
  const inputs = clip.samplers.map(sampler => gltf.accessors[sampler.input]);
  const start = Math.min(...inputs.map(accessor => accessor.min[0]));
  const end = Math.max(...inputs.map(accessor => accessor.max[0]));
  const weightChannels = clip.channels.filter(channel => channel.target.path === 'weights').length;
  const rotationChannels = clip.channels.filter(channel => channel.target.path === 'rotation').length;
  if (clip.name !== model.clip || Math.abs(start) > 1e-4 ||
      Math.abs(end - manifest.duration) > 1 / manifest.fps + 1e-4 || !weightChannels || rotationChannels < 12) {
    errors.push(model.file + ' has incomplete or misaligned body and face animation.');
  }
  if (clip.channels.some(channel => roots.has(channel.target.node))) {
    errors.push(model.file + ' has an animated skin root.');
  }
  return { name: clip.name, start, end, weightChannels, rotationChannels };
}

async function inspect(model) {
  const bytes = await readFile(join(directory, model.file));
  const gltf = glbJson(bytes);
  const nodes = gltf.nodes ?? [];
  const images = gltf.images ?? [];
  const joints = new Set((gltf.skins ?? []).flatMap(skin => skin.joints));
  const stats = {
    bytes: bytes.length, meshes: 0, primitives: 0, triangles: 0, joints: joints.size,
    morphs: 0, materials: (gltf.materials ?? []).length, textures: images.length,
    clips: (gltf.animations ?? []).length,
  };
  for (const mesh of gltf.meshes ?? []) {
    stats.meshes++;
    stats.primitives += mesh.primitives.length;
    stats.morphs += Math.max(...mesh.primitives.map(primitive => primitive.targets?.length ?? 0));
    for (const primitive of mesh.primitives) {
      const count = gltf.accessors[primitive.indices ?? primitive.attributes.POSITION].count;
      if ((primitive.mode ?? 4) !== 4 || primitive.attributes.JOINTS_1 !== undefined) {
        errors.push(model.file + ' contains non-triangle geometry or excess bone influences.');
      }
      stats.triangles += count / 3;
    }
  }
  const names = [...joints].map(index => nodes[index].name);
  if (names.some(name => !/^[A-Za-z0-9_-]+$/.test(name ?? '') || /(^|_)root$/i.test(name)) ||
      new Set(names).size !== names.length ||
      nodes.some(node => (node.scale ?? []).some(scale => scale <= 0))) {
    errors.push(model.file + ' has invalid joint names or node scales.');
  }
  if (images.some(image => image.bufferView === undefined ||
      !['image/png', 'image/jpeg'].includes(image.mimeType)) ||
      (gltf.extensionsUsed ?? []).some(extension => blocked.has(extension))) {
    errors.push(model.file + ' uses external or unsupported textures or extensions.');
  }
  const standard = await validator.validateBytes(new Uint8Array(bytes), { uri: model.file, maxIssues: 60 });
  if (standard.issues.numErrors) {
    errors.push(...standard.issues.messages.filter(message => message.severity === 0)
      .map(message => [model.file, message.pointer, message.code, message.message].join(' ')));
  }
  const imageInfo = (standard.info?.resources ?? []).filter(resource => resource.image)
    .map(resource => resource.image);
  if (imageInfo.some(({ width, height }) => [width, height].some(size =>
    size > 2048 || size < 1 || (size & (size - 1)) !== 0))) {
    errors.push(model.file + ' has a nonconforming texture dimension.');
  }
  enforce(stats, caps.model, model.file);
  return {
    file: model.file, ...stats, animation: animationChecks(gltf, model, joints), imageInfo,
    validator: { errors: standard.issues.numErrors, warnings: standard.issues.numWarnings },
  };
}

const files = await Promise.all(manifest.models.map(inspect));
const totals = Object.fromEntries(Object.keys(caps.scene)
  .map(metric => [metric, files.reduce((sum, file) => sum + file[metric], 0)]));
enforce(totals, caps.scene, 'Scene');
console.log(JSON.stringify({ files, totals, errors }, null, 2));
if (errors.length) process.exitCode = 1;
