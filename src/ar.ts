import { Group, Matrix4, PerspectiveCamera } from 'three';
import type { Controller } from 'mind-ar/dist/mindar-image.prod.js';

export type TrackingState = 'starting' | 'scanning' | 'tracking' | 'lost';

export class ImageAR {
  readonly camera = new PerspectiveCamera();
  readonly anchor = new Group();
  readonly stage = new Group();
  private readonly surface = new Group();
  private readonly centering = new Matrix4();
  private readonly touches = new Map<number, { x: number; y: number }>();
  private controller?: Controller;
  private request?: AbortController;
  private data?: Promise<ArrayBuffer>;
  private holdUntil = 0;
  private inputWidth = 0;
  private inputHeight = 0;
  private markerWidth = 0;
  private canInteract = false;

  constructor(private readonly video: HTMLVideoElement, private readonly canvas: HTMLCanvasElement,
    private readonly target: URL, private readonly physicalWidth: number,
    private readonly onState: (state: TrackingState) => void) {
    this.anchor.matrixAutoUpdate = false;
    this.anchor.visible = false;
    this.surface.rotation.x = Math.PI / 2;
    this.surface.add(this.stage);
    this.anchor.add(this.surface);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      canvas.addEventListener(event, this.up);
    }
    video.addEventListener('resize', this.onResize);
  }

  async start() {
    this.stop();
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('此页面需要 HTTPS 和可用的摄像头。可继续自由观演。');
    }
    const request = new AbortController();
    this.request = request;
    this.onState('starting');
    // Ask for the camera directly from the button gesture, before awaiting downloads.
    const cameraRequest = navigator.mediaDevices.getUserMedia({ audio: false, video: {
      facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 },
      frameRate: { ideal: 30, max: 30 },
    } }).then(stream => {
      if (request.signal.aborted) stream.getTracks().forEach(track => track.stop());
      else this.video.srcObject = stream;
      return stream;
    });
    this.data ??= fetch(this.target).then(response => {
      if (!response.ok) throw new Error(`识别数据不可用（HTTP ${response.status}）`);
      return response.arrayBuffer();
    }).catch(error => { this.data = undefined; throw error; });
    try {
      const [{ Controller }, buffer] = await Promise.all([
        import('mind-ar/dist/mindar-image.prod.js'), this.data, cameraRequest,
      ]);
      if (request.signal.aborted) return;
      await this.video.play();
      if (request.signal.aborted) return;
      this.inputWidth = this.video.width = this.video.videoWidth;
      this.inputHeight = this.video.height = this.video.videoHeight;
      if (!this.inputWidth || !this.inputHeight) throw new Error('摄像头没有返回可用画面。');
      const controller = new Controller({ inputWidth: this.inputWidth, inputHeight: this.inputHeight,
        warmupTolerance: 3, missTolerance: 3, onUpdate: update => {
          if (update.type !== 'updateMatrix' || update.targetIndex !== 0 || request.signal.aborted) return;
          if (!update.worldMatrix) {
            this.holdUntil = performance.now() + 350;
            this.onState('lost');
            return;
          }
          this.anchor.matrix.fromArray(update.worldMatrix).multiply(this.centering);
          this.anchor.matrixWorldNeedsUpdate = true;
          if (!this.anchor.visible || this.holdUntil) this.onState('tracking');
          this.holdUntil = 0;
          this.anchor.visible = true;
        },
      });
      this.controller = controller;
      const { dimensions } = controller.addImageTargetsFromBuffer(buffer);
      if (dimensions.length !== 1) throw new Error('识别数据应包含一张舞台图。');
      const [width, height] = dimensions[0];
      this.markerWidth = width;
      this.centering.makeTranslation(width / 2, height / 2, 0);
      this.resetStage();
      this.video.hidden = false;
      this.onResize();
      controller.dummyRun(this.video);
      this.canInteract = true;
      this.onState('scanning');
      controller.processVideo(this.video);
    } catch (error) {
      if (request.signal.aborted) return;
      this.stop();
      throw error;
    }
  }

  stop() {
    this.request?.abort();
    this.request = undefined;
    this.controller?.dispose();
    this.controller = undefined;
    const stream = this.video.srcObject as MediaStream | null;
    stream?.getTracks().forEach(track => track.stop());
    this.video.srcObject = null;
    this.video.hidden = true;
    this.anchor.visible = false;
    this.canInteract = false;
    this.holdUntil = 0;
    this.touches.clear();
  }

  update(now: number) {
    if (this.holdUntil && now >= this.holdUntil) {
      this.anchor.visible = false;
      this.holdUntil = 0;
    }
  }

  resetStage() {
    this.stage.position.set(0, 0, 0);
    this.stage.rotation.set(0, 0, 0);
    this.stage.scale.setScalar(this.stageScale);
  }

  resize(width: number, height: number) {
    if (!this.controller || !this.video.width || !this.video.height || !width || !height) return;
    // Match the CSS object-fit cover crop. MindAR's focal length is in input pixels.
    const pixels = Math.max(width / this.video.width, height / this.video.height);
    const projection = this.controller.getProjectionMatrix();
    const focal = projection[5] * this.inputHeight / 2;
    this.camera.projectionMatrix.fromArray(projection);
    this.camera.projectionMatrix.elements[0] = 2 * focal * pixels / width;
    this.camera.projectionMatrix.elements[5] = 2 * focal * pixels / height;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  private onResize = () => {
    if (!this.controller || !this.video.videoWidth) return;
    this.video.width = this.video.videoWidth;
    this.video.height = this.video.videoHeight;
    this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
  };

  private down = (event: PointerEvent) => {
    if (!this.canInteract || !this.anchor.visible || event.button !== 0 || this.touches.size >= 2) return;
    this.touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.canvas.setPointerCapture(event.pointerId);
  };

  private move = (event: PointerEvent) => {
    const previous = this.touches.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    this.touches.set(event.pointerId, next);
    const other = [...this.touches].find(([id]) => id !== event.pointerId)?.[1];
    if (!other) {
      this.stage.rotation.y += (next.x - previous.x) * 0.009;
      return;
    }
    const before = Math.hypot(previous.x - other.x, previous.y - other.y);
    const after = Math.hypot(next.x - other.x, next.y - other.y);
    const base = this.stageScale;
    if (before > 8 && after > 8) this.stage.scale.setScalar(Math.min(base * 3, Math.max(base * 0.45, this.stage.scale.x * after / before)));
    const pan = this.markerWidth / Math.min(this.canvas.clientWidth, this.canvas.clientHeight) / 2;
    this.stage.position.x += (next.x - previous.x) * pan;
    this.stage.position.z += (next.y - previous.y) * pan;
  };

  private up = (event: PointerEvent) => { this.touches.delete(event.pointerId); };

  private get stageScale() { return this.markerWidth / this.physicalWidth * 0.018; }
}
