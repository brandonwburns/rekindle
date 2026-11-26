import * as THREE from 'three';
import { fbm2, smoothstep } from '../util/math';
import { patchMaterial } from './warmth';

/** Where the important things in the clearing are (x, z). */
export const LAYOUT = {
  spawn: new THREE.Vector2(-2, 15),
  spawnYaw: Math.PI, // facing -z, toward the middle of the clearing
  lanterns: [new THREE.Vector2(-7, 4.5), new THREE.Vector2(9.5, -3), new THREE.Vector2(-1.5, -11.5)],
  cabin: new THREE.Vector2(-11.5, 14.5),
  sledHill: new THREE.Vector2(13, 9.5),
};

function bump(x: number, z: number, cx: number, cz: number, r: number, h: number) {
  const dx = x - cx;
  const dz = z - cz;
  return h * Math.exp(-(dx * dx + dz * dz) / (r * r));
}

/** Ground height of the snow surface at (x, z). Used by the mesh and by gameplay. */
export function heightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  let h = (fbm2(x * 0.045 + 10, z * 0.045 - 3, 4) - 0.5) * 2.4;
  h += smoothstep(16, 38, r) * 8.5; // snowy banks rising toward the forest
  h += (fbm2(x * 0.18 - 7, z * 0.18 + 2, 2) - 0.5) * 0.35; // small drifts
  h += bump(x, z, LAYOUT.lanterns[2].x, LAYOUT.lanterns[2].y - 0.5, 4.2, 1.3); // the heart mound
  h += bump(x, z, LAYOUT.lanterns[1].x, LAYOUT.lanterns[1].y, 3.5, 0.6);
  h += bump(x, z, LAYOUT.sledHill.x, LAYOUT.sledHill.y, 5.8, 3.0); // a sledding hill
  h += bump(x, z, -15, -5, 6, 1.4);
  h -= bump(x, z, 3.5, 5, 5.5, 0.45);
  // flatten the spot where the cabin stands
  const cb = Math.exp(-((x - LAYOUT.cabin.x) ** 2 + (z - LAYOUT.cabin.y) ** 2) / 12);
  h = h * (1 - cb) + heightAtCabinBase() * cb;
  return h;
}

let cabinBase: number | null = null;
function heightAtCabinBase() {
  if (cabinBase === null) {
    const { x, y: z } = LAYOUT.cabin;
    const r = Math.hypot(x, z);
    cabinBase = (fbm2(x * 0.045 + 10, z * 0.045 - 3, 4) - 0.5) * 2.4 + smoothstep(16, 38, r) * 8.5;
  }
  return cabinBase;
}

/** Downhill direction and steepness: returns the gradient (dh/dx, dh/dz). */
export function gradientAt(x: number, z: number, out = new THREE.Vector2()) {
  const e = 0.25;
  out.set((heightAt(x + e, z) - heightAt(x - e, z)) / (2 * e), (heightAt(x, z + e) - heightAt(x, z - e)) / (2 * e));
  return out;
}

export function createTerrain(): THREE.Mesh {
  const size = 150;
  const seg = 260;
  const geo = new THREE.PlaneGeometry(size, size, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    pos.setY(i, heightAt(x, z));
  }
  geo.computeVertexNormals();
  const mat = patchMaterial(
    new THREE.MeshStandardMaterial({ color: new THREE.Color(0.9, 0.93, 1.0), roughness: 0.86, metalness: 0 }),
    { snow: true },
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.name = 'terrain';
  return mesh;
}
