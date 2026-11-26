import * as THREE from 'three';
import { CAMERA } from '../config';
import { heightAt } from '../world/terrain';
import { colliders } from '../world/colliders';
import { clamp, damp, lerp } from '../util/math';

/** A close third-person camera that follows the spirit, with a little life of its own. */
export class FollowCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw: number;
  pitch = CAMERA.pitch;
  distance = CAMERA.distance;
  private target = new THREE.Vector3();
  private shake = 0;
  private fovKick = 0;
  private extraDistance = 0;
  private focusBlend = 0;
  private focus = new THREE.Vector3();
  private initialized = false;

  constructor(aspect: number, yaw: number) {
    this.camera = new THREE.PerspectiveCamera(CAMERA.fov, aspect, 0.05, 900);
    this.yaw = yaw;
  }

  look(dx: number, dy: number) {
    this.yaw -= dx * CAMERA.sensitivity;
    this.pitch = clamp(this.pitch + dy * CAMERA.sensitivity, CAMERA.minPitch, CAMERA.maxPitch);
  }

  zoom(delta: number) {
    this.distance = clamp(this.distance + delta * 0.0025, CAMERA.minDistance, CAMERA.maxDistance);
  }

  addShake(amount: number) {
    this.shake = Math.min(1, this.shake + amount);
  }

  kickFov(amount: number) {
    this.fovKick += amount;
  }

  /** Frame both the spirit and something it's looking at (a lantern being kindled). */
  setFocus(point: THREE.Vector3 | null) {
    if (point) this.focus.copy(point);
    this.focusBlend = point ? 1 : 0;
  }

  snap() {
    this.initialized = false;
  }

  /** Horizontal forward direction of the camera (for camera-relative movement). */
  get forward() {
    return new THREE.Vector2(-Math.sin(this.yaw), -Math.cos(this.yaw));
  }

  private blend = 0;
  private collDist = CAMERA.distance;

  update(dt: number, playerPos: THREE.Vector3, speed: number, time: number) {
    this.blend = lerp(this.blend, this.focusBlend, damp(4, dt));
    const want = playerPos.clone();
    want.y += CAMERA.height;
    if (this.blend > 0.001) want.lerp(this.focus.clone().setY(want.y), this.blend * 0.35);
    if (!this.initialized) {
      this.target.copy(want);
      this.initialized = true;
    }
    this.target.lerp(want, damp(CAMERA.follow, dt));
    // pull back a touch when moving fast or framing a lantern
    const targetExtra = clamp((speed - 4) * 0.12, 0, 0.9) + this.blend * 0.7;
    this.extraDistance = lerp(this.extraDistance, targetExtra, damp(3, dt));
    const cp = Math.cos(this.pitch);
    // don't end up inside a tree: pull in in front of anything between us and the spirit
    const want2 = this.distance + this.extraDistance;
    let allowed = want2;
    const dx = Math.sin(this.yaw);
    const dz = Math.cos(this.yaw);
    const reach = want2 * cp;
    for (const c of colliders) {
      if (c.kind !== 'circle' || c.r < 0.08) continue;
      const ox = this.target.x - c.x;
      const oz = this.target.z - c.z;
      const R = c.r + 0.3;
      const b = ox * dx + oz * dz;
      const cc = ox * ox + oz * oz - R * R;
      const disc = b * b - cc;
      if (disc <= 0) continue;
      const s = -b - Math.sqrt(disc);
      if (s > 0.3 && s < reach) allowed = Math.min(allowed, Math.max(CAMERA.minDistance * 0.6, (s - 0.1) / cp));
    }
    this.collDist = allowed < this.collDist ? lerp(this.collDist, allowed, damp(18, dt)) : lerp(this.collDist, allowed, damp(2.5, dt));
    const dist = this.collDist;
    const pos = new THREE.Vector3(
      this.target.x + Math.sin(this.yaw) * cp * dist,
      this.target.y + Math.sin(this.pitch) * dist,
      this.target.z + Math.cos(this.yaw) * cp * dist,
    );
    // stay above the snow
    const floor = heightAt(pos.x, pos.z) + 0.35;
    if (pos.y < floor) pos.y = floor;
    this.camera.position.copy(pos);
    const look = this.target.clone();
    look.y += 0.05;
    // handheld shake, decaying
    if (this.shake > 0.001) {
      const s = this.shake * this.shake * 0.08;
      this.camera.position.x += (Math.sin(time * 61) + Math.sin(time * 37)) * s;
      this.camera.position.y += (Math.sin(time * 53) + Math.sin(time * 29)) * s;
      this.shake *= Math.exp(-dt * 5);
    }
    this.camera.lookAt(look);
    this.fovKick *= Math.exp(-dt * 4);
    const fov = CAMERA.fov + this.fovKick + clamp(speed - 5, 0, 6) * 0.8;
    if (Math.abs(this.camera.fov - fov) > 0.01) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }
}
