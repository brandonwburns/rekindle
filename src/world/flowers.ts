import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { heightAt, LAYOUT } from './terrain';
import { patchMaterial } from './warmth';
import { mulberry32, springPop, clamp } from '../util/math';

function paintSolid(geo: THREE.BufferGeometry, color: THREE.Color) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = color.r;
    c[i * 3 + 1] = color.g;
    c[i * 3 + 2] = color.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** A snowdrop: arched stem, three white petals hanging like a little bell. */
function snowdropGeometry() {
  const green = new THREE.Color(0.22, 0.42, 0.22);
  const white = new THREE.Color(0.98, 0.98, 0.95);
  const parts: THREE.BufferGeometry[] = [];
  const stem = new THREE.CylinderGeometry(0.007, 0.011, 0.2, 5);
  stem.translate(0, 0.1, 0);
  parts.push(paintSolid(stem, green));
  const arch = new THREE.CylinderGeometry(0.006, 0.007, 0.06, 5);
  arch.translate(0, 0.03, 0);
  arch.rotateZ(-1.1);
  arch.translate(0, 0.2, 0);
  parts.push(paintSolid(arch, green));
  const tip = new THREE.Vector3(0.05, 0.225, 0);
  const cap = new THREE.SphereGeometry(0.012, 6, 4);
  cap.translate(tip.x, tip.y, tip.z);
  parts.push(paintSolid(cap, green));
  for (let i = 0; i < 3; i++) {
    const petal = new THREE.SphereGeometry(0.018, 7, 5);
    petal.scale(1, 2.2, 0.8);
    petal.translate(0, -0.035, 0);
    petal.rotateX(0.35);
    petal.rotateY((i / 3) * Math.PI * 2);
    petal.translate(tip.x, tip.y - 0.005, tip.z);
    parts.push(paintSolid(petal, white));
  }
  for (let i = 0; i < 2; i++) {
    const leaf = new THREE.CylinderGeometry(0.004, 0.012, 0.16, 4);
    leaf.scale(2.2, 1, 0.5);
    leaf.translate(0, 0.08, 0);
    leaf.rotateZ(i === 0 ? 0.25 : -0.3);
    leaf.rotateY(i * 1.7);
    parts.push(paintSolid(leaf, green.clone().multiplyScalar(0.85)));
  }
  return mergeGeometries(parts)!;
}

interface Flower {
  lantern: number;
  dist: number;
  pos: THREE.Vector3;
  yaw: number;
  scale: number;
  popAt: number; // world time when it springs up, -1 = not yet
  popped: boolean;
}

/** Snowdrops hidden around each lantern; they spring up as the warmth washes over them. */
export class Snowdrops {
  readonly mesh: THREE.InstancedMesh;
  private flowers: Flower[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);
  onPop?: (pos: THREE.Vector3) => void;

  constructor(perLantern = 22) {
    const rng = mulberry32(555);
    LAYOUT.lanterns.forEach((l, li) => {
      let placed = 0;
      for (let tries = 0; tries < 400 && placed < perLantern; tries++) {
        // grow in little clumps
        const a = rng() * Math.PI * 2;
        const r = 1.4 + Math.pow(rng(), 0.8) * 6.5;
        const cx = l.x + Math.cos(a) * r;
        const cz = l.y + Math.sin(a) * r;
        const clump = 1 + Math.floor(rng() * 3);
        for (let k = 0; k < clump && placed < perLantern; k++) {
          const x = cx + (rng() - 0.5) * 0.35;
          const z = cz + (rng() - 0.5) * 0.35;
          this.flowers.push({
            lantern: li,
            dist: Math.hypot(x - l.x, z - l.y),
            pos: new THREE.Vector3(x, heightAt(x, z) - 0.02, z),
            yaw: rng() * Math.PI * 2,
            scale: 1.35 + rng() * 0.65,
            popAt: -1,
            popped: false,
          });
          placed++;
        }
      }
    });
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }));
    this.mesh = new THREE.InstancedMesh(snowdropGeometry(), mat, this.flowers.length);
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.flowers.forEach((_f, i) => this.write(i, 0));
  }

  /** Schedule flowers around a lantern to pop as a wave of radius R(t) passes them. */
  schedule(lantern: number, startTime: number, radius: number, duration: number) {
    for (const f of this.flowers) {
      if (f.lantern !== lantern || f.popAt >= 0) continue;
      const frac = clamp(f.dist / radius, 0, 1);
      // invert the wave's ease-out-cubic so each flower pops right as the wave reaches it
      const u = 1 - Math.cbrt(1 - frac);
      f.popAt = startTime + u * duration + Math.random() * 0.08;
    }
  }

  private write(i: number, k: number) {
    const f = this.flowers[i];
    this.q.setFromAxisAngle(this.up, f.yaw);
    this.s.setScalar(Math.max(k, 0.0001) * f.scale);
    this.m.compose(f.pos, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  update(time: number) {
    let dirty = false;
    this.flowers.forEach((f, i) => {
      if (f.popAt < 0 || time < f.popAt) return;
      const t = (time - f.popAt) / 0.7;
      if (!f.popped) {
        f.popped = true;
        this.onPop?.(f.pos);
      }
      if (t <= 1.05) {
        this.write(i, springPop(t));
        dirty = true;
      }
    });
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
