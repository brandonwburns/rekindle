import * as THREE from 'three';

export interface EmitOptions {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  color: THREE.Color;
  size: number;
  sizeEnd?: number;
  life: number;
  gravity?: number;
  drag?: number;
  alpha?: number;
  /** Pull toward a point (used for gathering light). */
  attract?: THREE.Vector3;
  attractStrength?: number;
  swirl?: number;
}

interface P extends Required<Omit<EmitOptions, 'attract' | 'color'>> {
  attract: THREE.Vector3 | null;
  r: number;
  g: number;
  b: number;
  age: number;
}

/** Lightweight CPU particle system drawn as soft round points. */
export class Particles {
  readonly points: THREE.Points;
  private pool: P[] = [];
  private live: P[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private geo: THREE.BufferGeometry;
  readonly uniforms = { uScale: { value: 600 } };

  constructor(private max: number, additive: boolean) {
    this.positions = new Float32Array(max * 3);
    this.colors = new Float32Array(max * 3);
    this.sizes = new Float32Array(max);
    this.alphas = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uScale;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / max(-mv.z, 0.1);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.05, d) * vAlpha;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vColor, a);
        }`,
    });
    this.points = new THREE.Points(this.geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  emit(o: EmitOptions) {
    if (this.live.length >= this.max) return;
    const p: P = this.pool.pop() ?? ({} as P);
    p.x = o.x;
    p.y = o.y;
    p.z = o.z;
    p.vx = o.vx ?? 0;
    p.vy = o.vy ?? 0;
    p.vz = o.vz ?? 0;
    p.r = o.color.r;
    p.g = o.color.g;
    p.b = o.color.b;
    p.size = o.size;
    p.sizeEnd = o.sizeEnd ?? o.size;
    p.life = o.life;
    p.gravity = o.gravity ?? 0;
    p.drag = o.drag ?? 0;
    p.alpha = o.alpha ?? 1;
    p.attract = o.attract ?? null;
    p.attractStrength = o.attractStrength ?? 0;
    p.swirl = o.swirl ?? 0;
    p.age = 0;
    this.live.push(p);
  }

  update(dt: number) {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        this.pool.push(p);
        continue;
      }
      if (p.attract) {
        const dx = p.attract.x - p.x;
        const dy = p.attract.y - p.y;
        const dz = p.attract.z - p.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.05;
        const s = p.attractStrength / d;
        p.vx += dx * s * dt;
        p.vy += dy * s * dt;
        p.vz += dz * s * dt;
        if (p.swirl) {
          p.vx += -dz * p.swirl * dt;
          p.vz += dx * p.swirl * dt;
        }
        if (d < 0.12) p.age = Math.max(p.age, p.life - 0.05);
      }
      p.vy -= p.gravity * dt;
      const drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
    }
    for (const p of this.live) {
      const t = p.age / p.life;
      const fadeIn = Math.min(1, p.age / 0.06);
      const a = p.alpha * fadeIn * (1 - t) * (1 - t * 0.3);
      this.positions[n * 3] = p.x;
      this.positions[n * 3 + 1] = p.y;
      this.positions[n * 3 + 2] = p.z;
      this.colors[n * 3] = p.r;
      this.colors[n * 3 + 1] = p.g;
      this.colors[n * 3 + 2] = p.b;
      this.sizes[n] = p.size + (p.sizeEnd - p.size) * t;
      this.alphas[n] = a;
      n++;
    }
    this.geo.setDrawRange(0, n);
    for (const name of ['position', 'aColor', 'aSize', 'aAlpha']) {
      const attr = this.geo.getAttribute(name) as THREE.BufferAttribute;
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, n * attr.itemSize);
      attr.needsUpdate = true;
    }
  }
}
