// Floodlight Striker — input: keyboard and mouse. WASD or arrows to move,
// X to pass, Space to shoot, Shift to sprint, click the pitch to shoot at
// the spot. Keys are consumed once per press, so a tap is one action.
import * as THREE from 'three';

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
  KeyX: 'pass', KeyK: 'pass',
  Space: 'shoot',
  KeyR: 'restart',
  Enter: 'restart',
};

export class Input {
  constructor(camera, pitchPlane) {
    this.keys = new Set();
    this.pressed = new Set(); // edge-triggered, consumed by the match
    this.sprint = false;
    this.clickPoint = null;
    this.camera = camera;
    this.pitchPlane = pitchPlane; // THREE.Plane for mouse raycasts
    this.raycaster = new THREE.Raycaster();
    this.enabled = true;
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (e.code === 'Space') e.preventDefault();
      if (!e.repeat) this.pressed.add(KEYMAP[e.code] ?? e.code);
      this.keys.add(KEYMAP[e.code] ?? e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprint = true;
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(KEYMAP[e.code] ?? e.code);
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.sprint = false;
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.sprint = false;
    });
    window.addEventListener('pointerdown', (e) => {
      if (!this.enabled) return;
      const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.raycaster.setFromCamera(ndc, this.camera);
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.pitchPlane, hit)) {
        this.clickPoint = hit;
        this.pressed.add('clickShoot');
      }
    });
  }

  // Movement vector from held keys, normalised.
  moveVector() {
    const v = new THREE.Vector3();
    if (this.keys.has('up')) v.z -= 1;
    if (this.keys.has('down')) v.z += 1;
    if (this.keys.has('left')) v.x -= 1;
    if (this.keys.has('right')) v.x += 1;
    if (v.lengthSq() > 0) v.normalize();
    return v;
  }

  // Take one queued press, if any.
  consume(action) {
    if (this.pressed.has(action)) {
      this.pressed.delete(action);
      return true;
    }
    return false;
  }

  // Test driver: press a key as if a human tapped it.
  simulate(action) {
    this.pressed.add(action);
    if (action === 'up' || action === 'down' || action === 'left' || action === 'right') this.keys.add(action);
  }

  releaseAll() {
    this.keys.clear();
    this.sprint = false;
  }
}
