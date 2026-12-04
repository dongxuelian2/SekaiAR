import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import { readFocusPosition, type FocusTrajectory } from './focus-trajectory.ts';
import { focusTangent, framingDistance } from './focus-framing.ts';
import type { Manifest } from './manifest.ts';

const { clamp, lerp } = MathUtils;
const step = 1 / 120;
const radians = Math.PI / 180;
const pitchMin = -88 * radians;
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
  private readonly stageCenter = new Vector3();
  private readonly pivot = new Vector3();
  private readonly orbitCenter = new Vector3();
  private readonly yaw = new CameraAxis();
  private readonly pitch = new CameraAxis();
  private readonly lens = new CameraAxis();
  private readonly zoom = new CameraAxis();
  private readonly lift = new CameraAxis();
  private readonly front: number;
  private readonly halfWidth: number;
  private readonly far: number;
  private readonly view: Manifest['view'];
  private readonly trajectories: FocusTrajectory[];
  private aspect = 1;
  private homeTangent = 0.43;
  private bottomInset = 0;
  private accumulated = 0;
  private clock = 0;
  private lastSeconds?: number;
  private followAfter = 0;
  private hasFraming = false;
  private focusAge = 0;
  private focusFromDepth = 0;
  private focusFromLens = 0;
  private focusYaw = 0;
  private freeFront: number;
  private phoneYaw = 0;
  private phonePitch = 0;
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
    this.freeFront = this.front;
    this.halfWidth = view.distance * 0.53;
    this.far = view.distance * 1.62 + this.front;
    this.stageCenter.fromArray(view.target);
    this.pivot.copy(this.stageCenter);
    this.home.set(view.target[0], view.target[1], Math.max(this.front + 1, view.target[2] + view.distance * 0.72));
    this.position.copy(this.home);
    this.destination.copy(this.home);
    this.lens.set(Math.log(this.homeTangent));
    this.apply();
  }

  resize(width: number, height: number, bottomInset = 0) {
    this.aspect = width / height;
    this.bottomInset = clamp(bottomInset / height, 0, 0.22);
    // Maintain horizontal room for the cast in a narrow portrait viewport.
    const previousHome = Math.log(this.homeTangent);
    this.homeTangent = clamp(0.42 / this.aspect, 0.43, 1.16);
    if (this.intent === 'home' && this.lens.target === previousHome) this.lens.set(Math.log(this.homeTangent));
    this.apply();
  }

  opening(progress: number) {
    const eased = smoothstep(progress);
    const angle = lerp(76 * radians, 0, eased);
    const distance = this.home.z - this.stageCenter.z;
    this.position.copy(this.home);
    this.pitch.set(-angle);
    this.yaw.set(0);
    this.lens.set(Math.log(this.homeTangent));
    this.zoom.set(0);
    this.lift.set(0);
    this.apply(lerp(distance + 1.8, distance, eased));
  }

  reset() {
    this.focusIndex = -1;
    this.intent = 'home';
    this.phoneYaw = this.phonePitch = 0;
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
    this.focusYaw = 0;
    this.phoneYaw = this.phonePitch = 0;
    if (!preserveZoom) this.zoom.target = 0;
  }

  look(yaw: number, pitch: number) {
    this.takeControl();
    this.yaw.target += yaw;
    this.pitch.target = clamp(this.pitch.target + pitch, pitchMin, 0);
  }

  motionLook(yaw: number, pitch: number) {
    if (this.intent === 'free') {
      this.look(yaw, pitch);
      return;
    }
    this.phoneYaw = nearestAngle(this.phoneYaw + yaw, 0);
    this.phonePitch = clamp(this.phonePitch + pitch, pitchMin, 0);
  }

  takeControl() {
    if (this.intent === 'free') return;
    this.intent = 'free';
    this.freeFront = Math.min(this.front, this.position.z);
    this.yaw.target = this.yaw.value;
    this.pitch.target = this.pitch.value;
    this.lens.target = this.lens.value;
    this.lift.target = this.lift.value;
  }

  enlarge(logRatio: number) {
    this.zoom.target = clamp(this.zoom.target + logRatio, minZoom, maxZoom);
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
    const steering = !automatic || hold || (this.intent === 'focus' && this.clock < this.followAfter);
    if (this.intent === 'home' && !hold) {
      this.destination.copy(this.home);
      this.pivot.lerp(this.stageCenter, 1 - Math.exp(-5 * step));
      this.lens.target = Math.log(this.homeTangent);
      this.lift.target = 0;
    } else if (this.intent === 'focus' && !steering) {
      this.composeFocus(seconds);
    }
    if (automatic && !hold) {
      this.yaw.target = nearestAngle(this.phoneYaw + (this.intent === 'focus' ? this.focusYaw : 0), this.yaw.value);
      this.pitch.target = this.phonePitch;
    }

    if (steering) {
      const sin = Math.sin(this.yaw.value);
      const cos = Math.cos(this.yaw.value);
      this.change.set(horizontal * cos - vertical * sin, 0, horizontal * sin + vertical * cos).multiplyScalar(3.1);
      this.change.x = this.roomToBrake(this.change.x, this.position.x, this.home.x - this.halfWidth, this.home.x + this.halfWidth);
      this.change.z = this.roomToBrake(this.change.z, this.position.z, this.freeFront, this.far);
      this.change.sub(this.velocity).clampLength(0, (moving ? 8.4 : 16.5) * step);
    } else {
      this.change.copy(this.destination).sub(this.position).multiplyScalar(10.5)
        .addScaledVector(this.velocity, -6.5).clampLength(0, 5.5).multiplyScalar(step);
    }
    this.previous.copy(this.velocity);
    this.velocity.add(this.change).clampLength(0, 3.9);
    this.position.addScaledVector(this.previous, step / 2).addScaledVector(this.velocity, step / 2);
    this.limit('x', this.home.x - this.halfWidth, this.home.x + this.halfWidth);
    this.limit('z', automatic ? this.stageCenter.z - this.view.distance * 0.5 : this.freeFront, this.far);
    if (!automatic && this.position.z >= this.front) this.freeFront = this.front;
    this.yaw.advance(automatic ? 6.5 : 29, automatic ? 2.2 : 5.5, automatic ? 7 : 86);
    this.pitch.advance(automatic ? 7.5 : 20, automatic ? 2.0 : 4.2, automatic ? 7 : 56);
    this.lens.advance(this.lens.target > this.lens.value && this.focusAge > 1.65 ? 18 : 8.5, 2.4, 24);
    this.zoom.advance(22, 4.6, 38);
    this.lift.advance(7.5, 0.50, 3);
  }

  private composeFocus(seconds: number) {
    const trajectory = this.trajectories[this.focusIndex];
    const framing = trajectory.framing;
    readFocusPosition(trajectory, seconds, this.reference);
    if (!this.hasFraming) {
      this.anchor.copy(this.reference);
      this.focusFromDepth = this.position.z;
      this.focusFromLens = this.lens.value;
      this.focusAge = 0;
      this.hasFraming = true;
    }
    this.focusAge += step;
    const height = framing?.height ?? 1.75;
    const standOff = framing ? framingDistance(framing, this.aspect) : height * 1.85;
    const band = clamp(height * this.aspect * 0.085, 0.06, 0.18);
    const depthBand = 0.13;
    this.anchor.x = clamp(this.anchor.x, this.reference.x - band, this.reference.x + band);
    this.anchor.z = clamp(this.anchor.z, this.reference.z - depthBand, this.reference.z + depthBand);
    const center = framing?.center ?? this.view.target[1] - 0.13;
    const x = this.anchor.x + (framing?.lateral ?? 0);
    // Lateral alignment leads the dolly and focal length change. The cues overlap and share one controller.
    const dolly = smoothstep(clamp((this.focusAge - 0.15) / 1.15, 0, 1));
    const lens = smoothstep(clamp((this.focusAge - 0.30) / 1.35, 0, 1));
    const frontFacing = smoothstep(clamp((this.focusAge - 1.35) / 1.10, 0, 1));
    this.focusYaw = (1 - frontFacing) * Math.atan2(x - this.position.x, Math.max(1, this.position.z - this.anchor.z));
    this.destination.set(x, center, lerp(this.focusFromDepth, this.anchor.z + standOff, dolly));
    this.orbitCenter.set(x, center, this.anchor.z);
    this.pivot.lerp(this.orbitCenter, 1 - Math.exp(-5 * step));
    const track = smoothstep(clamp((this.focusAge - 1.65) / 0.85, 0, 1));
    const tangent = framing ? focusTangent(framing, seconds, standOff, this.aspect,
      this.reference.x - this.anchor.x + clamp(x - this.position.x, -0.18, 0.18) * track,
      this.reference.z - this.anchor.z + clamp(this.destination.z - this.position.z, -0.18, 0.18) * track,
      1 - this.bottomInset) :
      height * 0.5 / (standOff * 0.88 * Math.min(1, this.aspect));
    this.lens.target = lerp(this.focusFromLens, Math.log(tangent), lens);
    this.lift.target = this.bottomInset * lens;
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

  private apply(openingRadius?: number) {
    // Evaluate between simulation ticks so irregular display intervals do not repeat or skip poses.
    const remainder = Math.max(0, this.accumulated);
    this.camera.position.copy(this.position).addScaledVector(this.velocity, remainder);
    this.camera.position.x = clamp(this.camera.position.x, this.home.x - this.halfWidth, this.home.x + this.halfWidth);
    const yaw = this.yaw.value + this.yaw.velocity * remainder;
    const pitch = clamp(this.pitch.value + this.pitch.velocity * remainder, pitchMin, 0);
    const elevation = -pitch;
    const overhead = MathUtils.smootherstep(elevation, 19 * radians, 74 * radians);
    const align = MathUtils.smootherstep(elevation, 0, 54 * radians);
    const orbit = this.orbitCenter.copy(this.pivot).lerp(this.stageCenter, overhead);
    const { x, y, z } = this.camera.position;
    const radius = openingRadius ?? lerp(Math.max(0.75, Math.hypot(x - orbit.x, z - orbit.z)), this.home.z - this.stageCenter.z, overhead);
    const horizontal = Math.cos(elevation);
    this.camera.position.set(orbit.x + lerp(x - orbit.x, -Math.sin(yaw) * radius, align) * horizontal,
      lerp(y, orbit.y, 1 - horizontal) + Math.sin(elevation) * radius,
      orbit.z + lerp(z - orbit.z, Math.cos(yaw) * radius, align) * horizontal);
    this.camera.rotation.set(pitch, -yaw, 0, 'YXZ');
    const zoom = this.zoom.value + this.zoom.velocity * remainder;
    const lens = this.lens.value + this.lens.velocity * remainder;
    const fov = 2 * Math.atan(Math.exp(lerp(lens, Math.log(this.homeTangent), overhead) - zoom)) / radians;
    const shift = -(this.lift.value + this.lift.velocity * remainder) * (1 - overhead);
    if (fov !== this.camera.fov || this.camera.aspect !== this.aspect || shift !== this.camera.projectionMatrix.elements[9]) {
      this.camera.fov = fov;
      this.camera.aspect = this.aspect;
      this.camera.updateProjectionMatrix();
      this.camera.projectionMatrix.elements[9] = shift;
      this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }
    this.camera.updateMatrixWorld();
  }

  snapshot() {
    return { position: this.camera.position.toArray(), velocity: this.velocity.toArray(), yaw: -this.camera.rotation.y,
      pitch: this.camera.rotation.x, yawRate: this.yaw.velocity, pitchRate: this.pitch.velocity,
      fov: this.camera.fov, focus: this.focusIndex, automatic: this.intent !== 'free' };
  }
}
