import { ACESFilmicToneMapping, WebGLRenderer } from 'three';
import { ImageAR, type TrackingState } from './ar.ts';
import { loadShow } from './show.ts';
import { Viewer } from './viewer.ts';
import './style.css';

const select = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const theater = select('theater');
const canvas = select<HTMLCanvasElement>('stage');
const video = select<HTMLVideoElement>('camera');
const audio = select<HTMLAudioElement>('audio');
const play = select<HTMLButtonElement>('play');
const restart = select<HTMLButtonElement>('restart');
const seek = select<HTMLInputElement>('seek');
const time = select<HTMLOutputElement>('time');
const status = select('status');
const notice = select('notice');
const loading = select<HTMLProgressElement>('loading');
const free = select<HTMLButtonElement>('free');
const ar = select<HTMLButtonElement>('ar');
const cast = select<HTMLSelectElement>('cast');
const stick = select<HTMLButtonElement>('stick');
const gyro = select<HTMLButtonElement>('gyro');
const reset = select<HTMLButtonElement>('reset');
const joystick = select('joystick');
const tracking = select('tracking');
const scanFrame = select('scan-frame');
const manifestURL = new URL('concert-assets/samsa-r1/manifest.json', document.baseURI);

function setStatus(state: string, label: string) {
  status.dataset.state = state;
  status.textContent = label;
}

function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function showHint(message: string, state = '') {
  tracking.dataset.state = state;
  tracking.textContent = message;
  tracking.hidden = !message;
  scanFrame.hidden = state !== 'scanning' && state !== 'lost';
}

function showError(error: unknown) {
  notice.hidden = false;
  loading.hidden = true;
  select('reload').hidden = false;
  select('notice-title').textContent = '演出资源不可用';
  select('notice-info').textContent = `${error instanceof Error ? error.message : String(error)}。请检查演出部署包。`;
  setStatus('error', '演出资源不可用');
}

select('reload').addEventListener('click', () => location.reload());
const creditsButton = select<HTMLButtonElement>('credits');
const creditsSheet = select<HTMLDialogElement>('credits-sheet');
creditsButton.hidden = typeof creditsSheet.showModal !== 'function';
creditsButton.addEventListener('click', () => creditsSheet.showModal());
const fullscreen = select<HTMLButtonElement>('fullscreen');
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.addEventListener('click', async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await theater.requestFullscreen();
  } catch {
    showHint('当前浏览器不允许网页全屏。');
  }
});

async function start() {
  const show = await loadShow(manifestURL, audio, fraction => { loading.value = fraction; });
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: false, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.23;
  const viewer = new Viewer(canvas, show.manifest.view, show.actors, index => {
    cast.value = String(index);
    theater.dataset.focus = String(index);
  });
  for (const [index, actor] of show.actors.entries()) cast.add(new Option(actor.name, String(index)));
  const track = show.manifest.tracking;
  const stateLabels: Record<TrackingState, string> = {
    starting: '正在启动摄像头', scanning: '对准 A4 识别图的中央方图', tracking: '', lost: '识别图暂时离开画面，演出继续',
  };
  const imageAR = track && new ImageAR(video, canvas, new URL(track.target, manifestURL), track.width,
    state => showHint(stateLabels[state], state));
  if (imageAR) show.scene.add(imageAR.anchor);

  let mode: 'free' | 'ar' = 'free';
  let modeRequest = 0;
  let previousFrame = 0;
  let lastSample = -1;
  let width = 0;
  let height = 0;
  let quality = 1;
  let qualityAt = 0;
  let frameCost = 16.7;
  let bufferSizeDirty = true;
  let tailStarted: number | undefined;
  let tailPosition = audio.duration;
  let renderLost = false;
  const end = Math.max(audio.duration, show.manifest.motionEnd ?? audio.duration);

  function setMode(next: 'free' | 'ar') {
    const request = ++modeRequest;
    mode = next;
    theater.dataset.mode = mode;
    free.setAttribute('aria-pressed', String(mode === 'free'));
    ar.setAttribute('aria-pressed', String(mode === 'ar'));
    select('free-tools').hidden = mode === 'ar';
    displayJoystick();
    viewer.setEnabled(mode === 'free');
    bufferSizeDirty = true;
    if (mode === 'free' || !imageAR) {
      imageAR?.stop();
      show.scene.add(show.performance);
      showHint('');
      return;
    }
    imageAR.stage.add(show.performance);
    void imageAR.start().catch(error => {
      if (request !== modeRequest) return;
      setMode('free');
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      showHint(denied ? '摄像头未获准，可继续自由观演。' : `AR 启动失败。${error instanceof Error ? error.message : ''}`, 'error');
    });
  }

  function displayJoystick() {
    joystick.hidden = mode === 'ar' || stick.getAttribute('aria-pressed') !== 'true';
    if (joystick.hidden) resetJoystick();
  }

  function currentTime(now: number) {
    if (tailStarted !== undefined) return Math.min(end, tailPosition + (now - tailStarted) / 1000);
    return audio.ended ? tailPosition : audio.currentTime;
  }

  function updateTransport() {
    const running = !audio.paused || tailStarted !== undefined;
    const finished = audio.ended && tailPosition >= end && !running;
    play.textContent = finished ? '重播' : running ? '暂停' : '播放';
    setStatus(finished ? 'ended' : running ? 'playing' : 'ready', finished ? '播放结束' : running ? '演出中' : '可以播放');
  }

  async function resume(fromStart = false) {
    if (!fromStart && audio.ended && tailPosition < end) {
      tailStarted = performance.now();
      updateTransport();
      return;
    }
    tailStarted = undefined;
    tailPosition = audio.duration;
    if (fromStart || audio.ended) audio.currentTime = 0;
    try {
      await audio.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) showHint('浏览器未能开始播放，请再次点击播放。');
    }
  }

  function render(now: number) {
    requestAnimationFrame(render);
    if (renderLost) return;
    const elapsed = Math.min(95, now - (previousFrame || now));
    previousFrame = now;
    frameCost += (elapsed - frameCost) * 0.045;
    if (now - qualityAt > 1800) {
      const next = frameCost > 37 ? Math.max(0.6, quality - 0.12) : frameCost < 22 ? Math.min(1, quality + 0.1) : quality;
      if (quality !== next) bufferSizeDirty = true;
      quality = next;
      qualityAt = now;
    }
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    if (nextWidth && nextHeight && (bufferSizeDirty || width !== nextWidth || height !== nextHeight)) {
      width = nextWidth;
      height = nextHeight;
      const ratio = Math.min(devicePixelRatio, mode === 'ar' ? 1.15 : 1.65) * quality;
      renderer.setDrawingBufferSize(width, height, ratio);
      viewer.camera.aspect = width / height;
      viewer.camera.fov = Math.min(87, Math.max(48, 2 * Math.atan(Math.tan(24 * Math.PI / 180) / viewer.camera.aspect) * 180 / Math.PI));
      viewer.camera.updateProjectionMatrix();
      imageAR?.resize(width, height);
      bufferSizeDirty = false;
    }
    const seconds = currentTime(now);
    if (seconds !== lastSample) {
      lastSample = seconds;
      show.sample(seconds);
      seek.value = String(seconds);
      const label = `${formatTime(seconds)} / ${formatTime(end)}`;
      if (time.value !== label) time.value = label;
    }
    if (tailStarted !== undefined && seconds >= end) {
      tailPosition = end;
      tailStarted = undefined;
      updateTransport();
    }
    viewer.update(Math.min(0.05, elapsed / 1000));
    imageAR?.update(now);
    renderer.render(show.scene, mode === 'ar' && imageAR ? imageAR.camera : viewer.camera);
  }

  play.addEventListener('click', () => {
    if (tailStarted !== undefined) {
      tailPosition = currentTime(performance.now());
      tailStarted = undefined;
      updateTransport();
    } else if (audio.paused || audio.ended) void resume();
    else audio.pause();
  });
  restart.addEventListener('click', () => void resume(true));
  seek.addEventListener('input', () => {
    const target = seek.valueAsNumber;
    const running = !audio.paused || tailStarted !== undefined;
    tailStarted = undefined;
    tailPosition = Math.max(audio.duration, target);
    audio.currentTime = Math.min(audio.duration, target);
    if (running && target < audio.duration && audio.paused) void resume();
  });
  for (const event of ['play', 'playing', 'pause', 'seeked']) audio.addEventListener(event, updateTransport);
  audio.addEventListener('ended', () => {
    if (tailPosition < end) tailStarted = performance.now();
    updateTransport();
  });
  audio.addEventListener('error', () => showError(new Error('无法继续读取音频')));
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    renderLost = true;
    setMode('free');
    showHint('正在恢复三维画面。');
  });
  canvas.addEventListener('webglcontextrestored', () => { renderLost = false; bufferSizeDirty = true; showHint(''); });
  window.addEventListener('pagehide', () => setMode('free'));
  free.addEventListener('click', () => { if (mode !== 'free') setMode('free'); });
  ar.addEventListener('click', () => { if (mode !== 'ar') setMode('ar'); });
  cast.addEventListener('change', () => viewer.focusActor(Number(cast.value)));
  reset.addEventListener('click', () => { if (mode === 'ar') imageAR?.resetStage(); else viewer.reset(); });
  stick.addEventListener('click', () => {
    stick.setAttribute('aria-pressed', String(stick.getAttribute('aria-pressed') !== 'true'));
    displayJoystick();
  });
  gyro.addEventListener('click', async () => {
    gyro.disabled = true;
    try { gyro.setAttribute('aria-pressed', String(await viewer.setGyro(gyro.getAttribute('aria-pressed') !== 'true'))); }
    catch (error) { showHint(error instanceof Error ? error.message : '无法使用方向传感器。'); }
    finally { gyro.disabled = false; }
  });
  const hide = select('toggle-hud');
  hide.addEventListener('click', () => {
    const hidden = theater.toggleAttribute('data-clean');
    hide.textContent = hidden ? '显示控制' : '隐藏';
    hide.setAttribute('aria-label', hidden ? '显示控制' : '隐藏控制');
    hide.setAttribute('aria-pressed', String(hidden));
    if (hidden) resetJoystick();
  });

  let joystickPointer: number | undefined;
  const thumb = joystick.querySelector('span')!;
  function moveJoystick(event: PointerEvent) {
    if (event.pointerId !== joystickPointer) return;
    const rect = joystick.getBoundingClientRect();
    const range = rect.width * 0.34;
    const x = (event.clientX - rect.left - rect.width / 2) / range;
    const y = (event.clientY - rect.top - rect.height / 2) / range;
    const magnitude = Math.max(1, Math.hypot(x, y));
    viewer.move(x / magnitude, y / magnitude);
    thumb.style.transform = `translate(-50%, -50%) translate(${x / magnitude * range}px, ${y / magnitude * range}px)`;
  }
  function resetJoystick() {
    joystickPointer = undefined;
    viewer.move(0, 0);
    thumb.style.transform = '';
  }
  joystick.addEventListener('pointerdown', event => {
    if (joystickPointer !== undefined || event.button !== 0) return;
    joystickPointer = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    moveJoystick(event);
  });
  joystick.addEventListener('pointermove', moveJoystick);
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    joystick.addEventListener(event, event => { if (event.pointerId === joystickPointer) resetJoystick(); });
  }

  select('title').textContent = show.manifest.title;
  select('credit').textContent = show.manifest.credit;
  seek.max = String(end);
  play.disabled = restart.disabled = reset.disabled = seek.disabled = cast.disabled = stick.disabled = gyro.disabled = false;
  select<HTMLFieldSetElement>('modes').disabled = false;
  ar.disabled = !imageAR;
  notice.hidden = true;
  canvas.hidden = false;
  updateTransport();
  requestAnimationFrame(render);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {});
  }
}

void start().catch(showError);
