import * as THREE from 'three';
import { MOVE, JUMP, SLIDE, SNOW, WORLD } from '../config';
import { heightAt, gradientAt } from '../world/terrain';
import { resolveCollisions } from '../world/colliders';
import { clamp, damp, moveTowards, wrapAngle } from '../util/math';
import { SpiritModel } from './model';

export interface PlayerInput {
  /** Desired move direction in world space (x, z), length 0..1. */
  moveX: number;
  moveZ: number;
  jumpPressed: boolean;
  jumpHeld: boolean;
  slidePressed: boolean;
  slideHeld: boolean;
}

export interface PlayerEvents {
  onStep?: (x: number, z: number, yaw: number, speed: number) => void;
  onPlow?: (x: number, z: number, yaw: number, width: number, strength: number) => void;
  onJump?: () => void;
  onLand?: (impact: number) => void;
  onSlideStart?: () => void;
  onSlideEnd?: () => void;
  onDive?: () => void;
  onBellyFlop?: (impact: number) => void;
}

export type PlayerMode = 'ground' | 'air' | 'slide';

export class Player {
  readonly model = new SpiritModel();
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  mode: PlayerMode = 'ground';
  /** 0..1, your flame: the cold slowly eats it. */
  warmth = 1;
  /** When set, the spirit stands still and turns toward this point (gathering light). */
  focusPoint: THREE.Vector3 | null = null;
  charge = 0;
  events: PlayerEvents = {};

  private coyote = 0;
  private jumpBuffer = 0;
  private stepDist = 0;
  private plowDist = 0;
  stepPhase = 0;
  private prevSpeed = 0;
  private forwardAccel = 0;
  private turnRate = 0;
  private slideTime = 0;
  /** In the air after pressing Shift: you'll land on your belly. */
  diving = false;
  private diveUsed = false;
  private grad = new THREE.Vector2();
  private normal = { x: 0, z: 0 };

  /** Where your feet rest: you wade a little way down into the snow. */
  groundAt(x: number, z: number, mode: PlayerMode = this.mode) {
    return heightAt(x, z) - SNOW.depth * (mode === 'slide' ? SNOW.slideSink : SNOW.walkSink);
  }

  spawn(x: number, z: number, yaw: number) {
    this.pos.set(x, this.groundAt(x, z, 'ground'), z);
    this.diving = false;
    this.diveUsed = false;
    this.vel.set(0, 0, 0);
    this.yaw = yaw;
    this.mode = 'ground';
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = yaw;
    this.model.root.updateMatrixWorld(true);
    this.model.resetLantern();
  }

  get speed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  update(dt: number, time: number, input: PlayerInput) {
    this.jumpBuffer = input.jumpPressed ? JUMP.bufferTime : Math.max(0, this.jumpBuffer - dt);
    const prevYaw = this.yaw;
    let wishX = input.moveX;
    let wishZ = input.moveZ;
    if (this.focusPoint) {
      wishX = 0;
      wishZ = 0;
    }

    if (this.mode === 'ground') {
      this.coyote = JUMP.coyoteTime;
      const tx = wishX * MOVE.maxSpeed;
      const tz = wishZ * MOVE.maxSpeed;
      const has = Math.hypot(wishX, wishZ) > 0.01;
      const rate = (has ? MOVE.accel : MOVE.decel) * dt;
      // move the velocity vector toward the target as a whole, so turns feel round
      const dx = tx - this.vel.x;
      const dz = tz - this.vel.z;
      const d = Math.hypot(dx, dz);
      if (d <= rate) {
        this.vel.x = tx;
        this.vel.z = tz;
      } else {
        this.vel.x += (dx / d) * rate;
        this.vel.z += (dz / d) * rate;
      }
      this.vel.y = 0;
      if (this.jumpBuffer > 0 && !this.focusPoint) this.jump();
      else if (input.slidePressed && !this.focusPoint) this.dive(true);
    } else if (this.mode === 'air') {
      this.coyote -= dt;
      if (this.jumpBuffer > 0 && this.coyote > 0 && !this.diving) this.jump();
      else if (input.slidePressed && !this.diveUsed) this.dive(false);
      // steer in the air without losing the speed you carried in
      const sp = this.speed;
      const cap = Math.max(MOVE.maxSpeed, sp);
      const rate = MOVE.airAccel * dt;
      if (Math.hypot(wishX, wishZ) > 0.01) {
        this.vel.x = moveTowards(this.vel.x, wishX * cap, rate);
        this.vel.z = moveTowards(this.vel.z, wishZ * cap, rate);
      }
      if (sp > MOVE.maxSpeed) {
        const k = Math.exp(-0.35 * dt);
        this.vel.x *= k;
        this.vel.z *= k;
      }
      const g = JUMP.gravity * (this.vel.y > 0 ? (input.jumpHeld && !this.diving ? JUMP.riseGravityHeld : 1) : JUMP.fallGravity);
      this.vel.y = Math.max(this.vel.y - g * dt, -JUMP.maxFall);
    } else if (this.mode === 'slide') {
      this.slideTime += dt;
      gradientAt(this.pos.x, this.pos.z, this.grad);
      // hills pull you downhill
      this.vel.x -= this.grad.x * SLIDE.slopePull * dt;
      this.vel.z -= this.grad.y * SLIDE.slopePull * dt;
      // gentle steering: turn the heading a little toward where you're pushing
      const sp = this.speed;
      if (sp > 0.01 && Math.hypot(wishX, wishZ) > 0.1) {
        const heading = Math.atan2(this.vel.x, this.vel.z);
        const want = Math.atan2(wishX, wishZ);
        const delta = wrapAngle(want - heading);
        // pushing straight backwards brakes instead of spinning you around
        if (Math.abs(delta) > 2.4) {
          this.vel.x *= Math.exp(-2.5 * dt);
          this.vel.z *= Math.exp(-2.5 * dt);
        } else {
          const h = heading + clamp(delta, -SLIDE.steer * dt, SLIDE.steer * dt);
          this.vel.x = Math.sin(h) * sp;
          this.vel.z = Math.cos(h) * sp;
        }
      }
      const f = Math.exp(-SLIDE.friction * dt);
      this.vel.x *= f;
      this.vel.z *= f;
      const sp2 = this.speed;
      if (sp2 > SLIDE.maxSpeed) {
        this.vel.x *= SLIDE.maxSpeed / sp2;
        this.vel.z *= SLIDE.maxSpeed / sp2;
      }
      if (this.jumpBuffer > 0 && this.slideTime > 0.15) {
        this.endSlide();
        this.jump();
      } else if (this.speed < SLIDE.exitSpeed && this.slideTime > 0.35) {
        this.endSlide();
      }
    }

    // integrate
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.pos.y += this.vel.y * dt;

    // bump into things
    resolveCollisions(this.pos, MOVE.radius, this.normal);
    if (this.normal.x || this.normal.z) {
      const nl = Math.hypot(this.normal.x, this.normal.z);
      const nx = this.normal.x / nl;
      const nz = this.normal.z / nl;
      const into = this.vel.x * nx + this.vel.z * nz;
      if (into < 0) {
        this.vel.x -= into * nx;
        this.vel.z -= into * nz;
      }
    }
    // the edge of the clearing
    const r = Math.hypot(this.pos.x, this.pos.z);
    if (r > WORLD.playRadius) {
      const k = WORLD.playRadius / r;
      this.pos.x *= k;
      this.pos.z *= k;
      const nx = this.pos.x / WORLD.playRadius;
      const nz = this.pos.z / WORLD.playRadius;
      const out = this.vel.x * nx + this.vel.z * nz;
      if (out > 0) {
        this.vel.x -= out * nx;
        this.vel.z -= out * nz;
      }
    }

    // ground contact
    const g2 = this.groundAt(this.pos.x, this.pos.z);
    if (this.mode === 'air') {
      if (this.pos.y <= g2 && this.vel.y <= 0) {
        const impact = -this.vel.y;
        this.pos.y = g2;
        this.vel.y = 0;
        const bellyFlop = (this.diving || input.slideHeld) && this.speed > SLIDE.bellyFlopMinSpeed;
        this.diving = false;
        this.diveUsed = false;
        if (bellyFlop) {
          // land on your belly and keep going
          this.mode = 'slide';
          this.slideTime = 0;
          const sp = this.speed;
          const boost = Math.max(sp * 1.12, 4.8);
          this.vel.x = (this.vel.x / sp) * boost;
          this.vel.z = (this.vel.z / sp) * boost;
          this.pos.y = this.groundAt(this.pos.x, this.pos.z);
          this.model.kick(-0.3);
          this.events.onBellyFlop?.(impact);
        } else {
          this.mode = 'ground';
          this.model.kick(-clamp(impact * 0.045, 0.08, 0.45));
          this.events.onLand?.(impact);
        }
      }
    } else {
      // walking off a crest: if the ground drops away quickly, become airborne
      if (this.mode === 'ground' && this.pos.y - g2 > 0.25) {
        this.mode = 'air';
        this.vel.y = 0;
      } else {
        this.pos.y = g2;
      }
    }
    // facing
    const sp = this.speed;
    let targetYaw = this.yaw;
    if (this.focusPoint) {
      targetYaw = Math.atan2(this.focusPoint.x - this.pos.x, this.focusPoint.z - this.pos.z);
    } else if (sp > 0.15) {
      targetYaw = Math.atan2(this.vel.x, this.vel.z);
    }
    const turn = this.mode === 'slide' ? 8 : MOVE.turnRate;
    this.yaw += wrapAngle(targetYaw - this.yaw) * damp(turn, dt);
    this.yaw = wrapAngle(this.yaw);
    this.turnRate = dt > 0 ? wrapAngle(this.yaw - prevYaw) / dt : 0;

    // accelerations for the animation
    const fwd = this.vel.x * Math.sin(this.yaw) + this.vel.z * Math.cos(this.yaw);
    this.forwardAccel = dt > 0 ? (fwd - this.prevSpeed) / dt : 0;
    this.prevSpeed = fwd;

    // footsteps and furrows
    const moved = sp * dt;
    if (this.mode === 'ground') {
      this.stepDist += moved;
      this.stepPhase += moved * (Math.PI / MOVE.stride);
      if (this.stepDist > MOVE.stride) {
        this.stepDist = 0;
        this.events.onStep?.(this.pos.x, this.pos.z, this.yaw, sp);
      }
      this.plowDist += moved;
      if (this.plowDist > 0.08) {
        this.plowDist = 0;
        this.events.onPlow?.(this.pos.x, this.pos.z, this.yaw, 0.5, SNOW.walkSink);
      }
    } else if (this.mode === 'slide') {
      this.plowDist += moved;
      if (this.plowDist > 0.07) {
        this.plowDist = 0;
        this.events.onPlow?.(this.pos.x, this.pos.z, Math.atan2(this.vel.x, this.vel.z), 0.66, SNOW.slideSink);
      }
    } else {
      // settle the feet in the air
      this.stepPhase += (Math.round(this.stepPhase / Math.PI) * Math.PI - this.stepPhase) * damp(10, dt);
    }

    // drive the model
    this.model.root.position.copy(this.pos);
    this.model.root.rotation.y = this.yaw;
    this.model.update(dt, time, {
      speed: sp,
      forwardAccel: this.forwardAccel,
      turnRate: this.turnRate,
      grounded: this.mode === 'ground',
      sliding: this.mode === 'slide' || this.diving,
      charging: !!this.focusPoint,
      charge: this.charge,
      stepPhase: this.stepPhase,
      warmth: this.warmth,
      vy: this.vel.y,
    });
  }

  private jump() {
    this.mode = 'air';
    this.vel.y = JUMP.velocity;
    this.jumpBuffer = 0;
    this.coyote = 0;
    this.model.kick(0.9);
    this.events.onJump?.();
  }

  /** Shift: throw yourself forward onto your belly. From the ground it's a little leap. */
  private dive(fromGround: boolean) {
    const sp = this.speed;
    const dirX = sp > 0.3 ? this.vel.x / sp : Math.sin(this.yaw);
    const dirZ = sp > 0.3 ? this.vel.z / sp : Math.cos(this.yaw);
    const speed = fromGround ? Math.max(sp, SLIDE.diveBoost) : Math.max(sp + SLIDE.airDiveBoost, SLIDE.diveBoost);
    this.vel.x = dirX * speed;
    this.vel.z = dirZ * speed;
    this.vel.y = fromGround ? SLIDE.diveLift : Math.max(this.vel.y, 0) + SLIDE.airDiveLift;
    this.mode = 'air';
    this.diving = true;
    this.diveUsed = true;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.model.kick(0.5);
    this.events.onDive?.();
  }

  private endSlide() {
    this.mode = 'ground';
    this.model.kick(0.6);
    this.events.onSlideEnd?.();
  }
}
