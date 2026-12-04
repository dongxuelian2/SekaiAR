import { ACESFilmicToneMapping, Vector3, WebGLRenderer } from 'three';
import { ImageAR, type TrackingState } from './ar.ts';
import { loadShow } from './show.ts';
import { Viewer } from './viewer.ts';
import { readFocusPosition } from './focus-trajectory.ts';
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
const gyro = select<HTMLButtonElement>('gyro');
const exitFocus = select<HTMLButtonElement>('exit-focus');
const reset = select<HTMLButtonElement>('reset');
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
  scanFrame.hidden = state !== 'scanning';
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
  let hintTimer: number | undefined;
  let openingProgress = 0;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stateLabels: Record<TrackingState, string> = {
    starting: '正在启动摄像头', scanning: '对准 A4 识别图的中央方图', tracking: '', lost: '暂未识别到舞台图 · 演出继续',
  };
  const imageAR = new ImageAR(video, canvas, new URL(track.target, manifestURL), track.width, state => {
    clearTimeout(hintTimer);
    if (state === 'lost') {
      tracking.dataset.state = state;
      hintTimer = window.setTimeout(() => {
        showHint(stateLabels[state], state);
        hintTimer = window.setTimeout(() => { tracking.hidden = true; }, 2000);
      }, 650);
    } else showHint(stateLabels[state], state);
    if (state === 'tracking' && !introStarted) {
      introStarted = true;
      openingAt = performance.now();
      viewer.director.opening(0);
      theater.dataset.admission = 'opening';
      setStatus('opening', '开场运镜');
    }
  });
  const viewer = new Viewer(canvas, select('joystick'), show.manifest.view, show.actors, imageAR.camera, index => {
    cast.value = String(index);
    theater.dataset.focus = String(index);
    exitFocus.hidden = index < 0;
  });
  gyro.hidden = !window.DeviceOrientationEvent;
  gyro.addEventListener('click', async () => {
    gyro.disabled = true;
    const requested = gyro.getAttribute('aria-pressed') !== 'true';
    const active = await viewer.setMotionControls(requested);
    gyro.setAttribute('aria-pressed', String(active));
    gyro.disabled = false;
    if (requested && !active) {
      clearTimeout(hintTimer);
      tracking.textContent = '当前浏览器无法使用手机角度';
      tracking.hidden = false;
      hintTimer = window.setTimeout(() => { tracking.hidden = true; }, 2300);
    }
  });
  for (const [index, actor] of show.actors.entries()) cast.add(new Option(actor.name, String(index)));
  viewer.setEnabled(false);
  // Upload the first pose before admission so driver compilation cannot stall the opening shot.
  show.sample(0);
  viewer.director.resize(theater.clientWidth, theater.clientHeight);
  renderer.setDrawingBufferSize(32, 32, 1);
  await renderer.compileAsync(show.scene, viewer.camera);
  renderer.render(show.scene, viewer.camera);
  renderer.getContext().finish();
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
  let cameraProjectionDirty = false;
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
    play.disabled = restart.disabled = reset.disabled = seek.disabled = cast.disabled = gyro.disabled = false;
    updateTransport();
    await resume(true, true);
  }

  function render(now: number) {
    requestAnimationFrame(render);
    const elapsed = now - (previousFrame || now);
    previousFrame = now;
    if (renderLost) return;
    const renderAt = debugCamera ? performance.now() : 0;
    frameCost += (Math.min(95, elapsed) - frameCost) * 0.045;
    if (now - qualityAt > 1800) {
      const next = frameCost > 37 ? Math.max(0.6, quality - 0.12) : frameCost < 22 ? Math.min(1, quality + 0.1) : quality;
      if (quality !== next) bufferSizeDirty = true;
      quality = next;
      qualityAt = now;
    }
    const nextWidth = canvas.clientWidth;
    const nextHeight = canvas.clientHeight;
    const viewportChanged = width !== nextWidth || height !== nextHeight;
    if (nextWidth && nextHeight && (bufferSizeDirty || viewportChanged)) {
      width = nextWidth;
      height = nextHeight;
      const ratio = Math.min(devicePixelRatio, 1.15) * quality;
      renderer.setDrawingBufferSize(width, height, ratio);
      viewer.director.resize(width, height);
      bufferSizeDirty = false;
    }
    if (width && height && (viewportChanged || cameraProjectionDirty)) {
      imageAR.resize(width, height);
      cameraProjectionDirty = false;
    }
    if (openingAt !== undefined) {
      openingProgress = Math.min(1, Math.max(0, (now - openingAt) / (reducedMotion ? 850 : 2600)));
      viewer.director.opening(openingProgress);
      if (openingProgress === 1) {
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
    const delta = elapsed / 1000;
    viewer.update(delta, seconds);
    imageAR.update(Math.min(delta, 0.12), viewer.camera, openingProgress);
    renderer.render(show.scene, imageAR.camera);
    if (debugCamera && introStarted) {
      const renderMs = performance.now() - renderAt;
      const castScreen = show.actors.map(({ trajectory }) => {
        readFocusPosition(trajectory, seconds, point, trajectory.raw).y = show.manifest.view.target[1] - 0.13;
        return point.applyMatrix4(show.performance.matrixWorld).project(imageAR.camera).toArray().slice(0, 2);
      });
      window.dispatchEvent(new CustomEvent('sekai-camera-frame', { detail: {
        ...viewer.director.snapshot(), now, seconds, elapsed, renderMs, castScreen, openingProgress, quality,
        tracking: tracking.dataset.state,
      } }));
    }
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
  video.addEventListener('resize', () => { cameraProjectionDirty = true; });
  window.addEventListener('pagehide', () => imageAR.stop());
  window.addEventListener('pageshow', event => {
    if (event.persisted) showEntry('继续观演', '重新开启摄像头，恢复舞台定位。', '继续观演');
  });
  enter.addEventListener('click', () => void admit());
  cast.addEventListener('change', () => viewer.focusActor(Number(cast.value)));
  exitFocus.addEventListener('click', () => viewer.focusActor(-1));
  reset.addEventListener('click', () => viewer.reset());
  const hide = select('toggle-hud');
  hide.addEventListener('click', () => {
    const hidden = theater.toggleAttribute('data-clean');
    hide.textContent = hidden ? '显示' : '隐藏';
    hide.setAttribute('aria-label', hidden ? '显示控制' : '隐藏控制');
    hide.setAttribute('aria-pressed', String(hidden));
    if (hidden) hide.blur();
  });
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && theater.hasAttribute('data-clean')) hide.click();
    else if (event.key === 'Escape' && opened && cast.value !== '-1') viewer.focusActor(-1);
  });

  select('title').textContent = show.manifest.title;
  select('credit').textContent = show.manifest.credit;
  seek.max = String(end);
  showEntry('准备入场', '允许相机后，对准 A4 识别图。入场后，左下拖动移动，右侧拖动转向。', '进入演出');
  theater.dataset.admission = 'entry';
  canvas.hidden = false;
  setStatus('entry', '等待入场');
  const debugCamera = new URLSearchParams(location.search).get('cameraDebug') === '1';
  const point = new Vector3();
  requestAnimationFrame(render);
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register(new URL('sw.js', document.baseURI), { updateViaCache: 'none' }).catch(() => {});
  }
}

void start().catch(showError);
