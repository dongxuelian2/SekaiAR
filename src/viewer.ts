import { Euler, PerspectiveCamera, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Manifest } from './manifest.ts';

export type CameraMode = 'orbit' | 'fly' | 'walk';
export type Preset = 'front' | 'side' | 'back' | 'near' | 'top';

export interface ViewerPose {
  position: readonly [number, number, number];
  quaternion: readonly [number, number, number, number];
}

export interface ViewerPoseSource {
  readPose(): ViewerPose | undefined;
}

const presetOffsets: Record<Preset, [number, number, number]> = {
  front: [0, 0.24, 1],
  side: [1, 0.24, 0],
  back: [0, 0.24, -1],
  near: [0.13, 0.01, 0.3],
  top: [0, 1.14, 0.02],
};
const movementKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);

export class Viewer {
  readonly camera: PerspectiveCamera;
  private readonly orbit: OrbitControls;
  private readonly keys = new Set<string>();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly movement = new Vector3();
  private mode: CameraMode = 'orbit';
  private pointerId: number | null = null;
  private external: ViewerPoseSource | undefined;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly view: Manifest['view']) {
    this.camera = new PerspectiveCamera(48, 1, 0.03, Math.max(100, view.distance * 20));
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.minDistance = 0.15;
    this.preset('front');

    canvas.addEventListener('pointerdown', event => {
      if (this.mode === 'orbit' || this.external || event.button !== 0 || this.pointerId !== null) return;
      this.pointerId = event.pointerId;
      canvas.focus({ preventScroll: true });
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener('lostpointercapture', event => {
      if (this.pointerId === event.pointerId) this.pointerId = null;
    });
    canvas.addEventListener('pointermove', event => {
      if (event.pointerId !== this.pointerId) return;
      this.look(event.movementX, event.movementY);
    });
    window.addEventListener('keydown', event => {
      if (this.mode === 'orbit' || this.external || event.altKey || event.ctrlKey || event.metaKey ||
          !movementKeys.has(event.code) ||
          (event.target instanceof Element && event.target.closest('input, select, textarea, [contenteditable]'))) return;
      this.keys.add(event.code);
      event.preventDefault();
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  setMode(mode: CameraMode) {
    const previouslyOrbit = this.orbit.enabled;
    this.mode = mode;
    this.stopInput();
    if (mode === 'walk' && !this.external) this.camera.position.y = this.view.eyeHeight;
    this.orbit.enabled = mode === 'orbit' && !this.external;
    if (this.orbit.enabled && !previouslyOrbit) {
      this.camera.getWorldDirection(this.forward);
      this.orbit.target.copy(this.camera.position).addScaledVector(this.forward, this.view.distance);
      this.orbit.update();
    }
  }

  setPoseSource(source: ViewerPoseSource | undefined) {
    this.external = source;
    this.setMode(this.mode);
  }

  preset(preset: Preset) {
    this.setMode('orbit');
    this.orbit.target.fromArray(this.view.target);
    this.camera.position.fromArray(presetOffsets[preset])
      .multiplyScalar(this.view.distance).add(this.orbit.target);
    this.orbit.update();
  }

  update(delta: number) {
    if (this.external) {
      const pose = this.external.readPose();
      if (pose) {
        this.camera.position.set(...pose.position);
        this.camera.quaternion.set(...pose.quaternion).normalize();
      }
      return;
    }
    if (this.mode === 'orbit') {
      this.orbit.update();
      return;
    }
    if (this.keys.size === 0) return;

    const walk = this.mode === 'walk';
    if (walk) {
      this.euler.setFromQuaternion(this.camera.quaternion);
      this.forward.set(-Math.sin(this.euler.y), 0, -Math.cos(this.euler.y));
    } else {
      this.camera.getWorldDirection(this.forward);
    }
    this.right.crossVectors(this.forward, this.camera.up).normalize();
    this.movement.set(0, 0, 0)
      .addScaledVector(this.forward, Number(this.keys.has('KeyW')) - Number(this.keys.has('KeyS')))
      .addScaledVector(this.right, Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA')));
    if (!walk) this.movement.y += Number(this.keys.has('KeyE')) - Number(this.keys.has('KeyQ'));
    this.camera.position.addScaledVector(this.movement.normalize(), (walk ? 2 : 4) * delta);
  }

  private stopInput() {
    this.keys.clear();
    if (this.pointerId !== null && this.canvas.hasPointerCapture(this.pointerId)) {
      this.canvas.releasePointerCapture(this.pointerId);
    }
    this.pointerId = null;
  }

  private look(horizontal: number, vertical: number) {
    this.euler.setFromQuaternion(this.camera.quaternion);
    this.euler.y -= horizontal * 0.003;
    this.euler.x = Math.max(-1.55, Math.min(1.55, this.euler.x - vertical * 0.003));
    this.camera.quaternion.setFromEuler(this.euler);
  }
}
