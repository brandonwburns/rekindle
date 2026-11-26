import * as THREE from 'three';
import { sharedUniforms, MAX_WARM_SOURCES } from './warmth';
import { mulberry32 } from '../util/math';

/** Thousands of drifting flakes that wrap around the camera. Flakes near warm light glow gold. */
export function createSnowfall(count = 7000) {
  const rng = mulberry32(77);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
  const geo = new THREE.BufferGeometry();
  // position is unused by the shader but three.js needs it for draw counts
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
  const uniforms = {
    uTime: sharedUniforms.uTime,
    uCam: { value: new THREE.Vector3() },
    uBox: { value: new THREE.Vector3(34, 18, 34) },
    uWind: { value: new THREE.Vector2(0.9, 0.4) },
    uFlow: { value: 0 }, // accumulated wind offset (so wind changes don't jump)
    uDensity: { value: 1 },
    uScale: { value: 600 },
    uPlayerLight: sharedUniforms.uPlayerLight,
    uWarmPos: sharedUniforms.uWarmPos,
    uWarmRadius: sharedUniforms.uWarmRadius,
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform vec3 uCam;
      uniform vec3 uBox;
      uniform vec2 uWind;
      uniform float uFlow;
      uniform float uDensity;
      uniform float uScale;
      uniform vec4 uPlayerLight;
      uniform vec3 uWarmPos[${MAX_WARM_SOURCES}];
      uniform float uWarmRadius[${MAX_WARM_SOURCES}];
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float speed = mix(0.55, 1.2, aSeed.w);
        vec3 p = aSeed.xyz * uBox;
        p.y -= uTime * speed;
        p.xz += normalize(uWind + 1e-4) * uFlow * mix(0.75, 1.25, aSeed.w);
        p.x += sin(uTime * (0.5 + aSeed.w) + aSeed.y * 30.0) * 0.4;
        p.z += cos(uTime * (0.4 + aSeed.x) + aSeed.z * 30.0) * 0.4;
        vec3 origin = uCam - uBox * 0.5;
        p = mod(p - origin, uBox) + origin;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float size = mix(0.03, 0.075, fract(aSeed.w * 7.31));
        gl_PointSize = size * uScale / max(-mv.z, 0.1);
        gl_Position = projectionMatrix * mv;
        float visible = step(fract(aSeed.x * 13.7 + aSeed.z * 7.1), uDensity);
        float dist = length(p - uCam);
        vAlpha = visible * smoothstep(0.35, 1.4, -mv.z) * (1.0 - smoothstep(uBox.x * 0.32, uBox.x * 0.5, dist));
        float dp = distance(p, uPlayerLight.xyz);
        float warm = uPlayerLight.w * 1.6 / (1.0 + dp * dp * 0.9);
        for (int i = 0; i < ${MAX_WARM_SOURCES}; i++) {
          float R = uWarmRadius[i];
          if (R < 0.01) continue;
          float d = distance(p, uWarmPos[i] + vec3(0.0, 0.6, 0.0));
          warm += 2.2 / (1.0 + d * d * 0.35) * smoothstep(0.0, 4.0, R);
        }
        warm = clamp(warm, 0.0, 2.5);
        vColor = mix(vec3(0.62, 0.7, 0.9), vec3(1.0, 0.78, 0.45), clamp(warm, 0.0, 1.0)) * (0.8 + warm * 0.9);
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.1, d) * vAlpha * 0.9;
        if (a < 0.01) discard;
        gl_FragColor = vec4(vColor, a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 4;
  return { points, uniforms };
}
