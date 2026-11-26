import * as THREE from 'three';
import { heightAt } from './terrain';
import { patchMaterial } from './warmth';
import { createFlame, createGlowSprite } from '../fx/flame';
import { mulberry32, clamp, valueNoise2 } from '../util/math';
import { addCircle } from './colliders';

export type LanternState = 'dark' | 'lit';

const WARM_GLOW = new THREE.Color(1.0, 0.4, 0.1);
const COLD_GLOW = new THREE.Color(0.08, 0.14, 0.3);

/**
 * A traditional Finnish ice lantern (jäälyhty): a hollow shell of ice with a
 * candle inside, sitting on a mound of snow. Starts frosted over and dark.
 */
export class IceLantern {
  readonly group = new THREE.Group();
  readonly base: THREE.Vector3;
  readonly top: THREE.Vector3; // where the flame sits, in world space
  state: LanternState = 'dark';
  /** 0..1, how much light the player is gathering toward this lantern. */
  anticipation = 0;
  litAt = -1;
  focused = false;

  private shellMat: THREE.MeshStandardMaterial;
  private innerMat: THREE.MeshStandardMaterial;
  private lid: THREE.Mesh;
  private lidVel = new THREE.Vector3();
  private lidSpin = new THREE.Vector3();
  private lidFlying = false;
  private flame = createFlame();
  private wisp: THREE.Sprite;
  private halo: THREE.Sprite;
  private ring: THREE.Mesh;
  readonly light: THREE.PointLight;
  private seed: number;

  constructor(x: number, z: number, index: number) {
    this.seed = index * 17.3;
    const y = heightAt(x, z);
    this.base = new THREE.Vector3(x, y, z);
    this.group.position.copy(this.base);
    const rng = mulberry32(100 + index);

    // snow mound
    const snowMat = patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.9, 0.93, 1.0), roughness: 0.9 }));
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 12), snowMat);
    mound.scale.set(1, 0.36, 1);
    mound.position.y = -0.05;
    mound.receiveShadow = true;
    this.group.add(mound);

    const lift = 0.2;
    // ice shell: outer wall + inner wall for thickness, with a ragged rim
    const shellGeo = new THREE.CylinderGeometry(0.3, 0.35, 0.58, 18, 4, true);
    const pos = shellGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const yv = pos.getY(i);
      const a = Math.atan2(pos.getZ(i), pos.getX(i));
      const wob = 1 + (valueNoise2(a * 3 + index * 5, yv * 4) - 0.5) * 0.12;
      pos.setX(i, pos.getX(i) * wob);
      pos.setZ(i, pos.getZ(i) * wob);
      if (yv > 0.28) pos.setY(i, yv + (valueNoise2(a * 5 + index, 3) - 0.5) * 0.12);
    }
    shellGeo.computeVertexNormals();
    this.shellMat = patchMaterial(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(0.55, 0.7, 0.9),
        roughness: 0.15,
        metalness: 0,
        transparent: true,
        opacity: 0.7,
        emissive: COLD_GLOW.clone(),
        emissiveIntensity: 0.4,
        side: THREE.FrontSide,
      }),
    );
    const shell = new THREE.Mesh(shellGeo, this.shellMat);
    shell.position.y = lift + 0.29;
    shell.castShadow = true;
    this.group.add(shell);
    this.innerMat = this.shellMat.clone();
    this.innerMat.side = THREE.BackSide;
    this.innerMat.opacity = 0.55;
    patchMaterial(this.innerMat);
    const inner = new THREE.Mesh(shellGeo, this.innerMat);
    inner.scale.set(0.8, 0.98, 0.8);
    inner.position.copy(shell.position);
    this.group.add(inner);

    // candle
    const candle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.062, 0.18, 12),
      patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.88, 0.72), roughness: 0.6 })),
    );
    candle.position.y = lift + 0.09;
    this.group.add(candle);

    this.top = new THREE.Vector3(x, y + lift + 0.2, z);
    this.flame.mesh.position.set(0, lift + 0.19, 0);
    this.flame.uniforms.uIntensity.value = 0;
    this.flame.uniforms.uScale.value.set(0.075, 0.18);
    this.group.add(this.flame.mesh);

    // frosted lid of snow that pops off when lit
    this.lid = new THREE.Mesh(new THREE.SphereGeometry(0.36, 16, 10), snowMat);
    this.lid.scale.set(1, 0.34, 1);
    this.lid.position.y = lift + 0.6;
    this.lid.rotation.y = rng() * Math.PI;
    this.lid.castShadow = true;
    this.group.add(this.lid);

    // a faint wisp of cold light inside, to draw the eye while dark
    this.wisp = createGlowSprite(new THREE.Color(0.5, 0.7, 1.0), 0.4, 0.4);
    this.wisp.position.y = lift + 0.3;
    this.group.add(this.wisp);
    this.halo = createGlowSprite(new THREE.Color(1.0, 0.6, 0.25), 1.8, 0);
    this.halo.position.y = lift + 0.35;
    this.group.add(this.halo);

    // ground ring shown when you're close enough to kindle
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95, 1.08, 64),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.0, 0.7, 0.35),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.16;
    this.group.add(this.ring);

    this.light = new THREE.PointLight(new THREE.Color(1.0, 0.6, 0.3), 0, 15, 1.5);
    this.light.position.set(0, lift + 1.05, 0);
    this.group.add(this.light);

    addCircle(x, z, 0.5);
  }

  /** Called on the release: pop the lid and light the candle. */
  kindle(time: number) {
    this.state = 'lit';
    this.litAt = time;
    this.lidFlying = true;
    this.lidVel.set((Math.random() - 0.5) * 1.5, 3.4, (Math.random() - 0.5) * 1.5);
    this.lidSpin.set(Math.random() * 6 - 3, Math.random() * 4, Math.random() * 6 - 3);
  }

  get lidWorldPosition() {
    return this.lid.getWorldPosition(new THREE.Vector3());
  }

  update(dt: number, time: number) {
    const t = time + this.seed;
    const ringMat = this.ring.material as THREE.MeshBasicMaterial;
    if (this.state === 'dark') {
      const a = this.anticipation;
      const pulse = 0.5 + 0.5 * Math.sin(t * 1.6);
      this.wisp.position.y = 0.5 + Math.sin(t * 1.3) * 0.05;
      this.wisp.position.x = Math.sin(t * 0.9) * 0.04;
      (this.wisp.material as THREE.SpriteMaterial).color.setRGB(0.5 + a * 0.6, 0.7 + a * 0.05, 1.0 - a * 0.7);
      (this.wisp.material as THREE.SpriteMaterial).opacity = 0.2 + pulse * 0.15 + a * 0.45;
      this.wisp.scale.setScalar(0.35 + a * 0.4 + pulse * 0.06);
      const flick = a > 0 ? 0.75 + 0.25 * Math.sin(t * 31) * Math.sin(t * 17) : 1;
      this.shellMat.emissive.copy(COLD_GLOW).lerp(WARM_GLOW, a);
      this.shellMat.emissiveIntensity = (0.1 + pulse * 0.08 + a * 0.6) * flick;
      this.innerMat.emissive.copy(this.shellMat.emissive);
      this.innerMat.emissiveIntensity = this.shellMat.emissiveIntensity;
      this.light.intensity = a * a * 3 * flick;
      // the lid trembles as light gathers
      this.lid.position.x = a > 0.05 ? (Math.random() - 0.5) * 0.03 * a : 0;
      this.lid.position.z = a > 0.05 ? (Math.random() - 0.5) * 0.03 * a : 0;
      const target = this.focused ? 0.55 + 0.3 * Math.sin(time * 4) : 0;
      ringMat.opacity += (target - ringMat.opacity) * clamp(dt * 8, 0, 1);
      this.ring.scale.setScalar(1 + (1 - a) * 0.03 * Math.sin(time * 4));
    } else {
      const since = time - this.litAt;
      const flick =
        0.86 + 0.08 * Math.sin(t * 9.1) + 0.06 * Math.sin(t * 23.3 + 1.7) * Math.sin(t * 3.1);
      const surge = 1 + 1.6 * Math.exp(-since * 2.2); // bright burst that settles
      const on = clamp(since / 0.15, 0, 1);
      this.flame.uniforms.uIntensity.value = 3.2 * on * (0.9 + 0.1 * flick);
      this.light.intensity = 8 * on * flick * Math.min(surge, 1.8);
      this.shellMat.emissive.copy(WARM_GLOW);
      this.shellMat.emissiveIntensity = (0.3 + 0.08 * flick) * on * Math.min(surge, 1.4);
      this.innerMat.emissive.copy(WARM_GLOW);
      this.innerMat.emissiveIntensity = this.shellMat.emissiveIntensity * 1.1;
      (this.halo.material as THREE.SpriteMaterial).opacity = 0.09 * on * flick * Math.min(surge, 1.5);
      (this.wisp.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - since * 3);
      this.wisp.scale.setScalar(0.9 + since * 2);
      ringMat.opacity *= Math.exp(-dt * 6);
      if (this.lidFlying) {
        this.lidVel.y -= 9 * dt;
        this.lid.position.addScaledVector(this.lidVel, dt);
        this.lid.rotation.x += this.lidSpin.x * dt;
        this.lid.rotation.z += this.lidSpin.z * dt;
        const s = Math.max(0, 1 - since * 1.4);
        this.lid.scale.set(s, s * 0.34, s);
        if (s <= 0) {
          this.lidFlying = false;
          this.lid.visible = false;
        }
      }
    }
  }
}
