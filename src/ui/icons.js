// Ability icons and hero portraits, drawn in code.

import { drawHero } from '../render/puppet.js';
import { HEROES } from '../sim/heroes.js';

const W = '#ffffff', B = '#9fd4ff', D = '#1d2a44';

function ball(c, x, y, r) {
  const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b6d0ef');
  c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
  c.strokeStyle = D; c.lineWidth = 2; c.stroke();
}

export function drawIcon(c, id, s) {
  c.save();
  c.scale(s / 64, s / 64);
  c.lineCap = 'round'; c.lineJoin = 'round';
  c.strokeStyle = W; c.fillStyle = W; c.lineWidth = 4;
  const line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke(); };
  switch (id) {
    case 'snow':
      c.strokeStyle = B; line(8, 24, 24, 28); line(6, 36, 22, 36); line(10, 48, 24, 44);
      ball(c, 40, 34, 15); break;
    case 'skipper':
      c.strokeStyle = B; c.lineWidth = 3; c.setLineDash([5, 5]); line(6, 50, 26, 14, 44, 46, 58, 22); c.setLineDash([]);
      c.fillStyle = '#c9f1ff'; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.ellipse(46, 26, 12, 7, -0.5, 0, 7); c.fill(); c.stroke(); break;
    case 'slide':
      c.strokeStyle = B; line(6, 26, 22, 26); line(4, 38, 20, 38); line(8, 50, 22, 50);
      c.fillStyle = '#2f3f5e'; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.ellipse(40, 38, 18, 11, 0, 0, 7); c.fill(); c.stroke();
      c.fillStyle = W; c.beginPath(); c.ellipse(42, 41, 12, 6, 0, 0, 7); c.fill();
      c.fillStyle = '#ff9d2e'; c.beginPath(); c.moveTo(56, 34); c.lineTo(63, 38); c.lineTo(56, 41); c.closePath(); c.fill(); break;
    case 'boulder':
      ball(c, 11, 46, 6); ball(c, 26, 41, 10); ball(c, 46, 32, 16); break;
    case 'slam':
      c.strokeStyle = B; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; line(32 + Math.cos(a) * 14, 34 + Math.sin(a) * 9, 32 + Math.cos(a) * 28, 34 + Math.sin(a) * 18); }
      c.fillStyle = W; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.roundRect(22, 10, 20, 26, 6); c.fill(); c.stroke(); break;
    case 'icicle':
      c.fillStyle = '#dff6ff'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); c.moveTo(56, 8); c.lineTo(18, 34); c.lineTo(10, 54); c.lineTo(30, 46); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = W; c.lineWidth = 2; line(50, 14, 22, 40); break;
    case 'blink':
      c.globalAlpha = 0.4; ball(c, 16, 42, 10); c.globalAlpha = 1; ball(c, 46, 24, 12);
      c.strokeStyle = B; c.lineWidth = 3; c.setLineDash([3, 6]); line(22, 38, 38, 28); c.setLineDash([]);
      c.fillStyle = '#ffe27a'; star(c, 52, 48, 7); star(c, 12, 16, 5); break;
    case 'freeze':
      c.strokeStyle = '#bfeaff'; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3 + 0.26; line(32 - Math.cos(a) * 24, 32 - Math.sin(a) * 24, 32 + Math.cos(a) * 24, 32 + Math.sin(a) * 24); }
      c.lineWidth = 3;
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.26, x = 32 + Math.cos(a) * 16, y = 32 + Math.sin(a) * 16; line(x + Math.cos(a + 2.3) * 7, y + Math.sin(a + 2.3) * 7, x, y, x + Math.cos(a - 2.3) * 7, y + Math.sin(a - 2.3) * 7); }
      break;
    case 'wall':
      c.fillStyle = '#eaf4ff'; c.strokeStyle = D; c.lineWidth = 2;
      for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) { const x = 6 + k * 18 + (r % 2) * -6, y = 14 + r * 13; c.beginPath(); c.roundRect(Math.max(6, x), y, 17, 12, 3); c.fill(); c.stroke(); }
      break;
    case 'jingle':
      c.fillStyle = '#ffd95e'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); c.moveTo(14, 44); c.quadraticCurveTo(14, 12, 32, 12); c.quadraticCurveTo(50, 12, 50, 44); c.lineTo(56, 50); c.lineTo(8, 50); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.arc(32, 54, 5, 0, 7); c.fill(); c.stroke();
      c.fillStyle = '#7dff9b'; c.fillRect(27, 24, 10, 3.5); c.fillRect(30.2, 20.5, 3.5, 10); break;
    case 'campfire':
      c.strokeStyle = '#8a5c3c'; c.lineWidth = 6; line(14, 54, 50, 46); line(14, 46, 50, 54);
      c.fillStyle = '#ff8a2a'; c.beginPath(); c.moveTo(18, 46); c.quadraticCurveTo(16, 26, 32, 8); c.quadraticCurveTo(48, 26, 46, 46); c.closePath(); c.fill();
      c.fillStyle = '#ffd95e'; c.beginPath(); c.moveTo(25, 46); c.quadraticCurveTo(24, 32, 32, 22); c.quadraticCurveTo(40, 32, 39, 46); c.closePath(); c.fill(); break;
    case 'bomb':
      c.strokeStyle = B; c.lineWidth = 3; c.setLineDash([4, 6]); c.beginPath(); c.moveTo(8, 50); c.quadraticCurveTo(26, -6, 48, 40); c.stroke(); c.setLineDash([]);
      c.strokeStyle = '#ff9d7a'; c.beginPath(); c.ellipse(46, 50, 14, 6, 0, 0, 7); c.stroke();
      ball(c, 34, 16, 9); break;
    case 'gale':
      c.strokeStyle = B; c.lineWidth = 4;
      c.beginPath(); c.moveTo(8, 22); c.lineTo(40, 22); c.arc(40, 15, 7, Math.PI / 2, -Math.PI, true); c.stroke();
      c.beginPath(); c.moveTo(6, 34); c.lineTo(52, 34); c.stroke();
      c.beginPath(); c.moveTo(10, 46); c.lineTo(38, 46); c.arc(38, 53, 7, -Math.PI / 2, Math.PI, false); c.stroke(); break;
    case 'hook':
      c.strokeStyle = '#c9a27d'; c.lineWidth = 3; c.setLineDash([5, 4]); line(6, 10, 30, 30); c.setLineDash([]);
      c.strokeStyle = '#fffbe8'; c.lineWidth = 6; c.beginPath(); c.moveTo(30, 30); c.lineTo(44, 44); c.arc(36, 48, 9, -0.5, Math.PI * 0.95); c.stroke();
      break;
    case 'reflect':
      c.fillStyle = 'rgba(160,225,255,0.35)'; c.strokeStyle = '#d9f3ff'; c.lineWidth = 3; c.beginPath(); c.arc(38, 34, 20, 0, 7); c.fill(); c.stroke();
      c.strokeStyle = W; c.lineWidth = 3; line(4, 14, 20, 28, 6, 44); line(6, 44, 14, 42); line(6, 44, 8, 36);
      break;
    case 'flurry':
      for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.33 - 0.2; ball(c, 10 + Math.cos(a) * 40, 34 + Math.sin(a) * 40, 6); }
      break;
    case 'hop':
      c.strokeStyle = B; c.lineWidth = 3; c.setLineDash([4, 6]); c.beginPath(); c.moveTo(10, 46); c.quadraticCurveTo(30, -6, 50, 42); c.stroke(); c.setLineDash([]);
      c.strokeStyle = W; c.beginPath(); c.ellipse(50, 50, 11, 5, 0, 0, 7); c.stroke();
      c.fillStyle = '#d8c3aa'; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.ellipse(30, 16, 5, 9, 0.5, 0, 7); c.fill(); c.stroke(); c.beginPath(); c.ellipse(22, 14, 5, 9, -0.2, 0, 7); c.fill(); c.stroke();
      break;
    default: ball(c, 32, 32, 16);
  }
  c.restore();
}

function star(c, x, y, r) {
  c.beginPath();
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, k = i % 2 ? 0.35 : 1; i ? c.lineTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k) : c.moveTo(x + Math.cos(a) * r * k, y + Math.sin(a) * r * k); }
  c.closePath(); c.fill();
}

export function iconCanvas(id, size = 56) {
  const cv = document.createElement('canvas');
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = cv.height = size * d; cv.style.width = cv.style.height = size + 'px';
  drawIcon(cv.getContext('2d'), id, size * d);
  return cv;
}

// A hero standing still, for cards and rosters. Returns a canvas; call draw(time) to animate.
export function portrait(heroId, team, size = 96, opts = {}) {
  const cv = document.createElement('canvas');
  const d = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = cv.height = size * d; cv.style.width = cv.style.height = size + 'px';
  const ctx = cv.getContext('2d');
  const hero = HEROES[heroId];
  const scale = size * d / (opts.zoom || 2.75);
  const cam = { scale, X: (x) => cv.width / 2 + x * scale, Y: (y, z = 0) => cv.height * (opts.base || 0.9) + y * scale - z * scale * 0.9 };
  const p = { id: 1, team, hero };
  const draw = (time = 0, pose = {}) => {
    ctx.clearRect(0, 0, cv.width, cv.height);
    // normalise size so the big heroes fit: draw at the same hitbox for everyone, scaled a little by real size
    const fake = { id: 1, team, hero: { ...hero, r: 0.42 + (hero.r - 0.45) * 0.5 } };
    drawHero(ctx, cam, fake, {
      x: 0, y: 0, z: 0, face: pose.face ?? Math.PI / 2 - 0.35, speed: pose.speed || 0, walk: time * 9, me: false, flash: 0, hitAge: 99, throwAge: pose.throwAge ?? 99,
      frozen: false, slide: false, charging: !!pose.charging, charge: pose.charge || 0, windup: pose.windup ?? -1, castBall: true, both: false,
      reflect: false, invuln: false, haste: false, slow: false, alpha: 1,
    }, time);
    void p;
  };
  draw(0);
  cv.draw = draw;
  return cv;
}
