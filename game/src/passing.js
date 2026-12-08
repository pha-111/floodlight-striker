// Floodlight Striker — passing: pick the teammate the move deserves, then
// play the ball to his feet or into the space ahead of him (a through ball).
// A pass played within a beat of receiving goes first-time, no trap.
import * as THREE from 'three';
import { BALL } from './config.js';

const tmpDir = new THREE.Vector3();

// Rank a teammate as a pass target: ahead of the passer, forward, and open.
export function scorePassTarget(passer, mate, ballPos, attackDir) {
  const toMate = tmpDir.copy(mate.pos).sub(passer.pos);
  const dist = toMate.length();
  if (dist < 2 || dist > 55) return -1;
  toMate.normalize();
  const facing = passer.facing;
  const alignment = toMate.dot(facing); // 1 = straight where he faces
  if (alignment < -0.15) return -1;
  const forward = toMate.x * attackDir; // progress up the pitch
  const openness = Math.min(1, mate.nearestOpponentDistance / 9);
  return alignment * 1.6 + forward * 1.1 + openness * 0.9 - dist * 0.012;
}

// Best receiver for `passer`, or null when nobody is on.
export function choosePassTarget(passer, teammates, ballPos, attackDir) {
  let best = null;
  let bestScore = 0.25;
  for (const mate of teammates) {
    if (mate === passer || mate.role === 'GK') continue;
    const score = scorePassTarget(passer, mate, ballPos, attackDir);
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

// Play the pass. `through` leads a running receiver into space ahead of him.
export function executePass(ball, passer, receiver, through = false) {
  const target = new THREE.Vector3().copy(receiver.pos);
  if (through) {
    // Lead him: aim a few units past where he is heading.
    target.addScaledVector(receiver.moveDir, 4.5);
    target.x += receiver.team.attackDir * 2.5;
  }
  const dir = target.sub(ball.pos);
  dir.y = 0;
  const dist = dir.length();
  if (dist < 0.5) return false;
  const speed = Math.min(BALL.passSpeed + dist * 0.12, 30);
  ball.kick(dir.normalize(), speed, 0.6);
  ball.intendedReceiver = receiver;
  ball.passStartTime = performance.now();
  passer.team.stats.passesAttempted++;
  return true;
}

// First-time pass: the receiver never traps it, he redirects it at once.
export function firstTimePass(ball, receiver, teammates, attackDir) {
  const next = choosePassTarget(receiver, teammates, ball.pos, attackDir);
  if (!next) return false;
  executePass(ball, receiver, next, true);
  receiver.team.stats.passesAttempted++;
  return true;
}
