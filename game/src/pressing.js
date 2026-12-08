// Floodlight Striker — pressing: the defending team hunts the ball carrier.
// The two nearest opponents close him down, a third cuts the lane to his
// most likely receiver, the rest hold their shape.
import * as THREE from 'three';
import { AI } from './config.js';

const tmp = new THREE.Vector3();

// Who presses whom: returns [{ player, target }] for the chasing defenders.
export function choosePressers(defenders, ballCarrier, likelyReceiver) {
  const ranked = defenders
    .filter((p) => p.role !== 'GK')
    .map((p) => ({ player: p, d: p.pos.distanceTo(ballCarrier.pos) }))
    .sort((a, b) => a.d - b.d);
  const jobs = [];
  ranked.slice(0, AI.pressChasers).forEach(({ player }) => jobs.push({ player, target: ballCarrier }));
  if (likelyReceiver && ranked[AI.pressChasers]) {
    jobs.push({ player: ranked[AI.pressChasers].player, target: likelyReceiver, lane: true });
  }
  return jobs;
}

// Where a pressing player runs: at the carrier, or at the point between the
// carrier and the receiver that cuts the passing lane.
export function pressDestination(job, ballPos) {
  if (!job.lane) return job.target.pos;
  return tmp.copy(job.target.pos).add(ballPos).multiplyScalar(0.5);
}

// A defender close enough to the carrier can win the ball back.
export function tryTackle(defender, ball, now) {
  if (!ball.owner || ball.owner.team === defender.team) return false;
  if (defender.pos.distanceTo(ball.pos) > 1.6) return false;
  if (now - (defender.lastTackle || 0) < 900) return false;
  defender.lastTackle = now;
  // A clean tackle about half the time; a mistimed one leaves him behind.
  if (Math.random() < 0.5) {
    ball.owner = defender;
    ball.lastTouch = defender.team.key;
    defender.team.stats.tackles = (defender.team.stats.tackles || 0) + 1;
    return true;
  }
  defender.stumble = 0.5; // beaten, brief recovery
  return false;
}
