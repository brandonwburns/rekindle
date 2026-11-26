// Every number that shapes how the game *feels* lives here, so tuning
// ("make the hop floatier", "slower cold") is a one-line change.

export const MOVE = {
  maxSpeed: 4.2, // walking speed, units per second
  accel: 24, // how quickly you get up to speed
  decel: 16, // how quickly you stop when you let go
  airAccel: 9, // steering while in the air
  turnRate: 12, // how fast the spirit turns to face where it walks
  radius: 0.28, // body size for bumping into things
  stride: 0.5, // distance per footstep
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
  diveBoost: 6.2, // speed right after diving onto your belly
  diveLift: 2.6, // the little hop of a dive from the ground
  airDiveLift: 2.2, // the extra lift of a dive in mid-air
  airDiveBoost: 2.4, // extra forward speed of a dive in mid-air
  bellyFlopMinSpeed: 1.5, // land with Shift held (or from a dive) faster than this = belly slide
  slopePull: 11, // how strongly hills pull you downhill
  friction: 0.75,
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

export const SNOW = {
  depth: 0.28, // how deep the fresh snow is
  berm: 0.07, // how high pushed-aside snow piles up beside your trench
  walkSink: 0.74, // how far into the snow you wade (fraction of depth)
  slideSink: 0.86,
};

export const LANTERN = {
  length: 0.5, // longer = slower, heavier swing
  damping: 0.34, // 0 = swings forever, 1 = no overshoot
  response: 0.55, // how much your movement pushes it
  maxAngle: 0.42, // radians
};

export const WORLD = {
  playRadius: 26,
  trailSize: 60, // world units covered by the footprint map
  trailResolution: 2048,
  trailFadeSeconds: 55, // how long until falling snow fills your tracks
};
