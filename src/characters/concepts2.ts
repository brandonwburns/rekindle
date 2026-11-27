import * as THREE from 'three';
import { patchMaterial } from '../world/warmth';
import { createGlowSprite } from '../fx/flame';
import { mat, mesh, hangingLantern, rope } from './concepts';
import { valueNoise2, mulberry32 } from '../util/math';

/**
 * Round two of character directions: wistful and mysterious rather than cute.
 * Faces are hidden or strange, colors are muted, and each has a small, slow motion.
 */

export interface Concept {
  group: THREE.Group;
  update?: (t: number) => void;
}

const SNOW_DUST = new THREE.Color(0.86, 0.9, 0.98);

/** A long garment made by spinning a profile, with a torn hem and painted shading. */
function cloak(opts: {
  height: number;
  hem: number;
  shoulder: number;
  neck: number;
  ragged: number;
  seed: number;
  base: THREE.Color;
  hemColor: THREE.Color;
  snowOnShoulders?: boolean;
}) {
  const pts: THREE.Vector2[] = [];
  const N = 28;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    let r = opts.hem + (opts.shoulder - opts.hem) * Math.pow(t, 0.85);
    if (t > 0.82) r = opts.shoulder + (opts.neck - opts.shoulder) * ((t - 0.82) / 0.18);
    pts.push(new THREE.Vector2(r, t * opts.height));
  }
  const geo = new THREE.LatheGeometry(pts, 56).toNonIndexed();
  const pos = geo.attributes.position as THREE.BufferAttribute;
  // tear the hem into uneven strips
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (y > opts.height * 0.12) continue;
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = 1 - y / (opts.height * 0.12);
    const strip = valueNoise2(a * 9 + opts.seed, 0.5) > 0.55 ? 1 : 0.25;
    pos.setY(i, y - opts.ragged * k * strip * (0.5 + valueNoise2(a * 23, opts.seed)));
  }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal as THREE.BufferAttribute;
  const cols = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / opts.height;
    const a = Math.atan2(pos.getZ(i), pos.getX(i));
    c.copy(opts.hemColor).lerp(opts.base, Math.min(1, Math.max(0, (y - 0.02) / 0.35)));
    // weathered, uneven cloth
    c.multiplyScalar(0.85 + 0.3 * valueNoise2(a * 6 + opts.seed, y * 8));
    if (opts.snowOnShoulders && y > 0.84 && nor.getY(i) > 0.55 && valueNoise2(a * 7, y * 9) > 0.45) c.copy(SNOW_DUST);
    cols.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  return mesh(geo, mat(1, 1, 1, { vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
}

/** A deep hood with nothing to see inside but darkness (and whatever looks out of it). */
function deepHood(radius: number, color: THREE.Color, opening = 0.85) {
  const g = new THREE.Group();
  const cloth = mat(color.r, color.g, color.b, { roughness: 1, side: THREE.DoubleSide });
  const shell = mesh(new THREE.SphereGeometry(radius, 30, 20, Math.PI / 2 + opening, Math.PI * 2 - opening * 2, 0, Math.PI * 0.9), cloth);
  g.add(shell);
  const voidMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.006, 0.006, 0.01) });
  const inner = mesh(new THREE.SphereGeometry(radius * 0.9, 24, 16), voidMat, 0, -0.01, -0.02);
  inner.castShadow = false;
  g.add(inner);
  // the hood's peak, slumping back
  const peak = mesh(new THREE.ConeGeometry(radius * 0.45, radius * 1.1, 18), cloth, 0, radius * 0.55, -radius * 0.75);
  peak.rotation.x = -1.25;
  g.add(peak);
  return g;
}

function eyeGlints(parent: THREE.Object3D, z: number, y: number, spread: number, color: THREE.Color, size = 0.012) {
  const m = new THREE.MeshBasicMaterial({ color });
  const out: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), m);
    e.scale.set(1, 0.7, 0.5);
    e.position.set(s * spread, y, z);
    parent.add(e);
    out.push(e);
  }
  return out;
}

// ---------------------------------------------------------------------------
// A: The wanderer. A tall, lonely traveler. Head bowed, face lost in the hood,
// a long faded scarf trailing in the wind, a tall staff with the lantern at its top.
export function buildWanderer(): Concept {
  const g = new THREE.Group();
  const cloth = new THREE.Color(0.2, 0.235, 0.29);
  g.add(cloak({ height: 0.78, hem: 0.3, shoulder: 0.15, neck: 0.09, ragged: 0.06, seed: 3, base: cloth, hemColor: new THREE.Color(0.11, 0.12, 0.15), snowOnShoulders: true }));
  const head = new THREE.Group();
  head.position.set(0, 0.86, 0.02);
  head.rotation.x = 0.32; // bowed
  g.add(head);
  head.add(deepHood(0.15, cloth, 0.75));
  const glints = eyeGlints(head, 0.138, -0.01, 0.045, new THREE.Color(0.55, 0.62, 0.7));

  // faded rust scarf: a wrap at the neck and one long tail that drifts behind
  const scarfMat = mat(0.5, 0.26, 0.16, { roughness: 1 });
  const wrap = mesh(new THREE.TorusGeometry(0.1, 0.04, 10, 24), scarfMat, 0, 0.75, 0);
  wrap.rotation.x = Math.PI / 2;
  g.add(wrap);
  const joints: THREE.Group[] = [];
  let parent: THREE.Object3D = g;
  const root = new THREE.Group();
  root.position.set(-0.05, 0.74, -0.1);
  root.rotation.set(-2.3, 0.3, 0);
  g.add(root);
  parent = root;
  for (let i = 0; i < 12; i++) {
    const j = new THREE.Group();
    j.position.y = i === 0 ? 0 : 0.075;
    parent.add(j);
    const seg = mesh(new THREE.BoxGeometry(0.075 - i * 0.002, 0.08, 0.012), scarfMat, 0, 0.04, 0);
    j.add(seg);
    joints.push(j);
    parent = j;
  }

  // sleeve and a tall gnarled staff
  const sleeve = mesh(new THREE.CylinderGeometry(0.04, 0.055, 0.22, 10), mat(cloth.r, cloth.g, cloth.b, { roughness: 1 }), 0.17, 0.55, 0.08);
  sleeve.rotation.z = 0.5;
  sleeve.rotation.x = -0.4;
  g.add(sleeve);
  const rng = mulberry32(8);
  const staffPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    staffPts.push(new THREE.Vector3(0.26 + (rng() - 0.5) * 0.03, t * 1.38, 0.15 + (rng() - 0.5) * 0.03));
  }
  staffPts.push(new THREE.Vector3(0.32, 1.46, 0.24), new THREE.Vector3(0.37, 1.42, 0.32));
  g.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(staffPts), 48, 0.016, 7), mat(0.27, 0.19, 0.13, { roughness: 1 })));
  const hook = new THREE.Vector3(0.37, 1.41, 0.32);
  const lantern = hangingLantern();
  lantern.position.set(hook.x, hook.y - 0.2, hook.z);
  g.add(lantern, rope(hook, lantern.position.clone()));

  return {
    group: g,
    update: (t) => {
      joints.forEach((j, i) => {
        j.rotation.x = 0.05 + Math.sin(t * 1.3 - i * 0.55) * 0.12 * (i / 12 + 0.3);
        j.rotation.z = Math.sin(t * 0.9 - i * 0.4) * 0.08;
      });
      lantern.rotation.z = Math.sin(t * 0.7) * 0.04;
      const blink = Math.sin(t * 0.37) > 0.985 ? 0.1 : 1;
      for (const e of glints) e.scale.y = 0.7 * blink;
    },
  };
}

// ---------------------------------------------------------------------------
// B: The lichen keeper. An old, small forest spirit in a heavy moss-and-bark cloak,
// its hood grown through with bare birch twigs hung with pale lichen. It cradles the lantern.
export function buildLichenKeeper(): Concept {
  const g = new THREE.Group();
  const moss = new THREE.Color(0.17, 0.2, 0.15);
  g.add(cloak({ height: 0.62, hem: 0.34, shoulder: 0.21, neck: 0.12, ragged: 0.05, seed: 11, base: moss, hemColor: new THREE.Color(0.2, 0.15, 0.1), snowOnShoulders: true }));
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.03);
  head.rotation.x = 0.15;
  g.add(head);
  head.add(deepHood(0.17, moss, 0.8));
  const glints = eyeGlints(head, 0.157, 0, 0.05, new THREE.Color(0.95, 0.68, 0.32), 0.01);

  // a crown of bare twigs
  const bark = mat(0.24, 0.17, 0.13, { roughness: 1 });
  const lichenMat = mat(0.7, 0.76, 0.64, { roughness: 1 });
  const strands: { pivot: THREE.Group; phase: number }[] = [];
  const rng = mulberry32(21);
  const twigTips: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = -0.9 + (i / 5) * 1.8 + (rng() - 0.5) * 0.2;
    const base = new THREE.Vector3(Math.sin(a) * 0.12, 0.1, Math.cos(a) * 0.02 - 0.03);
    const mid = base.clone().add(new THREE.Vector3(Math.sin(a) * 0.1, 0.13 + rng() * 0.05, -0.02));
    const tip = mid.clone().add(new THREE.Vector3(Math.sin(a) * 0.1 + (rng() - 0.5) * 0.05, 0.08 + rng() * 0.06, (rng() - 0.5) * 0.06));
    head.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([base, mid, tip]), 10, 0.009, 5), bark));
    const fork = mid.clone().add(new THREE.Vector3(-Math.sin(a) * 0.03, 0.07, 0.04));
    head.add(mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([mid, mid.clone().lerp(fork, 0.5).add(new THREE.Vector3(0, 0.01, 0)), fork]), 6, 0.006, 4), bark));
    twigTips.push(mid, tip);
  }
  // hanging lichen strands that sway
  for (const p of twigTips) {
    const n = 2 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const pivot = new THREE.Group();
      pivot.position.copy(p).add(new THREE.Vector3((rng() - 0.5) * 0.04, 0, (rng() - 0.5) * 0.04));
      const len = 0.06 + rng() * 0.1;
      const s = mesh(new THREE.CylinderGeometry(0.004, 0.009, len, 4), lichenMat, 0, -len / 2, 0);
      s.castShadow = false;
      pivot.add(s);
      head.add(pivot);
      strands.push({ pivot, phase: rng() * Math.PI * 2 });
    }
  }
  // two sleeves meeting in front, holding the lantern close
  const sleeveMat = mat(moss.r, moss.g, moss.b, { roughness: 1 });
  for (const s of [-1, 1]) {
    const sl = mesh(new THREE.CylinderGeometry(0.045, 0.06, 0.2, 10), sleeveMat, s * 0.1, 0.42, 0.2);
    sl.rotation.x = -1.1;
    sl.rotation.z = s * 0.5;
    g.add(sl);
  }
  const lantern = hangingLantern(0.9);
  lantern.position.set(0, 0.36, 0.3);
  g.add(lantern);

  return {
    group: g,
    update: (t) => {
      for (const s of strands) {
        s.pivot.rotation.z = Math.sin(t * 0.8 + s.phase) * 0.18;
        s.pivot.rotation.x = Math.sin(t * 0.6 + s.phase * 1.7) * 0.12;
      }
      lantern.rotation.z = Math.sin(t * 0.9) * 0.05;
      const blink = Math.sin(t * 0.29 + 1) > 0.99 ? 0.1 : 1;
      for (const e of glints) e.scale.y = 0.7 * blink;
    },
  };
}

// ---------------------------------------------------------------------------
// C: The ember shade. What's left of an old hearth fire: a thin figure wrapped in ashen
// cloth with smoldering edges, nothing in its hood but a faint ember glow that breathes.
export function buildEmberShade(): Concept {
  const g = new THREE.Group();
  const ash = new THREE.Color(0.055, 0.05, 0.05);
  g.add(cloak({ height: 0.74, hem: 0.27, shoulder: 0.14, neck: 0.08, ragged: 0.1, seed: 31, base: ash, hemColor: new THREE.Color(0.05, 0.045, 0.045) }));
  // smoldering edge along the torn hem
  const emberMat = new THREE.MeshStandardMaterial({ color: 0x1a0d08, emissive: new THREE.Color(1.0, 0.35, 0.08), emissiveIntensity: 1.2, roughness: 1 });
  const rng = mulberry32(5);
  const embers: THREE.Mesh[] = [];
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + rng() * 0.2;
    const e = mesh(new THREE.BoxGeometry(0.035 + rng() * 0.03, 0.008, 0.008), emberMat, Math.cos(a) * 0.272, 0.004 + rng() * 0.02, Math.sin(a) * 0.272);
    e.rotation.y = -a + Math.PI / 2;
    e.castShadow = false;
    g.add(e);
    embers.push(e);
  }
  // a few glowing cracks in the cloth
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2;
    const y = 0.1 + rng() * 0.45;
    const r = 0.27 + (0.14 - 0.27) * Math.pow(y / 0.74, 0.85) + 0.004;
    const c = mesh(new THREE.BoxGeometry(0.006, 0.04 + rng() * 0.05, 0.006), emberMat, Math.cos(a) * r, y, Math.sin(a) * r);
    c.rotation.z = (rng() - 0.5) * 0.8;
    c.castShadow = false;
    g.add(c);
  }
  const head = new THREE.Group();
  head.position.set(0, 0.82, 0.02);
  head.rotation.x = 0.05;
  g.add(head);
  head.add(deepHood(0.14, ash, 1.05));
  const core = createGlowSprite(new THREE.Color(1.0, 0.4, 0.1), 0.06, 0.7);
  core.position.set(0, -0.015, 0.132);
  head.add(core);
  const coreLight = new THREE.PointLight(new THREE.Color(1, 0.45, 0.15), 0.05, 0.6, 2);
  coreLight.position.set(0, 0, 0.14);
  head.add(coreLight);
  // a thin hand on a chain
  const sleeve = mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.22, 10), mat(ash.r, ash.g, ash.b, { roughness: 1 }), 0.15, 0.55, 0.1);
  sleeve.rotation.z = 0.9;
  sleeve.rotation.x = -0.6;
  g.add(sleeve);
  const hand = mesh(new THREE.SphereGeometry(0.025, 10, 8), mat(0.16, 0.14, 0.13), 0.24, 0.58, 0.18);
  g.add(hand);
  const hook = new THREE.Vector3(0.25, 0.57, 0.19);
  const lantern = hangingLantern(0.95);
  lantern.position.set(hook.x, hook.y - 0.12, hook.z + 0.02);
  g.add(lantern, rope(hook, lantern.position.clone()));

  return {
    group: g,
    update: (t) => {
      const breathe = 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 1.1));
      (core.material as THREE.SpriteMaterial).opacity = 0.35 + 0.45 * breathe;
      core.scale.setScalar(0.045 + 0.025 * breathe);
      coreLight.intensity = 0.02 + 0.05 * breathe;
      emberMat.emissiveIntensity = 0.7 + 0.5 * (0.5 + 0.5 * Math.sin(t * 2.3) * Math.sin(t * 1.7));
      embers.forEach((e, i) => (e.scale.x = 0.7 + 0.3 * Math.sin(t * 3 + i)));
      lantern.rotation.z = Math.sin(t * 0.8) * 0.05;
    },
  };
}

// ---------------------------------------------------------------------------
// D: The winter moth. A pale moth spirit, wings folded like a shawl, feathery antennae,
// standing on thin legs and leaning toward the light it carries.
export function buildWinterMoth(): Concept {
  const g = new THREE.Group();
  const fuzz = mat(0.7, 0.66, 0.58, { roughness: 1 });
  const cream = mat(0.84, 0.8, 0.72, { roughness: 1 });
  const dark = mat(0.16, 0.13, 0.12, { roughness: 0.9 });

  // thin legs
  for (const s of [-1, 1]) {
    const leg = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.05, 0.3, 0),
      new THREE.Vector3(s * 0.09, 0.16, 0.03),
      new THREE.Vector3(s * 0.08, 0.0, 0.05),
    ]);
    g.add(mesh(new THREE.TubeGeometry(leg, 10, 0.009, 5), dark));
  }
  // fuzzy body
  const abdomen = mesh(new THREE.CapsuleGeometry(0.085, 0.2, 6, 14), fuzz, 0, 0.42, -0.02);
  abdomen.rotation.x = 0.15;
  g.add(abdomen);
  const thorax = mesh(new THREE.SphereGeometry(0.11, 18, 14), cream, 0, 0.64, 0.02);
  g.add(thorax);
  const collar = mesh(new THREE.TorusGeometry(0.09, 0.04, 10, 20), cream, 0, 0.7, 0.02);
  collar.rotation.x = Math.PI / 2;
  g.add(collar);
  // head, leaning toward the lantern
  const head = new THREE.Group();
  head.position.set(0.02, 0.77, 0.07);
  head.rotation.set(0.35, -0.35, -0.1);
  g.add(head);
  head.add(mesh(new THREE.SphereGeometry(0.07, 16, 12), fuzz));
  const eyeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.05, 0.04, 0.04), roughness: 0.45 });
  for (const s of [-1, 1]) head.add(mesh(new THREE.SphereGeometry(0.042, 14, 10), eyeMat, s * 0.05, 0.005, 0.035));
  // feathery antennae
  const antennae: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const ant = new THREE.Group();
    ant.position.set(s * 0.03, 0.05, 0.03);
    head.add(ant);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(s * 0.05, 0.1, 0.03),
      new THREE.Vector3(s * 0.12, 0.17, 0.0),
      new THREE.Vector3(s * 0.19, 0.2, -0.05),
    ]);
    ant.add(mesh(new THREE.TubeGeometry(curve, 16, 0.005, 4), fuzz));
    for (let k = 2; k < 16; k++) {
      const t = k / 16;
      const p = curve.getPoint(t);
      const tan = curve.getTangent(t);
      for (const side of [-1, 1]) {
        const len = 0.035 * (1 - t) + 0.008;
        const barb = mesh(new THREE.CylinderGeometry(0.0015, 0.002, len, 3), fuzz, 0, 0, 0);
        const dir = new THREE.Vector3().crossVectors(tan, new THREE.Vector3(0, 0, 1)).normalize().multiplyScalar(side);
        dir.y += 0.3;
        dir.normalize();
        barb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        barb.position.copy(p).addScaledVector(dir, len / 2);
        barb.castShadow = false;
        ant.add(barb);
      }
    }
    antennae.push(ant);
  }
  // wings folded down around the body like a shawl
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.14, -0.04, 0.32, -0.2, 0.28, -0.5);
  shape.bezierCurveTo(0.25, -0.66, 0.08, -0.7, 0.0, -0.6);
  shape.lineTo(0, 0);
  const wings: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const wg = new THREE.ShapeGeometry(shape, 24);
    const p = wg.attributes.position as THREE.BufferAttribute;
    const cols = new Float32Array(p.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      p.setZ(i, -x * x * 1.6 - Math.abs(y) * 0.05);
      // dusty grey-brown with faint wavy bands, darker at the edge
      const band = Math.sin(-y * 28 + Math.sin(x * 14) * 1.6);
      c.setRGB(0.6, 0.56, 0.5);
      if (band > 0.82) c.multiplyScalar(0.72);
      c.multiplyScalar(0.85 + 0.25 * valueNoise2(x * 30, y * 30));
      const edge = Math.hypot(x - 0.14, (y + 0.32) * 0.8);
      if (edge > 0.24) c.multiplyScalar(0.8);
      cols.set([c.r, c.g, c.b], i * 3);
    }
    wg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    wg.computeVertexNormals();
    const w = mesh(wg, patchMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide })), s * 0.06, 0.72, -0.02);
    w.scale.x = s;
    w.rotation.y = s * 0.5;
    w.rotation.x = 0.12;
    g.add(w);
    wings.push(w);
  }
  // front legs hold a slender stick; the lantern hangs from it
  const stick = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.07, 0.5, 0.12),
    new THREE.Vector3(0.18, 0.72, 0.18),
    new THREE.Vector3(0.28, 0.86, 0.22),
  ]);
  g.add(mesh(new THREE.TubeGeometry(stick, 12, 0.008, 5), mat(0.3, 0.22, 0.15)));
  for (const k of [0.25, 0.45]) {
    const p = stick.getPoint(k);
    const leg = new THREE.CatmullRomCurve3([new THREE.Vector3(0.05, 0.6, 0.06), new THREE.Vector3(0.1, 0.62, 0.14), p]);
    g.add(mesh(new THREE.TubeGeometry(leg, 8, 0.007, 4), dark));
  }
  const hook = new THREE.Vector3(0.28, 0.86, 0.22);
  const lantern = hangingLantern(0.9);
  lantern.position.set(hook.x, hook.y - 0.16, hook.z);
  g.add(lantern, rope(hook, lantern.position.clone()));

  return {
    group: g,
    update: (t) => {
      const b = Math.sin(t * 0.9) * 0.04;
      wings.forEach((w, i) => (w.rotation.y = (i === 0 ? -1 : 1) * (0.5 + b)));
      antennae.forEach((a, i) => (a.rotation.z = Math.sin(t * 0.5 + i * 1.3) * 0.06));
      lantern.rotation.z = Math.sin(t * 0.75) * 0.05;
    },
  };
}
