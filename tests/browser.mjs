import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { createFixture, duration } from './fixture.mjs';

const origin = 'http://127.0.0.1:4173/';
const assetRoot = '/concert-assets/idsmile/';
const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.wav': 'audio/wav',
};

async function pageFor(browser, resources = new Map()) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 850 } });
  await page.route(origin + '**', async route => {
    const path = new URL(route.request().url()).pathname;
    const file = path === '/' ? '/index.html' : path;
    const body = file.startsWith(assetRoot)
      ? resources.get(file.slice(assetRoot.length))
      : await readFile(new URL('../dist' + file, import.meta.url)).catch(() => undefined);
    if (!body) return route.fulfill({ status: 404, body: 'File missing' });
    const contentType = contentTypes[file.slice(file.lastIndexOf('.'))] ?? 'application/octet-stream';
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '');
    if (range && file.endsWith('.wav')) {
      const start = Number(range[1]);
      const end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1);
      return route.fulfill({
        status: 206,
        contentType,
        headers: { 'content-range': `bytes ${start}-${end}/${body.length}`, 'accept-ranges': 'bytes' },
        body: body.subarray(start, end + 1),
      });
    }
    return route.fulfill({ status: 200, contentType, body });
  });
  await page.goto(origin);
  return page;
}

test('production desktop player keeps audio and independent WebGL camerawork in sync', { timeout: 85000 }, async t => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  t.after(() => browser.close());

  await t.test('missing package produces a visible, actionable error', async () => {
    const page = await pageFor(browser);
    try {
      await page.locator('#status[data-state="error"]').waitFor();
      assert.match(await page.locator('#notice-info').textContent(), /manifest\.json/);
      assert.equal(await page.locator('#play').isDisabled(), true);
      assert.equal(await page.locator('#stage').isHidden(), true);
    } finally {
      await page.close();
    }
  });

  await t.test('render, seek, pause, move the camera, replay from start and reach the end', async () => {
    const page = await pageFor(browser, await createFixture());
    const exceptions = [];
    page.on('pageerror', error => exceptions.push(error.message));
    const getTime = () => page.locator('audio').evaluate(audio => audio.currentTime);
    const canvas = page.locator('#stage');
    const capture = async () => {
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      return createHash('sha256').update(await canvas.screenshot()).digest('hex');
    };
    try {
      await canvas.waitFor({ timeout: 15000 });
      const front = await capture();
      const play = page.locator('#play');
      await play.click();
      await page.waitForFunction(() => document.querySelector('audio').currentTime >= 0.3);
      await play.click();
      const pausedAt = await getTime();
      const pausedFront = await capture();
      for (const preset of ['side', 'back', 'near', 'top']) {
        await page.locator(`[data-view="${preset}"]`).click();
        assert.notDeepEqual(await capture(), pausedFront);
        assert.equal(await getTime(), pausedAt);
      }
      await page.locator('[data-view="front"]').click();
      const box = await canvas.boundingBox();
      const center = [box.x + box.width / 2, box.y + box.height / 2];
      for (const button of ['left', 'right']) {
        const before = await capture();
        await page.mouse.move(...center);
        await page.mouse.down({ button });
        await page.mouse.move(center[0] + 50, center[1] + 30, { steps: 3 });
        await page.mouse.up({ button });
        assert.notDeepEqual(await capture(), before);
      }
      const beforeZoom = await capture();
      await page.mouse.wheel(0, -175);
      assert.notDeepEqual(await capture(), beforeZoom);
      assert.equal(await getTime(), pausedAt);
      await page.locator('[data-view="front"]').click();
      const beforeFly = await capture();
      await page.locator('[data-mode="fly"]').click();
      await page.keyboard.down('KeyD');
      await page.waitForTimeout(230);
      await page.keyboard.up('KeyD');
      assert.notDeepEqual(await capture(), beforeFly);
      await page.locator('[data-mode="walk"]').click();
      const beforeWalk = await capture();
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(230);
      await page.keyboard.up('KeyW');
      assert.notDeepEqual(await capture(), beforeWalk);
      assert.equal(await getTime(), pausedAt);

      await page.locator('[data-view="front"]').click();
      const seek = async seconds => {
        await page.locator('#seek').evaluate((slider, value) => {
          slider.value = String(value);
          slider.dispatchEvent(new Event('input', { bubbles: true }));
        }, seconds);
        await page.waitForFunction(value => {
          const audio = document.querySelector('audio');
          return !audio.seeking && Math.abs(audio.currentTime - value) < 0.02;
        }, seconds);
      };
      await seek(1.6);
      assert.notDeepEqual(await capture(), front);
      await seek(0);
      assert.deepEqual(await capture(), front);
      await page.locator('#restart').click();
      await page.waitForFunction(() => document.querySelector('audio').currentTime >= 0.25);
      await page.locator('[data-view="back"]').click();
      await page.locator('#status[data-state="ended"]').waitFor();
      assert.ok(Math.abs(await getTime() - duration) < 0.05);
      assert.equal(await play.textContent(), '重播');
      await play.click();
      await page.waitForFunction(() => {
        const audio = document.querySelector('audio');
        return !audio.paused && audio.currentTime > 0 && audio.currentTime < 1.5;
      });
      assert.deepEqual(exceptions, []);
    } finally {
      await page.close();
    }
  });
});
