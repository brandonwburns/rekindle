import * as THREE from 'three';
import { sharedUniforms } from './warmth';

export const SKY_COLORS = {
  zenith: new THREE.Color(0.018, 0.024, 0.075),
  horizon: new THREE.Color(0.11, 0.15, 0.3),
  fog: new THREE.Color(0.085, 0.11, 0.22),
};

/** Night sky dome: gradient, twinkling stars, a soft moon and (later) the northern lights. */
export function createSky() {
  const uniforms = {
    uTime: sharedUniforms.uTime,
    uMoonDir: sharedUniforms.uMoonDir,
    uAurora: { value: 0 },
    uZenith: { value: SKY_COLORS.zenith },
    uHorizon: { value: SKY_COLORS.horizon },
    uWarm: sharedUniforms.uGlobalWarm,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime;
      uniform vec3 uMoonDir;
      uniform float uAurora;
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform float uWarm;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 3; i++) { s += noise(p) * a; p *= 2.07; a *= 0.5; }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        float el = d.y;
        float t = pow(clamp(el, 0.0, 1.0), 0.55);
        vec3 col = mix(uHorizon, uZenith, t);
        // a little warmth creeps into the horizon as the valley lights up
        col += vec3(0.05, 0.025, 0.01) * uWarm * (1.0 - t);
        // below the horizon: blend into the fog color
        col = mix(col, uHorizon * 0.85, smoothstep(0.0, -0.15, el));

        // stars
        vec2 sc = vec2(atan(d.z, d.x) * 120.0, el * 190.0);
        vec2 cell = floor(sc);
        float h = hash(cell);
        vec2 f = fract(sc) - 0.5 - (vec2(hash(cell + 3.1), hash(cell + 7.7)) - 0.5) * 0.7;
        float star = step(0.975, h) * smoothstep(0.22, 0.0, length(f));
        float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + h * 60.0);
        float big = step(0.996, h) * 1.6;
        col += vec3(0.85, 0.9, 1.0) * star * tw * (0.7 + big) * smoothstep(0.02, 0.25, el);

        // moon
        float md = dot(d, normalize(uMoonDir));
        float disc = smoothstep(0.99955, 0.9997, md);
        float craters = 0.85 + 0.15 * noise((d.xy - uMoonDir.xy) * 900.0);
        col += vec3(1.0, 0.97, 0.9) * disc * 2.4 * craters;
        col += vec3(0.45, 0.55, 0.85) * pow(max(md, 0.0), 300.0) * 0.5;
        col += vec3(0.25, 0.32, 0.6) * pow(max(md, 0.0), 18.0) * 0.18;

        // northern lights, in the north (-z)
        if (uAurora > 0.001 && el > 0.0 && el < 0.75) {
          float az = atan(d.x, -d.z);
          float a = 0.0;
          vec3 acol = vec3(0.0);
          for (int layer = 0; layer < 3; layer++) {
            float fl = float(layer);
            float wave = 0.09 * sin(az * 1.7 + uTime * 0.05 + fl * 1.3) + 0.05 * sin(az * 4.1 - uTime * 0.07 + fl);
            float base = 0.16 + fl * 0.07 + wave;
            float hgt = el - base;
            float curtain = smoothstep(-0.01, 0.025, hgt) * exp(-max(hgt, 0.0) * (7.0 - fl * 1.5));
            float rays = fbm(vec2(az * 22.0 + fl * 5.0, uTime * 0.12 + fl));
            rays = pow(rays, 1.6) * 2.2;
            float span = smoothstep(1.9, 0.6, abs(az + 0.2 - fl * 0.25));
            float k = curtain * rays * span;
            vec3 c = mix(vec3(0.15, 1.0, 0.55), vec3(0.55, 0.3, 1.0), smoothstep(0.0, 0.3, hgt));
            acol += c * k;
          }
          col += acol * uAurora * 0.9;
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(400, 48, 32), mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1;
  return { mesh, uniforms };
}
