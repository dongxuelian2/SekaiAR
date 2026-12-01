import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { checkClipDuration, parseManifest } from '../src/manifest.ts';

async function checkFile(root, file) {
  const path = await realpath(resolve(root, file));
  const fromRoot = relative(root, path);
  if (fromRoot === '..' || fromRoot.startsWith('..' + sep) || isAbsolute(fromRoot)) {
    throw new Error(`${file} points outside the concert package`);
  }
  const info = await stat(path);
  if (!info.isFile() || info.size === 0) throw new Error(`${file} is empty or is not a file`);
  return path;
}

async function checkModel(root, file, duration, animation) {
  const path = await checkFile(root, file);
  const data = await readFile(path);
  if (data.length < 20 || data.toString('ascii', 0, 4) !== 'glTF' ||
      data.readUInt32LE(4) !== 2 || data.readUInt32LE(8) !== data.length ||
      data.toString('ascii', 16, 20) !== 'JSON') {
    throw new Error(`${file} does not have a valid GLB 2 header`);
  }
  const jsonEnd = 20 + data.readUInt32LE(12);
  if (jsonEnd > data.length) throw new Error(`${file} has an incomplete JSON chunk`);
  const gltf = JSON.parse(data.toString('utf8', 20, jsonEnd));
  const resources = [...(gltf.buffers ?? []), ...(gltf.images ?? [])];
  if (resources.some(({ uri }) => uri && !uri.startsWith('data:'))) {
    throw new Error(`${file} contains an external buffer or image`);
  }
  if (!animation) return;
  const matches = gltf.animations?.filter(({ name }) => name === animation.clip) ?? [];
  if (matches.length !== 1 || !matches[0].channels?.length) {
    throw new Error(`${file} requires a single nonempty animation named ${animation.clip}`);
  }
  const endTimes = matches[0].samplers.map(({ input }) => gltf.accessors[input]?.max?.[0]);
  checkClipDuration(Math.max(...endTimes), animation.offset, duration, file);
}

async function main() {
  if (process.argv.length !== 3) throw new Error('Usage: npm run check:concert -- path/to/package');
  const root = await realpath(process.argv[2]);
  const manifestFile = await checkFile(root, 'manifest.json');
  const manifest = parseManifest(JSON.parse(await readFile(manifestFile, 'utf8')));
  await checkFile(root, manifest.audio);
  await checkModel(root, manifest.stage.file, manifest.duration, manifest.stage.animation);
  for (const member of manifest.cast) await checkModel(root, member.file, manifest.duration, member);
  console.log(`${manifest.title} · ${manifest.cast.length} animated models · ${manifest.duration} s`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
