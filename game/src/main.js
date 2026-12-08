// Floodlight Striker — bootstrap: renderer, stadium, teams, match loop, and
// the debug hooks the screenshots and playtests drive (?scene=, ?auto=,
// ?timescale=, ?freeze=, ?selftest=).
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Ball } from './ball.js';
import { Crowd } from './crowd.js';
import { buildTeams } from './players.js';
import { Match } from './match.js';
import { Input } from './input.js';
import { Renderer } from './render.js';
import { MATCH } from './config.js';

const params = new URLSearchParams(location.search);
const sceneName = params.get('scene');
const autoPlay = params.get('auto') === '1';
const timeScale = Math.min(16, Math.max(1, Number(params.get('timescale') || 1)));
const selfTest = params.get('selftest') === '1';

// Error trap: any failure lands in the page, where the playtest reads it.
const errorBox = document.getElementById('errors');
function noteError(message) {
  errorBox.textContent += `${message}\n`;
}
window.addEventListener('error', (e) => noteError(`error: ${e.message}`));
window.addEventListener('unhandledrejection', (e) => noteError(`rejection: ${e.reason}`));

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('game').appendChild(renderer.domElement);

const scene = new THREE.Scene();
buildWorld(scene);
const crowd = new Crowd(scene);
const ball = new Ball(scene);
const teams = buildTeams(scene);
const hud = new Renderer(scene);
const pitchPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const input = new Input(hud.camera, pitchPlane);

const match = new Match(scene, teams, ball, crowd, {
  onBanner: (text) => hud.showBanner(text),
  onGoal: (team, staged = false) => {
    hud.showBanner('GOAL!');
    hud.goalShake();
  },
  onSave: () => {
    hud.showBanner('SAVED!');
    setTimeout(() => { if (match.state === 'play') hud.showBanner(''); }, 1200);
  },
  onFullTime: () => hud.showResult(match),
});

// Full restart (R after full time): fresh scores, fresh stats, fresh clock.
function fullReset() {
  for (const team of [teams.home, teams.away]) {
    team.score = 0;
    team.stats = { shots: 0, shotsOnTarget: 0, passesAttempted: 0, passesCompleted: 0, tackles: 0, possessionSeconds: 0 };
  }
  match.clock = MATCH.lengthSeconds;
  hud.hideResult();
  match.resetKickoff(teams.home);
}

let last = performance.now();
let selfTestDone = false;
const selfTestLog = { steps: [], errors: '' };

function recordSelfTest() {
  const s = match.stats();
  const out = {
    done: true,
    state: s.state,
    score: s.score,
    shots: s.shots,
    passesAttempted: s.passesAttempted,
    passesCompleted: s.passes,
    possession: s.possession,
    goalsScored: s.score[0] + s.score[1],
    steps: selfTestLog.steps,
    errors: errorBox.textContent,
  };
  document.getElementById('selftest').textContent = JSON.stringify(out);
  document.title = 'SELFTEST-DONE';
}

function frame(now) {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const dt = rawDt * timeScale;

  if (input.consume('restart') && match.state === 'fulltime') fullReset();

  match.update(dt, input, { auto: autoPlay || selfTest });
  crowd.update(rawDt); // the stands live on real time, even in a frozen scene
  hud.update(match, rawDt);
  renderer.render(scene, hud.camera);

  if (selfTest && !selfTestDone) {
    // Scripted human check: log what the human side really did.
    const st = match.stats();
    if (st.passesAttempted[0] > (selfTestLog.lastPassAtt || 0)) {
      selfTestLog.steps.push('human-pass');
      selfTestLog.lastPassAtt = st.passesAttempted[0];
    }
    if (st.shots[0] + st.shots[1] > (selfTestLog.lastShots || 0)) {
      selfTestLog.steps.push('shot');
      selfTestLog.lastShots = st.shots[0] + st.shots[1];
    }
    if (match.state === 'fulltime') {
      selfTestDone = true;
      selfTestLog.steps.push('fulltime-reached');
      recordSelfTest();
    }
  }
}

// Staged scenes render real game states for the screenshots.
if (sceneName) {
  match.debugSetup(sceneName);
  if (params.get('freeze') !== '0') match.frozen = true;
  crowd.update(0.5);
  hud.update(match, 0.016);
  renderer.render(scene, hud.camera);
  document.title = `SCENE-${sceneName.toUpperCase()}`;
} else if (selfTest) {
  // Self-test runs a short auto match and reports it in #selftest.
  match.clock = Number(params.get('clock') || 30);
}

window.FLOODLIGHT = { match, ball, teams, input, hud, crowd, fullReset };
requestAnimationFrame(frame);

window.addEventListener('resize', () => {
  hud.camera.aspect = window.innerWidth / window.innerHeight;
  hud.camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
