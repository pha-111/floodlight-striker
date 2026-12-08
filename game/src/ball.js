// Floodlight Striker — the ball: rolling friction, bouncing, rising shots,
// and a speed trail so it still reads when it flies.
import * as THREE from 'three';
import { BALL } from './config.js';

export function makeBallTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  g.fillStyle = '#f8f8f8';
  g.fillRect(0, 0, 256, 128);
  g.fillStyle = '#151515';
  const spots = [[32, 32], [96, 20], [160, 40], [224, 28], [64, 96], [128, 84], [192, 100], [224, 96], [16, 96]];
  for (const [x, y] of spots) {
    g.beginPath();
    g.moveTo(x, y - 11);
    for (let i = 1; i <= 5; i++) {
      const a = (i * 2 * Math.PI) / 5 - Math.PI / 2;
      g.lineTo(x + 11 * Math.cos(a), y + 11 * Math.sin(a));
    }
    g.closePath();
    g.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class Ball {
  constructor(scene) {
    this.mesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL.radius, 24, 18),
      new THREE.MeshStandardMaterial({ map: makeBallTexture(), roughness: 0.55 }),
    );
    this.mesh.castShadow = true;
    scene.add(this.mesh);
    this.pos = new THREE.Vector3(0, BALL.radius, 0);
    this.vel = new THREE.Vector3();
    this.owner = null; // player currently carrying it, or null when loose
    this.lastTouch = null; // team key of the last touch, for kick-ins
    this.passAge = 0; // sim-seconds since the last kick: a fresh pass cannot be snatched at the passer's feet
    this.trail = [];
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 24), 3));
    this.trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 }));
    this.trailLine.frustumCulled = false;
    scene.add(this.trailLine);
    this.spinAxis = new THREE.Vector3(0, 1, 0);
  }

  reset(x = 0, z = 0) {
    this.pos.set(x, BALL.radius, z);
    this.vel.set(0, 0, 0);
    this.owner = null;
    this.trail = [];
  }

  // A kick: horizontal direction plus an upward pop so shots visibly rise.
  kick(dir, speed, rise = 0) {
    this.owner = null;
    this.passAge = 0;
    this.vel.set(dir.x, 0, dir.z).normalize().multiplyScalar(speed);
    this.vel.y = rise;
  }

  update(dt) {
    if (this.owner) {
      // Carried: tucked just ahead of the carrier's feet.
      const o = this.owner;
      this.pos.copy(o.pos).addScaledVector(o.facing, 0.85);
      this.pos.y = BALL.radius;
      this.vel.set(0, 0, 0);
      this.trail = [];
    } else {
      this.passAge += dt;
      this.vel.y -= 22 * dt; // gravity on rising shots
      this.pos.addScaledVector(this.vel, dt);
      const horizontal = Math.hypot(this.vel.x, this.vel.z);
      if (horizontal > 0.01) {
        const decel = BALL.friction * dt;
        const next = Math.max(0, horizontal - decel);
        this.vel.x *= next / horizontal;
        this.vel.z *= next / horizontal;
      }
      if (this.pos.y < BALL.radius) {
        this.pos.y = BALL.radius;
        this.vel.y = Math.abs(this.vel.y) > 2 ? -this.vel.y * 0.45 : 0; // bounce, then settle
      }
      // Roll the texture along the ground.
      const axis = new THREE.Vector3(this.vel.z, 0, -this.vel.x).normalize();
      if (axis.lengthSq() > 0.01) this.mesh.rotateOnWorldAxis(axis, (horizontal * dt) / BALL.radius);
      // Trail, only when it is really moving.
      if (horizontal > 12) {
        this.trail.unshift(this.pos.clone());
        if (this.trail.length > 24) this.trail.pop();
      } else if (this.trail.length > 0) {
        this.trail.pop();
      }
      const attr = this.trailLine.geometry.getAttribute('position');
      for (let i = 0; i < 24; i++) {
        const p = this.trail[Math.min(i, this.trail.length - 1)] ?? this.pos;
        attr.setXYZ(i, p.x, p.y, p.z);
      }
      attr.needsUpdate = true;
      this.trailLine.geometry.setDrawRange(0, Math.max(0, this.trail.length));
    }
    this.mesh.position.copy(this.pos);
  }

  speed() {
    return this.vel.length();
  }
}
