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
const enter = select<HTMLButtonElement>('enter');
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
  enter.hidden = true;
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
  const track = show.manifest.tracking;
  if (!track) throw new Error('演出包缺少图像识别数据');
  let openingAt: number | undefined;
  let introStarted = false;
  let opened = false;
  const stateLabels: Record<TrackingState, string> = {
    starting: '正在启动摄像头', scanning: '对准 A4 识别图的中央方图', tracking: '', lost: '识别图暂时离开画面，演出继续',
  };
  const imageAR = new ImageAR(video, canvas, new URL(track.target, manifestURL), track.width, state => {
    showHint(stateLabels[state], state);
    if (state === 'tracking' || state === 'lost') viewer.setPhysicalTracking(state === 'tracking');
    if (state === 'tracking' && !introStarted) {
      introStarted = true;
      openingAt = performance.now();
      viewer.applyProjection();
      viewer.opening(0);
      theater.dataset.admission = 'opening';
      setStatus('opening', '开场运镜');
    }
  });
  const viewer = new Viewer(canvas, show.manifest.view, show.actors, show.performance, imageAR.camera, index => {
    cast.value = String(index);
    theater.dataset.focus = String(index);
  });
  for (const [index, actor] of show.actors.entries()) cast.add(new Option(actor.name, String(index)));
  viewer.setEnabled(false);
  show.scene.add(imageAR.anchor);
  imageAR.viewLayer.add(show.performance);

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
  let audioContext: AudioContext | undefined;
  let output: GainNode | undefined;
  let unlocking: Promise<void> | undefined;
  const end = Math.max(audio.duration, show.manifest.motionEnd ?? audio.duration);

  function showEntry(title: string, info: string, label: string) {
    select('notice-title').textContent = title;
    select('notice-info').textContent = info;
    loading.hidden = select('reload').hidden = true;
    enter.textContent = label;
    enter.hidden = enter.disabled = false;
    notice.hidden = false;
  }

  async function unlockAudio() {
    // Prime the same media element on the entry gesture. The gain stays silent during scanning.
    if (!audioContext) {
      const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Context) {
        try {
          audioContext = new Context();
          output = audioContext.createGain();
          output.gain.value = 0;
          audioContext.createMediaElementSource(audio).connect(output).connect(audioContext.destination);
        } catch {
          output = undefined;
          if (audioContext) void audioContext.close().catch(() => {});
          audioContext = undefined;
        }
      }
    }
    if (audioContext) void audioContext.resume().catch(() => {});
    else audio.muted = true;
    const timeout = window.setTimeout(() => audio.pause(), 1600);
    try {
      await audio.play();
    } catch {
      // Some WebViews still require an explicit playback gesture after tracking starts.
    } finally {
      window.clearTimeout(timeout);
      audio.pause();
      if (audio.currentTime > 0) audio.currentTime = 0;
      audio.muted = false;
    }
  }

  function displayJoystick() {
    joystick.hidden = !opened || stick.getAttribute('aria-pressed') !== 'true';
    if (joystick.hidden) resetJoystick();
  }

  function currentTime(now: number) {
    if (tailStarted !== undefined) return Math.min(end, tailPosition + (now - tailStarted) / 1000);
    return audio.ended ? tailPosition : audio.currentTime;
  }

  function updateTransport() {
    if (!opened) return;
    const running = !audio.paused || tailStarted !== undefined;
    const finished = audio.ended && tailPosition >= end && !running;
    play.textContent = finished ? '重播' : running ? '暂停' : '播放';
    setStatus(finished ? 'ended' : running ? 'playing' : 'ready', finished ? '播放结束' : running ? '演出中' : '可以播放');
  }

  async function resume(fromStart = false, offerGesture = false) {
    if (!opened) return;
    if (!fromStart && audio.ended && tailPosition < end) {
      tailStarted = performance.now();
      updateTransport();
      return;
    }
    tailStarted = undefined;
    tailPosition = audio.duration;
    if (fromStart || audio.ended) audio.currentTime = 0;
    try {
      if (audioContext && audioContext.state !== 'running') {
        if (offerGesture) throw new Error('Audio requires activation');
        void audioContext.resume().catch(() => {});
      }
      if (output) output.gain.value = 1;
      await audio.play();
      if (theater.dataset.admission === 'sound') {
        notice.hidden = true;
        theater.dataset.admission = 'live';
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      theater.dataset.admission = 'sound';
      showEntry('准备开演', '点一下开启本场演出的声音。', '开启声音');
    }
  }

  async function admit() {
    enter.disabled = true;
    if (theater.dataset.admission === 'sound') {
      await resume();
      enter.disabled = false;
      return;
    }
    notice.hidden = true;
    theater.dataset.admission = opened ? 'live' : 'scanning';
    if (!opened && !unlocking) unlocking = unlockAudio();
    try {
      await imageAR.start();
      bufferSizeDirty = true;
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError';
      showHint('');
      showEntry('需要摄像头', denied ? '请在微信或系统设置中允许相机访问，再重试。' :
        error instanceof Error ? error.message : '请允许使用摄像头后重试。', '重新入场');
      if (!opened) setStatus('camera-error', '摄像头无法启动');
    }
  }

  async function startConcert() {
    await unlocking;
    opened = true;
    theater.dataset.admission = 'live';
    viewer.setEnabled(true);
    play.disabled = restart.disabled = reset.disabled = seek.disabled = cast.disabled = stick.disabled = gyro.disabled = false;
    updateTransport();
    await resume(true, true);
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
      const ratio = Math.min(devicePixelRatio, 1.15) * quality;
      renderer.setDrawingBufferSize(width, height, ratio);
      imageAR.resize(width, height);
      viewer.applyProjection();
      bufferSizeDirty = false;
    }
    if (openingAt !== undefined) {
      const progress = Math.min(1, Math.max(0, (now - openingAt) / 3000));
      viewer.opening(progress);
      if (progress === 1) {
        openingAt = undefined;
        theater.dataset.admission = 'starting-song';
        void startConcert();
      }
    }
    const seconds = opened ? currentTime(now) : 0;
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
    const delta = Math.min(0.05, elapsed / 1000);
    viewer.update(delta);
    imageAR.update(delta, viewer.camera);
    renderer.render(show.scene, imageAR.camera);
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
    showHint('正在恢复三维画面。');
  });
  canvas.addEventListener('webglcontextrestored', () => { renderLost = false; bufferSizeDirty = true; showHint(''); });
  window.addEventListener('pagehide', () => imageAR.stop());
  window.addEventListener('pageshow', event => {
    if (event.persisted) showEntry('继续观演', '重新开启摄像头，恢复舞台定位。', '继续观演');
  });
  enter.addEventListener('click', () => void admit());
  cast.addEventListener('change', () => viewer.focusActor(Number(cast.value)));
  reset.addEventListener('click', () => viewer.reset());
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
    if (hidden) { resetJoystick(); hide.blur(); }
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && theater.hasAttribute('data-clean')) hide.click();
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
  showEntry('准备入场', '允许相机后，对准 A4 识别图。', '进入演出');
  theater.dataset.admission = 'entry';
  canvas.hidden = false;
  setStatus('entry', '等待入场');
  requestAnimationFrame(render);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {});
  }
}

void start().catch(showError);
