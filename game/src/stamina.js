// Floodlight Striker — stamina: sprinting drains it, jogging restores it, and
// running on empty slows a player down and takes the venom out of his shots.
import { STAMINA, PLAYER } from './config.js';

export class Stamina {
  constructor() {
    this.value = STAMINA.max;
  }

  get tired() {
    return this.value < STAMINA.tiredBelow;
  }

  // Call every frame: sprinting true while the player sprints.
  update(dt, sprinting) {
    if (sprinting && this.value > 0) {
      this.value = Math.max(0, this.value - STAMINA.sprintDrainPerSecond * dt);
    } else {
      this.value = Math.min(STAMINA.max, this.value + STAMINA.regenPerSecond * dt);
    }
  }

  // Speed multiplier for this player right now.
  speedFactor(sprinting) {
    if (!sprinting) return this.tired ? PLAYER.tiredSpeedFactor : 1;
    return this.value > 0 ? 1 : PLAYER.tiredSpeedFactor;
  }

  // Shot power multiplier: tired legs cannot strike a ball cleanly.
  shotFactor() {
    if (!this.tired) return 1;
    return STAMINA.tiredShotFactor + (0.32 * this.value) / STAMINA.tiredBelow;
  }

  // HUD bar: 0..1.
  fraction() {
    return this.value / STAMINA.max;
  }
}
