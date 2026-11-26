import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, type Rng, fbm2, lerp, hash2 } from '../util/math';
import { heightAt, LAYOUT } from './terrain';
import { patchMaterial } from './warmth';
import { addCircle } from './colliders';

type ColorFn = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void;

/** Converts to non-indexed and paints a per-vertex color. */
function paint(geo: THREE.BufferGeometry, fn: ColorFn): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (!g.attributes.normal) g.computeVertexNormals();
  g.deleteAttribute('uv');
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    n.fromBufferAttribute(nor, i);
    fn(p, n, c);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

function jitter(geo: THREE.BufferGeometry, rng: Rng, amount: number, keepTop = false) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // jitter shared vertices identically so the surface stays closed
  const seen = new Map<string, [number, number, number]>();
  let maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) maxY = Math.max(maxY, pos.getY(i));
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let off = seen.get(key);
    if (!off) {
      off = [(rng() - 0.5) * amount, (rng() - 0.5) * amount * 0.6, (rng() - 0.5) * amount];
      if (keepTop && Math.abs(pos.getY(i) - maxY) < 1e-4) off = [0, 0, 0];
      seen.set(key, off);
    }
    pos.setXYZ(i, pos.getX(i) + off[0], pos.getY(i) + off[1], pos.getZ(i) + off[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

const SNOW = new THREE.Color(0.92, 0.95, 1.0);

function spruceGeometry(seed: number, snowiness: number) {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.1, 0.2, 1.4, 6);
  trunk.translate(0, 0.7, 0);
  parts.push(paint(trunk, (_p, _n, c) => c.setRGB(0.19, 0.12, 0.08)));
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const r = lerp(1.55, 0.4, t) * (0.9 + rng() * 0.2);
    const h = lerp(1.5, 1.0, t);
    const base = 0.75 + i * 0.82;
    const shade = 0.85 + rng() * 0.3;
    const cone = jitter(new THREE.ConeGeometry(r, h, 9, 2, false), rng, 0.12, true);
    cone.rotateY(rng() * Math.PI);
    cone.translate(0, base + h / 2, 0);
    parts.push(paint(cone, (p, _n, c) => c.setRGB(0.05 * shade, 0.13 * shade, 0.1 * shade).multiplyScalar(0.8 + 0.25 * ((p.y - base) / h))));
    // snow cap hugging the upper part of the tier
    const f0 = lerp(0.55, 0.22, snowiness) - (i === tiers - 1 ? 0.15 : 0);
    const rc = r * (1 - f0) * 1.07;
    const hc = h * (1 - f0) * 1.05;
    const cap = jitter(new THREE.ConeGeometry(rc, hc, 9, 2, true), rng, 0.1, true);
    cap.rotateY(rng() * Math.PI);
    cap.translate(0, base + f0 * h - 0.03 + hc / 2, 0);
    parts.push(paint(cap, (p, _n, c) => {
      const v = 0.9 + 0.1 * hash2(Math.floor(p.x * 9), Math.floor(p.z * 9));
      c.copy(SNOW).multiplyScalar(v);
    }));
  }
  return mergeGeometries(parts)!;
}

function birchGeometry(seed: number) {
  const rng = mulberry32(seed);
  const parts: THREE.BufferGeometry[] = [];
  const height = 6 + rng() * 1.5;
  const trunk = new THREE.CylinderGeometry(0.06, 0.12, height, 8, 18);
  trunk.translate(0, height / 2, 0);
  const pos = trunk.attributes.position as THREE.BufferAttribute;
  const bend = (rng() - 0.5) * 0.5;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) + Math.sin(y * 0.35) * bend * (y / height));
  }
  trunk.computeVertexNormals();
  parts.push(
    paint(trunk, (p, _n, c) => {
      const ang = Math.floor(((Math.atan2(p.z, p.x) + Math.PI) / (Math.PI * 2)) * 4);
      const band = Math.floor(p.y * 5.5);
      const mark = hash2(band, ang + seed) > 0.74;
      if (p.y < 0.35) c.setRGB(0.22, 0.2, 0.2);
      else if (mark) c.setRGB(0.1, 0.09, 0.09);
      else c.setRGB(0.86, 0.85, 0.8);
    }),
  );
  const branches = 7 + Math.floor(rng() * 4);
  for (let i = 0; i < branches; i++) {
    const y = lerp(height * 0.4, height * 0.92, i / branches) + rng() * 0.3;
    const len = lerp(2.0, 0.9, i / branches) * (0.8 + rng() * 0.4);
    const az = rng() * Math.PI * 2;
    const up = 0.6 + rng() * 0.5;
    const addBranch = (len: number, r0: number, origin: THREE.Vector3, az: number, up: number) => {
      const b = new THREE.CylinderGeometry(r0 * 0.3, r0, len, 4, 1);
      b.translate(0, len / 2, 0);
      b.rotateZ(-(Math.PI / 2 - up));
      b.rotateY(az);
      b.translate(origin.x, origin.y, origin.z);
      parts.push(
        paint(b, (_p, n, c) => {
          if (n.y > 0.55) c.copy(SNOW).multiplyScalar(0.92);
          else c.setRGB(0.17, 0.12, 0.13);
        }),
      );
      return new THREE.Vector3(Math.cos(az) * Math.cos(up) * len, Math.sin(up) * len, -Math.sin(az) * Math.cos(up) * len).add(origin);
    };
    const tip = addBranch(len, 0.035, new THREE.Vector3(Math.sin(y * 0.35) * bend * (y / height), y, 0), az, up);
    for (let k = 0; k < 2; k++) {
      const mid = new THREE.Vector3().lerpVectors(new THREE.Vector3(0, y, 0), tip, 0.55 + k * 0.25);
      addBranch(len * 0.45, 0.016, mid, az + (rng() - 0.5) * 1.6, up + 0.3);
    }
  }
  return mergeGeometries(parts)!;
}

function rockGeometry(seed: number) {
  const rng = mulberry32(seed);
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = `${v.x.toFixed(3)},${v.y.toFixed(3)},${v.z.toFixed(3)}`;
    let s = seen.get(key);
    if (s === undefined) {
      s = 0.8 + fbm2(v.x * 1.7 + seed, v.z * 1.7 + v.y * 1.3, 3) * 0.45 + (rng() - 0.5) * 0.06;
      seen.set(key, s);
    }
    v.multiplyScalar(s);
    v.y *= 0.62;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return paint(g, (p, n, c) => {
    if (n.y > 0.42 + 0.1 * Math.sin(p.x * 5)) c.copy(SNOW).multiplyScalar(0.95);
    else c.setRGB(0.3, 0.31, 0.36).multiplyScalar(0.8 + 0.3 * hash2(Math.floor(p.x * 6), Math.floor(p.y * 6)));
  });
}

function logGeometry() {
  const g = new THREE.CylinderGeometry(0.26, 0.3, 3.2, 10, 1);
  g.rotateZ(Math.PI / 2);
  const bark = paint(g, (_p, n, c) => {
    if (Math.abs(n.x) > 0.8) c.setRGB(0.55, 0.4, 0.26);
    else if (n.y > 0.35) c.copy(SNOW);
    else c.setRGB(0.2, 0.14, 0.1);
  });
  const snow = new THREE.CapsuleGeometry(0.16, 2.8, 4, 8);
  snow.rotateZ(Math.PI / 2);
  snow.scale(1, 0.6, 1.4);
  snow.translate(0, 0.27, 0);
  return mergeGeometries([bark, paint(snow, (_p, _n, c) => c.copy(SNOW))])!;
}

function grassGeometry(seed: number) {
  const rng = mulberry32(seed);
  const verts: number[] = [];
  const cols: number[] = [];
  const blades = 9;
  for (let i = 0; i < blades; i++) {
    const a = rng() * Math.PI * 2;
    const r = rng() * 0.12;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.22 + rng() * 0.32;
    const w = 0.018 + rng() * 0.012;
    const lean = 0.08 + rng() * 0.14;
    const la = a + (rng() - 0.5);
    const tx = x + Math.cos(la) * lean;
    const tz = z + Math.sin(la) * lean;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    verts.push(x - px, 0, z - pz, x + px, 0, z + pz, tx, h, tz);
    const tint = 0.85 + rng() * 0.3;
    cols.push(0.25 * tint, 0.18 * tint, 0.1 * tint, 0.25 * tint, 0.18 * tint, 0.1 * tint, 0.72 * tint, 0.56 * tint, 0.3 * tint);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const normals = new Float32Array(verts.length);
  for (let i = 0; i < normals.length; i += 3) normals[i + 1] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return g;
}

interface Placement {
  x: number;
  z: number;
  s: number;
  rot: number;
  sink?: number;
  tilt?: number;
}

function instanced(geo: THREE.BufferGeometry, mat: THREE.Material, items: Placement[], shadows = true) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(items.length, 1));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  items.forEach((it, i) => {
    e.set(it.tilt ?? 0, it.rot, (it.tilt ?? 0) * 0.5);
    q.setFromEuler(e);
    s.setScalar(it.s);
    p.set(it.x, heightAt(it.x, it.z) - (it.sink ?? 0.1) * it.s, it.z);
    m.compose(p, q, s);
    mesh.setMatrixAt(i, m);
  });
  mesh.count = items.length;
  mesh.castShadow = shadows;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Keep-out zones: lanterns, cabin, spawn and the sled run. */
function blocked(x: number, z: number, pad = 0) {
  for (const l of LAYOUT.lanterns) {
    if (Math.hypot(x - l.x, z - l.y) < 3.2 + pad) return true;
    // keep the approach from the middle of the clearing open, so the camera has room
    const len = Math.hypot(l.x, l.y);
    const t = Math.max(0, Math.min(9, ((x - l.x) * -l.x + (z - l.y) * -l.y) / len));
    const px = l.x - (l.x / len) * t;
    const pz = l.y - (l.y / len) * t;
    if (Math.hypot(x - px, z - pz) < 2.4 + pad) return true;
  }
  if (Math.hypot(x - LAYOUT.cabin.x, z - LAYOUT.cabin.y) < 5 + pad) return true;
  if (Math.hypot(x - LAYOUT.spawn.x, z - LAYOUT.spawn.y) < 3 + pad) return true;
  // the downhill run from the sled hill toward the middle
  const hx = LAYOUT.sledHill.x;
  const hz = LAYOUT.sledHill.y;
  const t = Math.max(0, Math.min(1, ((x - hx) * -hx + (z - hz) * -hz) / (hx * hx + hz * hz)));
  if (Math.hypot(x - (hx - hx * t), z - (hz - hz * t)) < 3 + pad) return true;
  return false;
}

export function createProps() {
  const group = new THREE.Group();
  const rng = mulberry32(1234);
  const mat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));

  // --- spruces: a dense ring around the clearing, plus a few inside
  const spruceVariants = [spruceGeometry(11, 0.8), spruceGeometry(22, 0.5), spruceGeometry(33, 1.0)];
  const spruces: Placement[][] = [[], [], []];
  const placeSpruce = (x: number, z: number, s: number) => {
    spruces[Math.floor(rng() * 3)].push({ x, z, s, rot: rng() * Math.PI * 2, sink: 0.15 });
    if (Math.hypot(x, z) < 34) addCircle(x, z, 0.32 * s);
  };
  let tries = 0;
  while (tries++ < 2200 && spruces.flat().length < 230) {
    const a = rng() * Math.PI * 2;
    const r = 20 + Math.pow(rng(), 0.7) * 34;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (blocked(x, z, 1)) continue;
    const density = fbm2(x * 0.08 + 3, z * 0.08, 3);
    if (density < 0.38 && r < 30) continue;
    const near = spruces.flat().some((p) => Math.hypot(p.x - x, p.z - z) < 2.3);
    if (near) continue;
    placeSpruce(x, z, 1.0 + rng() * 1.2 + (r > 30 ? 0.4 : 0));
  }
  // the old heart spruce behind the third lantern, and a few companions
  placeSpruce(LAYOUT.lanterns[2].x + 1.8, LAYOUT.lanterns[2].y - 4.5, 2.5);
  placeSpruce(-15.5, -7.5, 1.6);
  placeSpruce(-13, -2.5, 1.2);
  placeSpruce(16, -11, 1.5);
  placeSpruce(18.5, -8, 1.1);
  spruceVariants.forEach((g, i) => group.add(instanced(g, mat, spruces[i])));

  // --- birches: a grove by the first lantern, a few scattered
  const birchVariants = [birchGeometry(5), birchGeometry(6), birchGeometry(7)];
  const birches: Placement[][] = [[], [], []];
  const placeBirch = (x: number, z: number) => {
    if (blocked(x, z, -0.8)) return;
    birches[Math.floor(rng() * 3)].push({ x, z, s: 0.85 + rng() * 0.4, rot: rng() * Math.PI * 2, sink: 0.05 });
    addCircle(x, z, 0.16);
  };
  const l1 = LAYOUT.lanterns[0];
  for (let i = 0; i < 11; i++) {
    const a = rng() * Math.PI * 2;
    const r = 3.2 + rng() * 4.5;
    placeBirch(l1.x + Math.cos(a) * r - 1.5, l1.y + Math.sin(a) * r - 0.5);
  }
  for (let i = 0; i < 20; i++) {
    const a = rng() * Math.PI * 2;
    const r = 8 + rng() * 13;
    placeBirch(Math.cos(a) * r, Math.sin(a) * r);
  }
  birchVariants.forEach((g, i) => group.add(instanced(g, mat, birches[i])));

  // --- rocks
  const rockVariants = [rockGeometry(1), rockGeometry(2), rockGeometry(3)];
  const rocks: Placement[][] = [[], [], []];
  const placeRock = (x: number, z: number, s: number) => {
    rocks[Math.floor(rng() * 3)].push({ x, z, s, rot: rng() * Math.PI * 2, sink: 0.25 });
    if (s > 0.35) addCircle(x, z, s * 0.85);
  };
  const l2 = LAYOUT.lanterns[1];
  placeRock(l2.x + 2.4, l2.y - 1.2, 1.1);
  placeRock(l2.x + 3.2, l2.y + 0.6, 0.6);
  placeRock(l2.x - 2.2, l2.y - 2.0, 0.45);
  placeRock(l2.x + 0.8, l2.y + 2.8, 0.35);
  for (let i = 0; i < 26; i++) {
    const a = rng() * Math.PI * 2;
    const r = 6 + rng() * 20;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (blocked(x, z, 0.5)) continue;
    placeRock(x, z, 0.25 + Math.pow(rng(), 2) * 1.2);
  }
  rockVariants.forEach((g, i) => group.add(instanced(g, mat, rocks[i])));

  // --- fallen logs
  const logs: Placement[] = [
    { x: l2.x - 1.2, z: l2.y + 3.4, s: 1, rot: 0.4, sink: 0.12 },
    { x: 3.5, z: 11.5, s: 0.9, rot: -0.9, sink: 0.12 },
    { x: -5.5, z: -9.5, s: 1.1, rot: 1.2, sink: 0.12 },
  ];
  for (const l of logs) {
    const c = Math.cos(l.rot);
    const sn = Math.sin(l.rot);
    for (const t of [-1.1, 0, 1.1]) addCircle(l.x + c * t * l.s, l.z - sn * t * l.s, 0.3 * l.s);
  }
  group.add(instanced(logGeometry(), mat, logs));

  // --- dry grass poking through the snow
  const grassMat = patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  const grass: Placement[] = [];
  for (let i = 0; i < 900 && grass.length < 340; i++) {
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * 22;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (fbm2(x * 0.15, z * 0.15 + 9, 3) < 0.5) continue;
    if (Math.hypot(x - LAYOUT.cabin.x, z - LAYOUT.cabin.y) < 3) continue;
    grass.push({ x, z, s: 0.6 + rng() * 0.6, rot: rng() * Math.PI * 2, sink: 0.04 });
  }
  group.add(instanced(grassGeometry(9), grassMat, grass, false));

  return group;
}
