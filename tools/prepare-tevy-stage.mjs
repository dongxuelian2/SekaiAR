import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { crc32, deflateSync } from 'node:zlib';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const sourceSha = '9ea5cbb4c0d51f316931eef7646b10818a2f9d6f2970d8c3369b306b68332157';
const meshopt = 'EXT_meshopt_compression';
const basisu = 'KHR_texture_basisu';
const rgba32 = 13;

async function loadBasis() {
  const js = new URL(import.meta.resolve('three/addons/libs/basis/basis_transcoder.js'));
  const exports = {};
  const module = { exports };
  runInNewContext(await readFile(js, 'utf8'), {
    module, exports, require: createRequire(js),
    __filename: fileURLToPath(js), __dirname: fileURLToPath(new URL('.', js)),
    process, console, TextDecoder, TextEncoder, URL, setTimeout, clearTimeout,
  });
  const basis = await module.exports({ wasmBinary: await readFile(new URL('basis_transcoder.wasm', js)) });
  basis.initializeBasis();
  return basis;
}

function pngChunk(type, data) {
  const chunk = Buffer.alloc(12 + data.length);
  chunk.writeUInt32BE(data.length);
  chunk.write(type, 4);
  data.copy(chunk, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 8 + data.length)), 8 + data.length);
  return chunk;
}

function pngFromKtx2(basis, bytes) {
  const file = new basis.KTX2File(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  try {
    const width = file.getWidth();
    const height = file.getHeight();
    if (!file.isValid() || !width || !height || !file.startTranscoding()) {
      throw new Error('Failed to initialize a stage texture');
    }
    const pixels = Buffer.alloc(file.getImageTranscodedSizeInBytes(0, 0, 0, rgba32));
    if (pixels.length !== width * height * 4 ||
        !file.transcodeImage(pixels, 0, 0, 0, rgba32, 0, -1, -1)) {
      throw new Error('Failed to decode a stage texture to RGBA');
    }

    const header = Buffer.alloc(13);
    header.writeUInt32BE(width);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = 6;
    const stride = width * 4;
    const scanlines = Buffer.alloc(height * (stride + 1));
    for (let row = 0; row < height; row++) {
      pixels.copy(scanlines, row * (stride + 1) + 1, row * stride, (row + 1) * stride);
    }
    return Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'),
      pngChunk('IHDR', header),
      pngChunk('IDAT', deflateSync(scanlines)),
      pngChunk('IEND', Buffer.alloc(0)),
    ]);
  } finally {
    file.close();
    file.delete();
  }
}

function glbChunk(type, data, pad) {
  const paddedLength = Math.ceil(data.length / 4) * 4;
  const chunk = Buffer.alloc(8 + paddedLength, pad);
  chunk.writeUInt32LE(paddedLength);
  chunk.write(type, 4);
  data.copy(chunk, 8);
  return chunk;
}

async function main() {
  const [source, destination, extra] = process.argv.slice(2);
  if (!source || !destination || extra || resolve(source) === resolve(destination)) {
    throw new Error('Usage: node tools/prepare-tevy-stage.mjs source.glb output.glb');
  }
  const input = await readFile(source);
  if (createHash('sha256').update(input).digest('hex') !== sourceSha) {
    throw new Error('Expected the verified tevy Concert Stage v1 LOD0 release');
  }

  const jsonEnd = 20 + input.readUInt32LE(12);
  const gltf = JSON.parse(input.toString('utf8', 20, jsonEnd));
  const sourceBin = input.subarray(jsonEnd + 8);
  const basis = await loadBasis();
  await MeshoptDecoder.ready;
  const parts = [];
  let length = 0;

  const ktxImages = new Set(gltf.images.filter(image => image.mimeType === 'image/ktx2')
    .map(image => image.bufferView));
  for (const [index, view] of gltf.bufferViews.entries()) {
    const compressed = view.extensions?.[meshopt];
    let data;
    if (compressed) {
      const begin = compressed.byteOffset ?? 0;
      const packed = sourceBin.subarray(begin, begin + compressed.byteLength);
      data = Buffer.alloc(compressed.count * compressed.byteStride);
      MeshoptDecoder.decodeGltfBuffer(
        data, compressed.count, compressed.byteStride, packed, compressed.mode, compressed.filter,
      );
      delete view.extensions[meshopt];
      if (!Object.keys(view.extensions).length) delete view.extensions;
    } else {
      const begin = view.byteOffset ?? 0;
      data = sourceBin.subarray(begin, begin + view.byteLength);
      if (ktxImages.has(index)) data = pngFromKtx2(basis, data);
    }

    const padding = (4 - length % 4) % 4;
    if (padding) parts.push(Buffer.alloc(padding));
    length += padding;
    view.buffer = 0;
    view.byteOffset = length;
    view.byteLength = data.length;
    parts.push(data);
    length += data.length;
  }

  for (const image of gltf.images) {
    if (ktxImages.has(image.bufferView)) image.mimeType = 'image/png';
  }
  for (const texture of gltf.textures) {
    if (!texture.extensions?.[basisu]) continue;
    texture.source = texture.extensions[basisu].source;
    delete texture.extensions[basisu];
    if (!Object.keys(texture.extensions).length) delete texture.extensions;
  }
  gltf.buffers = [{ byteLength: length }];
  for (const key of ['extensionsUsed', 'extensionsRequired']) {
    gltf[key] = gltf[key].filter(extension => extension !== meshopt && extension !== basisu);
  }

  const json = glbChunk('JSON', Buffer.from(JSON.stringify(gltf)), 0x20);
  const bin = glbChunk('BIN\0', Buffer.concat(parts, length), 0);
  const header = Buffer.alloc(12);
  header.write('glTF');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(header.length + json.length + bin.length, 8);
  const result = Buffer.concat([header, json, bin]);
  await writeFile(destination, result, { flag: 'wx' });
  const sha = createHash('sha256').update(result).digest('hex');
  console.log(`Decoded ${ktxImages.size} textures and expanded meshopt buffer views. SHA-256 ${sha}`);
}

await main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
