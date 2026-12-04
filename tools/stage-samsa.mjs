import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { launchBrowser } from './browser.mjs';
import { stageDeck } from './stage-deck.mjs';

const output = process.argv[2];
if (output !== 'dist' && output !== 'public') throw new Error('Usage: node tools/stage-samsa.mjs dist|public');
const root = resolve('assets/local/nightcord/samsa/finishing-secondary');
const destination = resolve(output, 'concert-assets/samsa-r1');
const source = name => resolve(root, 'upload', name);
const evidence = name => readFile(resolve(root, 'evidence', name), 'utf8');
const placement = JSON.parse(await evidence('placement.json'));
const recording = JSON.parse(await evidence('recording-verification.json'));
const castNames = { ena: '东云绘名', mafuyu: '朝比奈真冬', kanade: '宵崎奏', mizuki: '晓山瑞希', miku: '初音未来' };
const cast = placement.models.filter(model => model.clip).map(model => {
  const id = model.file.replace(/\.glb$/, '');
  return { name: castNames[id], file: model.file, clip: model.clip, position: model.position, offset: 0, facingBone: `${id}_hips` };
});
if (cast.length !== 5 || cast.some(member => !member.name)) throw new Error('The final placement data does not contain the Samsa cast.');

async function compileTarget() {
  const marker = await readFile(source(placement.marker));
  const fingerprint = createHash('sha256').update(marker).update('mind-ar@1.2.5').digest('hex');
  const cache = resolve('artifacts/mindar', `${fingerprint}.mind`);
  const cached = await readFile(cache).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  });
  if (cached?.length) return cached;

  console.log('Compiling the A4 target with the local MindAR compiler…');
  const origin = 'http://127.0.0.1:4173';
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.route(`${origin}/**`, async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>Local MindAR compiler</title>' });
      if (path === '/marker.jpg') return route.fulfill({ contentType: 'image/jpeg', body: marker });
      if (!/^\/vendor\/[a-z0-9_.-]+\.js$/i.test(path)) return route.fulfill({ status: 404 });
      const script = await readFile(resolve('node_modules/mind-ar/dist', path.split('/').at(-1)));
      return route.fulfill({ contentType: 'text/javascript', body: script });
    });
    await page.goto(origin);
    const bytes = await page.evaluate(async () => {
      const { Compiler } = await import('/vendor/mindar-image.prod.js');
      const image = new Image();
      image.src = '/marker.jpg';
      await image.decode();
      const compiler = new Compiler();
      await compiler.compileImageTargets([image], () => {});
      return Array.from(new Uint8Array(compiler.exportData()));
    });
    const target = Buffer.from(bytes);
    if (!target.length) throw new Error('MindAR returned an empty target.');
    await mkdir(resolve('artifacts/mindar'), { recursive: true });
    await writeFile(cache, target);
    return target;
  } finally {
    await browser.close();
  }
}

const names = [...cast.map(model => model.file), placement.audio, placement.marker];
const hashes = new Map((await evidence('upload-sha256.txt')).trim().split(/\r?\n/).map(line => line.trim().split(/\s+/).reverse()));
for (const name of [...names, 'stage.glb']) {
  const actual = createHash('sha256').update(await readFile(source(name))).digest('hex');
  if (actual.toLowerCase() !== hashes.get(name)?.toLowerCase()) throw new Error(`Final resource hash mismatch: ${name}`);
}
const [target, deck] = await Promise.all([compileTarget(), stageDeck()]);
await mkdir(destination, { recursive: true });
await Promise.all(names.map(name => copyFile(source(name), resolve(destination, name))));
await writeFile(resolve(destination, 'stage-deck.glb'), deck);
await writeFile(resolve(destination, 'nightcord.mind'), target);
await writeFile(resolve(destination, 'manifest.json'), JSON.stringify({
  version: 1,
  title: 'ザムザ',
  credit: '25時、ナイトコードで。 × KAITO',
  coordinates: 'gltf-y-up-meters',
  provenance: { source: 'Samsa finishing-secondary', terms: 'See the local preview/Credits.md.' },
  duration: recording.source_audio_stream_seconds,
  motionEnd: recording.duration_seconds,
  audio: placement.audio,
  stage: { file: 'stage-deck.glb' },
  cast,
  view: { target: [0, 1.95, -0.4], distance: 11.5, eyeHeight: 1.65 },
  ambient: 0.92,
  lights: [],
  tracking: { target: 'nightcord.mind', marker: placement.marker, width: placement.markerPrintedWidthMetres },
}, null, 2) + '\n');
if (output === 'dist') {
  await copyFile('deploy/sw.js', resolve('dist/sw.js'));
  await copyFile('deploy/edgeone.json', resolve('dist/edgeone.json'));
  await copyFile('deploy/_headers', resolve('dist/_headers'));
}
console.log(`Prepared ${names.length} unchanged performance files, the stage deck and a ${target.length.toLocaleString()}-byte image target in ${destination}.`);
