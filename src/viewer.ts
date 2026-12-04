import { Euler, PerspectiveCamera, Quaternion, Raycaster, Vector2, Vector3, type Object3D } from 'three';
import { CameraDirector } from './camera-director.ts';
import type { FocusTrajectory } from './focus-trajectory.ts';
import type { Manifest } from './manifest.ts';

export interface Actor { group: Object3D; trajectory: FocusTrajectory }

interface Contact {
  id: number;
  startX: number;
  startY: number;
  x: number;
  y: number;
  stick: boolean;
  moved: boolean;
}

const radians = Math.PI / 180;
const stickRadius = 42;
const stickDeadZone = 7;
const dragSlop = 5;
const movementKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD'];
const xAxis = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);

export class Viewer {
  readonly director: CameraDirector;
  private readonly groups: Object3D[];
  private readonly ray = new Raycaster();
  private readonly cursor = new Vector2();
  private readonly contacts = new Map<number, Contact>();
  private readonly keys = new Set<string>();
  private readonly direction = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly correction = new Quaternion();
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private readonly stick = new Vector2();
  private tap?: { time: number; x: number; y: number; actor: number };
  private orientationSample?: { yaw: number; pitch: number; screen: number };
  private pendingFocus?: number;
  private pinchDistance = 0;
  private enabled = false;
  private motionEnabled = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly joystick: HTMLElement,
    view: Manifest['view'], actors: Actor[], private readonly pickingCamera: PerspectiveCamera,
    private readonly onFocus: (index: number) => void) {
    this.director = new CameraDirector(view, actors.map(actor => actor.trajectory));
    this.groups = actors.map(actor => actor.group);
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('lostpointercapture', this.cancel);
    canvas.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', event => {
      if (!this.enabled || !movementKeys.includes(event.code) ||
          (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName))) return;
      this.keys.add(event.code);
      event.preventDefault();
    });
    window.addEventListener('keyup', event => { this.keys.delete(event.code); });
    window.addEventListener('blur', this.clearInput);
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.clearInput(); });
  }

  get camera() { return this.director.camera; }

  setEnabled(enabled: boolean) {
    this.enabled = enabled;
    this.clearInput();
  }

  reset() {
    this.pendingFocus = undefined;
    this.clearInput();
    this.director.reset();
    this.onFocus(-1);
  }

  focusActor(index: number) {
    if (index < -1 || index >= this.groups.length) return;
    if (this.pinchDistance > 0 && index >= 0) this.pendingFocus = index;
    else {
      this.pendingFocus = undefined;
      this.director.focus(index);
    }
    this.orientationSample = undefined;
    this.onFocus(index);
  }

  async setMotionControls(active: boolean) {
    this.orientationSample = undefined;
    window.removeEventListener('deviceorientation', this.orientation);
    this.motionEnabled = false;
    if (!active || !window.DeviceOrientationEvent) return false;
    const orientation = DeviceOrientationEvent as typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
    try {
      if (orientation.requestPermission && await orientation.requestPermission() !== 'granted') return false;
      window.addEventListener('deviceorientation', this.orientation);
      this.motionEnabled = true;
    } catch {
      return false;
    }
    return this.motionEnabled;
  }

  update(delta: number, seconds: number) {
    if (!this.enabled) return;
    const x = this.stick.x + Number(this.keys.has('KeyD')) - Number(this.keys.has('KeyA'));
    const y = this.stick.y + Number(this.keys.has('KeyS')) - Number(this.keys.has('KeyW'));
    const magnitude = Math.max(1, Math.hypot(x, y));
    if ((x || y) && this.director.focusIndex >= 0 && this.pendingFocus === undefined) this.focusActor(-1);
    this.director.update(delta, seconds, x / magnitude, y / magnitude, this.pinchDistance > 0);
  }

  private clearInput = () => {
    this.keys.clear();
    this.contacts.clear();
    this.pinchDistance = 0;
    this.tap = this.orientationSample = undefined;
    this.stick.set(0, 0);
    this.joystick.hidden = true;
    this.applyPendingFocus();
  };

  private orientation = (event: DeviceOrientationEvent) => {
    if (!this.enabled || event.alpha === null || event.beta === null || event.gamma === null) return;
    const screenAngle = screen.orientation?.angle ?? (window as Window & { orientation?: number }).orientation ?? 0;
    this.angles.set(event.beta * radians, event.alpha * radians, -event.gamma * radians);
    this.rotation.setFromEuler(this.angles).multiply(this.correction.setFromAxisAngle(xAxis, -Math.PI / 2))
      .multiply(this.correction.setFromAxisAngle(zAxis, -screenAngle * radians));
    this.direction.set(0, 0, -1).applyQuaternion(this.rotation);
    const sample = { yaw: Math.atan2(this.direction.x, -this.direction.z),
      pitch: Math.asin(Math.max(-1, Math.min(1, this.direction.y))), screen: screenAngle };
    const previous = this.orientationSample;
    if (previous && previous.screen === screenAngle && !this.contacts.size && !this.keys.size) {
      const yaw = Math.atan2(Math.sin(sample.yaw - previous.yaw), Math.cos(sample.yaw - previous.yaw));
      const pitch = sample.pitch - previous.pitch;
      if (Math.hypot(yaw, pitch) < 0.016) return;
      if (Math.hypot(yaw, pitch) < 0.45) this.director.look(yaw * 0.78, pitch * 0.43);
    }
    this.orientationSample = sample;
  };

  private down = (event: PointerEvent) => {
    if (!this.enabled || event.button !== 0) return;
    const bounds = this.canvas.getBoundingClientRect();
    const stick = event.pointerType === 'touch' && !this.contacts.size &&
      event.clientX < bounds.left + bounds.width * (bounds.width > bounds.height ? 0.33 : 0.42) &&
      event.clientY > bounds.top + bounds.height * 0.52;
    this.contacts.set(event.pointerId, { id: event.pointerId, startX: event.clientX, startY: event.clientY,
      x: event.clientX, y: event.clientY, stick, moved: false });
    this.canvas.setPointerCapture(event.pointerId);
    if (this.contacts.size > 1) {
      this.tap = undefined;
      for (const contact of this.contacts.values()) {
        if (contact.stick && !contact.moved) contact.stick = false;
        contact.moved = true;
      }
    }
    this.pinchDistance = this.distance();
  };

  private move = (event: PointerEvent) => {
    const contact = this.contacts.get(event.pointerId);
    if (!contact) return;
    const x = event.clientX;
    const y = event.clientY;
    const displacement = Math.hypot(x - contact.startX, y - contact.startY);
    const dx = x - contact.x;
    const dy = y - contact.y;
    contact.x = x;
    contact.y = y;
    if (!contact.moved && displacement < (contact.stick ? stickDeadZone : dragSlop)) return;
    contact.moved = true;
    this.tap = undefined;
    if (contact.stick) {
      const strength = Math.min(1, Math.max(0, (displacement - stickDeadZone) / (stickRadius - stickDeadZone))) ** 1.45;
      this.stick.set(x - contact.startX, y - contact.startY).normalize().multiplyScalar(strength);
      this.joystick.style.setProperty('--stick-x', `${contact.startX}px`);
      this.joystick.style.setProperty('--stick-y', `${contact.startY}px`);
      this.joystick.style.setProperty('--thumb-x', `${this.stick.x * stickRadius}px`);
      this.joystick.style.setProperty('--thumb-y', `${this.stick.y * stickRadius}px`);
      this.joystick.hidden = false;
      return;
    }
    const distance = this.distance();
    if (distance && this.pinchDistance) {
      this.director.enlarge(Math.log(distance / this.pinchDistance) * 0.82);
      this.pinchDistance = distance;
    } else if (!distance) {
      const scale = Math.max(0.7, Math.min(1.2, 420 / Math.min(this.canvas.clientWidth, this.canvas.clientHeight)));
      this.director.look(-dx * 0.00335 * scale, dy * 0.00205 * scale);
    }
  };

  private up = (event: PointerEvent) => {
    const contact = this.contacts.get(event.pointerId);
    this.cancel(event);
    if (!contact || contact.moved || Math.hypot(event.clientX - contact.startX, event.clientY - contact.startY) > dragSlop) return;
    const now = performance.now();
    const actor = this.pick(event.clientX, event.clientY);
    if (this.tap && now - this.tap.time <= 320 && actor === this.tap.actor &&
        Math.hypot(event.clientX - this.tap.x, event.clientY - this.tap.y) <= 30) {
      this.focusActor(actor === this.director.focusIndex ? -1 : actor);
      this.tap = undefined;
    } else {
      this.tap = { time: now, x: event.clientX, y: event.clientY, actor };
    }
  };

  private cancel = (event: PointerEvent) => {
    const contact = this.contacts.get(event.pointerId);
    if (!contact) return;
    this.contacts.delete(contact.id);
    if (contact.stick) {
      this.stick.set(0, 0);
      this.joystick.hidden = true;
    }
    this.pinchDistance = this.distance();
    if (!this.pinchDistance) this.applyPendingFocus();
  };

  private applyPendingFocus() {
    if (this.pendingFocus === undefined) return;
    this.director.focus(this.pendingFocus, true);
    this.pendingFocus = undefined;
  }

  private distance() {
    const points = [...this.contacts.values()].filter(contact => !contact.stick);
    return points.length >= 2 ? Math.max(10, Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y)) : 0;
  }

  private wheel = (event: WheelEvent) => {
    if (!this.enabled) return;
    event.preventDefault();
    const pixels = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.canvas.clientHeight : 1);
    this.director.enlarge(-Math.max(-0.33, Math.min(0.33, pixels * 0.0015)));
  };

  private pick(x: number, y: number) {
    const bounds = this.canvas.getBoundingClientRect();
    this.cursor.set((x - bounds.left) / bounds.width * 2 - 1, 1 - (y - bounds.top) / bounds.height * 2);
    this.ray.setFromCamera(this.cursor, this.pickingCamera);
    let hit: Object3D | null = this.ray.intersectObjects(this.groups, true)[0]?.object ?? null;
    while (hit && !this.groups.includes(hit)) hit = hit.parent;
    return hit ? this.groups.indexOf(hit) : -1;
  }
}
