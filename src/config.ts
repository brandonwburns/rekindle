// Every number that shapes how the game *feels* lives here, so tuning
// ("make the hop floatier", "slower cold") is a one-line change.

export const MOVE = {
  maxSpeed: 4.2, // walking speed, units per second
  accel: 24, // how quickly you get up to speed
  decel: 16, // how quickly you stop when you let go
  airAccel: 9, // steering while in the air
  turnRate: 12, // how fast the spirit turns to face where it walks
  radius: 0.28, // body size for bumping into things
};

export const JUMP = {
  velocity: 6.2,
  gravity: 19,
  riseGravityHeld: 0.5, // < 1 = floatier rise while Space is held
  fallGravity: 1.05,
  maxFall: 14,
  coyoteTime: 0.12, // grace period to hop after leaving the ground
  bufferTime: 0.14, // hop pressed slightly before landing still counts
};

export const SLIDE = {
  minSpeedToStart: 0.6,
  diveBoost: 6.0, // speed right after diving onto your belly
  slopePull: 11, // how strongly hills pull you downhill
  friction: 1.1,
  steer: 2.0, // radians per second
  maxSpeed: 11,
  exitSpeed: 0.9,
};

export const CAMERA = {
  distance: 3.7,
  minDistance: 2.6,
  maxDistance: 6.5,
  height: 0.62, // look-at point above the spirit's feet
  pitch: 0.3,
  minPitch: -0.12,
  maxPitch: 1.15,
  sensitivity: 0.0022,
  follow: 11, // higher = snappier follow
  fov: 55,
};

export const KINDLE = {
  range: 2.3, // how close you must be to a dark lantern
  chargeTime: 1.05, // seconds of holding to fully gather light
  bloomRadius: 13.5, // how far each lantern's warmth spreads
  bloomTime: 2.6, // seconds for the color to wash outward
  slowMoScale: 0.22,
  slowMoHold: 0.13,
  slowMoRecover: 0.45,
};

export const COLD = {
  drainSeconds: 85, // full flame to out, in the dark
  blizzardMultiplier: 1.0,
  refillPerSecond: 0.55,
  lowThreshold: 0.25,
};

export const WORLD = {
  playRadius: 26,
  trailSize: 60, // world units covered by the footprint map
  trailResolution: 2048,
  trailFadeSeconds: 55, // how long until falling snow fills your tracks
};
