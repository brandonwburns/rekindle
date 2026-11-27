import * as THREE from 'three';
import { patchMaterial } from '../world/warmth';
import { createFlame, createGlowSprite } from '../fx/flame';
import { fbm2 } from '../util/math';

/**
 * Character directions for the lineup page. Each is built from simple soft shapes,
 * stands about as tall as the current spirit, and carries a lantern.
 * These are static display models; the chosen one gets rigged for play.
 */

export const mat = (r: number, g: number, b: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
  patchMaterial(new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), roughness: 0.8, ...opts }));

export function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  o.castShadow = true;
  o.receiveShadow = true;
  return o;
}

function eyes(group: THREE.Object3D, y: number, z: number, spread: number, size = 0.032) {
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x120e0d, roughness: 0.2 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.SphereGeometry(size, 14, 10), eyeMat, s * spread, y, z);
    e.scale.set(0.85, 1.15, 0.55);
    const g = mesh(new THREE.SphereGeometry(size * 0.28, 8, 6), shine, size * 0.35, size * 0.45, size * 0.85);
    e.add(g);
    group.add(e);
  }
}

function cheeks(group: THREE.Object3D, y: number, z: number, spread: number) {
  for (const s of [-1, 1]) {
    const c = new THREE.Mesh(
      new THREE.CircleGeometry(0.03, 14),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.45, 0.45), transparent: true, opacity: 0.45, depthWrite: false }),
    );
    c.position.set(s * spread, y, z);
    c.lookAt(s * spread * 4, y, z * 4);
    group.add(c);
  }
}

/** A small hanging lantern with a real flame and light. Hook point is the group origin. */
export function hangingLantern(scale = 1) {
  const g = new THREE.Group();
  const iron = new THREE.MeshStandardMaterial({ color: 0x1c1a1d, roughness: 0.55, metalness: 0.6 });
  g.add(mesh(new THREE.TorusGeometry(0.022, 0.006, 6, 14), iron, 0, -0.01, 0));
  g.add(mesh(new THREE.ConeGeometry(0.085, 0.07, 6), iron, 0, -0.05, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.07, 0.075, 0.025, 6), iron, 0, -0.22, 0));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    g.add(mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 4), iron, Math.cos(a) * 0.066, -0.145, Math.sin(a) * 0.066));
  }
  const glass = new THREE.MeshStandardMaterial({
    color: new THREE.Color(1, 0.85, 0.6),
    emissive: new THREE.Color(1, 0.55, 0.2),
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const gl = mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.14, 6, 1, true), glass, 0, -0.145, 0);
  gl.castShadow = false;
  g.add(gl);
  const flame = createFlame(Math.random() * 10);
  flame.uniforms.uScale.value.set(0.05, 0.1);
  flame.uniforms.uIntensity.value = 2.4;
  flame.mesh.position.y = -0.2;
  g.add(flame.mesh);
  const glow = createGlowSprite(new THREE.Color(1, 0.62, 0.3), 0.6, 0.2);
  glow.position.y = -0.15;
  g.add(glow);
  const light = new THREE.PointLight(new THREE.Color(1, 0.6, 0.3), 0.6, 4, 2);
  light.position.y = -0.14;
  g.add(light);
  g.scale.setScalar(scale);
  return g;
}

export function rope(a: THREE.Vector3, b: THREE.Vector3) {
  const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
  return new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x2a2220 }));
}

// ---------------------------------------------------------------------------
// B: Wisp — a little ghost of light with a curling tail, gliding just above the snow
export function buildWisp() {
  const g = new THREE.Group();
  const bodyMat = patchMaterial(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(0.86, 0.93, 1.0),
      emissive: new THREE.Color(0.3, 0.45, 0.8),
      emissiveIntensity: 0.35,
      roughness: 0.4,
      transparent: true,
      opacity: 0.9,
    }),
  );
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const y = t * 0.62;
    const r = Math.sin(Math.PI * Math.pow(t, 0.75)) * 0.29 * (1 - t * 0.35);
    pts.push(new THREE.Vector2(Math.max(r, 0.001), y));
  }
  const body = mesh(new THREE.LatheGeometry(pts, 32), bodyMat, 0, 0.14, 0);
  g.add(body);
  // curling wisp of a tail out of the top
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.66, 0),
    new THREE.Vector3(0.04, 0.8, -0.03),
    new THREE.Vector3(0.14, 0.88, -0.06),
    new THREE.Vector3(0.24, 0.84, -0.06),
    new THREE.Vector3(0.26, 0.74, -0.04),
  ]);
  for (let i = 0; i <= 10; i++) {
    const p = curve.getPoint(i / 10);
    g.add(mesh(new THREE.SphereGeometry(0.1 * (1 - i / 11) + 0.012, 14, 10), bodyMat, p.x, p.y, p.z));
  }
  // warm heart glowing through
  const heart = createGlowSprite(new THREE.Color(1, 0.6, 0.3), 0.5, 0.55);
  heart.position.set(0, 0.36, 0);
  g.add(heart);
  eyes(g, 0.46, 0.255, 0.085, 0.036);
  cheeks(g, 0.4, 0.25, 0.15);
  // little arms
  const armGeo = new THREE.CapsuleGeometry(0.04, 0.08, 4, 8);
  const armL = mesh(armGeo, bodyMat, -0.27, 0.36, 0.05);
  armL.rotation.z = -0.9;
  g.add(armL);
  const armR = mesh(armGeo, bodyMat, 0.27, 0.4, 0.08);
  armR.rotation.z = 1.4;
  g.add(armR);
  // glow on the snow beneath it
  const pool = createGlowSprite(new THREE.Color(0.5, 0.7, 1.0), 0.9, 0.3);
  pool.position.y = 0.05;
  g.add(pool);
  const lantern = hangingLantern();
  lantern.position.set(0.37, 0.4, 0.12);
  g.add(lantern);
  return g;
}

// ---------------------------------------------------------------------------
// C: Stoat — a small white winter stoat in a knitted scarf, lantern on a stick
export function buildStoat() {
  const g = new THREE.Group();
  const fur = mat(0.97, 0.95, 0.9, { roughness: 1 });
  const belly = mat(1.0, 0.96, 0.86, { roughness: 1 });
  const black = mat(0.07, 0.06, 0.06, { roughness: 0.6 });
  const pink = mat(0.95, 0.6, 0.6);
  const scarf = mat(0.85, 0.58, 0.14, { roughness: 1 });

  const body = mesh(new THREE.CapsuleGeometry(0.135, 0.26, 6, 16), fur, 0, 0.3, 0);
  body.rotation.x = 0.12;
  g.add(body);
  const tummy = mesh(new THREE.SphereGeometry(0.11, 16, 12), belly, 0, 0.27, 0.055);
  tummy.scale.set(1, 1.5, 0.7);
  g.add(tummy);
  // head with a pointed snout
  const head = new THREE.Group();
  head.position.set(0, 0.6, 0.03);
  g.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.13, 20, 16), fur));
  const snout = mesh(new THREE.ConeGeometry(0.075, 0.15, 16), fur, 0, -0.025, 0.14);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  head.add(mesh(new THREE.SphereGeometry(0.022, 10, 8), black, 0, -0.02, 0.215));
  eyes(head, 0.035, 0.105, 0.065, 0.026);
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 16), fur, s * 0.085, 0.1, -0.02);
    ear.rotation.x = Math.PI / 2 - 0.3;
    ear.rotation.z = s * 0.4;
    head.add(ear);
    const inner = mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.022, 14), pink, s * 0.087, 0.102, -0.012);
    inner.rotation.copy(ear.rotation);
    head.add(inner);
  }
  // feet and paws
  for (const s of [-1, 1]) {
    const foot = mesh(new THREE.SphereGeometry(0.05, 12, 8), fur, s * 0.07, 0.03, 0.05);
    foot.scale.set(1, 0.6, 1.6);
    g.add(foot);
  }
  const pawL = mesh(new THREE.SphereGeometry(0.035, 10, 8), fur, -0.11, 0.36, 0.11);
  g.add(pawL);
  const pawR = mesh(new THREE.SphereGeometry(0.035, 10, 8), fur, 0.1, 0.4, 0.12);
  g.add(pawR);
  // scarf
  const knot = mesh(new THREE.TorusGeometry(0.11, 0.04, 10, 24), scarf, 0, 0.48, 0.01);
  knot.rotation.x = Math.PI / 2 + 0.15;
  g.add(knot);
  const tail1 = mesh(new THREE.BoxGeometry(0.07, 0.2, 0.025), scarf, 0.06, 0.38, 0.13);
  tail1.rotation.z = 0.15;
  g.add(tail1);
  // long tail with a black tip, curling up behind
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.15, -0.1),
    new THREE.Vector3(0, 0.08, -0.3),
    new THREE.Vector3(0, 0.2, -0.45),
    new THREE.Vector3(0, 0.38, -0.47),
  ]);
  g.add(mesh(new THREE.TubeGeometry(tailCurve, 24, 0.045, 10), fur));
  const tip = mesh(new THREE.CapsuleGeometry(0.05, 0.1, 4, 10), black, 0, 0.44, -0.46);
  g.add(tip);
  // stick over the shoulder with the lantern swinging from it
  const stick = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.1, 0.36, 0.13),
    new THREE.Vector3(0.14, 0.72, 0.08),
    new THREE.Vector3(0.2, 0.95, 0.1),
    new THREE.Vector3(0.32, 1.02, 0.22),
  ]);
  g.add(mesh(new THREE.TubeGeometry(stick, 24, 0.014, 6), mat(0.4, 0.26, 0.14)));
  const hook = new THREE.Vector3(0.32, 1.0, 0.22);
  const lantern = hangingLantern();
  lantern.position.set(hook.x, hook.y - 0.2, hook.z);
  g.add(lantern, rope(hook, lantern.position.clone()));
  return g;
}

// ---------------------------------------------------------------------------
// D: Little traveler — a small cloaked wanderer with a round face, big scarf and tall staff
export function buildTraveler() {
  const g = new THREE.Group();
  const cloakCol = new THREE.Color(0.12, 0.26, 0.4);
  const hem = [new THREE.Color(0.75, 0.22, 0.12), new THREE.Color(0.95, 0.88, 0.75)];
  // bell-shaped cloak with a little Nordic band at the hem
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    const y = t * 0.52;
    const r = 0.32 - 0.2 * Math.pow(t, 1.3) + 0.03 * Math.sin(t * Math.PI);
    prof.push(new THREE.Vector2(r, y));
  }
  const cloakGeo = new THREE.LatheGeometry(prof, 40).toNonIndexed();
  const pos = cloakGeo.attributes.position as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    let c = cloakCol;
    if (y < 0.06) c = hem[0];
    else if (y < 0.1) c = Math.sin(a * 20) > 0 ? hem[1] : hem[0];
    cols.set([c.r, c.g, c.b], i * 3);
  }
  cloakGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  cloakGeo.computeVertexNormals();
  g.add(mesh(cloakGeo, mat(1, 1, 1, { vertexColors: true, roughness: 1, side: THREE.DoubleSide }), 0, 0.04, 0));
  // boots peeking out
  for (const s of [-1, 1]) {
    const b = mesh(new THREE.SphereGeometry(0.06, 12, 8), mat(0.3, 0.18, 0.1), s * 0.09, 0.04, 0.12);
    b.scale.set(1, 0.65, 1.4);
    g.add(b);
  }
  // hood and face
  const cloak = mat(cloakCol.r, cloakCol.g, cloakCol.b, { roughness: 1 });
  const head = new THREE.Group();
  head.position.set(0, 0.68, 0);
  g.add(head);
  // a hood with an opening at the front for the face
  const hoodMat = mat(cloakCol.r, cloakCol.g, cloakCol.b, { roughness: 1, side: THREE.DoubleSide });
  const hood = mesh(new THREE.SphereGeometry(0.21, 28, 18, Math.PI / 2 + 0.95, Math.PI * 2 - 1.9, 0, Math.PI * 0.85), hoodMat);
  hood.rotation.x = -0.2;
  head.add(hood);
  const point = mesh(new THREE.ConeGeometry(0.09, 0.22, 16), cloak, 0, 0.12, -0.17);
  point.rotation.x = -1.1;
  head.add(point);
  const face = mesh(new THREE.SphereGeometry(0.155, 20, 16), mat(0.97, 0.88, 0.8, { roughness: 0.9 }), 0, -0.02, 0.05);
  face.scale.set(1, 1, 0.85);
  head.add(face);
  eyes(head, -0.005, 0.18, 0.055, 0.024);
  cheeks(head, -0.045, 0.172, 0.095);
  // chunky mustard scarf
  const scarf = mat(0.88, 0.62, 0.16, { roughness: 1 });
  const wrap = mesh(new THREE.TorusGeometry(0.15, 0.06, 12, 28), scarf, 0, 0.53, 0.01);
  wrap.rotation.x = Math.PI / 2;
  g.add(wrap);
  const end = mesh(new THREE.BoxGeometry(0.09, 0.26, 0.04), scarf, -0.08, 0.38, 0.19);
  end.rotation.set(0.25, 0, 0.12);
  g.add(end);
  // mitten and tall crooked staff
  const mitten = mesh(new THREE.SphereGeometry(0.045, 12, 10), mat(0.75, 0.22, 0.12, { roughness: 1 }), 0.24, 0.42, 0.1);
  g.add(mitten);
  const staffCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.27, 0.0, 0.12),
    new THREE.Vector3(0.26, 0.6, 0.11),
    new THREE.Vector3(0.27, 1.05, 0.13),
    new THREE.Vector3(0.33, 1.18, 0.24),
    new THREE.Vector3(0.36, 1.12, 0.34),
  ]);
  g.add(mesh(new THREE.TubeGeometry(staffCurve, 36, 0.016, 7), mat(0.36, 0.22, 0.12)));
  const hook = new THREE.Vector3(0.36, 1.1, 0.34);
  const lantern = hangingLantern();
  lantern.position.set(hook.x, hook.y - 0.18, hook.z);
  g.add(lantern, rope(hook, lantern.position.clone()));
  return g;
}

// ---------------------------------------------------------------------------
// E: Frost sprite — a living lump of snow with an icicle crown and birch-twig arms
export function buildFrostSprite() {
  const g = new THREE.Group();
  const snowGeo = new THREE.IcosahedronGeometry(0.3, 4);
  const p = snowGeo.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = fbm2(v.x * 9 + v.y * 4, v.z * 9 - v.y * 3, 3);
    v.multiplyScalar(1 + (n - 0.5) * 0.12);
    v.y *= 0.92;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  snowGeo.computeVertexNormals();
  const snow = mat(0.9, 0.94, 1.0, { roughness: 0.95 });
  g.add(mesh(snowGeo, snow, 0, 0.3, 0));
  // coal eyes
  const coal = mat(0.08, 0.08, 0.1, { roughness: 1 });
  for (const s of [-1, 1]) {
    const e = mesh(new THREE.DodecahedronGeometry(0.03), coal, s * 0.09, 0.37, 0.265);
    g.add(e);
  }
  cheeks(g, 0.3, 0.272, 0.16);
  // icicle crown
  const ice = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0.7, 0.88, 1.0),
    emissive: new THREE.Color(0.2, 0.35, 0.6),
    emissiveIntensity: 0.5,
    roughness: 0.1,
    transparent: true,
    opacity: 0.85,
  });
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const h = 0.1 + (i % 2) * 0.06;
    const c = mesh(new THREE.ConeGeometry(0.03, h, 8), ice, Math.cos(a) * 0.12, 0.57 + h / 2, Math.sin(a) * 0.12);
    c.rotation.z = -Math.cos(a) * 0.3;
    c.rotation.x = Math.sin(a) * 0.3;
    g.add(c);
  }
  // tiny red scarf
  const scarf = mat(0.72, 0.1, 0.08, { roughness: 1 });
  const wrap = mesh(new THREE.TorusGeometry(0.2, 0.035, 10, 28), scarf, 0, 0.2, 0.0);
  wrap.rotation.x = Math.PI / 2 - 0.15;
  g.add(wrap);
  // birch twig arms with red mittens; the right one holds the lantern out
  const twig = mat(0.32, 0.22, 0.18);
  const armL = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.26, 0.32, 0),
    new THREE.Vector3(-0.38, 0.38, 0.03),
    new THREE.Vector3(-0.47, 0.5, 0.05),
  ]);
  g.add(mesh(new THREE.TubeGeometry(armL, 12, 0.012, 5), twig));
  g.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), scarf, -0.48, 0.52, 0.05));
  const armR = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.26, 0.34, 0.03),
    new THREE.Vector3(0.38, 0.45, 0.12),
    new THREE.Vector3(0.44, 0.62, 0.2),
  ]);
  g.add(mesh(new THREE.TubeGeometry(armR, 12, 0.012, 5), twig));
  g.add(mesh(new THREE.SphereGeometry(0.035, 10, 8), scarf, 0.44, 0.63, 0.2));
  const hook = new THREE.Vector3(0.45, 0.64, 0.21);
  const lantern = hangingLantern();
  lantern.position.set(hook.x, hook.y - 0.17, hook.z);
  g.add(lantern, rope(hook, lantern.position.clone()));
  return g;
}
