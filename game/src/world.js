// Floodlight Striker — builds the night stadium: striped pitch with marked
// areas, two goals with nets, four floodlight towers and the stands.
import * as THREE from 'three';
import { PITCH } from './config.js';
import { mulberry32 } from './rng.js';

export function makePitchTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 664;
  const g = canvas.getContext('2d');
  const sx = canvas.width / PITCH.length;
  const sz = canvas.height / PITCH.width;
  const X = (x) => (x + PITCH.length / 2) * sx;
  const Z = (z) => (z + PITCH.width / 2) * sz;

  // Mowing stripes, alternating saturated greens.
  const stripes = 14;
  for (let i = 0; i < stripes; i++) {
    g.fillStyle = i % 2 === 0 ? '#2da44a' : '#27963f';
    g.fillRect((i * canvas.width) / stripes, 0, canvas.width / stripes + 1, canvas.height);
  }
  // Subtle centre wear.
  const wear = g.createRadialGradient(canvas.width / 2, canvas.height / 2, 40, canvas.width / 2, canvas.height / 2, 260);
  wear.addColorStop(0, 'rgba(255,255,255,0.05)');
  wear.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = wear;
  g.fillRect(0, 0, canvas.width, canvas.height);

  // White markings.
  g.strokeStyle = 'rgba(255,255,255,0.92)';
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.lineWidth = 3;
  const line = (x1, z1, x2, z2) => { g.beginPath(); g.moveTo(X(x1), Z(z1)); g.lineTo(X(x2), Z(z2)); g.stroke(); };
  const rect = (x1, z1, x2, z2) => g.strokeRect(X(x1), Z(z1), X(x2) - X(x1), Z(z2) - Z(z1));
  // Boundary.
  rect(-PITCH.length / 2, -PITCH.width / 2, PITCH.length / 2, PITCH.width / 2);
  // Halfway line + centre circle + spot.
  line(0, -PITCH.width / 2, 0, PITCH.width / 2);
  g.beginPath(); g.arc(X(0), Z(0), 9.15 * sx, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.arc(X(0), Z(0), 4, 0, Math.PI * 2); g.fill();
  // Boxes, both ends.
  for (const s of [1, -1]) {
    const gx = s * PITCH.length / 2;
    rect(gx - s * 16.5, -20.15, gx, 20.15); // penalty box
    rect(gx - s * 5.5, -9.16, gx, 9.16); // six-yard box
    g.beginPath(); g.arc(X(gx - s * 11), Z(0), 3, 0, Math.PI * 2); g.fill(); // penalty spot
    // Penalty arc.
    g.beginPath();
    g.arc(X(gx - s * 11), Z(0), 9.15 * sx, s > 0 ? Math.PI * 0.72 : -Math.PI * 0.28, s > 0 ? Math.PI * 1.28 : Math.PI * 0.28);
    g.stroke();
  }
  // Corner arcs.
  for (const cx of [-1, 1]) for (const cz of [-1, 1]) {
    g.beginPath();
    g.arc(X(cx * PITCH.length / 2), Z(cz * PITCH.width / 2), 1 * sx, 0, Math.PI * 2);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function makeNetTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  g.clearRect(0, 0, 128, 64);
  g.strokeStyle = 'rgba(255,255,255,0.85)';
  g.lineWidth = 1;
  for (let x = 0; x <= 128; x += 8) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 64); g.stroke(); }
  for (let y = 0; y <= 64; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(128, y); g.stroke(); }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// One goal: white posts, crossbar and a net. `side` is +1 (home attacks) or -1.
export function makeGoal(side, netTexture) {
  const group = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0xf5f5f5, roughness: 0.4 });
  const w = PITCH.goalWidth;
  const h = PITCH.goalHeight;
  const d = PITCH.goalDepth;
  const gx = side * PITCH.length / 2;
  const postGeo = new THREE.CylinderGeometry(0.09, 0.09, h, 10);
  for (const z of [-w / 2, w / 2]) {
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(gx, h / 2, z);
    post.castShadow = true;
    group.add(post);
  }
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, w + 0.18, 10), postMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(gx, h, 0);
  bar.castShadow = true;
  group.add(bar);
  // Net: back + top + sides, translucent grid.
  const netMat = new THREE.MeshBasicMaterial({
    map: netTexture, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false,
  });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), netMat.clone());
  back.material.map = netTexture.clone();
  back.material.map.repeat.set(3, 1);
  back.material.map.needsUpdate = true;
  back.position.set(gx + side * d, h / 2, 0);
  back.rotation.y = Math.PI / 2;
  group.add(back);
  const top = new THREE.Mesh(new THREE.PlaneGeometry(w, d), netMat.clone());
  top.material.map = netTexture.clone();
  top.material.map.repeat.set(3, 1);
  top.material.map.needsUpdate = true;
  top.rotation.x = -Math.PI / 2;
  top.rotation.z = Math.PI / 2;
  top.position.set(gx + (side * d) / 2, h, 0);
  group.add(top);
  for (const z of [-w / 2, w / 2]) {
    const sideNet = new THREE.Mesh(new THREE.PlaneGeometry(d, h), netMat.clone());
    sideNet.material.map = netTexture.clone();
    sideNet.material.map.repeat.set(1, 1);
    sideNet.material.map.needsUpdate = true;
    sideNet.position.set(gx + (side * d) / 2, h / 2, z);
    sideNet.rotation.y = side > 0 ? Math.PI : 0;
    group.add(sideNet);
  }
  return group;
}

// Four floodlight towers with glowing heads and visible light cones.
export function makeFloodlights(scene) {
  const group = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3f4a, roughness: 0.7, metalness: 0.4 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xfff6c9, emissiveIntensity: 2.2 });
  const coneMat = new THREE.MeshBasicMaterial({
    color: 0xfff2b0, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  for (const [px, pz] of [[-64, -46], [64, -46], [-64, 46], [64, 46]]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 26, 8), poleMat);
    pole.position.set(px, 13, pz);
    group.add(pole);
    const head = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.2, 0.5), headMat);
    head.position.set(px, 26.5, pz);
    head.lookAt(0, 0, 0);
    group.add(head);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(26, 30, 20, 1, true), coneMat);
    cone.position.set(px * 0.55, 13, pz * 0.55);
    cone.lookAt(0, 0, 0);
    cone.rotateX(Math.PI / 2);
    group.add(cone);
  }
  scene.add(group);
  return group;
}

// Stands: four sloped tiers around the pitch, dark shells the crowd sits on.
export function makeStands(scene) {
  const group = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x1c2233, roughness: 0.9 });
  const mkStand = (w, d, x, z, ry) => {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(w, 7, d), standMat);
    stand.position.set(x, 3.2, z);
    stand.rotation.y = ry;
    stand.rotation.x = 0;
    group.add(stand);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 2, 0.5, d + 2), new THREE.MeshStandardMaterial({ color: 0x11141d, roughness: 0.9 }));
    roof.position.set(x, 7.2, z);
    roof.rotation.y = ry;
    group.add(roof);
  };
  mkStand(PITCH.length + 26, 12, 0, -(PITCH.width / 2 + 12), 0);
  // No stand on the camera side: the broadcast camera sits above it, so the
  // near edge stays clean for the HUD and the pitch edge reads clearly.
  mkStand(12, PITCH.width + 26, -(PITCH.length / 2 + 12), 0, 0);
  mkStand(12, PITCH.width + 26, PITCH.length / 2 + 12, 0, 0);
  scene.add(group);
  return group;
}

// Full stadium: lights, pitch, goals, stands. Returns handles the game needs.
export function buildWorld(scene) {
  const hemi = new THREE.HemisphereLight(0x8fb8ff, 0x1a2b1a, 0.55);
  scene.add(hemi);
  const moon = new THREE.DirectionalLight(0xdfe8ff, 0.5);
  moon.position.set(-30, 50, 20);
  scene.add(moon);
  for (const [px, pz] of [[-64, -46], [64, -46], [-64, 46], [64, 46]]) {
    const spot = new THREE.SpotLight(0xfff3c4, 900, 160, 0.62, 0.45, 1.2);
    spot.position.set(px, 27, pz);
    spot.target.position.set(-px * 0.35, 0, -pz * 0.35);
    scene.add(spot);
    scene.add(spot.target);
  }
  const key = new THREE.DirectionalLight(0xfff6d8, 1.6);
  key.position.set(30, 55, 25);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.left = -70;
  key.shadow.camera.right = 70;
  key.shadow.camera.top = 50;
  key.shadow.camera.bottom = -50;
  key.shadow.camera.far = 160;
  key.shadow.bias = -0.0004;
  scene.add(key);

  const pitch = new THREE.Mesh(
    new THREE.PlaneGeometry(PITCH.length, PITCH.width),
    new THREE.MeshStandardMaterial({ map: makePitchTexture(), roughness: 0.85 }),
  );
  pitch.rotation.x = -Math.PI / 2;
  pitch.receiveShadow = true;
  scene.add(pitch);
  // Dark surround so the pitch floats in the night.
  const surround = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x0a140d, roughness: 1 }),
  );
  surround.rotation.x = -Math.PI / 2;
  surround.position.y = -0.05;
  scene.add(surround);

  const netTexture = makeNetTexture();
  scene.add(makeGoal(1, netTexture));
  scene.add(makeGoal(-1, netTexture));
  makeFloodlights(scene);
  makeStands(scene);

  // Night sky.
  scene.background = new THREE.Color(0x070d1f);
  scene.fog = new THREE.Fog(0x070d1f, 120, 260);
  const rng = mulberry32(20261208);
  const starGeo = new THREE.BufferGeometry();
  const starPos = [];
  for (let i = 0; i < 400; i++) {
    const a = rng() * Math.PI * 2;
    const r = 150 + rng() * 80;
    starPos.push(Math.cos(a) * r, 40 + rng() * 90, Math.sin(a) * r);
  }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.9, sizeAttenuation: false })));
  return { pitch };
}
