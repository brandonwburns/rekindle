import * as THREE from 'three';
import { heightAt, LAYOUT } from './terrain';
import { patchMaterial } from './warmth';
import { addCircle } from './colliders';
import { mulberry32, clamp } from '../util/math';

const BULB_COLORS = [
  new THREE.Color(1.0, 0.68, 0.28), // warm gold
  new THREE.Color(1.0, 0.16, 0.1), // red
  new THREE.Color(1.0, 0.68, 0.28),
  new THREE.Color(0.25, 0.95, 0.35), // green
  new THREE.Color(1.0, 0.68, 0.28),
  new THREE.Color(0.3, 0.5, 1.0), // blue
];
const OFF = new THREE.Color(0.05, 0.05, 0.07);

interface Bulb {
  lantern: number;
  dist: number;
  order: number;
  onAt: number;
  base: THREE.Color;
  phase: number;
  first: boolean;
}

/**
 * Strings of old-fashioned Christmas lights on little wooden posts around each
 * lantern. Dark at first; they switch on bulb by bulb as the warmth reaches them.
 */
export class FestiveLights {
  readonly group = new THREE.Group();
  private bulbs: Bulb[] = [];
  private mesh: THREE.InstancedMesh;
  private color = new THREE.Color();
  onStringLit?: (pos: THREE.Vector3) => void;
  private bulbPos: THREE.Vector3[] = [];

  constructor() {
    const rng = mulberry32(4242);
    const wood = patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.3, 0.19, 0.11), roughness: 0.9 }));
    const snow = patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.92, 0.95, 1.0), roughness: 0.9 }));
    const postGeo = new THREE.CylinderGeometry(0.045, 0.055, 1.35, 7);
    postGeo.translate(0, 0.675, 0);
    const capGeo = new THREE.SphereGeometry(0.075, 10, 6);
    capGeo.scale(1, 0.55, 1);

    const wirePts: number[] = [];
    const placements: { p: THREE.Vector3; lantern: number; order: number; first: boolean }[] = [];

    LAYOUT.lanterns.forEach((l, li) => {
      const toCenter = Math.atan2(-l.y, -l.x);
      const behind = toCenter + Math.PI;
      const n = 4;
      const posts: THREE.Vector3[] = [];
      for (let i = 0; i < n; i++) {
        const a = behind + (i / (n - 1) - 0.5) * 2.5 + (rng() - 0.5) * 0.15;
        const r = 3.7 + (rng() - 0.5) * 0.6;
        const x = l.x + Math.cos(a) * r;
        const z = l.y + Math.sin(a) * r;
        const y = heightAt(x, z) - 0.12;
        const post = new THREE.Mesh(postGeo, wood);
        post.position.set(x, y, z);
        post.rotation.z = (rng() - 0.5) * 0.12;
        post.rotation.x = (rng() - 0.5) * 0.12;
        post.castShadow = true;
        this.group.add(post);
        const cap = new THREE.Mesh(capGeo, snow);
        cap.position.set(x, y + 1.36, z);
        this.group.add(cap);
        posts.push(new THREE.Vector3(x, y + 1.27, z));
        addCircle(x, z, 0.1);
      }
      let order = 0;
      for (let i = 0; i < posts.length - 1; i++) {
        const A = posts[i];
        const B = posts[i + 1];
        const span = A.distanceTo(B);
        const sag = 0.25 + span * 0.08;
        const point = (t: number) => new THREE.Vector3().lerpVectors(A, B, t).add(new THREE.Vector3(0, -sag * 4 * t * (1 - t), 0));
        const segs = 24;
        for (let s = 0; s < segs; s++) {
          const p0 = point(s / segs);
          const p1 = point((s + 1) / segs);
          wirePts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        }
        const count = Math.max(4, Math.round(span / 0.3));
        for (let b = 1; b < count; b++) {
          const p = point(b / count);
          p.y -= 0.045;
          placements.push({ p, lantern: li, order: order++, first: b === 1 });
        }
      }
    });

    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
    const wires = new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: 0x14110f }));
    this.group.add(wires);

    const bulbGeo = new THREE.SphereGeometry(0.042, 10, 8);
    bulbGeo.scale(1, 1.35, 1);
    this.mesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), placements.length);
    const m = new THREE.Matrix4();
    placements.forEach((pl, i) => {
      m.makeTranslation(pl.p.x, pl.p.y, pl.p.z);
      this.mesh.setMatrixAt(i, m);
      const l = LAYOUT.lanterns[pl.lantern];
      this.bulbs.push({
        lantern: pl.lantern,
        dist: Math.hypot(pl.p.x - l.x, pl.p.z - l.y),
        order: pl.order,
        onAt: -1,
        base: BULB_COLORS[i % BULB_COLORS.length],
        phase: rng() * Math.PI * 2,
        first: pl.first,
      });
      this.bulbPos.push(pl.p);
      this.mesh.setColorAt(i, OFF);
    });
    this.mesh.instanceColor!.needsUpdate = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
  }

  schedule(lantern: number, startTime: number, radius: number, duration: number) {
    for (const b of this.bulbs) {
      if (b.lantern !== lantern || b.onAt >= 0) continue;
      const frac = clamp(b.dist / radius, 0, 1);
      const u = 1 - Math.cbrt(1 - frac);
      b.onAt = startTime + u * duration + b.order * 0.045;
    }
  }

  update(time: number) {
    let dirty = false;
    this.bulbs.forEach((b, i) => {
      if (b.onAt < 0 || time < b.onAt) return;
      const since = time - b.onAt;
      if (b.first && since < 0.1 && !(b as Bulb & { announced?: boolean }).announced) {
        (b as Bulb & { announced?: boolean }).announced = true;
        this.onStringLit?.(this.bulbPos[i]);
      }
      const pop = since < 0.12 ? 2.2 : 1; // a little flash as each bulb comes on
      const twinkle = 0.8 + 0.2 * Math.sin(time * (1.3 + (i % 5) * 0.37) + b.phase);
      this.color.copy(b.base).multiplyScalar(3.2 * twinkle * pop);
      this.mesh.setColorAt(i, this.color);
      dirty = true;
    });
    if (dirty) this.mesh.instanceColor!.needsUpdate = true;
  }
}
