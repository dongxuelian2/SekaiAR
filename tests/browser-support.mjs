export async function mockMarkerCamera(page) {
  // Inject only video frames. The deployed MindAR worker matches the actual printed marker.
  await page.addInitScript(() => {
    window.testCameraDenied = false;
    window.testMarkerVisible = true;
    window.testMarkerOffset = 0;
    window.testCameraPortrait = false;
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
        const [width, height] = window.testCameraPortrait ? [480, 640] : [640, 480];
        if (frames.width !== width || frames.height !== height) {
          frames.width = width;
          frames.height = height;
        }
        context.fillStyle = '#2a2a2e';
        context.fillRect(0, 0, width, height);
        if (window.testMarkerVisible) context.drawImage(marker, (width - 380) / 2 + window.testMarkerOffset, (height - 380) / 2, 380, 380);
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

export async function dispatchTouch(page, canvas) {
  const cdp = await page.context().newCDPSession(page);
  const bounds = await canvas.boundingBox();
  const center = { x: Math.round(bounds.x + bounds.width * 0.61), y: Math.round(bounds.y + bounds.height / 2 - 12) };
  const point = (dx, dy, id) => ({ x: center.x + dx, y: center.y + dy, id });
  const touch = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async rotate(dx = 54, dy = 19) {
      await touch('touchStart', [point(0, 0, 0)]);
      await touch('touchMove', [point(dx, dy, 0)]);
      await touch('touchEnd', []);
    },
    async pinch(during) {
      await touch('touchStart', [point(-26, 0, 0), point(26, 0, 1)]);
      await touch('touchMove', [point(-67, 9, 0), point(77, 9, 1)]);
      await during?.();
      await touch('touchEnd', []);
    },
    async moveAndLook() {
      const stick = { x: Math.round(bounds.width * 0.12), y: Math.round(bounds.height * 0.66), id: 0 };
      const forward = { ...stick, y: stick.y - 34 };
      await touch('touchStart', [stick]);
      await touch('touchMove', [forward]);
      await touch('touchStart', [forward, point(0, 0, 1)]);
      await touch('touchMove', [forward, point(35, 0, 1)]);
      await page.waitForTimeout(330);
      await touch('touchEnd', []);
    },
  };
}

export const elapsed = page => page.locator('#audio').evaluate(audio => audio.currentTime);

export async function seekTo(page, seconds) {
  await page.locator('#seek').evaluate((seek, value) => {
    seek.value = String(value);
    seek.dispatchEvent(new Event('input', { bubbles: true }));
  }, seconds);
  await page.waitForFunction(value => {
    const audio = document.querySelector('audio');
    return !audio.seeking && Math.abs(audio.currentTime - value) < 0.04;
  }, seconds);
}

