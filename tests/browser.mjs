import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { once } from 'node:events';
import test from 'node:test';
import { launchBrowser } from '../tools/browser.mjs';
import { createConcertServer } from '../tools/serve-concert.mjs';
import { dispatchTouch, elapsed, mockMarkerCamera, seekTo } from './browser-support.mjs';

const targetRoot = 'concert-assets/samsa-r1';
const external = process.env.SEKAI_TEST_ORIGIN;

async function testOrigin(t) {
  if (external) return new URL(external).origin;
  const server = await createConcertServer('dist');
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test('actual Samsa cast, mobile gestures, and MindAR tracking share one playback clock', { timeout: 170000 }, async t => {
  const manifest = JSON.parse(await readFile(`dist/${targetRoot}/manifest.json`, 'utf8').catch(() => {
    throw new Error('Build the actual performance first with npm run build:concert.');
  }));
  assert.equal(manifest.cast.length, 5);
  assert.ok(manifest.duration > 214 && manifest.motionEnd > manifest.duration);
  const origin = await testOrigin(t);
  const browser = await launchBrowser(['--no-proxy-server']);
  t.after(() => browser.close());

  await t.test('static hosting serves range requests and retains the original asset duration', async () => {
    const response = await fetch(`${origin}/${targetRoot}/samsa-sekai.mp3`, { headers: { Range: 'bytes=8192-9215' } });
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-range'), 'bytes 8192-9215/6005111');
    assert.equal((await response.arrayBuffer()).byteLength, 1024);
  });

  const page = await browser.newPage({ viewport: { width: 412, height: 820 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  t.after(() => page.close());
  const errors = [];
  const outgoing = [];
  const downloaded = new Set();
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (/^https?:/.test(request.url()) && !request.url().startsWith(origin + '/')) outgoing.push(request.url());
    if (request.url().endsWith('.glb')) downloaded.add(new URL(request.url()).pathname.split('/').at(-1));
  });
  await mockMarkerCamera(page);
  await page.addInitScript(() => {
    window.cameraFrames = [];
    window.addEventListener('sekai-camera-frame', event => window.cameraFrames.push(event.detail));
  });
  const address = new URL(external ?? origin);
  address.searchParams.set('cameraDebug', '1');
  await page.goto(address.href);
  await page.locator('#status[data-state="entry"]').waitFor({ state: 'attached', timeout: 45000 });
  assert.deepEqual([...downloaded].sort(), ['ena.glb', 'kanade.glb', 'mafuyu.glb', 'miku.glb', 'mizuki.glb', 'stage-deck.glb']);
  assert.deepEqual(await page.locator('#cast option').allTextContents(), ['角色机位', ...manifest.cast.map(actor => actor.name)]);
  const canvas = page.locator('#stage');
  const gesture = await dispatchTouch(page, canvas);
  const frame = () => page.evaluate(() => window.cameraFrames.at(-1));
  const distance = (a, b) => Math.hypot(...a.position.map((value, i) => value - b.position[i]));
  const settle = () => page.waitForFunction(() => {
    const values = window.cameraFrames.slice(-4);
    return values.length === 4 && values.every(value => Math.hypot(...value.velocity) < 0.025 &&
      Math.hypot(value.yawRate, value.pitchRate) < 0.012);
  });
  const capture = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return createHash('sha256').update(await canvas.screenshot()).digest('hex');
  };

  await t.test('one entry gesture, camera retry and a continuous silent opening', async () => {
    assert.equal(await page.locator('#modes').count(), 0);
    await page.evaluate(() => {
      window.testCameraDenied = true;
      window.testMarkerVisible = false;
      window.testAdmissionTimes = {};
      const theater = document.querySelector('#theater');
      new MutationObserver(() => {
        window.testAdmissionTimes[theater.dataset.admission] ??= performance.now();
      }).observe(theater, { attributes: true, attributeFilter: ['data-admission'] });
    });
    await page.locator('#enter').tap();
    await page.waitForSelector('#status[data-state="camera-error"]', { state: 'attached' });
    assert.ok(!(await page.locator('#play').isEnabled()));
    await page.evaluate(() => { window.testCameraDenied = false; });
    await page.locator('#enter').tap();
    await page.waitForSelector('#tracking[data-state="scanning"]', { timeout: 50000 });
    assert.ok(await elapsed(page) < 0.05);
    await page.evaluate(() => { window.testMarkerVisible = true; });
    await page.waitForSelector('#theater[data-admission="opening"]', { timeout: 35000 });
    assert.ok(await elapsed(page) < 0.05);
    await page.waitForSelector('#status[data-state="playing"]', { state: 'attached' });
    const arcTime = await page.evaluate(() => window.testAdmissionTimes.live - window.testAdmissionTimes.opening);
    assert.ok(arcTime >= 2540, `opening must finish before playback starts, got ${arcTime} ms`);
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.22);
    await page.locator('#play').tap();
    const overhead = await page.evaluate(() => window.cameraFrames[0]);
    const front = await frame();
    assert.ok(overhead.pitch < -1.0 && Math.abs(front.pitch) < 0.09, `pitch ${overhead.pitch} → ${front.pitch}`);
    assert.ok(overhead.position[1] - front.position[1] > 6);
  });

  await t.test('portrait and landscape gestures, simultaneous movement, stable focus and seek', async () => {
    await page.locator('#credits').tap();
    await page.locator('#credits-sheet[open]').waitFor();
    await page.locator('#credits-sheet button').tap();
    const front = await frame();
    await gesture.rotate();
    await page.waitForFunction(yaw => Math.abs(window.cameraFrames.at(-1).yaw - yaw) > 0.10, front.yaw);
    await settle();
    const rotated = await frame();
    assert.ok(distance(rotated, front) < 0.005, 'right drag may only rotate the view');
    assert.ok(Math.abs(rotated.pitch - front.pitch) < 0.075);
    await page.waitForTimeout(280);
    assert.ok(Math.abs((await frame()).yaw - rotated.yaw) < 0.004);
    await gesture.pinch();
    await page.waitForFunction(fov => window.cameraFrames.at(-1).fov < fov - 12, rotated.fov);
    const zoomed = await frame();
    assert.ok(distance(zoomed, rotated) < 0.005 && Math.abs(zoomed.yaw - rotated.yaw) < 0.004);
    await gesture.moveAndLook();
    await settle();
    const travelled = await frame();
    assert.ok(distance(travelled, zoomed) > 0.2 && Math.abs(travelled.yaw - zoomed.yaw) > 0.055);
    assert.ok(!(await page.locator('#joystick').isVisible()));
    const still = await frame();
    await canvas.focus();
    await page.keyboard.down('w');
    await page.waitForTimeout(250);
    await page.keyboard.up('w');
    assert.ok(distance(await frame(), still) > 0.12);
    await gesture.pinch(() => page.locator('#cast').selectOption('2'));
    await page.waitForFunction(() => window.cameraFrames.at(-1).focus === 2);
    await page.waitForFunction(() => window.cameraFrames.at(-1).position[2] < 6.2);
    for (const actor of ['0', '4', '1']) await page.locator('#cast').selectOption(actor);
    await page.waitForFunction(() => window.cameraFrames.at(-1).focus === 1);
    await settle();
    const focused = await frame();
    assert.ok(Math.abs(focused.castScreen[1][0]) < 0.34);
    await gesture.rotate();
    await page.waitForFunction(() => !window.cameraFrames.at(-1).automatic);
    await settle();
    const manuallyFramed = await frame();
    await page.waitForTimeout(650);
    assert.ok(distance(await frame(), manuallyFramed) < 0.02);
    assert.equal(await page.locator('#cast').inputValue(), '1');
    await page.locator('#exit-focus').tap();
    assert.equal(await page.locator('#cast').inputValue(), '-1');
    assert.equal(await page.locator('#gyro').getAttribute('aria-pressed'), 'false');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator('#reset').tap();
    const playButton = await page.locator('#play').boundingBox();
    assert.ok(playButton && playButton.y + playButton.height <= 390);
    for (const [width, height] of [[568, 320], [844, 390]]) {
      await page.setViewportSize({ width, height });
      for (const id of ['play', 'restart', 'seek', 'cast', 'gyro', 'reset', 'toggle-hud']) {
        const bounds = await page.locator(`#${id}`).boundingBox();
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width &&
          bounds.y >= 0 && bounds.y + bounds.height <= height, `${id} fits ${width}×${height}`);
      }
    }
    await seekTo(page, 4);
    const initial = await capture();
    for (const seconds of [103, 202]) {
      await seekTo(page, seconds);
      assert.notEqual(await capture(), initial);
    }
    if (process.env.SEKAI_SCREENSHOT) await canvas.screenshot({ path: process.env.SEKAI_SCREENSHOT });
    await seekTo(page, 4);
    await settle();
    const [projectedX, projectedY] = (await frame()).castScreen[2];
    const x = Math.round((projectedX + 1) * 422);
    const y = Math.round((1 - projectedY) * 195);
    await page.touchscreen.tap(x, y);
    await page.touchscreen.tap(x, y);
    await page.waitForSelector('#theater[data-focus="2"]', { timeout: 4000 });
    await page.touchscreen.tap(18, 167);
    await page.touchscreen.tap(18, 167);
    await page.waitForSelector('#theater[data-focus="-1"]', { timeout: 4000 });
    await page.locator('#toggle-hud').tap();
    assert.equal(await page.locator('#theater').getAttribute('data-clean'), '');
    assert.ok(!(await page.locator('#play').isVisible()));
    await page.locator('#toggle-hud').tap();
    const detected = await page.evaluate(() => document.querySelector('#tracking').dataset.state);
    assert.equal(detected, 'tracking');
    await page.locator('#reset').tap();

    await settle();
  });

  await t.test('AR detects, follows, loses and re-detects the actual target without touching transport', async () => {
    await seekTo(page, 11);
    await page.locator('#play').tap();
    await page.waitForFunction(() => document.querySelector('#audio').currentTime > 11.1);
    await page.evaluate(() => {
      const audio = document.querySelector('#audio');
      for (const type of ['pause', 'seeking', 'ended']) audio.addEventListener(type, () => window.transportEvents.push(type));
    });
    const before = await elapsed(page);
    const arGesture = await dispatchTouch(page, canvas);
    await arGesture.rotate();
    await arGesture.pinch();
    await page.evaluate(() => { window.testMarkerVisible = false; });
    await page.waitForSelector('#tracking[data-state="lost"]', { timeout: 15000 });
    const lostAt = await elapsed(page);
    await arGesture.rotate();
    assert.ok(await elapsed(page) >= lostAt);
    await page.evaluate(() => { window.testMarkerVisible = true; window.testMarkerOffset = 32; });
    await page.waitForSelector('#tracking[data-state="tracking"]', { state: 'attached', timeout: 25000 });
    assert.ok(await elapsed(page) > lostAt);
    assert.equal(await page.locator('#theater').getAttribute('data-admission'), 'live');
    assert.ok(await elapsed(page) > before);
    assert.deepEqual(await page.evaluate(() => window.transportEvents), []);
    assert.equal(await page.locator('#camera').evaluate(video => video.srcObject?.active), true);
    const beforeRotate = await elapsed(page);
    await page.evaluate(() => { window.testCameraPortrait = true; });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('video').videoWidth === 480);
    await page.waitForSelector('#tracking[data-state="tracking"]', { state: 'attached', timeout: 25000 });
    assert.ok(await elapsed(page) >= beforeRotate);
    assert.deepEqual(await page.evaluate(() => window.transportEvents), []);
    await page.locator('#play').tap();
    await page.locator('#restart').tap();
    await page.waitForFunction(() => {
      const audio = document.querySelector('#audio');
      return !audio.paused && audio.currentTime > 0 && audio.currentTime < 2;
    });
    await page.locator('#play').tap();
    await seekTo(page, 213.9);
    await page.locator('#play').tap();
    await page.waitForSelector('#status[data-state="ended"]', { state: 'attached', timeout: 12000 });
    assert.ok(Math.abs(Number(await page.locator('#seek').inputValue()) - manifest.motionEnd) < 0.02);
    assert.deepEqual(outgoing, []);
    assert.deepEqual(errors, []);
  });
  if (process.env.SEKAI_CAMERA_TRACE) {
    const frames = await page.evaluate(() => window.cameraFrames);
    await writeFile(process.env.SEKAI_CAMERA_TRACE, JSON.stringify(frames));
  }
});

test('plays the original 214-second vocal track through without seeking', {
  skip: process.env.SEKAI_FULL_PLAYBACK !== '1', timeout: 255000,
}, async t => {
  const origin = await testOrigin(t);
  const browser = await launchBrowser(['--no-proxy-server']);
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  await mockMarkerCamera(page);
  await page.goto(external ?? origin);
  await page.locator('#enter').tap();
  await page.waitForSelector('#status[data-state="playing"]', { state: 'attached', timeout: 45000 });
  await page.evaluate(() => {
    window.transportEvents = [];
    const audio = document.querySelector('audio');
    for (const type of ['seeking', 'error', 'ended']) audio.addEventListener(type, () => window.transportEvents.push(type));
  });
  const stage = page.locator('#stage');
  const samples = [];
  for (const seconds of [4, 103, 202]) {
    await page.waitForFunction(value => document.querySelector('audio').currentTime >= value, seconds, { timeout: 115000 });
    assert.ok((await elapsed(page)) - seconds < 1);
    samples.push(createHash('sha256').update(await stage.screenshot()).digest('hex'));
  }
  assert.equal(new Set(samples).size, samples.length);
  await page.locator('#status[data-state="ended"]').waitFor({ state: 'attached', timeout: 16000 });
  assert.deepEqual(await page.evaluate(() => window.transportEvents), ['ended']);
});
