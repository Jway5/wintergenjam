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
    case 'mitts':
      c.fillStyle = '#ffd95e'; c.strokeStyle = D; c.lineWidth = 2.5; c.beginPath(); c.moveTo(18, 44); c.lineTo(18, 22); c.quadraticCurveTo(20, 8, 32, 8); c.quadraticCurveTo(46, 8, 46, 24); c.lineTo(46, 44); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.ellipse(13, 30, 7, 10, 0.5, 0, 7); c.fill(); c.stroke(); c.fillStyle = W; c.beginPath(); c.roundRect(15, 42, 34, 12, 4); c.fill(); c.stroke(); break;
    case 'skates':
      c.fillStyle = '#5ec8ff'; c.strokeStyle = D; c.lineWidth = 2.5; c.beginPath(); c.moveTo(20, 10); c.lineTo(36, 10); c.lineTo(36, 28); c.quadraticCurveTo(54, 30, 54, 42); c.lineTo(18, 42); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = W; c.lineWidth = 4; line(14, 52, 52, 52, 58, 47); c.lineWidth = 3; line(24, 43, 24, 51); line(46, 43, 46, 51); c.fillStyle = '#ff7a3d'; c.beginPath(); c.moveTo(16, 34); c.lineTo(2, 38); c.lineTo(16, 42); c.closePath(); c.fill(); break;
    case 'plough':
      c.fillStyle = '#ff7a3d'; c.strokeStyle = D; c.lineWidth = 2.5; c.beginPath(); c.moveTo(22, 12); c.quadraticCurveTo(44, 30, 24, 54); c.lineTo(14, 54); c.quadraticCurveTo(30, 32, 12, 14); c.closePath(); c.fill(); c.stroke(); ball(c, 47, 36, 13); c.strokeStyle = B; c.lineWidth = 3; line(4, 24, 10, 24); line(2, 34, 12, 34); line(4, 44, 10, 44); break;
    case 'globe': {
      c.fillStyle = '#8a5c3c'; c.strokeStyle = D; c.lineWidth = 2.5; c.beginPath(); c.moveTo(16, 58); c.lineTo(48, 58); c.lineTo(43, 46); c.lineTo(21, 46); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#b9ffe9'; c.globalAlpha = 0.55; c.beginPath(); c.arc(32, 28, 22, 0, 7); c.fill(); c.globalAlpha = 1; c.strokeStyle = W; c.lineWidth = 3; c.stroke();
      c.fillStyle = '#1f5a4a'; c.beginPath(); c.moveTo(32, 12); c.lineTo(42, 42); c.lineTo(22, 42); c.closePath(); c.fill(); c.fillStyle = W; for (const [x, y] of [[20, 20], [44, 22], [38, 14], [24, 32], [46, 34]]) { c.beginPath(); c.arc(x, y, 2, 0, 7); c.fill(); } break;
    }
    case 'drift':
      c.fillStyle = '#eaf4ff'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); c.moveTo(5, 52); c.quadraticCurveTo(10, 34, 22, 40); c.quadraticCurveTo(30, 22, 42, 36); c.quadraticCurveTo(56, 34, 59, 52); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = B; c.lineWidth = 3; line(32, 6, 32, 18); line(26, 13, 32, 20, 38, 13); break;
    case 'howl':
      c.fillStyle = '#6f7f9c'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); c.moveTo(8, 58); c.quadraticCurveTo(8, 36, 20, 30); c.lineTo(16, 18); c.lineTo(27, 25); c.lineTo(42, 10); c.lineTo(40, 24); c.lineTo(34, 34); c.quadraticCurveTo(32, 48, 34, 58); c.closePath(); c.fill(); c.stroke();
      c.strokeStyle = '#ffd95e'; c.lineWidth = 3.5; for (const r of [8, 15, 22]) { c.beginPath(); c.arc(42, 16, r, -0.5, 0.9); c.stroke(); } break;
    case 'sap':
      c.fillStyle = '#eaa63a'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); c.moveTo(32, 6); c.quadraticCurveTo(52, 30, 46, 44); c.quadraticCurveTo(32, 60, 18, 44); c.quadraticCurveTo(12, 30, 32, 6); c.fill(); c.stroke();
      c.fillStyle = '#ffe9b0'; c.beginPath(); c.ellipse(26, 36, 4, 8, 0.3, 0, 7); c.fill();
      c.fillStyle = '#b36f14'; c.beginPath(); c.ellipse(32, 56, 24, 4, 0, 0, 7); c.fill(); break;
    case 'cannon':
      c.strokeStyle = D; c.lineWidth = 2; c.fillStyle = '#8a5c3c'; c.save(); c.translate(28, 32); c.rotate(-0.5); c.beginPath(); c.roundRect(-4, -8, 32, 16, 4); c.fill(); c.stroke(); c.restore();
      c.fillStyle = '#eaf4ff'; c.beginPath(); c.arc(24, 44, 16, Math.PI, 0); c.lineTo(44, 56); c.lineTo(4, 56); c.closePath(); c.fill(); c.stroke();
      ball(c, 56, 12, 5); break;
    case 'curve':
      c.strokeStyle = B; c.lineWidth = 4; c.beginPath(); c.moveTo(8, 46); c.bezierCurveTo(20, 4, 62, 6, 54, 34); c.bezierCurveTo(50, 50, 32, 52, 22, 48); c.stroke(); line(30, 42, 21, 48, 30, 55);
      ball(c, 52, 24, 9); break;
    case 'dive':
      c.fillStyle = '#c9b8a4'; c.strokeStyle = D; c.lineWidth = 2; c.beginPath(); c.moveTo(20, 42); c.lineTo(18, 18); c.lineTo(28, 28); c.lineTo(38, 28); c.lineTo(48, 18); c.lineTo(46, 42); c.closePath(); c.fill(); c.stroke();
      c.fillStyle = '#141b2e'; c.beginPath(); c.arc(27, 37, 2.5, 0, 7); c.arc(39, 37, 2.5, 0, 7); c.fill();
      c.fillStyle = '#eaf4ff'; c.beginPath(); c.moveTo(4, 58); c.quadraticCurveTo(8, 40, 20, 44); c.quadraticCurveTo(32, 38, 44, 44); c.quadraticCurveTo(58, 40, 60, 58); c.closePath(); c.fill(); c.stroke(); break;
    case 'splash':
      c.fillStyle = '#8fdcf5'; c.strokeStyle = D; c.lineWidth = 2;
      c.beginPath(); for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 2, k = i % 2 ? 26 : 14; i ? c.lineTo(32 + Math.cos(a) * k, 32 + Math.sin(a) * k) : c.moveTo(32 + Math.cos(a) * k, 32 + Math.sin(a) * k); } c.closePath(); c.fill(); c.stroke();
      ball(c, 32, 32, 10); break;
    case 'bubble': {
      const g = c.createRadialGradient(24, 22, 3, 32, 32, 26); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(190,255,235,0.15)'); g.addColorStop(1, 'rgba(255,170,230,0.7)');
      c.fillStyle = g; c.strokeStyle = '#e1fff5'; c.lineWidth = 3; c.beginPath(); c.arc(32, 32, 25, 0, 7); c.fill(); c.stroke();
      c.strokeStyle = W; c.lineWidth = 4; c.beginPath(); c.arc(32, 32, 18, Math.PI * 1.08, Math.PI * 1.4); c.stroke();
      c.fillStyle = '#ff8fa3'; c.beginPath(); c.moveTo(32, 46); c.bezierCurveTo(14, 34, 24, 22, 32, 30); c.bezierCurveTo(40, 22, 50, 34, 32, 46); c.fill(); break;
    }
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
    const fake = { id: 1, team, hero: { ...hero, r: 0.43 + (hero.r - 0.45) * 0.25 } };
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
