import * as THREE from 'three';
import { patchMaterial } from '../world/warmth';
import { createFlame, createGlowSprite } from '../fx/flame';
import { clamp, damp, lerp } from '../util/math';
import { LANTERN } from '../config';

export interface AnimState {
  speed: number;
  forwardAccel: number;
  turnRate: number;
  grounded: boolean;
  sliding: boolean;
  charging: boolean;
  charge: number;
  stepPhase: number;
  warmth: number;
  vy: number;
}

const mat = (r: number, g: number, b: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
  patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), roughness: 0.75, ...opts }));

/**
 * The lantern spirit: a round, soft little creature in a red knitted hood,
 * carrying a lantern on a crooked staff. The lantern is a real pendulum.
 */
export class SpiritModel {
  readonly root = new THREE.Group(); // at the feet, rotated to face the walking direction
  readonly pivot = new THREE.Group(); // body centre: lean, squash, slide pose
  private staffGroup = new THREE.Group();
  private staffTip = new THREE.Object3D();
  private hoodTip = new THREE.Group();
  private eyes: THREE.Mesh[] = [];
  private feet: THREE.Mesh[] = [];
  private armL: THREE.Mesh;

  // lantern (lives in world space, swings freely)
  readonly lantern = new THREE.Group();
  readonly lanternLight: THREE.PointLight;
  readonly flame = createFlame(3);
  private lanternGlass: THREE.MeshStandardMaterial;
  private glow: THREE.Sprite;
  private rope: THREE.Line;
  private bob = new THREE.Vector3();
  private bobPrev = new THREE.Vector3();
  private pivotPrev = new THREE.Vector3();
  private bobVel = new THREE.Vector3();
  private pivotVel = new THREE.Vector3();
  private accel = new THREE.Vector3();
  private swing = new THREE.Vector2();
  private swingVel = new THREE.Vector2();
  private dip = 0;
  private dipVel = 0;
  private ropeLength = 0.2;
  private initialized = false;

  // springy secondary motion
  private squash = 0;
  private squashVel = 0;
  private hoodAng = new THREE.Vector2();
  private hoodVel = new THREE.Vector2();
  private headPrev = new THREE.Vector3();
  private headVel = new THREE.Vector3();
  private blinkTimer = 2;
  private blink = 0;
  private slideBlend = 0;
  private chargeBlend = 0;

  constructor() {
    const R = 0.3;
    this.pivot.position.y = 0.34;
    this.root.add(this.pivot);

    const bodyMat = mat(0.96, 0.94, 0.9, { emissive: new THREE.Color(0.16, 0.12, 0.09), roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(R, 32, 24), bodyMat);
    body.scale.set(1, 1.04, 0.96);
    body.castShadow = true;
    this.pivot.add(body);

    // red knitted hood: a cap tilted back so the face shows, a white fluffy rim, a floppy point
    const red = mat(0.62, 0.08, 0.07, { roughness: 0.95, emissive: new THREE.Color(0.09, 0.012, 0.01) });
    const hood = new THREE.Group();
    hood.rotation.x = -0.42;
    hood.position.set(0, 0.015, -0.01);
    this.pivot.add(hood);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(R * 1.06, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.42), red);
    cap.castShadow = true;
    hood.add(cap);
    const rimY = Math.cos(Math.PI * 0.42) * R * 1.06;
    const rimR = Math.sin(Math.PI * 0.42) * R * 1.06;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.038, 10, 40), mat(0.97, 0.96, 0.93, { roughness: 1 }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = rimY;
    hood.add(rim);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.3, 20, 1, true), red);
    cone.position.y = R * 1.02 + 0.1;
    cone.castShadow = true;
    hood.add(cone);
    this.hoodTip.position.y = R * 1.02 + 0.22;
    hood.add(this.hoodTip);
    const tipCone = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.24, 16), red);
    tipCone.position.y = 0.1;
    tipCone.castShadow = true;
    this.hoodTip.add(tipCone);
    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10), mat(0.98, 0.97, 0.95, { roughness: 1 }));
    pom.position.y = 0.23;
    pom.castShadow = true;
    this.hoodTip.add(pom);

    // face
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14100f, roughness: 0.25 });
    const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), eyeMat);
      eye.scale.set(0.85, 1.2, 0.5);
      eye.position.set(s * 0.095, 0.005, R * 0.93);
      eye.rotation.y = s * 0.3;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), shine);
      glint.position.set(0.012, 0.016, 0.03);
      eye.add(glint);
      this.pivot.add(eye);
      this.eyes.push(eye);
      const cheek = new THREE.Mesh(
        new THREE.CircleGeometry(0.036, 16),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.45, 0.45), transparent: true, opacity: 0.45, depthWrite: false }),
      );
      cheek.position.set(s * 0.175, -0.06, R * 0.83);
      cheek.lookAt(new THREE.Vector3(s * 0.175 * 3, -0.06 * 3, R * 0.83 * 3));
      this.pivot.add(cheek);
    }

    // felt boots
    const boot = mat(0.5, 0.33, 0.2, { roughness: 1 });
    for (const s of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 14, 10), boot);
      foot.scale.set(1, 0.68, 1.45);
      foot.position.set(s * 0.11, -0.3, 0.03);
      foot.castShadow = true;
      this.pivot.add(foot);
      this.feet.push(foot);
    }

    // stubby arms
    const armGeo = new THREE.CapsuleGeometry(0.042, 0.08, 4, 8);
    this.armL = new THREE.Mesh(armGeo, bodyMat);
    this.armL.position.set(-0.29, -0.06, 0.02);
    this.armL.rotation.z = -0.5;
    this.pivot.add(this.armL);

    // staff: held in the right hand, curving forward over the shoulder into a hook
    this.staffGroup.position.set(0.29, -0.05, 0.08);
    this.pivot.add(this.staffGroup);
    const armR = new THREE.Mesh(armGeo, bodyMat);
    armR.rotation.z = 0.4;
    this.staffGroup.add(armR);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.03, -0.2, 0.0),
      new THREE.Vector3(0.04, 0.25, 0.0),
      new THREE.Vector3(0.05, 0.58, 0.03),
      new THREE.Vector3(0.08, 0.76, 0.18),
      new THREE.Vector3(0.12, 0.74, 0.36),
      new THREE.Vector3(0.13, 0.66, 0.42),
    ]);
    const staff = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.017, 7), mat(0.36, 0.22, 0.12, { roughness: 0.9 }));
    staff.castShadow = true;
    this.staffGroup.add(staff);
    this.staffTip.position.set(0.13, 0.655, 0.42);
    this.staffGroup.add(this.staffTip);

    // the lantern: iron frame, warm glass, a flame and a light
    const iron = new THREE.MeshStandardMaterial({ color: 0x1c1a1d, roughness: 0.55, metalness: 0.6 });
    const capGeo = new THREE.ConeGeometry(0.085, 0.07, 6);
    const top = new THREE.Mesh(capGeo, iron);
    top.position.y = -0.03;
    this.lantern.add(top);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), iron);
    ring.position.y = 0.012;
    this.lantern.add(ring);
    const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.025, 6), iron);
    basePlate.position.y = -0.2;
    this.lantern.add(basePlate);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 4), iron);
      post.position.set(Math.cos(a) * 0.066, -0.125, Math.sin(a) * 0.066);
      this.lantern.add(post);
    }
    this.lanternGlass = new THREE.MeshStandardMaterial({
      color: new THREE.Color(1.0, 0.85, 0.6),
      emissive: new THREE.Color(1.0, 0.55, 0.2),
      emissiveIntensity: 1.2,
      transparent: true,
      opacity: 0.55,
      roughness: 0.15,
      depthWrite: false,
    });
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.14, 6, 1, true), this.lanternGlass);
    glass.position.y = -0.125;
    this.lantern.add(glass);
    this.flame.mesh.position.y = -0.18;
    this.flame.uniforms.uScale.value.set(0.05, 0.1);
    this.lantern.add(this.flame.mesh);
    this.glow = createGlowSprite(new THREE.Color(1.0, 0.62, 0.3), 0.6, 0.2);
    this.glow.position.y = -0.13;
    this.lantern.add(this.glow);
    this.lanternLight = new THREE.PointLight(new THREE.Color(1.0, 0.6, 0.3), 2, 8, 2);
    this.lanternLight.position.y = -0.12;
    this.lantern.add(this.lanternLight);

    const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]);
    this.rope = new THREE.Line(ropeGeo, new THREE.LineBasicMaterial({ color: 0x2a2220 }));
    this.rope.frustumCulled = false;
  }

  /** Objects that live in world space rather than under `root`. */
  get worldObjects() {
    return [this.lantern, this.rope];
  }

  get lanternWorldPosition() {
    return this.lanternLight.getWorldPosition(new THREE.Vector3());
  }

  get lanternVelocity() {
    return this.bobVel;
  }

  /** Squash (negative) or stretch (positive) kick. */
  kick(amount: number) {
    this.squashVel += amount;
  }

  /** Teleport without the lantern flailing. */
  resetLantern() {
    this.initialized = false;
  }

  update(dt: number, time: number, s: AnimState) {
    const k = damp(10, dt);
    this.slideBlend = lerp(this.slideBlend, s.sliding ? 1 : 0, damp(s.sliding ? 14 : 8, dt));
    this.chargeBlend = lerp(this.chargeBlend, s.charging ? 1 : 0, damp(8, dt));
    const sb = this.slideBlend;
    const cb = this.chargeBlend;

    // squash & stretch spring
    const stiffness = 170;
    const dampingC = 11;
    this.squashVel += (-this.squash * stiffness - this.squashVel * dampingC) * dt;
    this.squash += this.squashVel * dt;
    const airStretch = s.grounded || s.sliding ? 0 : clamp(s.vy * 0.018, -0.08, 0.12);
    const breathe = Math.sin(time * 2.2) * 0.012 * (1 - Math.min(s.speed / 2, 1));
    const st = clamp(this.squash + airStretch + breathe + cb * (0.06 + s.charge * 0.05), -0.35, 0.35);
    this.pivot.scale.set(1 - st * 0.5, 1 + st, 1 - st * 0.5);

    // walking: bob and waddle
    const walk = s.grounded && !s.sliding ? clamp(s.speed / 4, 0, 1) : 0;
    const ph = s.stepPhase;
    const bobY = Math.abs(Math.sin(ph)) * 0.045 * walk;
    const waddle = Math.sin(ph) * 0.1 * walk;
    const lean = clamp(s.speed * 0.035 + s.forwardAccel * 0.012, -0.25, 0.35) * (1 - sb);
    const turnRoll = clamp(-s.turnRate * s.speed * 0.02, -0.3, 0.3);
    const shiver = s.warmth < 0.25 ? (0.25 - s.warmth) * 0.25 * Math.sin(time * 55) : 0;
    const targetPitch = lerp(lean - cb * 0.12, 1.42, sb);
    this.pivot.rotation.x = lerp(this.pivot.rotation.x, targetPitch, k);
    this.pivot.rotation.z = lerp(this.pivot.rotation.z, (waddle + turnRoll) * (1 - sb) + shiver, k);
    this.pivot.position.y = lerp(0.34 + bobY - Math.max(-st, 0) * 0.12, 0.3, sb);

    // feet: alternate steps; in a slide they kick up behind
    this.feet.forEach((f, i) => {
      const phase = ph + i * Math.PI;
      const lift = Math.max(0, Math.sin(phase)) * 0.07 * walk;
      const fwd = Math.cos(phase) * 0.06 * walk;
      f.position.y = lerp(-0.3 + lift, -0.26 + Math.sin(time * 14 + i * 2) * 0.03, sb);
      f.position.z = lerp(0.03 + fwd, -0.22, sb);
      f.position.x = lerp((i === 0 ? -1 : 1) * 0.11, (i === 0 ? -1 : 1) * 0.16, sb);
      f.rotation.x = lerp(-fwd * 3, -0.9, sb);
    });
    this.armL.rotation.z = lerp(-0.5 - Math.sin(ph) * 0.3 * walk, -1.6, sb);
    this.armL.rotation.x = lerp(Math.sin(ph) * 0.4 * walk, -1.2, sb);

    // staff: raised while gathering light, held upright while sliding
    this.staffGroup.rotation.x = lerp(lerp(0.05, -0.35 - s.charge * 0.15, cb), -1.25, sb);
    this.staffGroup.rotation.z = lerp(-0.05, 0.1, sb);

    // blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blink = 0.16;
      this.blinkTimer = 2 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt);
    const lid = this.blink > 0 ? 0.12 : s.charging ? 0.55 : 1;
    for (const e of this.eyes) e.scale.y = lerp(e.scale.y, 1.2 * lid, damp(30, dt));

    this.root.updateMatrixWorld(true);

    // hood tip: a damped spring pushed around by the head's acceleration
    const head = this.hoodTip.getWorldPosition(new THREE.Vector3());
    if (dt > 0) {
      const v = head.clone().sub(this.headPrev).divideScalar(dt);
      const a = v.clone().sub(this.headVel).divideScalar(dt);
      this.headVel.copy(v);
      this.headPrev.copy(head);
      // to the hood's local frame (yaw only is good enough)
      const yaw = this.root.rotation.y;
      const ax = a.x * Math.cos(yaw) - a.z * Math.sin(yaw);
      const az = a.x * Math.sin(yaw) + a.z * Math.cos(yaw);
      const force = new THREE.Vector2(clamp(az, -60, 60), clamp(-ax, -60, 60));
      this.hoodVel.x += (-this.hoodAng.x * 90 - this.hoodVel.x * 7 - force.x * 0.02) * dt;
      this.hoodVel.y += (-this.hoodAng.y * 90 - this.hoodVel.y * 7 - force.y * 0.02) * dt;
      this.hoodAng.addScaledVector(this.hoodVel, dt);
      this.hoodAng.x = clamp(this.hoodAng.x, -1.1, 1.1);
      this.hoodAng.y = clamp(this.hoodAng.y, -1.1, 1.1);
      this.hoodTip.rotation.x = -0.35 + this.hoodAng.x - sb * 0.5;
      this.hoodTip.rotation.z = this.hoodAng.y;
    }

    this.updateLantern(dt, s);
  }

  private updateLantern(dt: number, s: AnimState) {
    const pivot = this.staffTip.getWorldPosition(new THREE.Vector3());
    if (!this.initialized) {
      this.pivotPrev.copy(pivot);
      this.pivotVel.set(0, 0, 0);
      this.accel.set(0, 0, 0);
      this.swing.set(0, 0);
      this.swingVel.set(0, 0);
      this.dip = 0;
      this.dipVel = 0;
      this.bob.copy(pivot).y -= this.ropeLength;
      this.bobPrev.copy(this.bob);
      this.initialized = true;
    }
    if (dt > 0) {
      // how the hand holding the staff is accelerating (smoothed, so jolts don't fling it)
      const v = pivot.clone().sub(this.pivotPrev).divideScalar(dt);
      const a = v.clone().sub(this.pivotVel).divideScalar(dt);
      this.pivotVel.copy(v);
      this.accel.lerp(a.clampLength(0, 30), damp(14, dt));
    }
    this.pivotPrev.copy(pivot);

    // a heavy, damped pendulum in the spirit's own frame (x = sideways, y = forward)
    const yaw = this.root.rotation.y;
    const c = Math.cos(yaw);
    const sn = Math.sin(yaw);
    const ax = this.accel.x * c - this.accel.z * sn;
    const az = this.accel.x * sn + this.accel.z * c;
    const L = LANTERN.length;
    const omega = Math.sqrt(9.8 / L);
    const zeta = LANTERN.damping;
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.swingVel.x += (-omega * omega * Math.sin(this.swing.x) - 2 * zeta * omega * this.swingVel.x - (ax / L) * LANTERN.response) * h;
      this.swingVel.y += (-omega * omega * Math.sin(this.swing.y) - 2 * zeta * omega * this.swingVel.y - (az / L) * LANTERN.response) * h;
      this.swing.addScaledVector(this.swingVel, h);
    }
    // soft limit: the heavier the swing, the harder it's pulled back
    const m = LANTERN.maxAngle;
    this.swing.set(m * Math.tanh(this.swing.x / m), m * Math.tanh(this.swing.y / m));
    // a little vertical give on hops and landings
    this.dipVel += (-this.dip * 160 - this.dipVel * 12 - this.accel.y * 0.012) * dt;
    this.dip = clamp(this.dip + this.dipVel * dt, -0.05, 0.05);

    const lx = Math.sin(this.swing.x) * this.ropeLength;
    const lz = Math.sin(this.swing.y) * this.ropeLength;
    const ly = -Math.cos(this.swing.x) * Math.cos(this.swing.y) * this.ropeLength + this.dip;
    this.bobPrev.copy(this.bob);
    this.bob.set(pivot.x + lx * c + lz * sn, pivot.y + ly, pivot.z - lx * sn + lz * c);
    // keep it off the body
    const center = this.pivot.getWorldPosition(new THREE.Vector3());
    const dir = this.bob.clone().sub(center);
    const dc = dir.length();
    if (dc < 0.42) this.bob.copy(center).addScaledVector(dir, 0.42 / (dc || 1));
    if (dt > 0) this.bobVel.lerp(this.bob.clone().sub(this.bobPrev).divideScalar(dt), damp(10, dt));

    this.lantern.position.copy(this.bob);
    const up = new THREE.Vector3().subVectors(pivot, this.bob).normalize();
    const qAlign = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    this.lantern.quaternion.copy(qAlign).multiply(qYaw);

    const ropePos = this.rope.geometry.attributes.position as THREE.BufferAttribute;
    ropePos.setXYZ(0, pivot.x, pivot.y, pivot.z);
    const topOfLantern = new THREE.Vector3(0, 0.012, 0).applyQuaternion(this.lantern.quaternion).add(this.bob);
    ropePos.setXYZ(1, topOfLantern.x, topOfLantern.y, topOfLantern.z);
    ropePos.needsUpdate = true;

    // the flame leans away from the way the lantern moves, and shrinks with the cold
    this.flame.uniforms.uLean.value.set(-this.bobVel.x * 0.12, 0, -this.bobVel.z * 0.12).clampLength(0, 0.9);
    const w = s.warmth;
    const size = 0.35 + 0.65 * w + s.charge * 0.45;
    this.flame.uniforms.uScale.value.set(0.05 * size, 0.105 * size);
    this.flame.uniforms.uIntensity.value = 2.4 + s.charge * 3;
    const flicker = w < 0.25 ? 0.75 + 0.25 * Math.sin(performance.now() * 0.05) * Math.sin(performance.now() * 0.031) : 1;
    this.lanternLight.intensity = (0.4 + 1.3 * w + s.charge * 1.8) * flicker;
    this.lanternLight.distance = 4 + 4 * w + s.charge * 3;
    this.lanternGlass.emissiveIntensity = (0.35 + 0.9 * w + s.charge * 2) * flicker;
    (this.glow.material as THREE.SpriteMaterial).opacity = (0.06 + 0.14 * w + s.charge * 0.3) * flicker;
    this.glow.scale.setScalar(0.5 + 0.35 * w + s.charge * 0.8);
  }
}
