// Floodlight Striker — shared match constants. One place for every number the
// other systems tune against, so a balance change never hides inside a system.
export const PITCH = {
  length: 105, // x axis, goal to goal
  width: 68, // z axis, touchline to touchline
  goalWidth: 7.32,
  goalHeight: 2.44,
  goalDepth: 2.2,
};

export const MATCH = {
  lengthSeconds: 120, // a full match, clock counts down to the whistle
  kickoffPauseSeconds: 1.4,
  goalCelebrationSeconds: 3.0,
  playersPerTeam: 5, // goalkeeper + 4 outfield, small-sided for readability
};

export const TEAMS = {
  home: { key: 'home', name: 'AURORA', short: 'AUR', color: 0x2f7fe0, kit: '#2f7fe0', shorts: 0x123a6b, attackDir: 1 },
  away: { key: 'away', name: 'EMBER', short: 'EMB', color: 0xe2483a, kit: '#e2483a', shorts: 0x5c130c, attackDir: -1 },
};

export const PLAYER = {
  baseSpeed: 9.0,
  sprintSpeed: 13.5,
  tiredSpeedFactor: 0.72,
  controlRadius: 1.5, // how close a player must be to own the ball
  bodyHeight: 1.75,
};

export const BALL = {
  radius: 0.45,
  friction: 5.5, // rolling deceleration, units per second squared
  passSpeed: 21,
  shotMinSpeed: 24,
  shotMaxSpeed: 34,
  maxHeight: 4.2, // shots rise; the arc is part of the feel
};

export const STAMINA = {
  max: 100,
  sprintDrainPerSecond: 16,
  regenPerSecond: 9,
  tiredBelow: 25, // under this: slower running, weaker shots
  tiredShotFactor: 0.68,
};

export const AI = {
  pressChasers: 2, // how many opponents close down the ball carrier
  pressSpeed: 11.5,
  teammateShift: 0.3, // formation anchors slide toward the ball this much
  gkSaveBase: 0.42, // base save chance on a shot on target, modified by power
};
