import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { readFocusPosition, type FocusTrajectory } from './focus-trajectory.ts';
import type { Manifest } from './manifest.ts';

const { clamp, lerp } = MathUtils;
const step = 1 / 120;
const radians = Math.PI / 180;
const pitchMin = -33 * radians;
const pitchMax = 23 * radians;
const maxZoom = Math.log(2.15);
const minZoom = Math.log(0.77);
const smoothstep = (t: number) => t ** 3 * (10 + t * (-15 + 6 * t));
const nearestAngle = (angle: number, from: number) => from + Math.atan2(Math.sin(angle - from), Math.cos(angle - from));

class CameraAxis {
  value = 0;
  target = 0;
  velocity = 0;

  advance(response: number, speed: number, acceleration: number) {
    const previous = this.velocity;
    const force = response ** 2 * (this.target - this.value) - 2 * response * previous;
    this.velocity = clamp(previous + clamp(force, -acceleration, acceleration) * step, -speed, speed);
    this.value += (previous + this.velocity) * (step / 2);
  }

  set(value: number) {
    this.value = this.target = value;
    this.velocity = 0;
  }
}

export class CameraDirector {
  readonly camera = new PerspectiveCamera(50, 1, 0.05, 120);
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  private readonly destination = new Vector3();
  private readonly anchor = new Vector3();
  private readonly reference = new Vector3();
  private readonly change = new Vector3();
  private readonly previous = new Vector3();
  private readonly home = new Vector3();
  private readonly yaw = new CameraAxis();
  private readonly pitch = new CameraAxis();
  private readonly zoom = new CameraAxis();
  private readonly eye: number;
  private readonly front: number;
  private readonly halfWidth: number;
  private readonly far: number;
  private readonly view: Manifest['view'];
  private readonly trajectories: FocusTrajectory[];
  private aspect = 1;
  private baseTangent = 0.43;
  private accumulated = 0;
  private clock = 0;
  private lastSeconds?: number;
  private followAfter = 0;
  private hasFraming = false;
  private intent: 'free' | 'home' | 'focus' = 'home';
  focusIndex = -1;

  constructor(view: Manifest['view'], trajectories: FocusTrajectory[]) {
    this.view = view;
    this.trajectories = trajectories;
    let front = view.target[2] + 1.5;
    for (const { raw } of trajectories) {
      for (let i = 1; i < raw.length; i += 2) front = Math.max(front, raw[i]);
    }
    this.front = front + 0.95;
    this.eye = Math.max(view.eyeHeight + 0.64, view.target[1] + 0.38);
    this.halfWidth = view.distance * 0.53;
    this.far = view.distance * 1.62 + this.front;
    this.home.set(view.target[0], this.eye, Math.max(this.front + 1, view.target[2] + view.distance * 0.72));
    this.position.copy(this.home);
    this.destination.copy(this.home);
    this.pitch.set(this.homePitch());
    this.apply();
  }

  resize(width: number, height: number) {
    this.aspect = width / height;
    // Maintain horizontal room for the cast in a narrow portrait viewport.
    this.baseTangent = clamp(0.42 / this.aspect, 0.43, 1.16);
    this.apply();
  }

  opening(progress: number) {
    const eased = smoothstep(progress);
    const angle = lerp(76 * radians, -this.homePitch(), eased);
    const distance = lerp(this.home.z - this.view.target[2] + 1.8,
      Math.hypot(this.home.z - this.view.target[2], this.eye - this.view.target[1]), eased);
    this.position.set(this.home.x, this.view.target[1] + Math.sin(angle) * distance,
      this.view.target[2] + Math.cos(angle) * distance);
    this.pitch.set(-angle);
    this.yaw.set(0);
    this.zoom.set(0);
    this.apply();
  }

  reset() {
    this.focusIndex = -1;
    this.intent = 'home';
    this.zoom.target = 0;
  }

  focus(index: number, preserveZoom = false) {
    this.focusIndex = index;
    if (index < 0) {
      this.takeControl();
      return;
    }
    this.intent = 'focus';
    this.hasFraming = false;
    if (!preserveZoom) this.zoom.target = 0;
  }

  look(yaw: number, pitch: number) {
    this.takeControl();
    this.yaw.target += yaw;
    this.pitch.target = clamp(this.pitch.target + pitch, pitchMin, pitchMax);
  }

  takeControl() {
    if (this.intent === 'free') return;
    this.intent = 'free';
    this.yaw.target = this.yaw.value;
    this.pitch.target = this.pitch.value;
  }

  enlarge(logRatio: number) {
    this.zoom.target = clamp(this.zoom.target + logRatio, minZoom, maxZoom);
    if (this.clock >= this.followAfter && this.intent === 'focus') {
      this.yaw.target = this.yaw.value;
      this.pitch.target = this.pitch.value;
    }
    this.followAfter = this.clock + 0.42;
  }

  update(delta: number, seconds: number, horizontal = 0, vertical = 0, hold = false) {
    this.accumulated += Math.min(delta, 0.12);
    const timeAdvance = seconds - (this.lastSeconds ?? seconds);
    const continuous = delta > 0 && timeAdvance >= 0 && timeAdvance <= delta * 2 + 0.03;
    while (this.accumulated + 1e-10 >= step) {
      this.accumulated -= step;
      this.clock += step;
      this.advance(continuous ? seconds - this.accumulated * timeAdvance / delta : seconds, horizontal, vertical, hold);
    }
    this.lastSeconds = seconds;
    this.apply();
  }

  private advance(seconds: number, horizontal: number, vertical: number, hold: boolean) {
    const moving = horizontal !== 0 || vertical !== 0;
    if (moving) this.takeControl();
    const automatic = this.intent !== 'free';
    if (this.intent === 'home' && !hold) {
      this.destination.copy(this.home);
      this.yaw.target = nearestAngle(0, this.yaw.value);
      this.pitch.target = this.homePitch();
    } else if (this.intent === 'focus' && !hold && this.clock >= this.followAfter) {
      this.composeFocus(seconds);
    }

    const steering = !automatic || hold || this.clock < this.followAfter;
    if (steering) {
      const sin = Math.sin(this.yaw.value);
      const cos = Math.cos(this.yaw.value);
      this.change.set(horizontal * cos - vertical * sin, 0, horizontal * sin + vertical * cos).multiplyScalar(3.1);
      this.change.x = this.roomToBrake(this.change.x, this.position.x, this.home.x - this.halfWidth, this.home.x + this.halfWidth);
      this.change.z = this.roomToBrake(this.change.z, this.position.z, this.front, this.far);
      this.change.sub(this.velocity).clampLength(0, (moving ? 8.4 : 16.5) * step);
    } else {
      this.change.copy(this.destination).sub(this.position).multiplyScalar(10.5)
        .addScaledVector(this.velocity, -6.5).clampLength(0, 5.5).multiplyScalar(step);
    }
    this.previous.copy(this.velocity);
    this.velocity.add(this.change).clampLength(0, 3.9);
    this.position.addScaledVector(this.previous, step / 2).addScaledVector(this.velocity, step / 2);
    this.limit('x', this.home.x - this.halfWidth, this.home.x + this.halfWidth);
    this.limit('z', this.front, this.far);
    this.yaw.advance(automatic ? 5.4 : 29, automatic ? 1.8 : 5.5, automatic ? 5.2 : 86);
    this.pitch.advance(automatic ? 5.4 : 29, automatic ? 1.4 : 4.2, automatic ? 4.6 : 70);
    this.zoom.advance(22, 4.6, 38);
  }

  private composeFocus(seconds: number) {
    readFocusPosition(this.trajectories[this.focusIndex], seconds, this.reference);
    if (!this.hasFraming) {
      this.anchor.copy(this.reference);
      this.hasFraming = true;
    }
    const standOff = Math.max(4.35, 1.75 / this.baseTangent);
    const depth = Math.max(standOff, this.front - this.anchor.z);
    const halfScreen = depth * this.baseTangent * this.aspect / Math.exp(this.zoom.value);
    // Keep the composition fixed while the reference stays within the central band.
    const band = clamp(halfScreen * 0.18, 0.24, 0.68);
    this.anchor.x = clamp(this.anchor.x, this.reference.x - band, this.reference.x + band);
    this.anchor.z = clamp(this.anchor.z, this.reference.z - 0.38, this.reference.z + 0.38);
    this.destination.set(this.anchor.x, this.eye, Math.max(this.front, this.anchor.z + standOff));
    this.yaw.target = nearestAngle(0, this.yaw.value);
    this.pitch.target = Math.atan2(this.view.target[1] - 0.13 - this.eye, depth);
  }

  private limit(axis: 'x' | 'z', min: number, max: number) {
    const value = this.position[axis];
    if (value < min || value > max) {
      this.position[axis] = clamp(value, min, max);
      this.velocity[axis] = value < min ? Math.max(0, this.velocity[axis]) : Math.min(0, this.velocity[axis]);
    }
  }

  private roomToBrake(speed: number, position: number, min: number, max: number) {
    const room = speed < 0 ? position - min : max - position;
    return Math.sign(speed) * Math.min(Math.abs(speed), Math.sqrt(Math.max(0, 9 * (room - 0.02))));
  }

  private homePitch() {
    return Math.atan2(this.view.target[1] - this.eye, this.home.z - this.view.target[2]);
  }

  private apply() {
    // Evaluate between simulation ticks so irregular display intervals do not repeat or skip poses.
    const remainder = Math.max(0, this.accumulated);
    this.camera.position.copy(this.position).addScaledVector(this.velocity, remainder);
    this.camera.position.x = clamp(this.camera.position.x, this.home.x - this.halfWidth, this.home.x + this.halfWidth);
    // The opening can start over the stage, above the audience movement boundary.
    if (this.position.y <= this.eye) this.camera.position.z = clamp(this.camera.position.z, this.front, this.far);
    const yaw = this.yaw.value + this.yaw.velocity * remainder;
    const pitch = this.pitch.value + this.pitch.velocity * remainder;
    this.camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    const zoom = this.zoom.value + this.zoom.velocity * remainder;
    const fov = 2 * Math.atan(this.baseTangent / Math.exp(zoom)) / radians;
    if (fov !== this.camera.fov || this.camera.aspect !== this.aspect) {
      this.camera.fov = fov;
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  snapshot() {
    return { position: this.camera.position.toArray(), velocity: this.velocity.toArray(), yaw: -this.camera.rotation.y,
      pitch: this.camera.rotation.x, yawRate: this.yaw.velocity, pitchRate: this.pitch.velocity,
      fov: this.camera.fov, focus: this.focusIndex, automatic: this.intent !== 'free' };
  }
}

