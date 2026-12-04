import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.argv[2] ?? 'dist';
const output = process.argv[3] ?? 'artifacts/camera-direction/aliyun-patch';

async function sum(path) {
  return createHash('sha256').update(await readFile(join(root, path))).digest('hex');
}

async function listing(folder) {
  return (await readdir(join(root, folder), { withFileTypes: true }))
    .filter(entry => entry.isFile()).map(entry => `${folder}/${entry.name}`).sort();
}

async function checksums(file, files) {
  const rows = await Promise.all(files.map(async path => `${await sum(path)}  ${path}`));
  await writeFile(join(output, file), rows.join('\n') + '\n');
}

const app = ['index.html', 'sw.js', ...await listing('assets')];
const performance = await listing('concert-assets/samsa-r1');
if (performance.length !== 10 || !performance.includes('concert-assets/samsa-r1/stage-deck.glb')) {
  throw new Error('Build the complete Samsa concert before packaging the release.');
}
await mkdir(join(output, 'assets'), { recursive: true });
await Promise.all(app.map(file => copyFile(join(root, file), join(output, file))));
await copyFile('deploy/aliyun-release.sh', join(output, 'aliyun-release.sh'));
await Promise.all([checksums('app.sha256', app), checksums('performance.sha256', performance)]);
console.log(output);
