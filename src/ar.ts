import { Group, Matrix4, PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { Controller } from 'mind-ar/dist/mindar-image.prod.js';

export type TrackingState = 'starting' | 'scanning' | 'tracking' | 'lost';

export class ImageAR {
  readonly camera = new PerspectiveCamera();
  readonly anchor = new Group();
  readonly viewLayer = new Group();
  private readonly surface = new Group();
  private readonly centering = new Matrix4();
  private readonly incoming = new Matrix4();
  private readonly viewFromReference = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly scale = new Vector3();
  private readonly desiredPosition = new Vector3();
  private readonly desiredRotation = new Quaternion();
  private readonly desiredScale = new Vector3();
  private controller?: Controller;
  private request?: AbortController;
  private data?: Promise<ArrayBuffer>;
  private inputWidth = 0;
  private inputHeight = 0;
  private hasPose = false;
  private tracking = false;
  private blending = false;
  private firstFrame = true;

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
      this.inputWidth = this.video.width = this.video.videoWidth;
      this.inputHeight = this.video.height = this.video.videoHeight;
      if (!this.inputWidth || !this.inputHeight) throw new Error('摄像头没有返回可用画面。');
      const controller = new Controller({ inputWidth: this.inputWidth, inputHeight: this.inputHeight,
        warmupTolerance: 3, missTolerance: 3, onUpdate: update => {
          if (update.type !== 'updateMatrix' || update.targetIndex !== 0 || request.signal.aborted) return;
          this.pose(update.worldMatrix);
        },
      });
      this.controller = controller;
      const { dimensions } = controller.addImageTargetsFromBuffer(buffer);
      if (dimensions.length !== 1) throw new Error('识别数据应包含一张舞台图。');
      const [width, height] = dimensions[0];
      this.centering.makeTranslation(width / 2, height / 2, 0);
      this.surface.scale.setScalar(width / this.physicalWidth * 0.018);
      this.surface.updateMatrix();
      this.video.hidden = false;
      this.onResize();
      controller.dummyRun(this.video);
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
    this.tracking = false;
    this.firstFrame = true;
  }

  private pose(world: number[] | null) {
    if (!world) {
      if (this.tracking) this.onState('lost');
      this.tracking = false;
      return;
    }
    this.incoming.fromArray(world).multiply(this.centering);
    this.incoming.decompose(this.desiredPosition, this.desiredRotation, this.desiredScale);
    if (this.firstFrame) {
      this.firstFrame = false;
      if (!this.hasPose) {
        this.hasPose = true;
        this.position.copy(this.desiredPosition);
        this.rotation.copy(this.desiredRotation);
        this.scale.copy(this.desiredScale);
        this.anchor.matrix.copy(this.incoming);
        this.anchor.matrixWorldNeedsUpdate = true;
        // Camera-space scale converts the virtual view's metres into tracking units.
        this.viewFromReference.copy(this.incoming).multiply(this.surface.matrix).invert().scale(this.surface.scale);
        this.anchor.visible = true;
      } else {
        this.blending = true;
      }
    } else if (!this.tracking) {
      this.blending = true;
    }
    if (!this.tracking) this.onState('tracking');
    this.tracking = true;
  }

  update(delta: number, virtualCamera: PerspectiveCamera) {
    if (!this.hasPose) return;
    if (this.tracking) {
      const weight = 1 - Math.exp(-(this.blending ? 5 : 20) * delta);
      this.position.lerp(this.desiredPosition, weight);
      this.rotation.slerp(this.desiredRotation, weight);
      this.scale.lerp(this.desiredScale, weight);
      if (this.position.distanceToSquared(this.desiredPosition) < 1 && this.rotation.angleTo(this.desiredRotation) < 0.015) {
        this.blending = false;
      }
      this.anchor.matrix.compose(this.position, this.rotation, this.scale);
      this.anchor.matrixWorldNeedsUpdate = true;
    }
    virtualCamera.updateMatrixWorld();
    // Keep the tracking delta on the anchor and the virtual view on its child.
    this.viewLayer.matrix.multiplyMatrices(this.viewFromReference, virtualCamera.matrixWorldInverse);
    this.viewLayer.matrixWorldNeedsUpdate = true;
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

}
