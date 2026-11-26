/** Simple 2D (top-down) collision shapes for trees, rocks, lanterns and the cabin. */

export interface CircleCollider {
  kind: 'circle';
  x: number;
  z: number;
  r: number;
}

export interface BoxCollider {
  kind: 'box';
  x: number;
  z: number;
  halfW: number; // along local x
  halfD: number; // along local z
  yaw: number;
}

export type Collider = CircleCollider | BoxCollider;

export const colliders: Collider[] = [];

export function addCircle(x: number, z: number, r: number) {
  colliders.push({ kind: 'circle', x, z, r });
}

export function addBox(x: number, z: number, halfW: number, halfD: number, yaw: number) {
  colliders.push({ kind: 'box', x, z, halfW, halfD, yaw });
}

/**
 * Pushes a circle at (x, z) with radius `r` out of every collider.
 * Returns the corrected position and the push normal (zero if no contact).
 */
export function resolveCollisions(pos: { x: number; z: number }, r: number, normalOut: { x: number; z: number }) {
  normalOut.x = 0;
  normalOut.z = 0;
  for (const c of colliders) {
    if (c.kind === 'circle') {
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      const min = c.r + r;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-8) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const nz = dz / d;
        pos.x = c.x + nx * min;
        pos.z = c.z + nz * min;
        normalOut.x += nx;
        normalOut.z += nz;
      }
    } else {
      const cos = Math.cos(c.yaw);
      const sin = Math.sin(c.yaw);
      const dx = pos.x - c.x;
      const dz = pos.z - c.z;
      // into box space
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      const cx = Math.max(-c.halfW, Math.min(c.halfW, lx));
      const cz = Math.max(-c.halfD, Math.min(c.halfD, lz));
      let ox = lx - cx;
      let oz = lz - cz;
      let d2 = ox * ox + oz * oz;
      if (d2 >= r * r) continue;
      let nlx: number;
      let nlz: number;
      if (d2 < 1e-8) {
        // centre is inside the box: push out along the shallowest side
        const px = c.halfW - Math.abs(lx);
        const pz = c.halfD - Math.abs(lz);
        if (px < pz) {
          nlx = Math.sign(lx) || 1;
          nlz = 0;
          ox = nlx * (px + r);
          oz = 0;
        } else {
          nlx = 0;
          nlz = Math.sign(lz) || 1;
          ox = 0;
          oz = nlz * (pz + r);
        }
        const nx = lx + ox;
        const nz = lz + oz;
        pos.x = c.x + nx * cos + nz * sin;
        pos.z = c.z - nx * sin + nz * cos;
      } else {
        const d = Math.sqrt(d2);
        nlx = ox / d;
        nlz = oz / d;
        const nx = cx + nlx * r;
        const nz = cz + nlz * r;
        pos.x = c.x + nx * cos + nz * sin;
        pos.z = c.z - nx * sin + nz * cos;
        d2 = 0;
      }
      normalOut.x += nlx * cos + nlz * sin;
      normalOut.z += -nlx * sin + nlz * cos;
    }
  }
  return pos;
}
