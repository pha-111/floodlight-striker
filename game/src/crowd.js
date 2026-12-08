// Floodlight Striker — the crowd: instanced fans in the four stands who
// jump, wave and roar when the ball crosses the line.
import * as THREE from 'three';
import { PITCH } from './config.js';
import { mulberry32 } from './rng.js';

const FAN_COLORS = [0xffffff, 0xffd23e, 0x3ec6ff, 0xff7a3e, 0x9dff57, 0xff5d8f, 0x8f7bff, 0xeeeeee];

export class Crowd {
  constructor(scene) {
    const rng = mulberry32(77031);
    this.fans = [];
    const fanGeo = new THREE.BoxGeometry(0.55, 0.9, 0.55);
    const fanMat = new THREE.MeshStandardMaterial({ roughness: 0.9 });
    // Four stands, rows rising away from the pitch.
    const spots = [];
    const rows = 5;
    for (let r = 0; r < rows; r++) {
      const y = 7.4 + r * 0.55;
      const inset = 1.2 + r * 0.9;
      for (let x = -PITCH.length / 2 - 8; x <= PITCH.length / 2 + 8; x += 1.6) {
        spots.push([x, y, -(PITCH.width / 2 + inset)]); // far stand only;
        // the camera side has no stand: the broadcast camera sits above it.
      }
      for (let z = -PITCH.width / 2 - 8; z <= PITCH.width / 2 + 8; z += 1.6) {
        spots.push([-(PITCH.length / 2 + inset), y, z]);
        spots.push([PITCH.length / 2 + inset, y, z]);
      }
    }
    this.mesh = new THREE.InstancedMesh(fanGeo, fanMat, spots.length);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const color = new THREE.Color();
    const m = new THREE.Matrix4();
    spots.forEach(([x, y, z], i) => {
      const phase = rng() * Math.PI * 2;
      this.fans.push({ x, y, z, phase, jump: 0 });
      color.setHex(FAN_COLORS[Math.floor(rng() * FAN_COLORS.length)]);
      this.mesh.setColorAt(i, color);
      m.makeTranslation(x, y, z);
      this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceColor.needsUpdate = true;
    scene.add(this.mesh);
    this.cheer = 0; // 0..1, decays after a goal
    this.time = 0;
    this.dummy = new THREE.Object3D();
  }

  // A goal happened: the stands erupt.
  erupt() {
    this.cheer = 1;
  }

  update(dt) {
    this.time += dt;
    this.cheer = Math.max(0, this.cheer - dt * 0.35);
    // A slow Mexican wave rolls around the ground even without a goal.
    const wave = Math.sin(this.time * 0.9);
    let needsUpdate = false;
    for (let i = 0; i < this.fans.length; i++) {
      const f = this.fans[i];
      const waveLift = Math.max(0, Math.sin(this.time * 1.4 + f.x * 0.06 + f.z * 0.06)) * 0.35;
      const cheerJump = this.cheer * Math.abs(Math.sin(this.time * 9 + f.phase)) * 1.1;
      const lift = waveLift * 0.4 + cheerJump;
      if (lift > 0.02 || f.jump > 0.02) {
        this.dummy.position.set(f.x, f.y + lift, f.z);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        needsUpdate = true;
      }
      f.jump = lift;
    }
    if (needsUpdate) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
