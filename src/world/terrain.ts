import * as THREE from 'three';
import { fbm2, smoothstep } from '../util/math';
import { patchMaterial, sharedUniforms } from './warmth';
import { SNOW } from '../config';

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

const OUTER_HALF = 75;
const OUTER_STEP = 0.6;
const INNER_HALF = 27.6; // a whole number of outer steps, so the two meshes meet exactly
const INNER_SUB = 5; // inner vertices per outer step (0.12 spacing)

/**
 * The snow is two meshes: a dense one over the playable clearing (fine enough to carve
 * trenches into) and a coarse one for the hills beyond, with a hole where the dense one sits.
 */
export function createTerrain(): THREE.Group {
  sharedUniforms.uSnowDepth.value = SNOW.depth;
  sharedUniforms.uBermHeight.value = SNOW.berm;
  const color = new THREE.Color(0.9, 0.93, 1.0);
  const group = new THREE.Group();
  group.name = 'terrain';

  // --- coarse outer snowfield, with a hole for the inner one
  {
    const n = Math.round((OUTER_HALF * 2) / OUTER_STEP) + 1;
    const pos = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -OUTER_HALF + i * OUTER_STEP;
        const z = -OUTER_HALF + j * OUTER_STEP;
        const k = (j * n + i) * 3;
        pos[k] = x;
        pos[k + 1] = heightAt(x, z);
        pos[k + 2] = z;
      }
    }
    const idx: number[] = [];
    const eps = 1e-4;
    for (let j = 0; j < n - 1; j++) {
      for (let i = 0; i < n - 1; i++) {
        const x0 = -OUTER_HALF + i * OUTER_STEP;
        const z0 = -OUTER_HALF + j * OUTER_STEP;
        const inside =
          x0 >= -INNER_HALF - eps && x0 + OUTER_STEP <= INNER_HALF + eps && z0 >= -INNER_HALF - eps && z0 + OUTER_STEP <= INNER_HALF + eps;
        if (inside) continue;
        const a = j * n + i;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0 }), { snow: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // --- dense inner snowfield that can be carved
  {
    const seg = Math.round((INNER_HALF * 2) / OUTER_STEP) * INNER_SUB;
    const n = seg + 1;
    const step = (INNER_HALF * 2) / seg;
    const pos = new Float32Array(n * n * 3);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = -INNER_HALF + i * step;
        const z = -INNER_HALF + j * step;
        let y: number;
        // on the border, follow the coarse mesh's straight edges exactly (no cracks)
        if ((i === 0 || i === n - 1) && j % INNER_SUB !== 0) {
          const f = (j % INNER_SUB) / INNER_SUB;
          const z0 = z - f * OUTER_STEP;
          y = heightAt(x, z0) * (1 - f) + heightAt(x, z0 + OUTER_STEP) * f;
        } else if ((j === 0 || j === n - 1) && i % INNER_SUB !== 0) {
          const f = (i % INNER_SUB) / INNER_SUB;
          const x0 = x - f * OUTER_STEP;
          y = heightAt(x0, z) * (1 - f) + heightAt(x0 + OUTER_STEP, z) * f;
        } else {
          y = heightAt(x, z);
        }
        const k = (j * n + i) * 3;
        pos[k] = x;
        pos[k + 1] = y;
        pos[k + 2] = z;
      }
    }
    const idx = new Uint32Array(seg * seg * 6);
    let p = 0;
    for (let j = 0; j < seg; j++) {
      for (let i = 0; i < seg; i++) {
        const a = j * n + i;
        const b = a + 1;
        const c = a + n;
        const d = c + 1;
        idx[p++] = a;
        idx[p++] = c;
        idx[p++] = b;
        idx[p++] = b;
        idx[p++] = c;
        idx[p++] = d;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    // the surface moves down where it's carved, so don't let culling use the undisplaced bounds
    geo.computeBoundingSphere();
    const mat = patchMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.86, metalness: 0 }), { snow: true, displace: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}
