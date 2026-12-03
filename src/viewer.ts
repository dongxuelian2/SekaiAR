import { Euler, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { Manifest } from './manifest.ts';

export interface Actor { group: Object3D; facing: Object3D; isBone: boolean }

export class Viewer {
  readonly camera = new PerspectiveCamera(48, 1, 0.045, 120);
  private readonly orbit: OrbitControls;
  private readonly ray = new Raycaster();
  private readonly cursor = new Vector2();
  private readonly relative = new Vector3();
  private readonly point = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly shift = new Vector3();
  private readonly vertical = new Vector3(0, 1, 0);
  private readonly rotation = new Quaternion();
  private readonly inverseSpaceRotation = new Quaternion();
  private readonly contacts = new Set<number>();
  private readonly front: Vector3[];
  private readonly keys = new Set<string>();
  private tapStart?: { pointer: number; x: number; y: number };
  private tap?: { time: number; x: number; y: number; actor: number };
  private focus = -1;
  private heading = 0;
  private approaching = false;
  private enabled = true;
  private physicalTracking = false;
  private gyro = false;
  private gyroPose?: Quaternion;
  private sensor?: Quaternion;
  private stick = new Vector2();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly view: Manifest['view'],
    private readonly actors: Actor[], private readonly space: Object3D, private readonly pickingCamera: PerspectiveCamera,
    private readonly onFocus: (index: number) => void) {
    this.orbit = new OrbitControls(this.camera, canvas);
    this.orbit.minDistance = 0.42;
    this.orbit.maxDistance = 42;
    this.orbit.maxPolarAngle = Math.PI * 0.53;
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.18;
    this.front = actors.map(actor => new Vector3(0, 0, 1).applyQuaternion(this.actorRotation(actor).clone().invert()));
    this.reset();
    this.orbit.addEventListener('start', () => { this.approaching = false; });
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    window.addEventListener('keydown', event => {
      if (!this.enabled || !['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(event.code) ||
          (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|BUTTON)$/.test(event.target.tagName))) return;
      this.keys.add(event.code);
      event.preventDefault();
    });
    window.addEventListener('keyup', event => { this.keys.delete(event.code); });
    window.addEventListener('blur', () => { this.keys.clear(); this.stick.set(0, 0); });
  }

  setEnabled(enabled: boolean) {
    this.enabled = this.orbit.enabled = enabled;
    this.contacts.clear();
    this.tapStart = this.tap = undefined;
    this.stick.set(0, 0);
    this.keys.clear();
    this.gyroPose = undefined;
  }

  reset() {
    this.focusActor(-1);
    this.gyroPose = undefined;
    this.opening(1);
  }

  applyProjection() {
    const projection = this.pickingCamera.projectionMatrix.elements;
    this.camera.fov = 2 * Math.atan(1 / projection[5]) * 180 / Math.PI;
    this.camera.aspect = projection[5] / projection[0];
  }

  opening(progress: number) {
    const eased = (1 - Math.cos(Math.PI * progress)) / 2;
    const angle = (80 - 66.5 * eased) * Math.PI / 180;
    const distance = this.framingDistance * (1.23 - 0.23 * eased);
    this.orbit.target.fromArray(this.view.target);
    this.orbit.target.y -= 0.55 * (1 - eased);
    this.relative.set(0, Math.sin(angle) * distance, Math.cos(angle) * distance);
    this.relative.applyAxisAngle(this.vertical, 0.16 * (1 - eased));
    this.camera.position.copy(this.orbit.target).add(this.relative);
    this.orbit.update();
  }

  setPhysicalTracking(active: boolean) {
    this.physicalTracking = active;
    this.gyroPose = undefined;
  }

  focusActor(index: number) {
    this.focus = index;
    this.approaching = index >= 0;
    this.orbit.enablePan = index < 0;
    if (index >= 0) this.heading = this.actorHeading(index);
    this.onFocus(index);
  }

  move(x: number, y: number) {
    this.stick.set(x, y);
  }

  async setGyro(enabled: boolean) {
    if (!enabled) {
      this.gyro = false;
      this.gyroPose = this.sensor = undefined;
      window.removeEventListener('deviceorientation', this.orientation);
      return false;
    }
    if (!window.DeviceOrientationEvent) throw new Error('此浏览器未提供方向传感器。');
    const permission = DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    if (permission.requestPermission && await permission.requestPermission() !== 'granted') {
      throw new Error('方向传感器权限未获准。');
    }
    this.gyro = true;
    window.addEventListener('deviceorientation', this.orientation);
    return true;
  }

  update(delta: number) {
    if (!this.enabled) return;
    const ease = 1 - Math.exp(-8 * delta);
    if (this.focus >= 0) {
      const actor = this.actors[this.focus];
      actor.facing.getWorldPosition(this.point);
      this.space.worldToLocal(this.point);
      this.point.y += actor.isBone ? 0.27 : 1.15;
      const desiredHeading = this.actorHeading(this.focus);
      const yaw = Math.atan2(Math.sin(desiredHeading - this.heading), Math.cos(desiredHeading - this.heading)) * ease;
      this.heading += yaw;
      this.relative.copy(this.camera.position).sub(this.orbit.target).applyAxisAngle(this.vertical, yaw);
      if (this.approaching) {
        const distance = 2.35 * Math.max(1, this.pickingCamera.projectionMatrix.elements[5] / 2.5);
        this.shift.set(Math.sin(this.heading) * distance, 0.36, Math.cos(this.heading) * distance);
        this.relative.lerp(this.shift, ease);
        if (this.relative.distanceToSquared(this.shift) < 0.015) this.approaching = false;
      }
      this.orbit.target.lerp(this.point, ease);
      this.camera.position.copy(this.orbit.target).add(this.relative);
    }

    const x = this.stick.x + Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    const y = this.stick.y + Number(this.keys.has('KeyS')) - Number(this.keys.has('KeyW'));
    if (x || y) {
      if (this.focus >= 0) this.focusActor(-1);
      this.camera.getWorldDirection(this.forward);
      this.forward.y = 0;
      this.forward.normalize();
      this.right.crossVectors(this.forward, this.vertical);
      this.shift.copy(this.right).multiplyScalar(x).addScaledVector(this.forward, -y).clampLength(0, 1).multiplyScalar(delta * 3.3);
      this.orbit.target.add(this.shift);
      this.camera.position.add(this.shift);
    }

    if (this.gyro && !this.physicalTracking && this.sensor) {
      if (this.gyroPose) {
        this.rotation.copy(this.sensor).multiply(this.gyroPose.invert());
        this.relative.copy(this.camera.position).sub(this.orbit.target).applyQuaternion(this.rotation);
        this.camera.position.copy(this.orbit.target).add(this.relative);
      }
      this.gyroPose = this.sensor.clone();
    }
    this.orbit.update(delta);
  }

  private actorHeading(index: number) {
    const actor = this.actors[index];
    this.forward.copy(this.front[index]).applyQuaternion(this.actorRotation(actor));
    return this.forward.x ** 2 + this.forward.z ** 2 > 0.04 ? Math.atan2(this.forward.x, this.forward.z) : this.heading;
  }

  private actorRotation(actor: Actor) {
    actor.facing.getWorldQuaternion(this.rotation);
    return this.rotation.premultiply(this.space.getWorldQuaternion(this.inverseSpaceRotation).invert());
  }

  private get framingDistance() {
    const projection = this.pickingCamera.projectionMatrix.elements;
    return this.view.distance * Math.max(1, 0.58 * projection[0], 0.39 * projection[5]);
  }

  private orientation = (event: DeviceOrientationEvent) => {
    if (event.alpha === null || event.beta === null || event.gamma === null) return;
    const rad = Math.PI / 180;
    const screenAngle = screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0;
    this.sensor = new Quaternion().setFromEuler(new Euler(event.beta * rad, event.alpha * rad, -event.gamma * rad, 'YXZ'))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2))
      .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -screenAngle * rad));
  };

  private down = (event: PointerEvent) => {
    if (!this.enabled || event.button !== 0) return;
    this.contacts.add(event.pointerId);
    this.tapStart = this.contacts.size === 1 ? { pointer: event.pointerId, x: event.clientX, y: event.clientY } : undefined;
  };

  private up = (event: PointerEvent) => {
    const start = this.tapStart;
    this.cancel(event);
    if (!this.enabled || !start || start.pointer !== event.pointerId ||
        Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return;
    const bounds = this.canvas.getBoundingClientRect();
    this.cursor.set((event.clientX - bounds.left) / bounds.width * 2 - 1, 1 - (event.clientY - bounds.top) / bounds.height * 2);
    this.pickingCamera.updateMatrixWorld();
    this.ray.setFromCamera(this.cursor, this.pickingCamera);
    const groups = this.actors.map(actor => actor.group);
    let hit: Object3D | null = this.ray.intersectObjects(groups, true)[0]?.object ?? null;
    while (hit && !groups.includes(hit)) hit = hit.parent;
    const actor = hit ? groups.indexOf(hit) : -1;
    const now = performance.now();
    if (this.tap && now - this.tap.time < 340 && actor === this.tap.actor &&
        Math.hypot(event.clientX - this.tap.x, event.clientY - this.tap.y) < 42) {
      this.focusActor(actor === this.focus ? -1 : actor);
      this.tap = undefined;
    } else {
      this.tap = { time: now, x: event.clientX, y: event.clientY, actor };
    }
  };

  private cancel = (event: PointerEvent) => {
    this.contacts.delete(event.pointerId);
    if (this.tapStart?.pointer === event.pointerId) this.tapStart = undefined;
  };
}
