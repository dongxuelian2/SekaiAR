import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const source = new URL('../assets/local/nightcord/stages/tevy-concert-stage-v1-portable.glb', import.meta.url);
const sourceHash = '734b58526b8adad0ff69250b4e9452244642cb826500d4c5bdfe4bee448e59c7';

function chunk(type, bytes, padding) {
  const length = Math.ceil(bytes.length / 4) * 4;
  const result = Buffer.alloc(8 + length, padding);
  result.writeUInt32LE(length);
  result.write(type, 4);
  bytes.copy(result, 8);
  return result;
}

export async function stageDeck() {
  const glb = await readFile(source);
  if (createHash('sha256').update(glb).digest('hex') !== sourceHash) {
    throw new Error('Expected the verified portable tevy Concert Stage v1 asset.');
  }
  const jsonEnd = 20 + glb.readUInt32LE(12);
  const original = JSON.parse(glb.toString('utf8', 20, jsonEnd));
  const bin = glb.subarray(jsonEnd + 8);
  const deck = original.nodes.find(node => node.name === 'concert-stage_deck');
  const [primitive] = original.meshes[deck.mesh].primitives;
  const bufferViews = [];
  const accessors = [];
  const viewIndexes = new Map();
  const parts = [];
  let length = 0;

  function copyView(index) {
    if (viewIndexes.has(index)) return viewIndexes.get(index);
    const view = original.bufferViews[index];
    const start = view.byteOffset ?? 0;
    const padding = (4 - length % 4) % 4;
    parts.push(Buffer.alloc(padding), bin.subarray(start, start + view.byteLength));
    length += padding;
    const result = bufferViews.length;
    bufferViews.push({ ...view, byteOffset: length });
    length += view.byteLength;
    viewIndexes.set(index, result);
    return result;
  }

  function copyAccessor(index) {
    const accessor = original.accessors[index];
    const result = accessors.length;
    accessors.push({ ...accessor, bufferView: copyView(accessor.bufferView) });
    return result;
  }

  // Match the existing classroom stage scale, expressed in glTF Y-up axes.
  const scale = [0.49, 0.50, 0.52];
  const attributes = Object.fromEntries(Object.entries(primitive.attributes)
    .map(([name, index]) => [name, copyAccessor(index)]));
  const model = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: deck.name, mesh: 0, translation: deck.translation.map((value, axis) => value * scale[axis]),
      scale: deck.scale.map((value, axis) => value * scale[axis]) }],
    meshes: [{ name: deck.name, primitives: [{ ...primitive, material: 0, attributes, indices: copyAccessor(primitive.indices) }] }],
    materials: [original.materials[primitive.material]],
    samplers: original.samplers,
    textures: original.textures,
    images: original.images.map(image => ({ ...image, bufferView: copyView(image.bufferView) })),
    accessors,
    bufferViews,
    buffers: [{ byteLength: length }],
  };
  const json = chunk('JSON', Buffer.from(JSON.stringify(model)), 0x20);
  const data = chunk('BIN\0', Buffer.concat(parts, length), 0);
  const header = Buffer.alloc(12);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + json.length + data.length, 8);
  return Buffer.concat([header, json, data]);
}
