import * as THREE from 'three';
import { CAMERA, COLD, KINDLE } from './config';
import { Input } from './input';
import { AudioEngine } from './audio/audio';
import { createPost } from './fx/post';
import { Particles } from './fx/particles';
import { createGlowSprite } from './fx/flame';
import { createTerrain, heightAt, LAYOUT } from './world/terrain';
import { createProps } from './world/props';
import { createSky, SKY_COLORS } from './world/sky';
import { createSnowfall } from './world/snowfall';
import { IceLantern } from './world/lanterns';
import { Snowdrops } from './world/flowers';
import { Cabin } from './world/cabin';
import { FestiveLights } from './world/festive';
import { Trail } from './world/trail';
import { sharedUniforms, warmthAtCPU } from './world/warmth';
import { Player } from './player/player';
import { FollowCamera } from './player/camera';
import { clamp, damp, easeInOutSine, easeOutCubic, lerp } from './util/math';

type Phase = 'title' | 'playing' | 'paused';

interface Bloom {
  start: number;
  duration: number;
  radius: number;
  wave: number;
}

const GOLD = new THREE.Color(1.0, 0.72, 0.36);
const EMBER = new THREE.Color(1.0, 0.5, 0.18);
const SNOWPUFF = new THREE.Color(0.86, 0.9, 1.0);
const SMOKE = new THREE.Color(0.42, 0.45, 0.55);

export class Game {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly input: Input;
  readonly audio = new AudioEngine();
  readonly cam: FollowCamera;
  readonly player = new Player();
  readonly lanterns: IceLantern[];
  readonly flowers: Snowdrops;
  readonly cabin: Cabin;
  readonly festive = new FestiveLights();
  private trail = new Trail();
  private sky = createSky();
  private snow = createSnowfall();
  private sparks = new Particles(1800, true);
  private puffs = new Particles(1600, false);
  private post: ReturnType<typeof createPost>;
  private moon: THREE.DirectionalLight;
  private hemi: THREE.HemisphereLight;
  private flashes: { sprite: THREE.Sprite; t: number }[] = [];

  phase: Phase = 'title';
  time = 0;
  private realTime = 0;
  private last = performance.now();
  private timeScale = 1;
  private slowMoT = Infinity;
  private blooms: (Bloom | null)[] = [null, null, null, null];
  private litCount = 0;
  private lastLit: IceLantern | null = null;
  private finaleAt = -1;
  private finaleT = 0;
  private aurora = 0;
  private charging: IceLantern | null = null;
  private focus: IceLantern | null = null;
  private respawnT = -1;
  private respawned = false;
  private fade = 1;
  private fadeTarget = 0.35;
  private introT = 0;
  private globalWarm = 0;
  private smokeTimer = 0;
  private stepSide = 1;
  private fpsEl: HTMLElement | null;
  private promptEl: HTMLElement | null;
  private fpsAcc = 0;
  private fpsFrames = 0;
  onPauseChange?: (paused: boolean) => void;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);
    this.input = new Input(this.renderer.domElement);

    this.cam = new FollowCamera(container.clientWidth / container.clientHeight, LAYOUT.spawnYaw + Math.PI);
    this.cam.distance = 6.2;
    this.cam.pitch = 0.42;

    this.scene.fog = new THREE.FogExp2(SKY_COLORS.fog, 0.024);

    this.hemi = new THREE.HemisphereLight(new THREE.Color(0.3, 0.38, 0.72), new THREE.Color(0.06, 0.07, 0.14), 0.55);
    this.scene.add(this.hemi);
    this.moon = new THREE.DirectionalLight(new THREE.Color(0.58, 0.68, 1.0), 0.6);
    this.moon.castShadow = true;
    this.moon.shadow.mapSize.set(2048, 2048);
    const sc = this.moon.shadow.camera;
    sc.left = -24;
    sc.right = 24;
    sc.top = 24;
    sc.bottom = -24;
    sc.near = 1;
    sc.far = 120;
    this.moon.shadow.bias = -0.0004;
    this.moon.shadow.normalBias = 0.04;
    this.moon.shadow.radius = 3;
    this.scene.add(this.moon, this.moon.target);

    this.scene.add(this.sky.mesh);
    this.scene.add(createTerrain());
    this.scene.add(createProps());
    this.lanterns = LAYOUT.lanterns.map((l, i) => {
      const lantern = new IceLantern(l.x, l.y, i);
      this.scene.add(lantern.group);
      return lantern;
    });
    this.flowers = new Snowdrops();
    this.flowers.onPop = (p) => {
      for (let i = 0; i < 5; i++) {
        this.sparks.emit({
          x: p.x, y: p.y + 0.25, z: p.z,
          vx: (Math.random() - 0.5) * 0.6, vy: 0.4 + Math.random() * 0.6, vz: (Math.random() - 0.5) * 0.6,
          color: GOLD, size: 0.035, sizeEnd: 0.01, life: 0.9 + Math.random() * 0.6, drag: 1.5,
        });
      }
      if (Math.random() < 0.35) this.audio.popFlower();
    };
    this.scene.add(this.flowers.mesh);
    this.cabin = new Cabin();
    this.scene.add(this.cabin.group);
    this.scene.add(this.festive.group);
    this.festive.onStringLit = (p) => {
      this.audio.popFlower();
      for (let i = 0; i < 6; i++) {
        this.sparks.emit({
          x: p.x, y: p.y, z: p.z,
          vx: (Math.random() - 0.5) * 0.8, vy: Math.random() * 0.8, vz: (Math.random() - 0.5) * 0.8,
          color: GOLD, size: 0.03, sizeEnd: 0.01, life: 0.7, drag: 2,
        });
      }
    };

    this.scene.add(this.player.model.root, ...this.player.model.worldObjects);
    this.scene.add(this.snow.points, this.sparks.points, this.puffs.points);
    this.player.spawn(LAYOUT.spawn.x, LAYOUT.spawn.y, LAYOUT.spawnYaw);
    this.wirePlayerEvents();

    this.post = createPost(this.renderer, this.scene, this.cam.camera);
    this.post.grade.uniforms.uFade.value = 1;
    this.fpsEl = document.getElementById('fps');
    this.promptEl = document.getElementById('prompt');
    this.resize();
    window.addEventListener('resize', () => this.resize());
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement && this.phase === 'playing' && this.input.locked === false && this.wasLocked) this.pause();
      this.wasLocked = !!document.pointerLockElement;
    });
    window.addEventListener('keydown', (e) => {
      if (this.phase === 'title') return;
      if (e.code === 'Escape' && this.phase === 'playing' && !document.pointerLockElement) this.pause();
      if (e.code === 'KeyM') {
        const m = this.audio.toggleMute();
        document.getElementById('mute')?.classList.toggle('on', m);
      }
      if (e.code === 'KeyF') this.toggleFullscreen();
      if (e.code === 'Backquote' && this.fpsEl) this.fpsEl.hidden = !this.fpsEl.hidden;
    });
    (window as unknown as { __game: Game }).__game = this;
  }

  private wasLocked = false;

  // ---------- lifecycle ----------
  begin() {
    this.audio.start();
    this.input.enabled = true;
    this.input.requestLock();
    if (this.phase === 'title') {
      this.phase = 'playing';
      this.fadeTarget = 0;
      this.introT = 0;
      this.cam.yaw = LAYOUT.spawnYaw + Math.PI;
    } else {
      this.phase = 'playing';
      this.fadeTarget = 0;
    }
    this.onPauseChange?.(false);
  }

  pause() {
    if (this.phase !== 'playing') return;
    this.phase = 'paused';
    this.fadeTarget = 0.3;
    this.input.enabled = false;
    this.onPauseChange?.(true);
  }

  toggleFullscreen() {
    try {
      if (document.fullscreenElement) document.exitFullscreen?.();
      else this.container.requestFullscreen?.().catch(() => {});
    } catch {
      /* not allowed here */
    }
  }

  resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.cam.camera.aspect = w / h;
    this.cam.camera.updateProjectionMatrix();
    this.post.setSize(w, h);
  }

  /** When true the game only advances through explicit `frame()` calls (used by automated tests). */
  manual = false;

  loop = () => {
    requestAnimationFrame(this.loop);
    const now = performance.now();
    if (this.manual) {
      this.last = now;
      return;
    }
    const realDt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frame(realDt);
  };

  /** One frame. Exposed so tests can step the game deterministically. */
  frame(realDt: number) {
    this.realTime += realDt;
    // slow motion after a kindle
    this.slowMoT += realDt;
    if (this.slowMoT < KINDLE.slowMoHold) this.timeScale = KINDLE.slowMoScale;
    else if (this.slowMoT < KINDLE.slowMoHold + KINDLE.slowMoRecover)
      this.timeScale = lerp(KINDLE.slowMoScale, 1, easeInOutSine((this.slowMoT - KINDLE.slowMoHold) / KINDLE.slowMoRecover));
    else this.timeScale = 1;
    const paused = this.phase === 'paused';
    const dt = paused ? 0 : realDt * this.timeScale;
    this.time += dt;
    sharedUniforms.uTime.value = this.time;

    if (this.phase === 'title') this.updateTitle(realDt);
    else if (this.phase === 'playing') this.updatePlaying(dt, realDt);

    this.updateWorld(dt, realDt);
    this.render(realDt);
    this.input.endFrame();
  }

  // ---------- per-phase updates ----------
  private updateTitle(dt: number) {
    this.cam.yaw += dt * 0.03;
    this.player.update(dt, this.time, { moveX: 0, moveZ: 0, jumpPressed: false, jumpHeld: false, slidePressed: false, slideHeld: false });
  }

  private updatePlaying(dt: number, realDt: number) {
    const input = this.input;
    this.introT += realDt;
    // ease the camera in from the opening shot
    if (this.introT < 4) {
      const k = easeInOutSine(this.introT / 4);
      this.cam.distance = lerp(6.2, CAMERA.distance, k);
      this.cam.pitch = lerp(0.42, CAMERA.pitch, k);
    }
    this.cam.look(input.mouseDX, input.mouseDY);
    if (input.wheel) this.cam.zoom(input.wheel);

    const locked = this.respawnT >= 0;
    const mv = locked ? { x: 0, y: 0 } : input.move;
    const f = this.cam.forward;
    // right = forward rotated a quarter turn
    const moveX = f.x * mv.y - f.y * mv.x;
    const moveZ = f.y * mv.y + f.x * mv.x;

    this.updateKindle(dt, input.kindleHeld && !locked);

    this.player.update(dt, this.time, {
      moveX,
      moveZ,
      jumpPressed: !locked && input.wasPressed('Space'),
      jumpHeld: input.isDown('Space'),
      slidePressed: !locked && (input.wasPressed('ShiftLeft') || input.wasPressed('ShiftRight')),
      slideHeld: !locked && (input.isDown('ShiftLeft') || input.isDown('ShiftRight')),
    });

    // wading: little sprays of powder pushed up in front of you
    if (this.player.mode === 'ground' && this.player.speed > 1.5 && Math.random() < dt * this.player.speed * 4) {
      const pl = this.player;
      const fx = Math.sin(pl.yaw);
      const fz = Math.cos(pl.yaw);
      const side = (Math.random() - 0.5) * 0.5;
      const x = pl.pos.x + fx * 0.32 + fz * side;
      const z = pl.pos.z + fz * 0.32 - fx * side;
      this.puffs.emit({
        x, y: heightAt(x, z), z,
        vx: fx * 0.8 + (Math.random() - 0.5) * 0.6, vy: 0.5 + Math.random() * 0.7, vz: fz * 0.8 + (Math.random() - 0.5) * 0.6,
        color: SNOWPUFF, size: 0.04, sizeEnd: 0.09, life: 0.45, gravity: 3.5, drag: 2.5, alpha: 0.55,
      });
    }
    if (this.player.mode === 'slide') {
      const sp = this.player.speed;
      const n = Math.floor(sp * 0.9 * dt * 30);
      for (let i = 0; i < n; i++) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const yaw = this.player.yaw;
        const rx = Math.cos(yaw) * side;
        const rz = -Math.sin(yaw) * side;
        this.puffs.emit({
          x: this.player.pos.x + rx * 0.3, y: heightAt(this.player.pos.x, this.player.pos.z), z: this.player.pos.z + rz * 0.3,
          vx: rx * (0.8 + Math.random()) + this.player.vel.x * 0.2, vy: 0.8 + Math.random() * 1.2, vz: rz * (0.8 + Math.random()) + this.player.vel.z * 0.2,
          color: SNOWPUFF, size: 0.05, sizeEnd: 0.12, life: 0.5 + Math.random() * 0.4, gravity: 4, drag: 2, alpha: 0.6,
        });
      }
    }

    this.updateCold(dt);
    this.updateRespawn(realDt);
  }

  private updateKindle(dt: number, held: boolean) {
    const p = this.player;
    // which dark lantern is close enough?
    let best: IceLantern | null = null;
    let bestD = KINDLE.range;
    for (const l of this.lanterns) {
      if (l.state !== 'dark') continue;
      const d = Math.hypot(l.base.x - p.pos.x, l.base.z - p.pos.z);
      if (d < bestD) {
        bestD = d;
        best = l;
      }
    }
    this.focus = best;

    if (this.charging) {
      const target = this.charging;
      const d = Math.hypot(target.base.x - p.pos.x, target.base.z - p.pos.z);
      if (!held) {
        if (p.charge >= 1) this.kindle(target);
        else {
          this.audio.fizzle();
          for (let i = 0; i < 10; i++) {
            const lp = this.player.model.lanternWorldPosition;
            this.puffs.emit({
              x: lp.x, y: lp.y, z: lp.z, vx: (Math.random() - 0.5), vy: 0.6 + Math.random() * 0.5, vz: (Math.random() - 0.5),
              color: SMOKE, size: 0.06, sizeEnd: 0.2, life: 0.8, drag: 2, alpha: 0.4,
            });
          }
        }
        this.stopCharging();
      } else if (d > KINDLE.range + 0.6 || p.mode !== 'ground') {
        this.stopCharging();
      } else {
        p.charge = Math.min(1, p.charge + dt / KINDLE.chargeTime);
        target.anticipation = p.charge;
        // light (and snowflakes) gather into your lantern
        const lp = this.player.model.lanternWorldPosition;
        const rate = p.charge >= 1 ? 90 : 50 + p.charge * 60;
        const n = Math.floor(rate * dt + Math.random());
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = 1.4 + Math.random() * 1.8;
          const warm = Math.random() < 0.55;
          this.sparks.emit({
            x: lp.x + Math.cos(a) * r, y: lp.y + (Math.random() - 0.3) * 1.6, z: lp.z + Math.sin(a) * r,
            color: warm ? GOLD : SNOWPUFF, size: warm ? 0.04 : 0.03, sizeEnd: 0.015, life: 1.4,
            attract: lp, attractStrength: 9, swirl: 2.2, drag: 2.2, alpha: warm ? 0.9 : 0.6,
          });
        }
        if (p.charge >= 1) this.cam.addShake(dt * 0.25);
      }
    } else {
      p.charge = Math.max(0, p.charge - dt * 3);
      if (best && held && p.mode === 'ground') {
        this.charging = best;
        p.focusPoint = best.base;
        this.cam.setFocus(best.base);
      }
    }
    for (const l of this.lanterns) l.focused = l === this.focus && !this.charging;
  }

  private stopCharging() {
    if (this.charging) this.charging.anticipation = 0;
    this.charging = null;
    this.player.focusPoint = null;
    this.cam.setFocus(null);
  }

  private kindle(l: IceLantern) {
    const index = this.lanterns.indexOf(l);
    l.kindle(this.time);
    this.lastLit = l;
    this.litCount++;
    this.audio.kindle(index + this.litCount - 1);
    this.audio.setLayer(this.litCount);
    this.player.warmth = 1;
    this.player.charge = 0;
    this.player.model.kick(-0.35);
    sharedUniforms.uWarmPos.value[index].copy(l.base);
    this.blooms[index] = { start: this.time, duration: KINDLE.bloomTime, radius: KINDLE.bloomRadius, wave: 1 };
    this.flowers.schedule(index, this.time, KINDLE.bloomRadius, KINDLE.bloomTime);
    this.festive.schedule(index, this.time, KINDLE.bloomRadius, KINDLE.bloomTime);
    this.slowMoT = 0;
    this.cam.addShake(0.55);
    this.cam.kickFov(5);
    // a burst of embers and a flash
    for (let i = 0; i < 140; i++) {
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const sp = 1.5 + Math.random() * 4.5;
      this.sparks.emit({
        x: l.top.x, y: l.top.y + 0.1, z: l.top.z,
        vx: Math.cos(a) * sp * (1 - up * 0.6), vy: 1 + up * 4.5, vz: Math.sin(a) * sp * (1 - up * 0.6),
        color: Math.random() < 0.5 ? GOLD : EMBER, size: 0.07 + Math.random() * 0.06, sizeEnd: 0.015,
        life: 1.2 + Math.random() * 1.6, gravity: 1.6, drag: 1.4,
      });
    }
    const lid = l.lidWorldPosition;
    for (let i = 0; i < 28; i++) {
      this.puffs.emit({
        x: lid.x, y: lid.y, z: lid.z,
        vx: (Math.random() - 0.5) * 2.5, vy: 0.5 + Math.random() * 2, vz: (Math.random() - 0.5) * 2.5,
        color: SNOWPUFF, size: 0.07, sizeEnd: 0.2, life: 0.9 + Math.random() * 0.5, gravity: 2.5, drag: 2.5, alpha: 0.75,
      });
    }
    const flash = createGlowSprite(new THREE.Color(1.0, 0.7, 0.35), 1, 1);
    flash.position.copy(l.top);
    this.scene.add(flash);
    this.flashes.push({ sprite: flash, t: 0 });
    this.stopCharging();
    if (this.litCount === this.lanterns.length) this.finaleAt = this.time + 2.4;
  }

  private updateCold(dt: number) {
    const p = this.player;
    if (this.finaleAt >= 0 || this.charging || this.respawnT >= 0) {
      if (this.finaleAt >= 0) p.warmth = Math.min(1, p.warmth + dt * 0.3);
      return;
    }
    const w = warmthAtCPU(p.pos.x, p.pos.z);
    if (w > 0.25) p.warmth = Math.min(1, p.warmth + COLD.refillPerSecond * w * dt);
    else p.warmth = Math.max(0, p.warmth - dt / COLD.drainSeconds);
    if (p.warmth <= 0) {
      this.respawnT = 0;
      this.respawned = false;
      this.fadeTarget = 1;
    }
  }

  private updateRespawn(dt: number) {
    if (this.respawnT < 0) return;
    this.respawnT += dt;
    if (!this.respawned && this.respawnT > 1.6) {
      // drift back to the last lantern you lit (or where you started)
      this.respawned = true;
      let x = LAYOUT.spawn.x;
      let z = LAYOUT.spawn.y;
      let yaw = LAYOUT.spawnYaw;
      if (this.lastLit) {
        const b = this.lastLit.base;
        const toCenter = Math.atan2(-b.x, -b.z);
        x = b.x + Math.sin(toCenter) * 1.6;
        z = b.z + Math.cos(toCenter) * 1.6;
        yaw = toCenter;
      }
      this.player.spawn(x, z, yaw);
      this.player.warmth = 1;
      this.cam.yaw = yaw + Math.PI;
      this.cam.snap();
      this.fadeTarget = 0;
      this.audio.respawn();
    }
    if (this.respawnT > 3) this.respawnT = -1;
  }

  private wirePlayerEvents() {
    const p = this.player;
    p.events = {
      onStep: (x, z, yaw, speed) => {
        this.stepSide *= -1;
        const rx = Math.cos(yaw) * this.stepSide * 0.1;
        const rz = -Math.sin(yaw) * this.stepSide * 0.1;
        // a slightly deeper footprint pressed into the bottom of your trench
        this.trail.stamp(x + rx, z + rz, 0.12, 0.2, yaw, 0.9, 0);
        this.audio.step(speed);
      },
      onPlow: (x, z, yaw, width, strength) => this.trail.stamp(x, z, width, width * 1.2, yaw, strength, 0.9),
      onJump: () => {
        this.audio.jump();
        this.snowBurst(p.pos, 7, 1.2);
      },
      onLand: (impact) => {
        this.audio.land(impact);
        this.snowBurst(p.pos, Math.floor(10 + impact * 2.5), 1 + impact * 0.25);
        this.trail.stamp(p.pos.x, p.pos.z, 0.7, 0.7, p.yaw, 1, 1);
        if (impact > 7) this.cam.addShake(0.15);
      },
      onDive: () => {
        this.audio.dive();
        this.snowBurst(p.pos, 6, 1);
      },
      onBellyFlop: (impact) => {
        this.audio.bellyFlop(impact);
        this.snowBurst(p.pos, 26, 2.2);
        const yaw = Math.atan2(p.vel.x, p.vel.z);
        this.trail.stamp(p.pos.x, p.pos.z, 0.85, 1.2, yaw, 1, 1);
        this.cam.addShake(0.18);
      },
      onSlideEnd: () => this.snowBurst(p.pos, 8, 1),
    };
  }

  private snowBurst(at: THREE.Vector3, count: number, power: number) {
    const surface = heightAt(at.x, at.z);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (0.6 + Math.random()) * power;
      this.puffs.emit({
        x: at.x + Math.cos(a) * 0.2, y: surface, z: at.z + Math.sin(a) * 0.2,
        vx: Math.cos(a) * sp, vy: 0.8 + Math.random() * 1.4 * power, vz: Math.sin(a) * sp,
        color: SNOWPUFF, size: 0.05, sizeEnd: 0.14, life: 0.55 + Math.random() * 0.4, gravity: 4.5, drag: 2.5, alpha: 0.7,
      });
    }
  }

  // ---------- world ----------
  private updateWorld(dt: number, realDt: number) {
    // spreading warmth from each lit lantern
    this.blooms.forEach((b, i) => {
      if (!b) return;
      const t = (this.time - b.start) / b.duration;
      sharedUniforms.uWarmRadius.value[i] = b.radius * easeOutCubic(t);
      b.wave = t < 1 ? 1 - t * 0.5 : Math.max(0, b.wave - dt * 1.2);
      sharedUniforms.uWarmWave.value[i] = b.wave;
    });
    this.globalWarm = lerp(this.globalWarm, this.litCount / this.lanterns.length, damp(0.8, dt));
    sharedUniforms.uGlobalWarm.value = this.globalWarm;

    // finale: the cabin wakes and the northern lights come out
    if (this.finaleAt >= 0 && this.time >= this.finaleAt) {
      if (this.finaleT === 0) {
        this.cabin.wake();
        this.audio.aurora();
        sharedUniforms.uWarmPos.value[3].copy(this.cabin.position);
        this.blooms[3] = { start: this.time, duration: 4, radius: 9, wave: 0.6 };
      }
      this.finaleT += dt;
      this.aurora = Math.min(1, this.finaleT / 9);
    }
    this.sky.uniforms.uAurora.value = easeInOutSine(this.aurora);
    this.cabin.update(dt, this.time);
    if (this.cabin.awake) {
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) {
        this.smokeTimer = 0.25;
        const c = this.cabin.chimneyTop;
        this.puffs.emit({
          x: c.x, y: c.y, z: c.z, vx: 0.15 + Math.random() * 0.1, vy: 0.5 + Math.random() * 0.2, vz: Math.random() * 0.1,
          color: SMOKE, size: 0.35, sizeEnd: 1.6, life: 7, drag: 0.1, alpha: 0.28,
        });
      }
    }

    for (const l of this.lanterns) {
      l.update(dt, this.time);
      // slow golden motes drifting up around lit lanterns
      if (l.state === 'lit' && Math.random() < dt * 7) {
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 5;
        const x = l.base.x + Math.cos(a) * r;
        const z = l.base.z + Math.sin(a) * r;
        this.sparks.emit({
          x, y: heightAt(x, z) + 0.2 + Math.random() * 0.6, z,
          vx: (Math.random() - 0.5) * 0.15, vy: 0.18 + Math.random() * 0.2, vz: (Math.random() - 0.5) * 0.15,
          color: GOLD, size: 0.035, sizeEnd: 0.02, life: 4 + Math.random() * 3, alpha: 0.8,
        });
      }
    }
    this.flowers.update(this.time);
    this.festive.update(this.time);
    this.sparks.update(dt);
    this.puffs.update(dt);
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t += realDt;
      const k = f.t / 0.9;
      f.sprite.scale.setScalar(1 + easeOutCubic(k) * 6);
      (f.sprite.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - k) * 0.45;
      if (k >= 1) {
        this.scene.remove(f.sprite);
        f.sprite.material.dispose();
        this.flashes.splice(i, 1);
      }
    }

    // lights and atmosphere follow the spirit
    const pp = this.player.pos;
    const lp = this.player.model.lanternWorldPosition;
    sharedUniforms.uPlayerLight.value.set(lp.x, lp.y, lp.z, 0.35 + this.player.warmth * 0.65 + this.player.charge);
    this.moon.position.copy(pp).addScaledVector(sharedUniforms.uMoonDir.value, 50);
    this.moon.target.position.copy(pp);
    this.moon.target.updateMatrixWorld();
    this.moon.intensity = 0.6 + this.globalWarm * 0.15;

    // snow: windy and thick in the dark, soft and slow once the valley is warm
    const calm = this.globalWarm;
    const su = this.snow.uniforms;
    su.uWind.value.set(lerp(1.3, 0.25, calm), lerp(0.55, 0.1, calm));
    su.uFlow.value += su.uWind.value.length() * dt;
    su.uDensity.value = lerp(1, 0.5, calm);
    this.audio.update(realDt, {
      cold: 1 - Math.max(warmthAtCPU(pp.x, pp.z), calm * 0.6),
      charge: this.player.charge,
      charging: !!this.charging,
      hum: this.focus && !this.charging ? 1 - Math.min(1, Math.hypot(this.focus.base.x - pp.x, this.focus.base.z - pp.z) / KINDLE.range) : 0,
      slideSpeed: this.player.mode === 'slide' ? this.player.speed : 0,
      wade: this.phase === 'playing' && this.player.mode === 'ground' ? Math.min(this.player.speed / 4.2, 1) : 0,
      stepPhase: this.player.stepPhase,
      crackle: this.lanterns.reduce((m, l) => (l.state === 'lit' ? Math.max(m, 1 - Math.hypot(l.base.x - pp.x, l.base.z - pp.z) / 6) : m), 0),
    });

    // camera
    this.cam.update(realDt, this.player.pos, this.player.speed, this.realTime);
    this.sky.mesh.position.copy(this.cam.camera.position);
    su.uCam.value.copy(this.cam.camera.position);
  }

  private render(realDt: number) {
    // fades: title, pause and respawn
    this.fade = lerp(this.fade, this.fadeTarget, damp(this.respawnT >= 0 && this.fadeTarget === 1 ? 2.2 : 1.6, realDt));
    const g = this.post.grade.uniforms;
    g.uFade.value = this.fade;
    g.uTime.value = this.realTime;
    const w = this.player.warmth;
    g.uCold.value = clamp((COLD.lowThreshold - w) / COLD.lowThreshold, 0, 1) * 0.9;

    const h = this.renderer.getDrawingBufferSize(new THREE.Vector2()).y;
    const scale = h / (2 * Math.tan(THREE.MathUtils.degToRad(this.cam.camera.fov) / 2));
    this.snow.uniforms.uScale.value = scale;
    this.sparks.uniforms.uScale.value = scale;
    this.puffs.uniforms.uScale.value = scale;

    this.trail.update(this.renderer, this.phase === 'paused' ? 0 : realDt);
    this.post.composer.render();
    this.updatePrompt();

    this.fpsAcc += realDt;
    this.fpsFrames++;
    if (this.fpsAcc > 0.5 && this.fpsEl && !this.fpsEl.hidden) {
      this.fpsEl.textContent = `${Math.round(this.fpsFrames / this.fpsAcc)} fps`;
      this.fpsAcc = 0;
      this.fpsFrames = 0;
    }
  }

  private updatePrompt() {
    const el = this.promptEl;
    if (!el) return;
    const l = this.charging ?? this.focus;
    const show = this.phase === 'playing' && !!l && this.respawnT < 0;
    el.classList.toggle('show', show);
    if (!show || !l) return;
    const v = l.top.clone().add(new THREE.Vector3(0, 0.95, 0)).project(this.cam.camera);
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
    el.classList.toggle('charging', !!this.charging);
    el.classList.toggle('ready', !!this.charging && this.player.charge >= 1);
    el.style.setProperty('--charge', String(this.player.charge));
  }
}
