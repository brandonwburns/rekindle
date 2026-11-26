import * as THREE from 'three';

/**
 * The "warmth" system: every world material is graded from cold, blue and
 * desaturated to warm and glowing depending on how close it is to a lit
 * lantern. This is what makes color wash outward when you kindle.
 */

export const MAX_WARM_SOURCES = 4;

export const sharedUniforms = {
  uWarmPos: { value: Array.from({ length: MAX_WARM_SOURCES }, () => new THREE.Vector3()) },
  uWarmRadius: { value: new Array(MAX_WARM_SOURCES).fill(0) as number[] },
  uWarmWave: { value: new Array(MAX_WARM_SOURCES).fill(0) as number[] },
  uGlobalWarm: { value: 0 },
  uTime: { value: 0 },
  uPlayerLight: { value: new THREE.Vector4(0, 0, 0, 1) },
  uMoonDir: { value: new THREE.Vector3(0.35, 0.42, -0.84).normalize() },
  uTrail: { value: null as THREE.Texture | null },
  uTrailSize: { value: 60 },
  uTrailTexel: { value: 1 / 2048 },
  uSnowDepth: { value: 0.28 },
  uBermHeight: { value: 0.07 },
};

const WARM_PARS = /* glsl */ `
varying vec3 vWarmPos;
uniform vec3 uWarmPos[${MAX_WARM_SOURCES}];
uniform float uWarmRadius[${MAX_WARM_SOURCES}];
uniform float uWarmWave[${MAX_WARM_SOURCES}];
uniform float uGlobalWarm;
uniform float uTime;
uniform vec4 uPlayerLight;
uniform vec3 uMoonDir;

float warmAt(vec3 p, out float edge) {
  float w = 0.0;
  edge = 0.0;
  for (int i = 0; i < ${MAX_WARM_SOURCES}; i++) {
    float R = uWarmRadius[i];
    if (R < 0.01) continue;
    float d = distance(p.xz, uWarmPos[i].xz);
    w = max(w, 1.0 - smoothstep(R * 0.45, R, d));
    float e = (d - R) / 0.9;
    edge = max(edge, exp(-e * e) * uWarmWave[i]);
  }
  return w;
}

vec3 warmGrade(vec3 c, vec3 albedo, vec3 p) {
  float edge;
  float w = warmAt(p, edge);
  // the little pool of light around your own lantern keeps its color too
  float dp = distance(p, uPlayerLight.xyz);
  float pw = clamp(uPlayerLight.w * 1.4 / (1.0 + dp * dp * 0.35), 0.0, 1.0);
  float k = clamp(max(w, pw) + uGlobalWarm * 0.2, 0.0, 1.0);
  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 cold = mix(vec3(lum), c, 0.45) * vec3(0.78, 0.88, 1.12);
  vec3 warm = mix(vec3(lum), c, 1.15);
  vec3 o = mix(cold, warm, k);
  o += albedo * vec3(0.05, 0.028, 0.012) * w;
  o += vec3(1.0, 0.55, 0.22) * edge * (0.12 + albedo * 0.5);
  return o;
}
`;

const SNOW_PARS = /* glsl */ `
uniform sampler2D uTrail;
uniform float uTrailSize;
uniform float uTrailTexel;
uniform float uSnowDepth;
uniform float uBermHeight;
float snowDisp(vec2 uv) {
  vec2 t = texture2D(uTrail, uv).rg;
  return -uSnowDepth * t.r + uBermHeight * t.g * (1.0 - t.r);
}
vec3 hash33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
`;

const SNOW_COLOR = /* glsl */ `
vec2 tuv = vWarmPos.xz / uTrailSize + 0.5;
float inTrail = step(0.0, tuv.x) * step(tuv.x, 1.0) * step(0.0, tuv.y) * step(tuv.y, 1.0);
float tc = clamp(texture2D(uTrail, tuv).r * inTrail, 0.0, 1.0);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.68, 0.76, 0.95), tc * 0.75);
`;

const SNOW_NORMAL = /* glsl */ `
{
  // the slope of the dents and banks in the snow, for crisp lighting of trench walls
  float e = uTrailTexel;
  float stepW = e * uTrailSize * 2.0;
  float gx = (snowDisp(tuv + vec2(e, 0.0)) - snowDisp(tuv - vec2(e, 0.0))) / stepW;
  float gz = (snowDisp(tuv + vec2(0.0, e)) - snowDisp(tuv - vec2(0.0, e))) / stepW;
  vec3 dn = vec3(-gx, 0.0, -gz) * inTrail;
  normal = normalize(normal + (viewMatrix * vec4(dn, 0.0)).xyz);
}
`;

const SNOW_SPARKLE = /* glsl */ `
{
  vec3 V = normalize(cameraPosition - vWarmPos);
  vec2 g = vWarmPos.xz * 26.0;
  vec2 cell = floor(g);
  vec3 r = hash33(vec3(cell, 7.0));
  vec2 f = fract(g) - 0.5 - (r.xy - 0.5) * 0.6;
  float dotMask = smoothstep(0.17, 0.0, length(f));
  vec3 facet = normalize(vec3((r.x - 0.5) * 1.8, 1.0, (r.y - 0.5) * 1.8));
  vec3 Lp = uPlayerLight.xyz - vWarmPos;
  float dp = length(Lp);
  vec3 Hp = normalize(Lp / max(dp, 0.001) + V);
  float sp = pow(max(dot(facet, Hp), 0.0), 160.0) * uPlayerLight.w / (1.0 + dp * dp * 0.35);
  vec3 Hm = normalize(uMoonDir + V);
  float sm = pow(max(dot(facet, Hm), 0.0), 300.0) * 0.6;
  float edge2;
  float w2 = warmAt(vWarmPos, edge2);
  float tw = 0.5 + 0.5 * sin(uTime * (1.5 + r.z * 4.0) + r.x * 40.0);
  float sw = step(0.9, r.z) * w2 * tw * tw * 1.4;
  float spark = dotMask * (sp * 9.0 + sm + sw) * (1.0 - tc);
  float warmTint = clamp(w2 + uPlayerLight.w * 1.2 / (1.0 + dp * dp * 0.3), 0.0, 1.0);
  totalEmissiveRadiance += spark * mix(vec3(0.75, 0.86, 1.0), vec3(1.0, 0.8, 0.5), warmTint);
}
`;

export interface PatchOptions {
  snow?: boolean;
  /** Actually push the surface down where it's been walked on (needs a dense mesh). */
  displace?: boolean;
}

/** Adds the warmth grade (and optionally the snow surface effects) to a built-in material. */
export function patchMaterial<T extends THREE.Material>(mat: T, opts: PatchOptions = {}): T {
  const key = `warm${opts.snow ? '-snow' : ''}${opts.displace ? '-deep' : ''}`;
  mat.onBeforeCompile = (shader) => {
    for (const [k, v] of Object.entries(sharedUniforms)) {
      if (!opts.snow && (k.startsWith('uTrail') || k === 'uSnowDepth' || k === 'uBermHeight')) continue;
      shader.uniforms[k] = v as THREE.IUniform;
    }
    let vs = shader.vertexShader;
    if (opts.displace) {
      vs = vs
        .replace('#include <common>', `#include <common>\n${SNOW_PARS}`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec2 tuvV = position.xz / uTrailSize + 0.5;
            float inV = step(0.0, tuvV.x) * step(tuvV.x, 1.0) * step(0.0, tuvV.y) * step(tuvV.y, 1.0);
            transformed.y += snowDisp(tuvV) * inV;
          }`,
        );
    }
    shader.vertexShader = vs
      .replace('#include <common>', '#include <common>\nvarying vec3 vWarmPos;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 wPos = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wPos = instanceMatrix * wPos;
          #endif
          vWarmPos = (modelMatrix * wPos).xyz;
        }`,
      );
    let fs = shader.fragmentShader.replace('#include <common>', `#include <common>\n${WARM_PARS}\n${opts.snow ? SNOW_PARS : ''}`);
    if (opts.snow) {
      fs = fs
        .replace('#include <color_fragment>', `#include <color_fragment>\n${SNOW_COLOR}`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SNOW_NORMAL}`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${SNOW_SPARKLE}`);
    }
    fs = fs.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>\ngl_FragColor.rgb = warmGrade(gl_FragColor.rgb, diffuseColor.rgb, vWarmPos);`,
    );
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/** Same warmth test as the shader, for gameplay (cold mechanic, music, etc.). */
export function warmthAtCPU(x: number, z: number): number {
  let w = 0;
  const pos = sharedUniforms.uWarmPos.value;
  const rad = sharedUniforms.uWarmRadius.value;
  for (let i = 0; i < MAX_WARM_SOURCES; i++) {
    const R = rad[i];
    if (R < 0.01) continue;
    const d = Math.hypot(x - pos[i].x, z - pos[i].z);
    const t = Math.min(Math.max((d - R * 0.45) / (R * 0.55), 0), 1);
    w = Math.max(w, 1 - t * t * (3 - 2 * t));
  }
  return w;
}
