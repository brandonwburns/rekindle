import * as THREE from 'three';
import { heightAt, LAYOUT } from './terrain';
import { patchMaterial } from './warmth';
import { addBox } from './colliders';
import { clamp } from '../util/math';

const std = (r: number, g: number, b: number, rough = 0.85) =>
  patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), roughness: rough }));

/** A little red sauna cabin at the edge of the clearing. Its windows wake up at the end. */
export class Cabin {
  readonly group = new THREE.Group();
  readonly chimneyTop = new THREE.Vector3();
  readonly windowLight: THREE.PointLight;
  private windowMat: THREE.MeshStandardMaterial;
  private glow = 0;
  private target = 0;

  constructor() {
    const { x, y: z } = LAYOUT.cabin;
    const baseY = heightAt(x, z) - 0.15;
    // face the middle of the clearing
    const yaw = Math.atan2(-x, -z);
    this.group.position.set(x, baseY, z);
    this.group.rotation.y = yaw;

    const red = std(0.42, 0.065, 0.045);
    const trim = std(0.9, 0.9, 0.86);
    const roof = std(0.14, 0.12, 0.12);
    const stone = std(0.33, 0.33, 0.37);
    const wood = std(0.26, 0.16, 0.1);
    const endGrain = std(0.6, 0.44, 0.28);
    const snow = std(0.92, 0.95, 1.0, 0.92);
    this.windowMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.04, 0.05, 0.09),
      emissive: new THREE.Color(1.0, 0.48, 0.16),
      emissiveIntensity: 0,
      roughness: 0.3,
    });

    const W = 3.4;
    const H = 2.1;
    const D = 2.8;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number, shadow = true) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      m.castShadow = shadow;
      m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    add(new THREE.BoxGeometry(W + 0.15, 0.3, D + 0.15), stone, 0, 0.15, 0);
    add(new THREE.BoxGeometry(W, H, D), red, 0, 0.3 + H / 2, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.BoxGeometry(0.14, H, 0.14), trim, (sx * W) / 2, 0.3 + H / 2, (sz * D) / 2);

    // gable ends
    const gable = new THREE.Shape();
    gable.moveTo(-D / 2, 0);
    gable.lineTo(D / 2, 0);
    gable.lineTo(0, 1.05);
    gable.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(gable, { depth: W, bevelEnabled: false });
    gableGeo.rotateY(Math.PI / 2);
    gableGeo.translate(-W / 2, 0.3 + H, 0);
    add(gableGeo, red, 0, 0, 0);

    // roof slabs and their thick snow
    const rise = 1.05;
    const half = D / 2;
    const slope = Math.atan2(rise, half);
    const len = Math.hypot(rise, half) + 0.45;
    for (const side of [-1, 1]) {
      const slab = add(new THREE.BoxGeometry(W + 0.5, 0.12, len), roof, 0, 0, 0);
      slab.rotation.x = side * slope;
      slab.position.set(0, 0.3 + H + rise / 2 - 0.1, (side * half) / 2 + side * 0.12);
      const sn = add(new THREE.BoxGeometry(W + 0.62, 0.26, len + 0.08), snow, 0, 0, 0);
      sn.rotation.x = side * slope;
      const nrm = new THREE.Vector3(0, Math.cos(slope), side * Math.sin(slope));
      sn.position.copy(slab.position).addScaledVector(nrm, 0.18);
    }

    // chimney
    add(new THREE.BoxGeometry(0.45, 1.2, 0.45), stone, 0.95, 0.3 + H + 0.75, -0.35);
    add(new THREE.BoxGeometry(0.55, 0.16, 0.55), snow, 0.95, 0.3 + H + 1.4, -0.35);
    this.chimneyTop.set(0.95, 0.3 + H + 1.55, -0.35);

    // door and window on the front (+z)
    add(new THREE.BoxGeometry(0.78, 1.5, 0.06), wood, -0.75, 0.3 + 0.75, D / 2 + 0.03);
    add(new THREE.BoxGeometry(0.92, 0.1, 0.1), trim, -0.75, 0.3 + 1.53, D / 2 + 0.05);
    const win = add(new THREE.BoxGeometry(0.62, 0.56, 0.05), this.windowMat, 0.75, 0.3 + 1.2, D / 2 + 0.03, false);
    win.castShadow = false;
    add(new THREE.BoxGeometry(0.78, 0.08, 0.08), trim, 0.75, 0.3 + 1.52, D / 2 + 0.06);
    add(new THREE.BoxGeometry(0.78, 0.08, 0.08), trim, 0.75, 0.3 + 0.88, D / 2 + 0.06);
    add(new THREE.BoxGeometry(0.08, 0.64, 0.08), trim, 0.4, 0.3 + 1.2, D / 2 + 0.06);
    add(new THREE.BoxGeometry(0.08, 0.64, 0.08), trim, 1.1, 0.3 + 1.2, D / 2 + 0.06);
    add(new THREE.BoxGeometry(0.62, 0.05, 0.05), trim, 0.75, 0.3 + 1.2, D / 2 + 0.07, false);
    add(new THREE.BoxGeometry(0.05, 0.56, 0.05), trim, 0.75, 0.3 + 1.2, D / 2 + 0.07, false);
    // a snowy windowsill
    add(new THREE.BoxGeometry(0.8, 0.08, 0.2), snow, 0.75, 0.3 + 0.86, D / 2 + 0.12);

    // woodpile against the side wall
    const logGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.85, 8);
    logGeo.rotateX(Math.PI / 2);
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 4 - row; i++) {
        const lx = W / 2 + 0.25 + i * 0.22 + row * 0.11;
        const log = add(logGeo, wood, lx, 0.12 + row * 0.19, 0.3);
        const ends = add(new THREE.CircleGeometry(0.1, 8), endGrain, lx, 0.12 + row * 0.19, 0.3 + 0.43, false);
        ends.castShadow = false;
        log.rotation.z = (i * 0.3) % 0.4;
      }
    }
    const pileSnow = add(new THREE.BoxGeometry(0.75, 0.12, 0.9), snow, W / 2 + 0.55, 0.12 + 2 * 0.19 + 0.15, 0.3);
    pileSnow.rotation.z = 0.05;

    this.windowLight = new THREE.PointLight(new THREE.Color(1.0, 0.6, 0.3), 0, 12, 1.7);
    this.windowLight.position.set(0.75, 0.3 + 1.2, D / 2 + 0.6);
    this.group.add(this.windowLight);

    this.group.updateMatrixWorld(true);
    this.chimneyTop.applyMatrix4(this.group.matrixWorld);
    addBox(x, z, W / 2 + 0.2, D / 2 + 0.2, yaw);
  }

  wake() {
    this.target = 1;
  }

  get awake() {
    return this.glow > 0.5;
  }

  get position() {
    return this.group.position;
  }

  update(dt: number, time: number) {
    this.glow += (this.target - this.glow) * clamp(dt * 0.8, 0, 1);
    const flick = 0.9 + 0.06 * Math.sin(time * 7.3) + 0.04 * Math.sin(time * 17.1);
    this.windowMat.emissiveIntensity = this.glow * 1.1 * flick;
    this.windowLight.intensity = this.glow * 5 * flick;
  }
}
