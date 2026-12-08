// Floodlight Striker — the screen furniture: scoreboard, clock, stamina bar,
// GOAL banner, full-time result panel, and the broadcast camera that follows
// the ball down the pitch.
import * as THREE from 'three';
import { PITCH } from './config.js';

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export class Renderer {
  constructor(scene) {
    this.scene = scene;
    this.camera = new THREE.PerspectiveCamera(50, 1280 / 800, 0.1, 500);
    this.camera.position.set(0, 52, 68);
    this.camera.lookAt(0, 0, -2);
    this.followX = 0;
    this.shake = 0;
    this.el = {
      score: document.getElementById('score'),
      clock: document.getElementById('clock'),
      stamina: document.getElementById('stamina-fill'),
      staminaWrap: document.getElementById('stamina'),
      banner: document.getElementById('banner'),
      result: document.getElementById('result'),
      resultTitle: document.getElementById('result-title'),
      resultScore: document.getElementById('result-score'),
      resultStats: document.getElementById('result-stats'),
      hint: document.getElementById('hint'),
    };
  }

  showBanner(text) {
    if (!text) {
      this.el.banner.classList.remove('show');
      this.el.banner.textContent = '';
      return;
    }
    this.el.banner.textContent = text;
    this.el.banner.classList.add('show');
  }

  showResult(match) {
    this.el.banner.classList.remove('show');
    this.el.banner.textContent = '';
    const s = match.stats();
    const [hs, as] = s.score;
    const title = hs > as ? 'AURORA WIN!' : as > hs ? 'EMBER WIN!' : 'DRAW';
    this.el.resultTitle.textContent = `FULL TIME — ${title}`;
    this.el.resultScore.textContent = `${match.home.name} ${hs} — ${as} ${match.away.name}`;
    this.el.resultStats.innerHTML = [
      ['Shots', s.shots[0], s.shots[1]],
      ['On target', s.shotsOnTarget[0], s.shotsOnTarget[1]],
      ['Passes', `${s.passes[0]}/${s.passesAttempted[0]}`, `${s.passes[1]}/${s.passesAttempted[1]}`],
      ['Possession', `${s.possession[0]}%`, `${s.possession[1]}%`],
    ]
      .map(([label, h, a]) => `<div class="stat-row"><span>${label}</span><b>${h}</b><b>${a}</b></div>`)
      .join('');
    this.el.result.classList.add('show');
    this.el.hint.textContent = 'Press R to play again';
  }

  hideResult() {
    this.el.result.classList.remove('show');
  }

  update(match, dt) {
    const s = match.stats();
    this.el.score.textContent = `${match.home.short} ${s.score[0]} — ${s.score[1]} ${match.away.short}`;
    this.el.clock.textContent = formatClock(s.clock);
    const p = match.controlled;
    if (p) {
      this.el.stamina.style.width = `${Math.round(p.stamina.fraction() * 100)}%`;
      this.el.stamina.classList.toggle('tired', p.stamina.tired);
      this.el.staminaWrap.style.opacity = '1';
    } else {
      this.el.staminaWrap.style.opacity = '0.35';
    }
    // Broadcast camera: diagonal, high and wide, drifting with the ball so
    // both goals stay in frame and the near half reads large.
    const targetX = THREE.MathUtils.clamp(this.sceneBallX(match) * 0.3, -14, 14);
    this.followX += (targetX - this.followX) * Math.min(1, dt * 1.5);
    let sx = 0;
    let sy = 0;
    if (this.shake > 0) {
      this.shake -= dt;
      sx = (Math.random() - 0.5) * this.shake * 2;
      sy = (Math.random() - 0.5) * this.shake * 1.2;
    }
    this.camera.position.set(this.followX + sx, 52 + sy, 68);
    this.camera.lookAt(this.followX * 0.6, 0, -2);
  }

  sceneBallX(match) {
    return match.ball.pos.x;
  }

  goalShake() {
    this.shake = 0.9;
  }
}
