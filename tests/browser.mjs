import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { once } from 'node:events';
import test from 'node:test';
import { launchBrowser } from '../tools/browser.mjs';
import { createConcertServer } from '../tools/serve-concert.mjs';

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

async function mockMarkerCamera(page) {
  // Inject only video frames. The deployed MindAR worker matches the actual printed marker.
  await page.addInitScript(() => {
    window.testCameraDenied = false;
    window.testMarkerVisible = true;
    window.testMarkerOffset = 0;
    window.transportEvents = [];
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { configurable: true, value: async () => {
      if (window.testCameraDenied) throw new DOMException('Camera blocked by test', 'NotAllowedError');
      const marker = new Image();
      marker.src = '/concert-assets/samsa-r1/nightcord-marker.jpg';
      await marker.decode();
      const frames = document.createElement('canvas');
      frames.width = 640;
      frames.height = 480;
      const context = frames.getContext('2d');
      const paint = () => {
        context.fillStyle = '#2a2a2e';
        context.fillRect(0, 0, 640, 480);
        if (window.testMarkerVisible) context.drawImage(marker, 130 + window.testMarkerOffset, 50, 380, 380);
      };
      paint();
      const stream = frames.captureStream(24);
      const frameTimer = setInterval(() => {
        if (stream.active) paint();
        else clearInterval(frameTimer);
      }, 40);
      return stream;
    } });
  });
}

async function dispatchTouch(page, canvas) {
  const cdp = await page.context().newCDPSession(page);
  const bounds = await canvas.boundingBox();
  const center = { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2 - 30) };
  const point = (dx, dy, id) => ({ x: center.x + dx, y: center.y + dy, id });
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async rotate() {
      await touch('touchStart', [point(0, 0, 0)]);
      await touch('touchMove', [point(54, 19, 0)]);
      await touch('touchEnd', []);
    },
    async pinch() {
      await touch('touchStart', [point(-26, 0, 0), point(26, 0, 1)]);
      await touch('touchMove', [point(-67, 9, 0), point(77, 9, 1)]);
      await touch('touchEnd', []);
    },
  };
}

const elapsed = page => page.locator('#audio').evaluate(audio => audio.currentTime);

async function seekTo(page, seconds) {
  await page.locator('#seek').evaluate((seek, value) => {
    seek.value = String(value);
    seek.dispatchEvent(new Event('input', { bubbles: true }));
  }, seconds);
  await page.waitForFunction(value => {
    const audio = document.querySelector('audio');
    return !audio.seeking && Math.abs(audio.currentTime - value) < 0.04;
  }, seconds);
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
  await page.goto(external ?? origin);
  await page.locator('#status[data-state="entry"]').waitFor({ state: 'attached', timeout: 45000 });
  assert.deepEqual([...downloaded].sort(), ['ena.glb', 'kanade.glb', 'mafuyu.glb', 'miku.glb', 'mizuki.glb', 'stage.glb']);
  assert.deepEqual(await page.locator('#cast option').allTextContents(), ['角色机位', ...manifest.cast.map(actor => actor.name)]);
  const canvas = page.locator('#stage');
  const gesture = await dispatchTouch(page, canvas);
  const capture = async () => {
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    return createHash('sha256').update(await canvas.screenshot()).digest('hex');
  };

  await t.test('one entry gesture, camera retry and a three-second silent opening', async () => {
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
    const overhead = await capture();
    await page.waitForSelector('#status[data-state="playing"]', { state: 'attached' });
    const arcTime = await page.evaluate(() => window.testAdmissionTimes.live - window.testAdmissionTimes.opening);
    assert.ok(arcTime >= 2950, `opening must finish before playback starts, got ${arcTime} ms`);
    await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.22);
    await page.locator('#play').tap();
    assert.notEqual(await capture(), overhead);
  });

  await t.test('portrait, landscape, cast focus, orbit, zoom, joystick and seek', async () => {
    await page.locator('#credits').tap();
    await page.locator('#credits-sheet[open]').waitFor();
    await page.locator('#credits-sheet button').tap();
    const front = await capture();
    await gesture.rotate();
    const rotated = await capture();
    assert.notEqual(rotated, front);
    await gesture.pinch();
    assert.notEqual(await capture(), rotated);
    await page.locator('#cast').selectOption('2');
    await page.waitForSelector('#theater[data-focus="2"]');
    await gesture.rotate();
    await gesture.pinch();
    assert.equal(await page.locator('#theater').getAttribute('data-focus'), '2');
    await page.touchscreen.tap(19, 170);
    await page.touchscreen.tap(19, 170);
    await page.waitForSelector('#theater[data-focus="-1"]');
    await page.locator('#stick').tap();
    const bounds = await page.locator('#joystick').boundingBox();
    const still = await capture();
    await page.mouse.move(bounds.x + bounds.width * 0.75, bounds.y + bounds.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(250);
    await page.mouse.up();
    assert.notEqual(await capture(), still);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.locator('#reset').tap();
    const playButton = await page.locator('#play').boundingBox();
    assert.ok(playButton && playButton.y + playButton.height <= 390);
    await seekTo(page, 4);
    const initial = await capture();
    for (const seconds of [103, 202]) {
      await seekTo(page, seconds);
      assert.notEqual(await capture(), initial);
    }
    if (process.env.SEKAI_SCREENSHOT) await canvas.screenshot({ path: process.env.SEKAI_SCREENSHOT });
    await page.touchscreen.tap(425, 218);
    await page.touchscreen.tap(425, 218);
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
