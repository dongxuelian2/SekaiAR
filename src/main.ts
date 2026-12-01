import { Color, PCFShadowMap, WebGLRenderer } from 'three';
import { loadShow } from './show.ts';
import { Viewer, type CameraMode, type Preset } from './viewer.ts';
import './style.css';

const canvas = document.querySelector<HTMLCanvasElement>('#stage')!;
const audio = document.querySelector<HTMLAudioElement>('#audio')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const seek = document.querySelector<HTMLInputElement>('#seek')!;
const time = document.querySelector<HTMLOutputElement>('#time')!;
const notice = document.querySelector<HTMLDivElement>('#notice')!;
const reload = document.querySelector<HTMLButtonElement>('#reload')!;
const status = document.querySelector<HTMLDivElement>('#status')!;
const modes = document.querySelector<HTMLFieldSetElement>('#camera-modes')!;
const presets = document.querySelector<HTMLFieldSetElement>('#camera-presets')!;
const modeButtons = modes.querySelectorAll<HTMLButtonElement>('button');
const cameraHelp = document.querySelector<HTMLParagraphElement>('#camera-help')!;
const manifestURL = new URL('concert-assets/idsmile/manifest.json', document.baseURI);

const modeHelp: Record<CameraMode, string> = {
  orbit: '左键拖动旋转，右键拖动平移，滚轮缩放。',
  fly: '拖动改变朝向，W A S D 移动，Q / E 下降或上升。',
  walk: '拖动改变朝向，W A S D 在固定眼高移动。',
};

function setStatus(state: string, label: string) {
  status.dataset.state = state;
  status.textContent = label;
}

function formatTime(seconds: number) {
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

function showError(error: unknown, loading: boolean) {
  const message = error instanceof Error ? error.message : String(error);
  canvas.hidden = true;
  notice.hidden = false;
  notice.querySelector('#notice-title')!.textContent = loading ? '演出包无法加载' : '播放中断';
  notice.querySelector('#notice-info')!.textContent = loading
    ? `${message}。请检查本地 concert-assets/idsmile/manifest.json 及其引用文件。`
    : message;
  reload.hidden = false;
  play.disabled = restart.disabled = seek.disabled = modes.disabled = presets.disabled = true;
  setStatus('error', loading ? '演出资源不可用' : '播放中断');
  audio.pause();
}

reload.addEventListener('click', () => location.reload());

async function start() {
  const show = await loadShow(manifestURL, audio);
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true });
  } catch (error) {
    throw new Error('浏览器无法创建 WebGL 2 渲染环境', { cause: error });
  }
  renderer.setClearColor(new Color('#100a18'));
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const viewer = new Viewer(canvas, show.manifest.view);

  let frame = 0;
  let previousFrame = performance.now();
  let lastSample = -1;
  let lastWidth = 0;
  let lastHeight = 0;

  function setMode(mode: CameraMode) {
    viewer.setMode(mode);
    for (const button of modeButtons) {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    }
    cameraHelp.textContent = modeHelp[mode];
  }

  function updateTransport() {
    if (status.dataset.state === 'error') return;
    play.textContent = audio.ended ? '重播' : audio.paused ? '播放' : '暂停';
    if (audio.ended) setStatus('ended', '播放结束');
    else if (!audio.paused) setStatus('playing', '演出中');
    else setStatus('ready', audio.currentTime === 0 ? '可以播放' : '已暂停');
  }

  async function resume(fromStart = false) {
    if (fromStart || audio.ended) audio.currentTime = 0;
    try {
      await audio.play();
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setStatus('blocked', '浏览器未能开始播放');
      }
    }
  }

  function render(now: number) {
    frame = requestAnimationFrame(render);
    const delta = Math.min(0.05, (now - previousFrame) / 1000);
    previousFrame = now;
    viewer.update(delta);
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width && height && (width !== lastWidth || height !== lastHeight)) {
      lastWidth = width;
      lastHeight = height;
      renderer.setSize(width, height, false);
      viewer.camera.aspect = width / height;
      viewer.camera.updateProjectionMatrix();
    }
    const seconds = audio.currentTime;
    if (seconds !== lastSample) {
      lastSample = seconds;
      show.sample(seconds);
      seek.value = String(seconds);
      const label = `${formatTime(seconds)} / ${formatTime(audio.duration)}`;
      if (time.value !== label) time.value = label;
    }
    renderer.render(show.scene, viewer.camera);
  }

  document.querySelector('#title')!.textContent = show.manifest.title;
  document.querySelector('#credit')!.textContent = show.manifest.credit;
  play.addEventListener('click', () => {
    if (audio.paused || audio.ended) void resume();
    else audio.pause();
  });
  restart.addEventListener('click', () => void resume(true));
  seek.addEventListener('input', () => { audio.currentTime = seek.valueAsNumber; });
  for (const event of ['play', 'playing', 'pause', 'ended', 'seeked']) {
    audio.addEventListener(event, updateTransport);
  }
  audio.addEventListener('waiting', () => {
    if (!audio.paused && status.dataset.state !== 'error') setStatus('loading', '音频缓冲中');
  });
  audio.addEventListener('error', () => {
    cancelAnimationFrame(frame);
    showError(new Error('无法继续读取音频文件。'), false);
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    cancelAnimationFrame(frame);
    showError(new Error('WebGL 渲染环境已断开。'), false);
  });
  for (const button of modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode as CameraMode));
  }
  for (const button of presets.querySelectorAll<HTMLButtonElement>('button')) {
    button.addEventListener('click', () => {
      viewer.preset(button.dataset.view as Preset);
      setMode('orbit');
    });
  }

  seek.max = String(audio.duration);
  play.disabled = restart.disabled = seek.disabled = modes.disabled = presets.disabled = false;
  notice.hidden = true;
  canvas.hidden = false;
  updateTransport();
  frame = requestAnimationFrame(render);
}

void start().catch(error => showError(error, true));
