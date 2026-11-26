import * as THREE from 'three';
import { sharedUniforms } from '../world/warmth';

const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

/** A billboarded candle flame that leans, flickers and glows (bright enough to bloom). */
export function createFlame(seed = Math.random() * 100) {
  const uniforms = {
    uTime: sharedUniforms.uTime,
    uIntensity: { value: 3.2 },
    uSeed: { value: seed },
    uScale: { value: new THREE.Vector2(0.09, 0.2) },
    uLean: { value: new THREE.Vector3() },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform vec2 uScale;
      uniform vec3 uLean;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vec3 leanView = (viewMatrix * vec4(uLean, 0.0)).xyz;
        vec2 offs = vec2(position.x * uScale.x, position.y * uScale.y);
        offs += leanView.xy * position.y * position.y * uScale.y;
        gl_Position = projectionMatrix * (center + vec4(offs, 0.0, 0.0));
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uSeed;
      varying vec2 vUv;
      void main() {
        float t = uTime * 8.0 + uSeed;
        float y = vUv.y;
        float x = vUv.x * 2.0 - 1.0;
        x += sin(t + y * 4.0) * 0.12 * y + sin(t * 1.9 + 2.0) * 0.05 * y;
        float width = mix(0.62, 0.04, pow(y, 0.8)) * (1.0 - 0.6 * pow(1.0 - y, 6.0));
        float d = abs(x) / max(width, 0.001);
        float shape = (1.0 - smoothstep(0.55, 1.0, d)) * smoothstep(1.0, 0.7, y) * smoothstep(0.0, 0.12, y);
        float core = (1.0 - smoothstep(0.0, 0.6, d)) * smoothstep(0.75, 0.15, y) * smoothstep(0.02, 0.2, y);
        vec3 col = mix(vec3(1.0, 0.32, 0.06), vec3(1.0, 0.7, 0.3), shape) * shape + vec3(1.0, 0.93, 0.75) * core * 1.4;
        float flick = 0.88 + 0.12 * sin(t * 1.3) * sin(t * 2.7 + 1.0);
        gl_FragColor = vec4(col * uIntensity * flick, shape);
      }`,
  });
  const mesh = new THREE.Mesh(flameGeo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, uniforms };
}

let glowTex: THREE.Texture | null = null;
/** A soft round glow used by sprites (wisps, halos). */
export function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

export function createGlowSprite(color: THREE.ColorRepresentation, size: number, opacity = 1) {
  const mat = new THREE.SpriteMaterial({
    map: glowTexture(),
    color,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity,
  });
  const s = new THREE.Sprite(mat);
  s.scale.setScalar(size);
  return s;
}
