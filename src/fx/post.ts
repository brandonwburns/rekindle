import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uAspect: { value: 1 },
    uVignette: { value: 0.55 },
    uCold: { value: 0 },
    uFade: { value: 1 },
    uFadeColor: { value: new THREE.Color(0.01, 0.012, 0.03) },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uAspect;
    uniform float uVignette;
    uniform float uCold;
    uniform float uFade;
    uniform vec3 uFadeColor;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // cool shadows, warm highlights
      c = mix(c, c * vec3(0.9, 0.97, 1.14), (1.0 - smoothstep(0.0, 0.35, l)) * 0.5);
      vec2 q = vUv - 0.5;
      q.x *= uAspect;
      float r = length(q);
      float v = smoothstep(0.95, 0.2, r);
      c *= mix(1.0 - uVignette, 1.0, v);
      // when your flame is low, frost creeps in from the edges
      float frost = uCold * smoothstep(0.25, 0.85, r);
      c = mix(c, c * vec3(0.55, 0.75, 1.25) + vec3(0.012, 0.02, 0.05), frost);
      float n = fract(sin(dot(vUv * 1000.0 + uTime * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      c += n * 0.006 * (0.3 + l);
      c = mix(c, uFadeColor, clamp(uFade, 0.0, 1.0));
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.5, 0.55, 0.95);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());
  const setSize = (w: number, h: number) => {
    composer.setSize(w, h);
    grade.uniforms.uAspect.value = w / h;
  };
  return { composer, bloom, grade, setSize };
}
