import { Group, MathUtils, Matrix4, PerspectiveCamera, Quaternion, Vector2, Vector3 } from 'three';
import type { Controller } from 'mind-ar/dist/mindar-image.prod.js';

export type TrackingState = 'starting' | 'scanning' | 'tracking' | 'lost';

export class ImageAR {
  readonly camera = new PerspectiveCamera();
  readonly anchor = new Group();
  readonly viewLayer = new Group();
  private readonly surface = new Group();
  private readonly centering = new Matrix4();
  private readonly incoming = new Matrix4();
  private readonly trackingProjection = new Matrix4();
  private readonly openingOffset = new Vector2();
  private readonly projectedMarker = new Vector3();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly desiredPosition = new Vector3();
  private readonly desiredRotation = new Quaternion();
  private readonly desiredScale = new Vector3();
  private controller?: Controller;
  private configureTracker?: (width: number, height: number) => void;
  private request?: AbortController;
  private data?: Promise<ArrayBuffer>;
  private inputWidth = 0;
  private inputHeight = 0;
  private hasPose = false;
  private tracking = false;
  private blending = false;
  private blendElapsed = 0;

  constructor(private readonly video: HTMLVideoElement, private readonly canvas: HTMLCanvasElement,
    private readonly target: URL, private readonly physicalWidth: number,
    private readonly onState: (state: TrackingState) => void) {
    this.anchor.matrixAutoUpdate = false;
    this.anchor.visible = false;
    this.surface.rotation.x = Math.PI / 2;
    this.viewLayer.matrixAutoUpdate = false;
    this.surface.add(this.viewLayer);
    this.anchor.add(this.surface);
    video.addEventListener('resize', this.onResize);
  }

  async start() {
    this.stop();
    if (!isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('请使用支持摄像头的 HTTPS 页面。');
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
      if (!this.video.videoWidth || !this.video.videoHeight) throw new Error('摄像头没有返回可用画面。');
      this.configureTracker = (width, height) => {
        this.controller?.dispose();
        this.inputWidth = this.video.width = width;
        this.inputHeight = this.video.height = height;
        const controller = new Controller({ inputWidth: width, inputHeight: height,
          warmupTolerance: 3, missTolerance: 3, onUpdate: update => {
            if (update.type !== 'updateMatrix' || update.targetIndex !== 0 || this.controller !== controller) return;
            this.pose(update.worldMatrix);
          },
        });
        this.controller = controller;
        const { dimensions } = controller.addImageTargetsFromBuffer(buffer);
        if (dimensions.length !== 1) throw new Error('识别数据应包含一张舞台图。');
        const [targetWidth, targetHeight] = dimensions[0];
        this.centering.makeTranslation(targetWidth / 2, targetHeight / 2, 0);
        this.surface.scale.setScalar(targetWidth / this.physicalWidth * 0.018);
        this.surface.updateMatrix();
        this.resize(this.canvas.clientWidth, this.canvas.clientHeight);
        controller.dummyRun(this.video);
        this.tracking = false;
        this.onState(this.hasPose ? 'lost' : 'scanning');
        controller.processVideo(this.video);
      };
      this.video.hidden = false;
      this.onResize();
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
    this.configureTracker = undefined;
    this.inputWidth = this.inputHeight = 0;
    const stream = this.video.srcObject as MediaStream | null;
    stream?.getTracks().forEach(track => track.stop());
    this.video.srcObject = null;
    this.video.hidden = true;
    this.tracking = false;
  }

  private pose(world: number[] | null) {
    if (!world) {
      if (this.tracking) this.onState('lost');
      this.tracking = false;
      return;
    }
    this.incoming.fromArray(world).multiply(this.centering);
    this.incoming.decompose(this.desiredPosition, this.desiredRotation, this.desiredScale);
    if (!this.hasPose) {
      this.hasPose = true;
      this.position.copy(this.desiredPosition);
      this.rotation.copy(this.desiredRotation);
      this.scale.copy(this.desiredScale);
      this.anchor.matrix.copy(this.incoming);
      this.anchor.matrixWorldNeedsUpdate = true;
      this.projectedMarker.copy(this.position).applyMatrix4(this.trackingProjection);
      this.openingOffset.set(MathUtils.clamp(this.projectedMarker.x, -0.45, 0.45),
        MathUtils.clamp(this.projectedMarker.y, -0.3, 0.3));
      this.anchor.visible = true;
    } else if (!this.tracking) {
      this.blending = true;
      this.blendElapsed = 0;
    }
    if (!this.tracking) this.onState('tracking');
    this.tracking = true;
  }

  update(delta: number, virtualCamera: PerspectiveCamera, openingProgress: number) {
    if (!this.hasPose) return;
    if (this.tracking) {
      this.blendElapsed += delta;
      const rate = this.blending ? MathUtils.lerp(0, 18, MathUtils.smoothstep(this.blendElapsed, 0, 0.85)) : 18;
      const weight = 1 - Math.exp(-rate * delta);
      this.position.lerp(this.desiredPosition, weight);
      this.rotation.slerp(this.desiredRotation, weight);
      this.scale.lerp(this.desiredScale, weight);
      if (this.blendElapsed >= 0.85) this.blending = false;
      this.anchor.matrix.compose(this.position, this.rotation, this.scale);
      this.anchor.matrixWorldNeedsUpdate = true;
    }
    // The tracked anchor owns the stage coordinates. Its inverse compensates device motion
    // in the audience view, including through tracker loss and reacquisition.
    this.viewLayer.matrix.multiplyMatrices(this.anchor.matrix, this.surface.matrix).invert()
      .multiply(virtualCamera.matrixWorldInverse);
    this.viewLayer.matrixWorldNeedsUpdate = true;
    this.camera.projectionMatrix.copy(virtualCamera.projectionMatrix);
    const offset = 1 - MathUtils.smootherstep(openingProgress, 0, 0.8);
    this.camera.projectionMatrix.elements[8] -= this.openingOffset.x * offset;
    this.camera.projectionMatrix.elements[9] -= this.openingOffset.y * offset;
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  resize(width: number, height: number) {
    if (!this.controller || !this.video.width || !this.video.height || !width || !height) return;
    // Match the CSS object-fit cover crop. MindAR's focal length is in input pixels.
    const pixels = Math.max(width / this.video.width, height / this.video.height);
    const projection = this.controller.getProjectionMatrix();
    const focal = projection[5] * this.inputHeight / 2;
    this.trackingProjection.fromArray(projection);
    this.trackingProjection.elements[0] = 2 * focal * pixels / width;
    this.trackingProjection.elements[5] = 2 * focal * pixels / height;
  }

  private onResize = () => {
    const { videoWidth: width, videoHeight: height } = this.video;
    if (!width || !height || (width === this.inputWidth && height === this.inputHeight)) return;
    this.configureTracker?.(width, height);
  };

}
