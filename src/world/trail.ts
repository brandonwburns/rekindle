import * as THREE from 'three';
import { WORLD } from '../config';
import { sharedUniforms } from './warmth';

/**
 * A top-down "footprint map" of the clearing, kept on the GPU.
 * Footsteps and belly slides stamp into it; falling snow slowly fills it back in.
 * The snow material reads it to dent and shade the surface.
 */
export class Trail {
  readonly target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private fadeScene = new THREE.Scene();
  private camera: THREE.OrthographicCamera;
  private stamps: THREE.InstancedMesh;
  private strength: THREE.InstancedBufferAttribute;
  private count = 0;
  private fadeMat: THREE.MeshBasicMaterial;
  private fadeTimer = 0;
  private needsClear = true;
  private readonly max = 256;
  private dummy = new THREE.Object3D();

  constructor() {
    const res = WORLD.trailResolution;
    this.target = new THREE.WebGLRenderTarget(res, res, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      generateMipmaps: false,
    });
    const half = WORLD.trailSize / 2;
    this.camera = new THREE.OrthographicCamera(-half, half, half, -half, 0.1, 20);
    this.camera.position.set(0, 0, 10);

    const geo = new THREE.PlaneGeometry(1, 1);
    this.strength = new THREE.InstancedBufferAttribute(new Float32Array(this.max), 1);
    this.strength.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aStrength', this.strength);
    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        attribute float aStrength;
        varying vec2 vUv;
        varying float vS;
        void main() {
          vUv = uv;
          vS = aStrength;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        varying float vS;
        void main() {
          float d = length(vUv * 2.0 - 1.0);
          float v = (1.0 - smoothstep(0.25, 1.0, d)) * vS;
          gl_FragColor = vec4(v, v, v, 1.0);
        }`,
      blending: THREE.CustomBlending,
      blendEquation: THREE.MaxEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      depthTest: false,
      depthWrite: false,
    });
    this.stamps = new THREE.InstancedMesh(geo, mat, this.max);
    this.stamps.frustumCulled = false;
    this.stamps.count = 0;
    this.scene.add(this.stamps);

    // Multiplies everything already in the map by a value slightly below 1.
    this.fadeMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      depthTest: false,
      depthWrite: false,
    });
    const fade = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.trailSize * 1.1, WORLD.trailSize * 1.1), this.fadeMat);
    fade.frustumCulled = false;
    this.fadeScene.add(fade);

    sharedUniforms.uTrail.value = this.target.texture;
    sharedUniforms.uTrailSize.value = WORLD.trailSize;
    sharedUniforms.uTrailTexel.value = 1.2 / res;
  }

  /** Press an oval into the snow. `yaw` is the direction the long axis points. */
  stamp(x: number, z: number, width: number, length: number, yaw: number, strength: number) {
    if (this.count >= this.max) return;
    const d = this.dummy;
    d.position.set(x, z, 0);
    d.rotation.set(0, 0, -yaw);
    d.scale.set(width, length, 1);
    d.updateMatrix();
    this.stamps.setMatrixAt(this.count, d.matrix);
    this.strength.setX(this.count, strength);
    this.count++;
  }

  update(renderer: THREE.WebGLRenderer, dt: number) {
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    if (this.needsClear) {
      const prevColor = renderer.getClearColor(new THREE.Color());
      const prevAlpha = renderer.getClearAlpha();
      renderer.setClearColor(0x000000, 0);
      renderer.clear(true, false, false);
      renderer.setClearColor(prevColor, prevAlpha);
      this.needsClear = false;
    }
    this.fadeTimer += dt;
    if (this.fadeTimer >= 1) {
      const k = Math.exp(-this.fadeTimer / WORLD.trailFadeSeconds);
      this.fadeMat.color.setRGB(k, k, k);
      renderer.render(this.fadeScene, this.camera);
      this.fadeTimer = 0;
    }
    if (this.count > 0) {
      this.stamps.count = this.count;
      this.stamps.instanceMatrix.needsUpdate = true;
      this.strength.needsUpdate = true;
      renderer.render(this.scene, this.camera);
      this.count = 0;
      this.stamps.count = 0;
    }
    renderer.setRenderTarget(prevTarget);
    renderer.autoClear = prevAutoClear;
  }
}
