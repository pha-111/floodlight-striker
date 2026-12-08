// Floodlight Striker — the match: kickoff, play, goal, full-time whistle.
// It owns the clock, the score, the stats, who the human controls, and the
// AI that presses, passes and shoots when nobody is holding the keys.
import * as THREE from 'three';
import { PITCH, MATCH, PLAYER, AI, BALL } from './config.js';
import { choosePassTarget, executePass, firstTimePass } from './passing.js';
import { choosePressers, pressDestination, tryTackle } from './pressing.js';
import { shoot, keeperSaveChance } from './shooting.js';
import { mulberry32 } from './rng.js';

const tmpV = new THREE.Vector3();

export class Match {
  constructor(scene, teams, ball, crowd, hooks, seed = 20261208) {
    this.scene = scene;
    this.home = teams.home;
    this.away = teams.away;
    this.ball = ball;
    this.crowd = crowd;
    this.hooks = hooks; // { onGoal(team), onFullTime(), onSave(), onBanner(text) }
    this.state = 'kickoff';
    this.clock = MATCH.lengthSeconds;
    this.phaseTimer = MATCH.kickoffPauseSeconds;
    this.kickoffTeam = this.home;
    this.controlled = null;
    this.frozen = false;
    this.random = mulberry32(seed);
    this.receiveTimer = 0;
    this.restartTimer = 0;
    this.pendingRestart = null;
    this.possessionTeam = null;
    this.goalScorer = null;
    this.resetKickoff(this.home);
  }

  resetKickoff(team) {
    this.home.resetPositions(team);
    this.away.resetPositions(team);
    this.ball.reset(0, 0);
    this.kickoffTeam = team;
    this.state = 'kickoff';
    this.phaseTimer = MATCH.kickoffPauseSeconds;
    // The kickoff forward starts with the ball at his feet.
    const fw = team.players[4];
    this.ball.owner = fw;
    this.ball.lastTouch = team.key;
    this.possessionTeam = team;
    this.setControlled(team === this.home ? fw : this.nearestOutfield(team, this.ball.pos));
    this.hooks.onBanner(team === this.home ? 'KICK OFF' : 'KICK OFF');
  }

  setControlled(player) {
    if (this.controlled) this.controlled.controlled = false;
    this.controlled = player;
    if (player) player.controlled = true;
  }

  nearestOutfield(team, pos) {
    let best = null;
    let bestD = Infinity;
    for (const p of team.outfield) {
      const d = p.pos.distanceTo(pos);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  nearestPlayer(team, pos, includeGk = false) {
    const list = includeGk ? team.players : team.outfield;
    let best = null;
    let bestD = Infinity;
    for (const p of list) {
      const d = p.pos.distanceTo(pos);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best;
  }

  // ---- goals, restarts, full time -------------------------------------

  goalScored(team) {
    team.score++;
    this.state = 'goal';
    this.phaseTimer = MATCH.goalCelebrationSeconds;
    this.goalScorer = team;
    this.ball.owner = null;
    this.crowd.erupt();
    this.hooks.onGoal(team);
  }

  checkGoalLine() {
    const b = this.ball.pos;
    const half = PITCH.length / 2;
    if (this.ball.owner) return;
    if (Math.abs(b.x) < half || Math.abs(b.z) > PITCH.goalWidth / 2 || b.y > PITCH.goalHeight) return;
    // Ball crossed a goal line inside the mouth, under the bar.
    const scoredTeam = b.x > 0 ? this.home : this.away; // home attacks +x
    const shot = this.ball.shot;
    if (shot && shot.onTarget && !shot.saved) {
      const keeper = scoredTeam === this.home ? this.away.goalkeeper : this.home.goalkeeper;
      const chance = keeperSaveChance(shot, keeper, b);
      if (this.random() < chance) {
        shot.saved = true;
        this.ball.owner = keeper;
        this.ball.lastTouch = keeper.team.key;
        this.ball.vel.set(0, 0, 0);
        this.hooks.onSave();
        return;
      }
    }
    if (shot) shot.scored = true;
    this.goalScored(scoredTeam);
  }

  checkOutOfBounds() {
    const b = this.ball.pos;
    if (this.ball.owner || this.state !== 'play') return;
    const halfL = PITCH.length / 2;
    const halfW = PITCH.width / 2;
    const outZ = Math.abs(b.z) > halfW;
    const outX = Math.abs(b.x) > halfL;
    if (!outZ && !outX) return;
    // Other team takes the kick-in from the nearest spot on the line.
    const other = this.ball.lastTouch === 'home' ? this.away : this.home;
    let x = THREE.MathUtils.clamp(b.x, -halfL + 4, halfL - 4);
    let z = THREE.MathUtils.clamp(b.z, -halfW + 2, halfW - 2);
    if (outX && !outZ) { x = (b.x > 0 ? halfL - 4 : -halfL + 4); z = THREE.MathUtils.clamp(b.z, -halfW + 2, halfW - 2); }
    this.pendingRestart = { x, z, team: other };
    this.restartTimer = 0.9;
    this.ball.vel.set(0, 0, 0);
  }

  // ---- possession ------------------------------------------------------

  updatePossession(dt) {
    if (this.ball.owner) {
      const team = this.ball.owner.team;
      team.stats.possessionSeconds += dt;
      this.possessionTeam = team;
      // A completed pass: the intended receiver has it now.
      if (this.ball.intendedReceiver === this.ball.owner) {
        this.ball.intendedReceiver.team.stats.passesCompleted++;
        this.ball.intendedReceiver = null;
        this.receiveTimer = 0.4; // first-time window
      }
    } else if (this.state === 'play') {
      // Loose ball: nearest player within reach picks it up. For a beat
      // after a kick, only the intended receiver may take it — otherwise
      // a marker standing on the passer snatches every pass at his feet.
      const protectedPass = this.ball.passAge < 0.3;
      for (const team of [this.home, this.away]) {
        const p = this.nearestPlayer(team, this.ball.pos, true);
        if (p && p.pos.distanceTo(this.ball.pos) < PLAYER.controlRadius && this.ball.pos.y < 1.2) {
          if (protectedPass && p !== this.ball.intendedReceiver) continue;
          this.ball.owner = p;
          this.ball.lastTouch = team.key;
          this.possessionTeam = team;
          if (team === this.home) this.autoSwitchControl();
          break;
        }
      }
    }
    if (this.receiveTimer > 0) this.receiveTimer -= dt;
  }

  autoSwitchControl() {
    if (!this.ball.owner || this.ball.owner.team !== this.home) return;
    if (this.ball.owner.role === 'GK') return;
    if (this.controlled !== this.ball.owner) this.setControlled(this.ball.owner);
  }

  // ---- human input -----------------------------------------------------

  humanActions(input, dt) {
    const p = this.controlled;
    if (!p || this.state !== 'play') return;
    const sprinting = input.sprint && p.stamina.value > 0;
    p.stamina.update(dt, sprinting);
    const speed = (sprinting ? PLAYER.sprintSpeed : PLAYER.baseSpeed) * p.stamina.speedFactor(sprinting);
    const dir = input.moveVector();
    if (dir.lengthSq() > 0.01) {
      p.facing.copy(dir).normalize();
      p.moveToward(tmpV.copy(p.pos).add(dir), dt, speed);
    } else {
      p.speed = 0;
    }
    if (input.consume('pass')) this.humanPass(p);
    if (input.consume('shoot')) this.humanShoot(p, null);
    if (input.consume('clickShoot')) this.humanShoot(p, input.clickPoint);
  }

  humanPass(p) {
    if (this.ball.owner !== p) return;
    if (this.receiveTimer > 0) {
      if (firstTimePass(this.ball, p, this.home.outfield, this.home.attackDir)) return;
    }
    const mates = this.home.outfield;
    const target = choosePassTarget(p, mates, this.ball.pos, this.home.attackDir);
    if (!target) return;
    const through = target.pos.x * this.home.attackDir > p.pos.x * this.home.attackDir + 4;
    executePass(this.ball, p, target, through);
  }

  humanShoot(p, clickPoint) {
    if (this.ball.owner !== p) return;
    const shot = shoot(this.ball, p, this.random);
    if (clickPoint) {
      // A mouse shot bends toward where the player clicked.
      const goalX = (PITCH.length / 2) * this.home.attackDir;
      const z = THREE.MathUtils.clamp(clickPoint.z, -PITCH.goalWidth / 2 + 0.6, PITCH.goalWidth / 2 - 0.6);
      shot.target.set(goalX, 0, z);
      const dir = shot.target.clone().sub(this.ball.pos);
      dir.y = 0;
      this.ball.vel.set(dir.x, 0, dir.z).normalize().multiplyScalar(shot.speed);
    }
  }

  // ---- AI ---------------------------------------------------------------

  aiTeam(team, dt, now) {
    const hasBall = this.ball.owner && this.ball.owner.team === team;
    const carrier = hasBall ? this.ball.owner : null;
    // A keeper who claims the ball distributes it: hold, then roll it out.
    if (carrier && carrier.role === 'GK') {
      carrier.gkHold = (carrier.gkHold || 0) + dt;
      if (carrier.gkHold > 0.8) {
        carrier.gkHold = 0;
        const mate = this.nearestOutfield(team, carrier.pos);
        if (mate) executePass(this.ball, carrier, mate, false);
      }
    } else if (carrier) {
      carrier.gkHold = 0;
    }
    if (carrier && carrier.role !== 'GK') {
      this.aiCarrier(carrier, team, dt, now);
    }
    // Defenders press when the other team has the ball.
    const other = team === this.home ? this.away : this.home;
    if (this.ball.owner && this.ball.owner.team === other) {
      const likely = this.ball.intendedReceiver ?? null;
      const candidates = team.outfield.filter((p) => p !== this.controlled);
      const jobs = choosePressers(candidates, this.ball.owner, likely);
      for (const job of jobs) {
        const dest = pressDestination(job, this.ball.pos);
        job.player.moveToward(dest, dt, AI.pressSpeed * (job.player.stumble > 0 ? 0.5 : 1));
        tryTackle(job.player, this.ball, now);
      }
      for (const p of team.outfield) {
        if (p === this.controlled) continue;
        if (jobs.some((j) => j.player === p)) continue;
        if (p.stumble > 0) { p.stumble -= dt; continue; }
        p.moveToward(p.shapeTarget(this.ball.pos, AI.teammateShift), dt, PLAYER.baseSpeed * 0.85);
      }
    } else if (!hasBall) {
      // Loose ball: the intended receiver runs to meet his pass, and the
      // nearest man of each side chases to contest it; the rest hold shape.
      const recv = this.ball.intendedReceiver;
      const chaser = recv && recv.team === team
        ? recv
        : this.nearestOutfield(team, this.ball.pos);
      for (const p of team.outfield) {
        if (p === this.controlled) continue;
        if (p.stumble > 0) { p.stumble -= dt; continue; }
        if (p === chaser) p.moveToward(this.ball.pos, dt, PLAYER.baseSpeed);
        else p.moveToward(p.shapeTarget(this.ball.pos, AI.teammateShift), dt, PLAYER.baseSpeed * 0.85);
      }
    }
    // Teammates of the carrier make runs; the carrier's own mates spread out.
    if (hasBall) {
      for (const p of team.outfield) {
        if (p === carrier || p === this.controlled) continue;
        const dest = p.shapeTarget(this.ball.pos, AI.teammateShift);
        if (p.role === 'FW') dest.x += team.attackDir * 8; // striker runs in behind
        p.moveToward(dest, dt, PLAYER.baseSpeed * 0.9);
      }
    }
    this.aiGoalkeeper(team.goalkeeper, dt);
  }

  aiCarrier(carrier, team, dt, now) {
    const goalX = (PITCH.length / 2) * team.attackDir;
    const distToGoal = Math.abs(goalX - carrier.pos.x);
    const pressure = team === this.home
      ? this.away.outfield.filter((o) => o.pos.distanceTo(carrier.pos) < 4).length
      : this.home.outfield.filter((o) => o.pos.distanceTo(carrier.pos) < 4).length;
    // Shoot when close and central enough.
    if (distToGoal < 26 && Math.abs(carrier.pos.z) < 16 && this.random() < 0.06 + (26 - distToGoal) * 0.004) {
      shoot(this.ball, carrier, this.random);
      return;
    }
    // Pass when pressed, or sometimes to shape the move.
    if ((pressure >= 2 && this.random() < 0.5) || this.random() < 0.006) {
      const target = choosePassTarget(carrier, team.outfield, this.ball.pos, team.attackDir);
      if (target) {
        const through = target.pos.x * team.attackDir > carrier.pos.x * team.attackDir + 4;
        executePass(this.ball, carrier, target, through);
        return;
      }
    }
    // Otherwise dribble toward goal, steering around the nearest defender.
    const toGoal = tmpV.set(goalX - carrier.pos.x, 0, -carrier.pos.z * 0.4).normalize();
    carrier.facing.copy(toGoal);
    carrier.moveToward(new THREE.Vector3().copy(carrier.pos).add(toGoal), dt, PLAYER.baseSpeed * 0.92);
  }

  aiGoalkeeper(gk, dt) {
    const ownX = -(PITCH.length / 2) * gk.team.attackDir;
    const target = new THREE.Vector3(ownX + gk.team.attackDir * 2.2, 0, THREE.MathUtils.clamp(this.ball.pos.z * 0.35, -3, 3));
    // A shot flying at his goal: dive across to meet it.
    if (this.ball.shot && this.ball.shot.onTarget && !this.ball.owner) {
      const shotGoalX = (PITCH.length / 2) * -gk.team.attackDir;
      if (Math.sign(this.ball.vel.x) === Math.sign(shotGoalX) || Math.abs(this.ball.pos.x) > PITCH.length / 2 - 18) {
        target.z = THREE.MathUtils.clamp(this.ball.shot.target.z, -3.4, 3.4);
        gk.moveToward(target, dt, 13);
        return;
      }
    }
    gk.moveToward(target, dt, 8);
  }

  // Auto-play driver for testing: the human side plays itself.
  autoHuman(dt, now) {
    const p = this.controlled;
    if (!p || this.state !== 'play') return;
    if (this.ball.owner === p) {
      // Behave like an AI carrier, but as the "human" player.
      this.aiCarrier(p, this.home, dt, now);
    } else {
      const dest = this.ball.owner && this.ball.owner.team === this.away
        ? this.ball.owner.pos
        : (!this.ball.owner ? this.ball.pos : p.shapeTarget(this.ball.pos, AI.teammateShift));
      p.moveToward(dest, dt, PLAYER.baseSpeed);
      if (this.ball.owner && this.ball.owner.team === this.away) tryTackle(p, this.ball, now);
    }
  }

  // ---- frame ------------------------------------------------------------

  update(dt, input, opts = {}) {
    if (this.frozen) return;
    const now = performance.now();
    if (this.restartTimer > 0) {
      this.restartTimer -= dt;
      if (this.restartTimer <= 0 && this.pendingRestart) {
        const r = this.pendingRestart;
        this.pendingRestart = null;
        this.ball.reset(r.x, r.z);
        const taker = this.nearestOutfield(r.team, this.ball.pos);
        this.ball.owner = taker;
        this.ball.lastTouch = r.team.key;
        if (r.team === this.home) this.setControlled(taker);
      }
      return;
    }
    if (this.state === 'kickoff') {
      this.phaseTimer -= dt;
      for (const team of [this.home, this.away]) for (const p of team.players) p.updateMesh();
      if (this.phaseTimer <= 0) {
        this.state = 'play';
        this.hooks.onBanner('');
      }
      return;
    }
    if (this.state === 'goal') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        this.hooks.onBanner('');
        const conceding = this.goalScorer === this.home ? this.away : this.home;
        this.resetKickoff(conceding);
      }
      return;
    }
    if (this.state === 'fulltime') return;

    // Play: the clock runs, the match can end.
    this.clock -= dt;
    if (this.clock <= 0) {
      this.clock = 0;
      this.state = 'fulltime';
      this.hooks.onFullTime();
      return;
    }
    // Curve on a flying shot.
    if (!this.ball.owner && this.ball.curve) {
      this.ball.vel.z += this.ball.curve * dt;
      if (Math.abs(this.ball.pos.x) > PITCH.length / 2 - 4) this.ball.curve = 0;
    }
    this.ball.update(dt);
    this.updatePossession(dt);
    if (opts.auto) this.autoHuman(dt, now);
    else this.humanActions(input, dt);
    this.aiTeam(this.home, dt, now);
    this.aiTeam(this.away, dt, now);
    // Keep the human's man near the ball: switch when another mate is closer.
    if (this.ball.owner && this.ball.owner.team === this.home && this.ball.owner !== this.controlled && this.ball.owner.role !== 'GK') {
      this.setControlled(this.ball.owner);
    }
    for (const team of [this.home, this.away]) {
      for (const p of team.players) {
        p.clampToPitch();
        p.updateMesh();
      }
    }
    this.checkGoalLine();
    this.checkOutOfBounds();
  }

  // ---- staged scenes for the screenshots (real game states) -------------

  debugSetup(sceneName) {
    this.frozen = true;
    const R = this.random;
    if (sceneName === 'cover') {
      this.resetKickoff(this.home);
      this.clock = 118;
      this.state = 'kickoff';
      this.phaseTimer = 999;
      this.hooks.onBanner('KICK OFF');
    } else if (sceneName === 'play') {
      this.resetKickoff(this.home);
      this.home.score = 1;
      this.clock = 47;
      this.state = 'play';
      this.hooks.onBanner('');
      // A through ball is on: the passer has just released it, the striker runs in.
      const passer = this.home.players[2];
      const striker = this.home.players[4];
      passer.pos.set(-8, 0, -6);
      striker.pos.set(18, 0, 4);
      striker.facing.set(1, 0, 0.2);
      this.ball.reset(5, -1);
      this.ball.owner = null;
      this.ball.vel.set(19, 0, 7);
      this.ball.intendedReceiver = striker;
      this.ball.lastTouch = 'home';
      this.setControlled(striker);
      this.home.players[3].pos.set(-14, 0, 10);
      this.away.players[2].pos.set(2, 0, -2);
      this.away.players[3].pos.set(8, 0, 8);
      this.away.players[4].pos.set(14, 0, -4);
      this.home.goalkeeper.pos.set(-50, 0, 0);
      this.away.goalkeeper.pos.set(50, 0, 1);
      for (const team of [this.home, this.away]) for (const p of team.players) p.updateMesh();
    } else if (sceneName === 'goal') {
      this.resetKickoff(this.home);
      this.home.score = 2;
      this.clock = 63;
      this.state = 'goal';
      this.phaseTimer = 999;
      this.ball.reset(PITCH.length / 2 + 1.2, 0.8);
      this.ball.owner = null;
      this.ball.vel.set(0, 0, 0);
      this.crowd.erupt();
      this.hooks.onBanner('GOAL!');
      this.hooks.onGoal(this.home, true);
      this.home.players[4].pos.set(44, 0, 2);
      this.away.goalkeeper.pos.set(50, 0, 3);
      for (const team of [this.home, this.away]) for (const p of team.players) p.updateMesh();
    } else if (sceneName === 'result') {
      this.resetKickoff(this.home);
      this.home.score = 2;
      this.away.score = 1;
      this.home.stats.shots = 11;
      this.home.stats.shotsOnTarget = 6;
      this.home.stats.passesAttempted = 34;
      this.home.stats.passesCompleted = 27;
      this.away.stats.shots = 8;
      this.away.stats.shotsOnTarget = 4;
      this.away.stats.passesAttempted = 29;
      this.away.stats.passesCompleted = 21;
      this.home.stats.possessionSeconds = 68;
      this.away.stats.possessionSeconds = 52;
      this.clock = 0;
      this.state = 'fulltime';
      this.hooks.onFullTime();
    }
    this.ball.update(0);
    for (const team of [this.home, this.away]) for (const p of team.players) p.updateMesh();
  }

  stats() {
    const total = this.home.stats.possessionSeconds + this.away.stats.possessionSeconds || 1;
    return {
      score: [this.home.score, this.away.score],
      clock: this.clock,
      state: this.state,
      shots: [this.home.stats.shots, this.away.stats.shots],
      shotsOnTarget: [this.home.stats.shotsOnTarget, this.away.stats.shotsOnTarget],
      passes: [this.home.stats.passesCompleted, this.away.stats.passesCompleted],
      passesAttempted: [this.home.stats.passesAttempted, this.away.stats.passesAttempted],
      possession: [
        Math.round((this.home.stats.possessionSeconds / total) * 100),
        Math.round((this.away.stats.possessionSeconds / total) * 100),
      ],
    };
  }
}
