// Floodlight Striker — the players: kit, legs and lungs. One class carries a
// footballer: his role, his stamina, his mesh, and how he moves — by a
// human's keys, by his team's shape, or by the press.
import * as THREE from 'three';
import { PITCH, PLAYER, TEAMS } from './config.js';
import { Stamina } from './stamina.js';

const SKIN_TONES = [0xc68642, 0x8d5524, 0xffdbac, 0xf1c27d, 0xe0ac69];

// Formation anchors, in pitch fractions (x along the pitch, z across it),
// mirrored by attack direction. 5-a-side: keeper, defender, two midfield, forward.
const FORMATION = {
  GK: [-0.47, 0],
  DF: [-0.28, 0],
  MF1: [-0.08, -0.22],
  MF2: [-0.08, 0.22],
  FW: [0.16, 0],
};

export class Player {
  constructor(scene, team, role, index) {
    this.team = team;
    this.role = role;
    this.index = index;
    this.pos = new THREE.Vector3();
    this.facing = new THREE.Vector3(team.attackDir, 0, 0);
    this.moveDir = new THREE.Vector3();
    this.speed = 0;
    this.stamina = new Stamina();
    this.controlled = false;
    this.stumble = 0;
    this.lastTackle = 0;
    this.nearestOpponentDistance = 99;
    this.runPhase = Math.random() * Math.PI * 2;
    this.homeAnchor = this.anchorFor(role);

    const kitColor = team.color;
    const group = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: kitColor, roughness: 0.7 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: team.shorts, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: SKIN_TONES[index % SKIN_TONES.length], roughness: 0.6 });
    // Shirt.
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 0.95, 10), bodyMat);
    body.position.y = 1.05;
    body.castShadow = true;
    group.add(body);
    // Shorts.
    const shorts = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.4, 10), shortsMat);
    shorts.position.y = 0.5;
    group.add(shorts);
    // Head.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), skinMat);
    head.position.y = 1.78;
    head.castShadow = true;
    group.add(head);
    // Legs swing when he runs.
    this.legL = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.5, 0.16), skinMat);
    this.legL.position.set(-0.14, 0.25, 0);
    this.legR = this.legL.clone();
    this.legR.position.x = 0.14;
    group.add(this.legL);
    group.add(this.legR);
    // Controlled-player ring, so the eye finds its man at once.
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 0.9, 24),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.y = 0.06;
    this.ring.visible = false;
    group.add(this.ring);
    this.mesh = group;
    scene.add(group);
  }

  anchorFor(role) {
    const [fx, fz] = FORMATION[role];
    return new THREE.Vector3(fx * PITCH.length * this.team.attackDir, 0, fz * PITCH.width);
  }

  // Formation spot, slid toward the ball so the shape breathes with play.
  shapeTarget(ballPos, shift) {
    const t = this.homeAnchor.clone();
    t.x += (ballPos.x - t.x) * shift;
    t.z += (ballPos.z - t.z) * shift * 0.6;
    t.x = THREE.MathUtils.clamp(t.x, -PITCH.length / 2 + 3, PITCH.length / 2 - 3);
    t.z = THREE.MathUtils.clamp(t.z, -PITCH.width / 2 + 3, PITCH.width / 2 - 3);
    return t;
  }

  moveToward(target, dt, speed) {
    const to = new THREE.Vector3().copy(target).sub(this.pos);
    to.y = 0;
    const dist = to.length();
    if (dist < 0.15) {
      this.speed = 0;
      return;
    }
    to.normalize();
    this.facing.copy(to);
    const step = Math.min(dist, speed * dt);
    this.pos.addScaledVector(to, step);
    this.moveDir.copy(to);
    this.speed = speed;
    this.runPhase += dt * speed * 1.6;
  }

  updateMesh() {
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.y = Math.atan2(this.facing.x, this.facing.z);
    const swing = this.speed > 0.5 ? Math.sin(this.runPhase) * 0.45 : 0;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.ring.visible = this.controlled;
  }

  clampToPitch() {
    this.pos.x = THREE.MathUtils.clamp(this.pos.x, -PITCH.length / 2 - 1, PITCH.length / 2 + 1);
    this.pos.z = THREE.MathUtils.clamp(this.pos.z, -PITCH.width / 2 - 1, PITCH.width / 2 + 1);
  }
}

export class Team {
  constructor(scene, def, isHome) {
    this.key = def.key;
    this.name = def.name;
    this.short = def.short;
    this.color = def.color;
    this.shorts = def.shorts;
    this.attackDir = def.attackDir;
    this.isHome = isHome;
    this.stats = { shots: 0, shotsOnTarget: 0, passesAttempted: 0, passesCompleted: 0, tackles: 0, possessionSeconds: 0 };
    const roles = ['GK', 'DF', 'MF1', 'MF2', 'FW'];
    this.players = roles.map((role, i) => new Player(scene, this, role, i));
    this.goalkeeper = this.players[0];
    this.outfield = this.players.slice(1);
  }

  get score() {
    return this._score || 0;
  }
  set score(v) {
    this._score = v;
  }

  resetPositions(kickoffTeam) {
    for (const p of this.players) {
      p.pos.copy(p.homeAnchor);
      p.facing.set(this.attackDir, 0, 0);
      p.stamina = new Stamina();
      p.stumble = 0;
    }
    // Kickoff side pulls its forward back to the spot.
    if (kickoffTeam === this) {
      const fw = this.players[4];
      fw.pos.set(-this.attackDir * 1.2, 0, 0);
    }
  }
}

export function buildTeams(scene) {
  const home = new Team(scene, TEAMS.home, true);
  const away = new Team(scene, TEAMS.away, false);
  home.score = 0;
  away.score = 0;
  return { home, away };
}
