// Floodlight Striker — shooting: power from distance and tired legs, the
// ball rising off the boot with a touch of curve, and a keeper who has to
// earn his save.
import * as THREE from 'three';
import { PITCH, BALL, AI } from './config.js';

// Where the shot is aimed: the far corner, with an error that grows with
// distance and tired legs.
export function aimShot(shooter, staminaFactor, random) {
  const goalX = (PITCH.length / 2) * shooter.team.attackDir;
  const farPost = Math.random() < 0.5 ? -1 : 1;
  const aimZ = farPost * (PITCH.goalWidth / 2 - 0.9);
  const dist = Math.abs(goalX - shooter.pos.x);
  const error = (dist / 60) * 1.6 + (1 - staminaFactor) * 1.4;
  const target = new THREE.Vector3(goalX, 0, aimZ + (random() - 0.5) * error * 2);
  return { target, dist };
}

// Strike it. Returns the shot record the match uses for stats and saves.
export function shoot(ball, shooter, random) {
  const staminaFactor = shooter.stamina.shotFactor();
  const { target, dist } = aimShot(shooter, staminaFactor, random);
  const dir = target.clone().sub(ball.pos);
  dir.y = 0;
  const power = Math.min(1, 0.55 + dist / 70) * staminaFactor;
  const speed = BALL.shotMinSpeed + (BALL.shotMaxSpeed - BALL.shotMinSpeed) * power;
  // Rise: a harder shot climbs higher off the boot.
  const rise = 2.5 + power * 5.5;
  ball.kick(dir.normalize(), speed, rise);
  // Curve: a little bend across the shot, stronger on full-power strikes.
  ball.curve = (random() - 0.5) * 3.5 * power;
  ball.curveTarget = target;
  const onTarget = Math.abs(target.z) < PITCH.goalWidth / 2 - 0.2;
  const shot = { shooter, speed, power, onTarget, saved: false, scored: false, target };
  ball.shot = shot;
  shooter.team.stats.shots++;
  if (onTarget) shooter.team.stats.shotsOnTarget++;
  return shot;
}

// The keeper's answer to a shot on target: reach and reactions decide.
export function keeperSaveChance(shot, keeper, ballPos) {
  if (!shot.onTarget) return 0;
  const distToGoal = Math.abs(ballPos.x - (PITCH.length / 2) * keeper.team.attackDir);
  const reach = keeper.pos.distanceTo(new THREE.Vector3(shot.target.x, 0, shot.target.z));
  let chance = AI.gkSaveBase - shot.power * 0.18 - Math.max(0, (reach - 3) * 0.06);
  if (distToGoal < 12) chance -= 0.12; // point-blank is hard to stop
  return Math.max(0.05, Math.min(0.75, chance));
}
