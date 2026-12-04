import { once } from 'node:events';
import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launchBrowser } from './browser.mjs';
import { createConcertServer } from './serve-concert.mjs';
import { dispatchTouch, mockMarkerCamera } from '../tests/browser-support.mjs';

const ffmpeg = process.env.SEKAI_FFMPEG ?? 'ffmpeg';
const output = resolve(process.argv[2] ?? 'artifacts/camera-direction');
const before = process.argv[3] ?? join(output, 'before');
const after = process.argv[4] ?? 'dist';
const browser = await launchBrowser(['--no-proxy-server']);

async function encode(args) {
  const process = spawn(ffmpeg, ['-hide_banner', '-loglevel', 'warning', '-y', ...args], { stdio: 'inherit' });
  const [code] = await once(process, 'exit');
  if (code !== 0) throw new Error(`FFmpeg exited ${code}`);
}

async function record(label, root) {
  const screen = join(output, `${label}-frames`);
  await mkdir(screen, { recursive: true });
  const server = await createConcertServer(root);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const frames = [];
  const writes = [];
  const audio = page.locator('#audio');
  try {
    await mockMarkerCamera(page);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('#enter').waitFor({ timeout: 45000 });
    const gestures = await dispatchTouch(page, page.locator('canvas#stage'));
    await audio.evaluate(audio => {
      window.cameraVideoAudio = [];
      audio.addEventListener('playing', () => {
        try {
          const recorder = new MediaRecorder(audio.captureStream(), { mimeType: 'audio/webm;codecs=opus' });
          recorder.ondataavailable = event => window.cameraVideoAudio.push(event.data);
          window.cameraVideoAudioStart = Date.now() / 1000;
          recorder.start();
          window.cameraVideoRecorder = recorder;
        } catch (error) { window.cameraVideoAudioError = String(error); }
      }, { once: true });
    });
    const cdp = await page.context().newCDPSession(page);
    cdp.on('Page.screencastFrame', event => {
      const file = `${String(frames.length).padStart(5, '0')}.jpg`;
      frames.push({ file, time: event.metadata.timestamp });
      writes.push(writeFile(join(screen, file), Buffer.from(event.data, 'base64')));
      void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 844, maxHeight: 390 });
    await page.locator('#enter').tap();
    const waitAt = value => page.waitForFunction(time => document.querySelector('#audio').currentTime >= time, value, { timeout: 35000 });
    await page.waitForSelector('#status[data-state="playing"]', { state: 'attached', timeout: 35000 });
    await waitAt(2.5);
    await page.locator('#cast').selectOption('2');
    await waitAt(6);
    await page.locator('#cast').selectOption('0');
    await waitAt(7.3);
    await page.locator('#cast').selectOption('4');
    await waitAt(10.5);
    await gestures.pinch();
    await waitAt(13);
    await gestures.rotate();
    await waitAt(16.2);
    await page.locator('#reset').tap();
    await waitAt(20);
    await cdp.send('Page.stopScreencast');
    const recording = await page.evaluate(async () => {
      const recorder = window.cameraVideoRecorder;
      if (!recorder) return { error: window.cameraVideoAudioError, start: Date.now() / 1000 - 20 };
      await new Promise(resolve => { recorder.onstop = resolve; recorder.stop(); });
      const body = new Blob(window.cameraVideoAudio, { type: recorder.mimeType });
      return { start: window.cameraVideoAudioStart, bytes: Array.from(new Uint8Array(await body.arrayBuffer())) };
    });
    await Promise.all(writes);
    const opening = recording.start - 3.25;
    const take = frames.filter(frame => frame.time >= opening);
    if (take.length < 60) throw new Error(`Too few screencast frames (${take.length}) for ${label}`);
    const sequence = take.flatMap(({ file, time }, index) => [`file '${file}'`,
      `duration ${Math.max(1 / 120, (take[index + 1]?.time ?? time + 1 / 30) - time).toFixed(6)}`]);
    sequence.push(`file '${take.at(-1).file}'`);
    await writeFile(join(screen, 'sequence.txt'), `${sequence.join('\n')}\n`);
    const sound = join(screen, 'audio.webm');
    if (recording.bytes) await writeFile(sound, Buffer.from(recording.bytes));
    const media = recording.bytes ? ['-itsoffset', String(recording.start - take[0].time), '-i', sound, '-c:a', 'aac'] : [];
    await encode(['-f', 'concat', '-safe', '0', '-i', join(screen, 'sequence.txt'), ...media,
      '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '19', '-movflags', '+faststart', join(output, `${label}.mp4`)]);
    console.log(`${label}: ${take.length} recorded frames, ${recording.bytes ? 'recorded stage audio' : recording.error ?? 'silent'}`);
  } finally {
    await page.close();
    await new Promise(resolve => server.close(resolve));
  }
}

try {
  await record('before', before);
  await record('after', after);
  await encode(['-i', join(output, 'before.mp4'), '-i', join(output, 'after.mp4'), '-filter_complex',
    '[0:v][1:v]hstack=shortest=1[comparison]', '-map', '[comparison]', '-map', '1:a?', '-c:a', 'aac',
    '-c:v', 'libx264', '-crf', '19', '-movflags', '+faststart', join(output, 'camera-comparison.mp4')]);
} finally {
  await browser.close();
}
